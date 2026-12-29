import { useCallback, useEffect, useState } from 'react';
import {
  ActiveRouteData,
  GasStation,
  LatLng,
  OfflineRegionPack,
  SavedOfflineRoute,
} from '../types/station';

const ROUTES_KEY = 'ji_oil_offline_routes_v1';
const REGIONS_KEY = 'ji_oil_offline_regions_v1';
const STATIONS_CACHE_KEY = 'ji_oil_offline_stations_cache_v1';

export interface RegionTemplate {
  id: string;
  name: string;
  center: LatLng;
  bounds: {
    north: number;
    south: number;
    west: number;
    east: number;
  };
}

export const SAUDI_REGION_TEMPLATES: RegionTemplate[] = [
  {
    id: 'riyadh',
    name: 'منطقة الرياض',
    center: { lat: 24.7136, lng: 46.6753 },
    bounds: { north: 27.5, south: 20.0, west: 42.0, east: 49.0 },
  },
  {
    id: 'makkah-jeddah',
    name: 'مكة وجدة والطائف',
    center: { lat: 21.4858, lng: 39.1925 },
    bounds: { north: 23.6, south: 19.0, west: 38.2, east: 42.5 },
  },
  {
    id: 'eastern',
    name: 'المنطقة الشرقية (الدمام والخبر والأحساء)',
    center: { lat: 26.4207, lng: 50.0888 },
    bounds: { north: 29.2, south: 22.0, west: 47.0, east: 55.67 },
  },
  {
    id: 'madinah',
    name: 'المدينة المنورة وينبع',
    center: { lat: 24.5247, lng: 39.5692 },
    bounds: { north: 27.0, south: 22.5, west: 36.8, east: 41.8 },
  },
  {
    id: 'south-aseer',
    name: 'عسير وجازان والباحة',
    center: { lat: 18.2164, lng: 42.5053 },
    bounds: { north: 20.6, south: 16.38, west: 40.5, east: 44.5 },
  },
  {
    id: 'all-ksa',
    name: 'المملكة العربية السعودية بالكامل',
    center: { lat: 23.8859, lng: 45.0792 },
    bounds: { north: 32.16, south: 16.38, west: 34.49, east: 55.67 },
  },
];

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useOfflineMaps(stations: GasStation[]) {
  const [savedRoutes, setSavedRoutes] = useState<SavedOfflineRoute[]>(() =>
    parseJson<SavedOfflineRoute[]>(localStorage.getItem(ROUTES_KEY), [])
  );
  const [downloadedRegions, setDownloadedRegions] = useState<
    OfflineRegionPack[]
  >(() => parseJson<OfflineRegionPack[]>(localStorage.getItem(REGIONS_KEY), []));
  const [cachedStations, setCachedStations] = useState<GasStation[]>(() =>
    parseJson<GasStation[]>(localStorage.getItem(STATIONS_CACHE_KEY), [])
  );

  useEffect(() => {
    try {
      localStorage.setItem(ROUTES_KEY, JSON.stringify(savedRoutes));
    } catch {
      // ignore storage quota errors
    }
  }, [savedRoutes]);

  useEffect(() => {
    try {
      localStorage.setItem(REGIONS_KEY, JSON.stringify(downloadedRegions));
    } catch {
      // ignore storage quota errors
    }
  }, [downloadedRegions]);

  // Keep offline cache synced whenever live stations update online
  useEffect(() => {
    if (stations.length === 0) return;
    setCachedStations(stations);
    try {
      localStorage.setItem(STATIONS_CACHE_KEY, JSON.stringify(stations));
    } catch {
      // ignore storage quota errors
    }
  }, [stations]);

  const saveComputedRoute = useCallback(
    (params: {
      station: GasStation;
      origin: LatLng;
      route: ActiveRouteData;
    }) => {
      const { station, origin, route } = params;
      if (!route.path || route.path.length < 2) return;

      // Downsample very dense polylines slightly so offline storage stays compact
      const stride = route.path.length > 250 ? Math.ceil(route.path.length / 250) : 1;
      const compactPath = route.path.filter(
        (_, idx) => idx === 0 || idx === route.path.length - 1 || idx % stride === 0
      );

      const entry: SavedOfflineRoute = {
        id: `route_${station.id}`,
        stationId: station.id,
        stationName: station.name,
        origin,
        destination: { lat: station.lat, lng: station.lng },
        path: compactPath,
        totalDistanceMeters: route.totalDistanceMeters,
        totalDurationMillis: route.totalDurationMillis,
        steps: route.steps.slice(0, 60),
        savedAt: Date.now(),
      };

      setSavedRoutes((prev) => {
        const filtered = prev.filter((r) => r.stationId !== station.id);
        return [entry, ...filtered].slice(0, 30);
      });
    },
    []
  );

  const deleteSavedRoute = useCallback((id: string) => {
    setSavedRoutes((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const downloadRegionPack = useCallback(
    (template: RegionTemplate) => {
      const inRegionStations = stations.filter(
        (s) =>
          s.lat >= template.bounds.south &&
          s.lat <= template.bounds.north &&
          s.lng >= template.bounds.west &&
          s.lng <= template.bounds.east
      );
      const inRegionRoutes = savedRoutes.filter(
        (r) =>
          r.destination.lat >= template.bounds.south &&
          r.destination.lat <= template.bounds.north &&
          r.destination.lng >= template.bounds.west &&
          r.destination.lng <= template.bounds.east
      );

      // Persist snapshot of stations for offline mode
      try {
        localStorage.setItem(STATIONS_CACHE_KEY, JSON.stringify(stations));
        setCachedStations(stations);
      } catch {
        // ignore quota errors
      }

      const pack: OfflineRegionPack = {
        id: template.id,
        name: template.name,
        bounds: template.bounds,
        center: template.center,
        stationsCount: inRegionStations.length,
        routesCount: inRegionRoutes.length,
        downloadedAt: Date.now(),
      };

      setDownloadedRegions((prev) => [
        pack,
        ...prev.filter((p) => p.id !== template.id),
      ]);
      return pack;
    },
    [stations, savedRoutes]
  );

  const removeRegionPack = useCallback((id: string) => {
    setDownloadedRegions((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const findSavedRouteForStation = useCallback(
    (stationId: string): SavedOfflineRoute | null => {
      return savedRoutes.find((r) => r.stationId === stationId) ?? null;
    },
    [savedRoutes]
  );

  return {
    savedRoutes,
    downloadedRegions,
    cachedStations,
    saveComputedRoute,
    deleteSavedRoute,
    downloadRegionPack,
    removeRegionPack,
    findSavedRouteForStation,
  };
}
