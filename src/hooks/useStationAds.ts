import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { StationAd } from '../types/station';

interface RawStationAdDoc {
  stationId?: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  isActive?: boolean;
  createdAt?: { toMillis?: () => number };
  updatedAt?: { toMillis?: () => number };
}

interface UseStationAdsParams {
  authReady: boolean;
  isAdmin: boolean;
}

export function useStationAds({ authReady, isAdmin }: UseStationAdsParams) {
  const [ads, setAds] = useState<StationAd[]>([]);
  const [adsLoaded, setAdsLoaded] = useState(false);
  const [adsError, setAdsError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    const path = 'stationAds';
    const adsQuery = query(
      collection(db, path),
      where('isActive', '==', true),
      limit(200)
    );

    const unsubscribe = onSnapshot(
      adsQuery,
      (snapshot) => {
        const next: StationAd[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as RawStationAdDoc;
          if (
            typeof data.stationId === 'string' &&
            typeof data.title === 'string' &&
            data.title.trim().length > 0
          ) {
            const createdMs =
              typeof data.createdAt?.toMillis === 'function'
                ? data.createdAt.toMillis()
                : Date.now();
            const updatedMs =
              typeof data.updatedAt?.toMillis === 'function'
                ? data.updatedAt.toMillis()
                : createdMs;
            next.push({
              id: docSnap.id,
              stationId: data.stationId,
              title: data.title,
              description:
                typeof data.description === 'string' &&
                data.description.trim().length > 0
                  ? data.description
                  : undefined,
              imageUrl:
                typeof data.imageUrl === 'string' && data.imageUrl.length > 0
                  ? data.imageUrl
                  : undefined,
              isActive: data.isActive !== false,
              createdAt: createdMs,
              updatedAt: updatedMs,
            });
          }
        });
        next.sort((a, b) => b.createdAt - a.createdAt);
        setAds(next);
        setAdsLoaded(true);
        setAdsError(null);
      },
      (error) => {
        setAdsLoaded(true);
        console.error('Station ads snapshot error:', error);
        setAdsError('تعذر تحميل الإعلانات من السحابة حالياً.');
      }
    );

    return unsubscribe;
  }, [authReady]);

  const adsByStationId = useMemo<Record<string, StationAd[]>>(() => {
    const map: Record<string, StationAd[]> = {};
    for (const ad of ads) {
      if (!map[ad.stationId]) {
        map[ad.stationId] = [];
      }
      map[ad.stationId].push(ad);
    }
    return map;
  }, [ads]);

  const addAd = useCallback(
    async (input: {
      stationId: string;
      title: string;
      description?: string;
      imageUrl?: string;
    }): Promise<StationAd | null> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setAdsError('يجب تسجيل الدخول بحساب الأدمن لإضافة الإعلانات.');
        return null;
      }

      const trimmedStationId = input.stationId.trim();
      const trimmedTitle = input.title.trim().slice(0, 120);
      const trimmedDesc = input.description?.trim().slice(0, 500);
      const cleanImage =
        input.imageUrl &&
        input.imageUrl.length > 0 &&
        input.imageUrl.length <= 160000
          ? input.imageUrl
          : undefined;

      if (!trimmedStationId || !trimmedTitle) {
        setAdsError('يرجى اختيار المحطة وإدخال عنوان الإعلان.');
        return null;
      }

      const adRef = doc(collection(db, 'stationAds'));
      const payload: Record<string, unknown> = {
        stationId: trimmedStationId,
        title: trimmedTitle,
        isActive: true,
        authorUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (trimmedDesc) payload.description = trimmedDesc;
      if (cleanImage) payload.imageUrl = cleanImage;

      try {
        await setDoc(adRef, payload);
        setAdsError(null);
        const now = Date.now();
        return {
          id: adRef.id,
          stationId: trimmedStationId,
          title: trimmedTitle,
          description: trimmedDesc,
          imageUrl: cleanImage,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
      } catch (err) {
        setAdsError('تعذر حفظ الإعلان. تأكد من الصلاحية والمحاولة مرة أخرى.');
        handleFirestoreError(err, OperationType.CREATE, `stationAds/${adRef.id}`);
      }
    },
    [isAdmin]
  );

  const updateAd = useCallback(
    async (
      id: string,
      patch: {
        title: string;
        description?: string;
        imageUrl?: string | null;
      }
    ) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setAdsError('يجب تسجيل الدخول بحساب الأدمن لتعديل الإعلانات.');
        return;
      }

      const trimmedTitle = patch.title.trim().slice(0, 120);
      if (!trimmedTitle) {
        setAdsError('يرجى إدخال عنوان الإعلان.');
        return;
      }

      const payload: Record<string, unknown> = {
        title: trimmedTitle,
        isActive: true,
        updatedAt: serverTimestamp(),
      };

      if (patch.description !== undefined) {
        const trimmedDesc = patch.description.trim().slice(0, 500);
        payload.description = trimmedDesc ? trimmedDesc : deleteField();
      }

      if (patch.imageUrl !== undefined) {
        if (
          patch.imageUrl &&
          patch.imageUrl.length > 0 &&
          patch.imageUrl.length <= 160000
        ) {
          payload.imageUrl = patch.imageUrl;
        } else {
          payload.imageUrl = deleteField();
        }
      }

      try {
        await updateDoc(doc(db, 'stationAds', id), payload);
        setAdsError(null);
      } catch (err) {
        setAdsError('تعذر تحديث الإعلان.');
        handleFirestoreError(err, OperationType.UPDATE, `stationAds/${id}`);
      }
    },
    [isAdmin]
  );

  const deleteAd = useCallback(
    async (id: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setAdsError('يجب تسجيل الدخول بحساب الأدمن لحذف الإعلانات.');
        return;
      }
      try {
        await deleteDoc(doc(db, 'stationAds', id));
        setAdsError(null);
      } catch (err) {
        setAdsError('تعذر حذف الإعلان.');
        handleFirestoreError(err, OperationType.DELETE, `stationAds/${id}`);
      }
    },
    [isAdmin]
  );

  const deleteAdsForStation = useCallback(
    async (stationId: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) return;
      const stationAds = ads.filter((ad) => ad.stationId === stationId);
      if (stationAds.length === 0) return;

      const batch = writeBatch(db);
      for (const ad of stationAds) {
        batch.delete(doc(db, 'stationAds', ad.id));
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'stationAds');
      }
    },
    [ads, isAdmin]
  );

  return {
    ads,
    adsByStationId,
    adsLoaded,
    adsError,
    addAd,
    updateAd,
    deleteAd,
    deleteAdsForStation,
  };
}
