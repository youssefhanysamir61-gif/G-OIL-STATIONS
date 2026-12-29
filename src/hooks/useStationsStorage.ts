import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  verifyAdminStatus,
} from '../firebase';
import { FuelType, GasStation } from '../types/station';

const LOCAL_CACHE_KEY = 'my_fuel_gps_stations_v1';
const VISITED_STORAGE_KEY = 'ji_oil_visited_v1';

interface RawStationDoc {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  fuelTypes: FuelType[];
  notes?: string;
  hasPhoto?: boolean;
  isActive?: boolean;
  createdAt?: { toMillis?: () => number };
}

function readLocalStations(): GasStation[] {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GasStation =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.lat === 'number' &&
        typeof item.lng === 'number' &&
        Number.isFinite(item.lat) &&
        Number.isFinite(item.lng)
    );
  } catch {
    return [];
  }
}

function readVisitedMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(VISITED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function useStationsStorage() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);

  const [cloudStations, setCloudStations] = useState<GasStation[]>([]);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [visitedMap, setVisitedMap] = useState<Record<string, number>>(() =>
    readVisitedMap()
  );

  // Track any older local-only stations created prior to cloud setup
  const [legacyLocalStations, setLegacyLocalStations] = useState<GasStation[]>(
    () => readLocalStations()
  );

  // 1. Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdmin(false);
        setAuthChecking(false);
        return;
      }
      setAuthChecking(true);
      void verifyAdminStatus(
        nextUser.uid,
        nextUser.email,
        nextUser.emailVerified
      )
        .then((ok) => setIsAdmin(ok))
        .finally(() => setAuthChecking(false));
    });
    return unsubscribe;
  }, []);

  // 2. Live Firestore listener for active stations (shared across Admin & User links)
  useEffect(() => {
    if (!authReady) return;
    const path = 'stations';
    const stationsQuery = query(
      collection(db, path),
      where('isActive', '==', true),
      limit(150)
    );

    const unsubscribe = onSnapshot(
      stationsQuery,
      (snapshot) => {
        const next: GasStation[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as RawStationDoc;
          if (
            typeof data.name === 'string' &&
            typeof data.lat === 'number' &&
            typeof data.lng === 'number'
          ) {
            next.push({
              id: docSnap.id,
              name: data.name,
              lat: data.lat,
              lng: data.lng,
              address: data.address,
              fuelTypes:
                Array.isArray(data.fuelTypes) && data.fuelTypes.length > 0
                  ? data.fuelTypes
                  : ['91'],
              notes: data.notes,
              createdAt:
                typeof data.createdAt?.toMillis === 'function'
                  ? data.createdAt.toMillis()
                  : Date.now(),
            });
          }
        });
        next.sort((a, b) => b.createdAt - a.createdAt);
        setCloudStations(next);
        setCloudLoaded(true);
        setStorageWarning(null);
      },
      (error) => {
        setCloudLoaded(true);
        console.error('Stations snapshot error:', error);
        setStorageWarning(
          'تعذر مزامنة المحطات من السحابة حالياً — يتم الاعتماد على النسخة المخزنة محلياً.'
        );
      }
    );

    return unsubscribe;
  }, [authReady]);

  // 3. Live Firestore listener for station cover photos
  useEffect(() => {
    if (!authReady) return;
    const path = 'stationPhotos';
    const photosQuery = query(
      collection(db, path),
      where('isActive', '==', true),
      limit(150)
    );

    const unsubscribe = onSnapshot(
      photosQuery,
      (snapshot) => {
        const nextPhotos: Record<string, string> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as {
            stationId?: string;
            imageUrl?: string;
          };
          const key = data.stationId || docSnap.id;
          if (typeof data.imageUrl === 'string' && data.imageUrl.length > 0) {
            nextPhotos[key] = data.imageUrl;
          }
        });
        setPhotoMap(nextPhotos);
      },
      (error) => {
        console.error('Station photos snapshot error:', error);
      }
    );

    return unsubscribe;
  }, [authReady]);

  const stations = useMemo<GasStation[]>(() => {
    return cloudStations.map((st) => ({
      ...st,
      imageUrl: photoMap[st.id],
      lastVisitedAt: visitedMap[st.id],
    }));
  }, [cloudStations, photoMap, visitedMap]);

  const addStation = useCallback(
    async (input: {
      name: string;
      lat: number;
      lng: number;
      address?: string;
      fuelTypes: FuelType[];
      notes?: string;
      imageUrl?: string;
    }): Promise<GasStation | null> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setStorageWarning('يجب تسجيل الدخول بحساب الأدمن لإضافة المحطات.');
        return null;
      }

      const stationRef = doc(collection(db, 'stations'));
      const batch = writeBatch(db);
      const trimmedName = input.name.trim().slice(0, 120);
      const trimmedAddress = input.address?.trim().slice(0, 240);
      const trimmedNotes = input.notes?.trim().slice(0, 240);
      const cleanFuels = (
        input.fuelTypes.length > 0 ? input.fuelTypes : (['91'] as FuelType[])
      ).slice(0, 8);
      const hasPhoto = Boolean(input.imageUrl && input.imageUrl.length <= 160000);

      const stationPayload: Record<string, unknown> = {
        name: trimmedName,
        lat: input.lat,
        lng: input.lng,
        fuelTypes: cleanFuels,
        hasPhoto,
        isActive: true,
        authorUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (trimmedAddress) stationPayload.address = trimmedAddress;
      if (trimmedNotes) stationPayload.notes = trimmedNotes;

      batch.set(stationRef, stationPayload);

      if (hasPhoto && input.imageUrl) {
        const photoRef = doc(db, 'stationPhotos', stationRef.id);
        batch.set(photoRef, {
          stationId: stationRef.id,
          imageUrl: input.imageUrl,
          isActive: true,
          authorUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        setStorageWarning(null);
        return {
          id: stationRef.id,
          name: trimmedName,
          lat: input.lat,
          lng: input.lng,
          address: trimmedAddress,
          fuelTypes: cleanFuels,
          notes: trimmedNotes,
          imageUrl: hasPhoto ? input.imageUrl : undefined,
          createdAt: Date.now(),
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `stations/${stationRef.id}`);
      }
    },
    [isAdmin]
  );

  const updateStation = useCallback(
    async (
      id: string,
      patch: Partial<Omit<GasStation, 'id' | 'createdAt'>>
    ) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setStorageWarning('يجب تسجيل الدخول بحساب الأدمن لتعديل المحطات.');
        return;
      }

      const existing = stations.find((s) => s.id === id);
      if (!existing) return;

      const batch = writeBatch(db);
      const stationRef = doc(db, 'stations', id);

      const nextName = (patch.name ?? existing.name).trim().slice(0, 120);
      const nextLat = patch.lat ?? existing.lat;
      const nextLng = patch.lng ?? existing.lng;
      const nextAddress = (
        patch.address !== undefined ? patch.address : existing.address
      )
        ?.trim()
        .slice(0, 240);
      const nextNotes = (patch.notes !== undefined ? patch.notes : existing.notes)
        ?.trim()
        .slice(0, 240);
      const nextFuels = (
        patch.fuelTypes && patch.fuelTypes.length > 0
          ? patch.fuelTypes
          : existing.fuelTypes
      ).slice(0, 8);

      const hasImagePatch = Object.prototype.hasOwnProperty.call(
        patch,
        'imageUrl'
      );
      const nextImageUrl = hasImagePatch ? patch.imageUrl : existing.imageUrl;
      const hasPhoto = Boolean(nextImageUrl && nextImageUrl.length <= 160000);

      const stationPayload: Record<string, unknown> = {
        name: nextName,
        lat: nextLat,
        lng: nextLng,
        fuelTypes: nextFuels,
        hasPhoto,
        isActive: true,
        updatedAt: serverTimestamp(),
      };
      if (nextAddress) {
        stationPayload.address = nextAddress;
      } else if (patch.address !== undefined && existing.address) {
        stationPayload.address = deleteField();
      }

      if (nextNotes) {
        stationPayload.notes = nextNotes;
      } else if (patch.notes !== undefined && existing.notes) {
        stationPayload.notes = deleteField();
      }

      batch.update(stationRef, stationPayload);

      if (hasImagePatch) {
        const photoRef = doc(db, 'stationPhotos', id);
        if (nextImageUrl && nextImageUrl.length <= 160000) {
          if (existing.imageUrl) {
            batch.update(photoRef, {
              imageUrl: nextImageUrl,
              isActive: true,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(photoRef, {
              stationId: id,
              imageUrl: nextImageUrl,
              isActive: true,
              authorUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (existing.imageUrl) {
          batch.delete(photoRef);
        }
      }

      try {
        await batch.commit();
        setStorageWarning(null);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `stations/${id}`);
      }
    },
    [isAdmin, stations]
  );

  const deleteStation = useCallback(
    async (id: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setStorageWarning('يجب تسجيل الدخول بحساب الأدمن لحذف المحطات.');
        return;
      }
      const existing = stations.find((s) => s.id === id);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'stations', id));
      if (existing?.imageUrl) {
        batch.delete(doc(db, 'stationPhotos', id));
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `stations/${id}`);
      }
    },
    [isAdmin, stations]
  );

  const markVisited = useCallback((id: string) => {
    setVisitedMap((prev) => {
      const next = { ...prev, [id]: Date.now() };
      try {
        localStorage.setItem(VISITED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore localStorage quota errors for visit timestamps
      }
      return next;
    });
  }, []);

  const importStations = useCallback(
    async (incoming: GasStation[]): Promise<number> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setStorageWarning('يجب تسجيل الدخول بحساب الأدمن للاستيراد.');
        return 0;
      }

      const valid = incoming.filter(
        (item) =>
          item &&
          typeof item.name === 'string' &&
          typeof item.lat === 'number' &&
          typeof item.lng === 'number' &&
          item.lat >= 16.38 &&
          item.lat <= 32.16 &&
          item.lng >= 34.49 &&
          item.lng <= 55.67
      );
      if (valid.length === 0) return 0;

      const batch = writeBatch(db);
      for (const st of valid.slice(0, 50)) {
        const stationRef = doc(collection(db, 'stations'));
        const hasPhoto = Boolean(st.imageUrl && st.imageUrl.length <= 160000);
        const payload: Record<string, unknown> = {
          name: st.name.trim().slice(0, 120),
          lat: st.lat,
          lng: st.lng,
          fuelTypes: (
            Array.isArray(st.fuelTypes) && st.fuelTypes.length > 0
              ? st.fuelTypes
              : (['91'] as FuelType[])
          ).slice(0, 8),
          hasPhoto,
          isActive: true,
          authorUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (st.address?.trim()) {
          payload.address = st.address.trim().slice(0, 240);
        }
        if (st.notes?.trim()) {
          payload.notes = st.notes.trim().slice(0, 240);
        }
        batch.set(stationRef, payload);

        if (hasPhoto && st.imageUrl) {
          batch.set(doc(db, 'stationPhotos', stationRef.id), {
            stationId: stationRef.id,
            imageUrl: st.imageUrl,
            isActive: true,
            authorUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        return Math.min(valid.length, 50);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'stations');
      }
    },
    [isAdmin]
  );

  const syncLegacyLocalToCloud = useCallback(async () => {
    if (legacyLocalStations.length === 0) return 0;
    const count = await importStations(legacyLocalStations);
    if (count > 0) {
      localStorage.removeItem(LOCAL_CACHE_KEY);
      setLegacyLocalStations([]);
    }
    return count;
  }, [legacyLocalStations, importStations]);

  return {
    stations,
    authReady,
    authChecking,
    user,
    isAdmin,
    cloudLoaded,
    storageWarning,
    legacyLocalCount: legacyLocalStations.length,
    syncLegacyLocalToCloud,
    addStation,
    updateStation,
    deleteStation,
    markVisited,
    importStations,
  };
}
