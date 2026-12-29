import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { GpsPosition, LatLng, SpeedRadar } from '../types/station';
import {
  computeBearing,
  formatDistanceAr,
  haversineDistanceMeters,
} from '../utils/geo';
import { formatMisterName } from '../utils/directionsAr';
import {
  getPublicWebOrigin,
  isNativePlatform,
  speakArabicNativeOrWeb,
} from '../utils/platform';
import { setRoadMusicDucked } from '../utils/roadMusic';

const RADAR_ALERT_ENABLED_KEY = 'ji_oil_radar_alert_enabled_v1';
const RADAR_PRE_ALERT_METERS = 700;
const RADAR_URGENT_ALERT_METERS = 280;
const RADAR_RESET_METERS = 1100;

interface RawRadarDoc {
  label?: string;
  lat?: number;
  lng?: number;
  speedLimitKmh?: number;
  recommendedSpeedKmh?: number;
  isActive?: boolean;
  createdAt?: { toMillis?: () => number };
  updatedAt?: { toMillis?: () => number };
}

export interface ActiveRadarAlert {
  radar: SpeedRadar;
  distanceMeters: number;
  isOverspeeding: boolean;
}

function readStoredRadarEnabled(): boolean {
  try {
    const raw = localStorage.getItem(RADAR_ALERT_ENABLED_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

function getRadarsApiUrl(lat: number, lng: number, radius = 15000): string {
  const qs = `lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&radius=${radius}`;
  if (!isNativePlatform()) {
    return `/api/radars?${qs}`;
  }
  const base = getPublicWebOrigin().replace(/\/+$/, '');
  return base ? `${base}/api/radars?${qs}` : '';
}

function smallestAngleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

interface UseSpeedRadarsParams {
  authReady: boolean;
  isAdmin: boolean;
  currentPosition: GpsPosition | null;
  voiceEnabled: boolean;
  voiceVolume: number;
  userName?: string;
  isNavigating: boolean;
}

export function useSpeedRadars({
  authReady,
  isAdmin,
  currentPosition,
  voiceEnabled,
  voiceVolume,
  userName = '',
  isNavigating,
}: UseSpeedRadarsParams) {
  const [adminRadars, setAdminRadars] = useState<SpeedRadar[]>([]);
  const [osmRadars, setOsmRadars] = useState<SpeedRadar[]>([]);
  const [radarsError, setRadarsError] = useState<string | null>(null);
  const [isRefreshingOsm, setIsRefreshingOsm] = useState(false);
  const [radarAlertEnabled, setRadarAlertEnabledState] = useState<boolean>(() =>
    readStoredRadarEnabled()
  );

  const lastOsmFetchPosRef = useRef<LatLng | null>(null);
  const preAlertedIdsRef = useRef<Set<string>>(new Set());
  const urgentAlertedIdsRef = useRef<Set<string>>(new Set());
  const lastSpokenRadarAtRef = useRef<number>(0);

  // Real-time Firestore listener for Admin-managed shared radars
  useEffect(() => {
    if (!authReady) return;
    const path = 'speedRadars';
    const q = query(
      collection(db, path),
      where('isActive', '==', true),
      limit(300)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: SpeedRadar[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as RawRadarDoc;
          if (
            typeof data.lat === 'number' &&
            typeof data.lng === 'number' &&
            typeof data.speedLimitKmh === 'number'
          ) {
            const limitKmh = Math.min(180, Math.max(20, Math.round(data.speedLimitKmh)));
            const recKmh =
              typeof data.recommendedSpeedKmh === 'number'
                ? Math.min(175, Math.max(15, Math.round(data.recommendedSpeedKmh)))
                : Math.max(20, limitKmh - 5);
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
              lat: data.lat,
              lng: data.lng,
              speedLimitKmh: limitKmh,
              recommendedSpeedKmh: recKmh,
              label:
                typeof data.label === 'string' && data.label.trim().length > 0
                  ? data.label.trim()
                  : undefined,
              source: 'admin',
              isActive: data.isActive !== false,
              createdAt: createdMs,
              updatedAt: updatedMs,
            });
          }
        });
        next.sort((a, b) => b.createdAt - a.createdAt);
        setAdminRadars(next);
        setRadarsError(null);
      },
      (error) => {
        console.error('Speed radars snapshot error:', error);
        setRadarsError('تعذر تحميل مواقع الرادارات حالياً.');
      }
    );

    return unsubscribe;
  }, [authReady]);

  const fetchNearbyOsmRadars = useCallback(async (pos: LatLng, force = false) => {
    if (
      !force &&
      lastOsmFetchPosRef.current &&
      haversineDistanceMeters(lastOsmFetchPosRef.current, pos) < 3500
    ) {
      return;
    }

    const endpoint = getRadarsApiUrl(pos.lat, pos.lng, 15000);
    if (!endpoint) return;

    lastOsmFetchPosRef.current = { lat: pos.lat, lng: pos.lng };
    setIsRefreshingOsm(true);
    try {
      const resp = await fetch(endpoint);
      if (!resp.ok) return;
      const payload = (await resp.json()) as {
        radars?: Array<{
          id: string;
          lat: number;
          lng: number;
          speedLimitKmh: number;
          recommendedSpeedKmh: number;
          label?: string;
        }>;
      };
      const now = Date.now();
      const mapped: SpeedRadar[] = (payload.radars ?? []).map((item) => ({
        id: item.id,
        lat: item.lat,
        lng: item.lng,
        speedLimitKmh: item.speedLimitKmh,
        recommendedSpeedKmh: item.recommendedSpeedKmh,
        label: item.label,
        source: 'osm',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      }));
      setOsmRadars(mapped);
    } catch {
      // ignore temporary network issues
    } finally {
      setIsRefreshingOsm(false);
    }
  }, []);

  // Auto-fetch nearby OpenStreetMap speed cameras when GPS moves > 3.5 km
  const posLat = currentPosition?.lat ?? null;
  const posLng = currentPosition?.lng ?? null;
  useEffect(() => {
    if (posLat === null || posLng === null) return;
    void fetchNearbyOsmRadars({ lat: posLat, lng: posLng }, false);
  }, [posLat, posLng, fetchNearbyOsmRadars]);

  // Merge Admin radars + deduplicated OSM speed cameras (Admin radars take priority within 40m)
  const radars = useMemo<SpeedRadar[]>(() => {
    const merged = [...adminRadars];
    for (const osm of osmRadars) {
      const dup = adminRadars.some(
        (adm) => haversineDistanceMeters(adm, osm) < 40
      );
      if (!dup) merged.push(osm);
    }
    return merged;
  }, [adminRadars, osmRadars]);

  const setRadarAlertEnabled = useCallback((next: boolean) => {
    setRadarAlertEnabledState(next);
    try {
      localStorage.setItem(RADAR_ALERT_ENABLED_KEY, String(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  // Detect nearest approaching radar
  const activeRadarAlert = useMemo<ActiveRadarAlert | null>(() => {
    if (!currentPosition || radars.length === 0) return null;

    let closest: { radar: SpeedRadar; dist: number } | null = null;
    const speedKmh = currentPosition.speedKmh ?? 0;

    for (const radar of radars) {
      const dist = haversineDistanceMeters(currentPosition, radar);
      if (dist > RADAR_PRE_ALERT_METERS) continue;

      // When moving faster than 15 km/h with heading, ignore radars far behind the vehicle
      if (speedKmh > 15 && currentPosition.heading !== null && dist > 180) {
        const bearingToRadar = computeBearing(currentPosition, radar);
        if (smallestAngleDiffDeg(currentPosition.heading, bearingToRadar) > 80) {
          continue;
        }
      }

      if (!closest || dist < closest.dist) {
        closest = { radar, dist };
      }
    }

    if (!closest) return null;

    return {
      radar: closest.radar,
      distanceMeters: closest.dist,
      isOverspeeding: speedKmh > closest.radar.speedLimitKmh,
    };
  }, [currentPosition, radars]);

  // Reset anti-spam radar flags once far away, and fire loud friendly buddy voice alert
  useEffect(() => {
    if (!currentPosition) return;

    for (const radar of radars) {
      const dist = haversineDistanceMeters(currentPosition, radar);
      if (dist > RADAR_RESET_METERS) {
        preAlertedIdsRef.current.delete(radar.id);
        urgentAlertedIdsRef.current.delete(radar.id);
      }
    }

    if (!radarAlertEnabled || !voiceEnabled || !activeRadarAlert) return;

    const { radar, distanceMeters, isOverspeeding } = activeRadarAlert;
    // If not actively navigating, still warn when moving (> 10 km/h) or very close (<= 350m)
    const speedKmh = currentPosition.speedKmh ?? 0;
    if (!isNavigating && speedKmh < 10 && distanceMeters > 350) return;

    const buddyName = formatMisterName(userName);
    const buddy = buddyName ? `يا ${buddyName}` : 'يا صاحبي';
    const distText = formatDistanceAr(distanceMeters);
    const rec = radar.recommendedSpeedKmh;
    const now = Date.now();

    const shouldSpeakUrgent =
      (distanceMeters <= RADAR_URGENT_ALERT_METERS || isOverspeeding) &&
      !urgentAlertedIdsRef.current.has(radar.id);

    const shouldSpeakPre =
      distanceMeters <= RADAR_PRE_ALERT_METERS &&
      !preAlertedIdsRef.current.has(radar.id) &&
      !shouldSpeakUrgent;

    if (!shouldSpeakUrgent && !shouldSpeakPre) return;
    if (now - lastSpokenRadarAtRef.current < 3000) return;

    lastSpokenRadarAtRef.current = now;
    if (shouldSpeakUrgent) {
      urgentAlertedIdsRef.current.add(radar.id);
      preAlertedIdsRef.current.add(radar.id);
    } else {
      preAlertedIdsRef.current.add(radar.id);
    }

    const phrase = shouldSpeakUrgent
      ? isOverspeeding && speedKmh >= 10
        ? `خلي بالك ${buddy}! فيه رادار بعد ${distText}، سرعتك دلوقتي ${Math.round(speedKmh)}، هدّي وامشي على ${rec} كيلو عشان تبقى في الأمان!`
        : `الرادار قدّامك ${buddy} بعد ${distText}! تمام امشي على ${rec} كيلو!`
      : `على مهلك ${buddy}، فيه رادار قريب بعد ${distText}، امشي على ${rec} كيلو عشان تبقى في الأمان!`;

    setRoadMusicDucked(true);
    void speakArabicNativeOrWeb({
      text: phrase,
      volume: Math.max(0.95, voiceVolume),
      onStart: () => setRoadMusicDucked(true),
      onEnd: () => setRoadMusicDucked(false),
      onError: () => setRoadMusicDucked(false),
    });
  }, [
    currentPosition,
    radars,
    activeRadarAlert,
    radarAlertEnabled,
    voiceEnabled,
    voiceVolume,
    userName,
    isNavigating,
  ]);

  const addRadar = useCallback(
    async (input: {
      lat: number;
      lng: number;
      speedLimitKmh: number;
      recommendedSpeedKmh?: number;
      label?: string;
    }): Promise<SpeedRadar | null> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setRadarsError('يجب تسجيل الدخول بحساب الأدمن لإضافة الرادارات.');
        return null;
      }

      const speedLimitKmh = Math.min(180, Math.max(20, Math.round(input.speedLimitKmh)));
      const recommendedSpeedKmh =
        typeof input.recommendedSpeedKmh === 'number' &&
        Number.isFinite(input.recommendedSpeedKmh)
          ? Math.min(175, Math.max(15, Math.round(input.recommendedSpeedKmh)))
          : Math.max(20, speedLimitKmh - 5);
      const trimmedLabel = input.label?.trim().slice(0, 120);

      const radarRef = doc(collection(db, 'speedRadars'));
      const payload: Record<string, unknown> = {
        lat: input.lat,
        lng: input.lng,
        speedLimitKmh,
        recommendedSpeedKmh,
        isActive: true,
        authorUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (trimmedLabel) payload.label = trimmedLabel;

      try {
        await setDoc(radarRef, payload);
        setRadarsError(null);
        const now = Date.now();
        return {
          id: radarRef.id,
          lat: input.lat,
          lng: input.lng,
          speedLimitKmh,
          recommendedSpeedKmh,
          label: trimmedLabel || undefined,
          source: 'admin',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
      } catch (err) {
        setRadarsError('تعذر حفظ الرادار. تأكد من صلاحية الأدمن وحاول مرة أخرى.');
        handleFirestoreError(err, OperationType.CREATE, `speedRadars/${radarRef.id}`);
      }
    },
    [isAdmin]
  );

  const deleteRadar = useCallback(
    async (id: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setRadarsError('يجب تسجيل الدخول بحساب الأدمن لحذف الرادارات.');
        return;
      }
      if (id.startsWith('osm_')) return;
      try {
        await deleteDoc(doc(db, 'speedRadars', id));
        setRadarsError(null);
      } catch (err) {
        setRadarsError('تعذر حذف الرادار.');
        handleFirestoreError(err, OperationType.DELETE, `speedRadars/${id}`);
      }
    },
    [isAdmin]
  );

  return {
    radars,
    adminRadars,
    osmRadars,
    radarsError,
    isRefreshingOsm,
    radarAlertEnabled,
    setRadarAlertEnabled,
    activeRadarAlert,
    refreshNearbyRadars: (pos: LatLng) => fetchNearbyOsmRadars(pos, true),
    addRadar,
    deleteRadar,
  };
}
