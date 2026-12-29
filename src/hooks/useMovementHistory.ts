import { useCallback, useEffect, useRef, useState } from 'react';
import { LatLng, MovementTrip } from '../types/station';
import { haversineDistanceMeters } from '../utils/geo';

const TRIPS_KEY = 'ji_oil_movement_history_v1';

function parseTrips(raw: string | null): MovementTrip[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is MovementTrip =>
        Boolean(t) &&
        typeof t.id === 'string' &&
        typeof t.title === 'string' &&
        typeof t.startedAt === 'number' &&
        typeof t.endedAt === 'number'
    );
  } catch {
    return [];
  }
}

interface ActiveTripDraft {
  id: string;
  title: string;
  stationId?: string;
  startedAt: number;
  distanceMeters: number;
  path: LatLng[];
}

export function useMovementHistory() {
  const [trips, setTrips] = useState<MovementTrip[]>(() =>
    parseTrips(localStorage.getItem(TRIPS_KEY))
  );
  const [activeTrip, setActiveTrip] = useState<ActiveTripDraft | null>(null);
  const activeTripRef = useRef<ActiveTripDraft | null>(null);

  useEffect(() => {
    activeTripRef.current = activeTrip;
  }, [activeTrip]);

  useEffect(() => {
    try {
      localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
    } catch {
      // ignore storage quota errors
    }
  }, [trips]);

  const startTrip = useCallback(
    (params: { title: string; stationId?: string; startLocation?: LatLng | null }) => {
      const initialPath = params.startLocation ? [params.startLocation] : [];
      const draft: ActiveTripDraft = {
        id: `trip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: params.title,
        stationId: params.stationId,
        startedAt: Date.now(),
        distanceMeters: 0,
        path: initialPath,
      };
      activeTripRef.current = draft;
      setActiveTrip(draft);
    },
    []
  );

  const recordTripPoint = useCallback((pt: LatLng) => {
    const cur = activeTripRef.current;
    if (!cur) return;

    const last = cur.path[cur.path.length - 1];
    if (last) {
      const stepDist = haversineDistanceMeters(last, pt);
      if (stepDist < 12) return; // avoid GPS jitter noise
      const nextDraft: ActiveTripDraft = {
        ...cur,
        distanceMeters: cur.distanceMeters + stepDist,
        path: cur.path.length < 200 ? [...cur.path, pt] : cur.path,
      };
      activeTripRef.current = nextDraft;
      setActiveTrip(nextDraft);
    } else {
      const nextDraft: ActiveTripDraft = {
        ...cur,
        path: [pt],
      };
      activeTripRef.current = nextDraft;
      setActiveTrip(nextDraft);
    }
  }, []);

  const finishTrip = useCallback((endLocation?: LatLng | null) => {
    const cur = activeTripRef.current;
    if (!cur) return;

    const finalPath = [...cur.path];
    let totalDist = cur.distanceMeters;
    if (endLocation) {
      const last = finalPath[finalPath.length - 1];
      if (last) {
        const tailDist = haversineDistanceMeters(last, endLocation);
        if (tailDist >= 10) {
          totalDist += tailDist;
          finalPath.push(endLocation);
        }
      } else {
        finalPath.push(endLocation);
      }
    }

    const endedAt = Date.now();
    const durationMillis = Math.max(1000, endedAt - cur.startedAt);

    // Record trip if meaningful movement or duration > 5 seconds
    if (finalPath.length >= 1 && (totalDist >= 15 || durationMillis >= 5000)) {
      const finished: MovementTrip = {
        id: cur.id,
        title: cur.title,
        stationId: cur.stationId,
        startedAt: cur.startedAt,
        endedAt,
        durationMillis,
        distanceMeters: Math.round(totalDist),
        startLocation: finalPath[0],
        endLocation: finalPath[finalPath.length - 1],
        path: finalPath,
      };
      setTrips((prev) => [finished, ...prev].slice(0, 100));
    }

    activeTripRef.current = null;
    setActiveTrip(null);
  }, []);

  const deleteTrip = useCallback((id: string) => {
    setTrips((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setTrips([]);
  }, []);

  return {
    trips,
    activeTrip,
    startTrip,
    recordTripPoint,
    finishTrip,
    deleteTrip,
    clearHistory,
  };
}
