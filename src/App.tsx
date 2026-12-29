import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Camera,
  Crosshair,
  Edit3,
  EyeOff,
  Fuel,
  History,
  ImagePlus,
  Link2,
  List,
  MapPin,
  Megaphone,
  Navigation,
  Plus,
  Radar,
  Radio,
  ShieldCheck,
  Trash2,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ActiveRouteData,
  FuelType,
  GasStation,
  GpsPosition,
  LatLng,
  MovementTrip,
  OfflineRegionPack,
  SavedOfflineRoute,
  SponsoredAd,
} from './types/station';
import { useStationsStorage } from './hooks/useStationsStorage';
import { useStationAds } from './hooks/useStationAds';
import { useSponsoredAd } from './hooks/useSponsoredAd';
import { useEmergencySos } from './hooks/useEmergencySos';
import { useOfflineMaps } from './hooks/useOfflineMaps';
import { useMovementHistory } from './hooks/useMovementHistory';
import { useLiveLocationShare } from './hooks/useLiveLocationShare';
import { useArabicVoiceGuide } from './hooks/useArabicVoiceGuide';
import { useSafeArrival } from './hooks/useSafeArrival';
import { useSpeedRadars } from './hooks/useSpeedRadars';
import {
  MapVisualMode,
  SAUDI_BOUNDS,
  StationMapContent,
} from './components/StationMapContent';
import { StationsPanel } from './components/StationsPanel';
import { AddStationModal } from './components/AddStationModal';
import { NavigationOverlay } from './components/NavigationOverlay';
import { ArNavigationOverlay } from './components/ArNavigationOverlay';
import { MapSearchBar, SearchedMapLocation } from './components/MapSearchBar';
import { MapLayerOption, MapLayersButton } from './components/MapLayersButton';
import { BottomDownloadQr } from './components/BottomDownloadQr';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LinksModal } from './components/LinksModal';
import { SosEmergencyModal } from './components/SosEmergencyModal';
import { OfflineMapsModal } from './components/OfflineMapsModal';
import { OfflineMapFallback } from './components/OfflineMapFallback';
import { MovementHistoryModal } from './components/MovementHistoryModal';
import { LiveShareModal } from './components/LiveShareModal';
import { LiveShareViewer } from './components/LiveShareViewer';
import { SafeArrivalModal } from './components/SafeArrivalModal';
import { AdsModal } from './components/AdsModal';
import { SponsoredAdOverlay } from './components/SponsoredAdOverlay';
import { StationDetailsModal } from './components/StationDetailsModal';
import { PrivacyDisclosureModal } from './components/PrivacyDisclosureModal';
import { RadarModal } from './components/RadarModal';
import { signInAdminWithGoogle, signOutAccount } from './firebase';
import {
  closestPointOnPath,
  computeBearing,
  formatDistanceAr,
  haversineDistanceMeters,
} from './utils/geo';
import { compressImageFile } from './utils/image';
import {
  getCurrentRealGpsPosition,
  nativePreferencesGet,
  nativePreferencesSet,
  speakArabicNativeOrWeb,
  startUnifiedGpsWatcher,
} from './utils/platform';
import { formatMisterName } from './utils/directionsAr';

const PRIVACY_ACCEPTED_KEY = 'ji_oil_privacy_accepted_v1';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
// Center of Saudi Arabia
const DEFAULT_CENTER: LatLng = { lat: 23.8859, lng: 45.0792 };

const MAIN_MAP_LAYER_OPTIONS: readonly MapLayerOption<MapVisualMode>[] = [
  {
    id: 'clean-roads',
    label: 'طرق حديثة',
    description: 'أحدث شبكة طرق وأسماء عربية بدون ازدحام',
  },
  {
    id: 'hybrid',
    label: 'هجين (قمر + طرق)',
    description: 'صور قمر صناعي مع أحدث الطرق والأسماء',
  },
  {
    id: 'satellite',
    label: 'قمر صناعي',
    description: 'صور جوية حديثة مباشرة من الأقمار الصناعية',
  },
  {
    id: 'terrain',
    label: 'تضاريس',
    description: 'المرتفعات والوديان مع شبكة الطرق',
  },
  {
    id: 'clean-empty',
    label: 'خريطة فاضية',
    description: 'خلفية مبسطة لإبراز محطاتك فقط',
  },
];

function isInsideSaudiArabia(pt: LatLng): boolean {
  return (
    pt.lat >= SAUDI_BOUNDS.south &&
    pt.lat <= SAUDI_BOUNDS.north &&
    pt.lng >= SAUDI_BOUNDS.west &&
    pt.lng <= SAUDI_BOUNDS.east
  );
}

function readIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('mode') === 'admin';
}

function readLiveShareId(): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URLSearchParams(window.location.search).get('live');
  return val && val.trim().length > 0 ? val.trim() : null;
}

export default function App() {
  const {
    stations,
    authReady,
    authChecking,
    user,
    isAdmin,
    storageWarning,
    legacyLocalCount,
    syncLegacyLocalToCloud,
    addStation,
    updateStation,
    deleteStation,
    markVisited,
    importStations,
  } = useStationsStorage();

  const {
    ads: stationAds,
    adsByStationId,
    adsError,
    addAd,
    updateAd,
    deleteAd,
    deleteAdsForStation,
  } = useStationAds({ authReady, isAdmin });

  const {
    sponsoredAd,
    sponsoredAdError,
    saveSponsoredAd,
    deleteSponsoredAd,
  } = useSponsoredAd({ authReady, isAdmin });

  const [isAdminMode, setIsAdminMode] = useState<boolean>(() =>
    readIsAdminRoute()
  );
  const [liveViewerId, setLiveViewerId] = useState<string | null>(() =>
    readLiveShareId()
  );
  const [isLinksModalOpen, setIsLinksModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const canManage = isAdminMode && isAdmin;

  // Sync browser back/forward navigation between ?mode=admin, ?live=..., and /
  useEffect(() => {
    const onPopState = () => {
      setIsAdminMode(readIsAdminRoute());
      setLiveViewerId(readLiveShareId());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const switchMode = useCallback((mode: 'admin' | 'user') => {
    const url = new URL(window.location.href);
    if (mode === 'admin') {
      url.searchParams.set('mode', 'admin');
    } else {
      url.searchParams.delete('mode');
    }
    window.history.pushState({}, '', url.toString());
    setIsAdminMode(mode === 'admin');
    setIsPickMode(false);
    setIsPanelVisible(true);
  }, []);

  // Google Maps Quota Banner state (Case A Demo Key)
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Map UI & selection state
  const [visualMode, setVisualMode] = useState<MapVisualMode>('clean-roads');
  const [showTraffic, setShowTraffic] = useState(false);
  const [isPanelVisible, setIsPanelVisible] = useState(true);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [searchedLocation, setSearchedLocation] =
    useState<SearchedMapLocation | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    viewport?: google.maps.LatLngBounds;
    token: number;
  } | null>(null);

  // Add / Edit modal & map-pick mode
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<GasStation | null>(null);
  const [pickedCoords, setPickedCoords] = useState<LatLng | null>(null);
  const [modalInitialName, setModalInitialName] = useState<string | undefined>(
    undefined
  );
  const [modalInitialAddress, setModalInitialAddress] = useState<
    string | undefined
  >(undefined);
  const [isPickMode, setIsPickMode] = useState(false);

  // Real GPS & Navigation state
  const [realGpsPos, setRealGpsPos] = useState<GpsPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [activeDestId, setActiveDestId] = useState<string | null>(null);
  const [routeOrigin, setRouteOrigin] = useState<LatLng | null>(null);
  const [routeRefreshToken, setRouteRefreshToken] = useState(0);
  const [routeData, setRouteData] = useState<ActiveRouteData | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [followCamera, setFollowCamera] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSosModalOpen, setIsSosModalOpen] = useState(false);
  const [isOfflineModalOpen, setIsOfflineModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isLiveShareModalOpen, setIsLiveShareModalOpen] = useState(false);
  const [isAdsModalOpen, setIsAdsModalOpen] = useState(false);
  const [adsInitialStationId, setAdsInitialStationId] = useState<string | null>(
    null
  );
  const [adsOpenComposer, setAdsOpenComposer] = useState(false);
  const [isStationDetailsOpen, setIsStationDetailsOpen] = useState(false);
  const [detailsOpenAdComposer, setDetailsOpenAdComposer] = useState(false);
  const [sponsoredAdDismissed, setSponsoredAdDismissed] = useState(false);
  const [previewSponsoredAd, setPreviewSponsoredAd] =
    useState<SponsoredAd | null>(null);
  const [isArMode, setIsArMode] = useState(false);
  const [isSafeArrivalModalOpen, setIsSafeArrivalModalOpen] = useState(false);
  const [isSafeArrivalPickMode, setIsSafeArrivalPickMode] = useState(false);
  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const [isRadarPickMode, setIsRadarPickMode] = useState(false);
  const [radarPickedCoords, setRadarPickedCoords] = useState<LatLng | null>(null);
  const [safeArrivalPickedDest, setSafeArrivalPickedDest] = useState<{
    name: string;
    lat: number;
    lng: number;
  } | null>(null);
  const [forceOfflineMapView, setForceOfflineMapView] = useState(false);
  const [previewRegionPack, setPreviewRegionPack] =
    useState<OfflineRegionPack | null>(null);
  const [tripPreviewPath, setTripPreviewPath] = useState<LatLng[] | null>(null);
  const [tripPreviewTitle, setTripPreviewTitle] = useState<string | null>(null);
  const [privacyAccepted, setPrivacyAccepted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_ACCEPTED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_ACCEPTED_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (privacyAccepted) return;
    let active = true;
    void nativePreferencesGet(PRIVACY_ACCEPTED_KEY).then((val) => {
      if (active && val === 'true') {
        try {
          localStorage.setItem(PRIVACY_ACCEPTED_KEY, 'true');
        } catch {
          // ignore
        }
        setPrivacyAccepted(true);
        setIsPrivacyModalOpen(false);
      }
    });
    return () => {
      active = false;
    };
  }, [privacyAccepted]);

  // handleAcceptPrivacy is defined below once safeArrival is initialized

  const { contacts, addContact, removeContact } = useEmergencySos();
  const {
    savedRoutes,
    downloadedRegions,
    cachedStations,
    saveComputedRoute,
    deleteSavedRoute,
    downloadRegionPack,
    removeRegionPack,
    findSavedRouteForStation,
  } = useOfflineMaps(stations);
  const {
    trips,
    activeTrip,
    startTrip,
    recordTripPoint,
    finishTrip,
    deleteTrip,
    clearHistory,
  } = useMovementHistory();
  const liveShare = useLiveLocationShare(isOnline);
  const safeArrival = useSafeArrival();
  const { updateSavedUserName } = safeArrival;

  const handleAcceptPrivacy = useCallback(
    (userName: string) => {
      updateSavedUserName(userName);
      try {
        localStorage.setItem(PRIVACY_ACCEPTED_KEY, 'true');
      } catch {
        // ignore
      }
      void nativePreferencesSet(PRIVACY_ACCEPTED_KEY, 'true');
      setPrivacyAccepted(true);
      setIsPrivacyModalOpen(false);
    },
    [updateSavedUserName]
  );

  const prevSafeStatusRef = useRef<string | null>(null);
  useEffect(() => {
    const currentStatus = safeArrival.config?.status ?? null;
    if (currentStatus === 'arrived' && prevSafeStatusRef.current !== 'arrived') {
      setIsSafeArrivalModalOpen(true);
    }
    prevSafeStatusRef.current = currentStatus;
  }, [safeArrival.config?.status]);

  const effectiveStations = useMemo(
    () => (stations.length > 0 ? stations : !isOnline ? cachedStations : stations),
    [stations, cachedStations, isOnline]
  );

  // Sync online/offline connectivity status
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Simulation state (for testing GPS movement along the route)
  const [isSimulating, setIsSimulating] = useState(false);
  const [simIndex, setSimIndex] = useState(0);
  const [simPos, setSimPos] = useState<GpsPosition | null>(null);

  const prevRealPosRef = useRef<LatLng | null>(null);
  const lastRerouteTimeRef = useRef<number>(0);
  const placeCardPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Listen to Tier 1/2 quota exceeded events
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Acquire initial GPS fix on startup (center only if inside Saudi Arabia)
  useEffect(() => {
    let active = true;
    void getCurrentRealGpsPosition(8000)
      .then((next) => {
        if (!active) return;
        if (isInsideSaudiArabia(next)) {
          prevRealPosRef.current = { lat: next.lat, lng: next.lng };
          setRealGpsPos(next);
          setFocusTarget({
            lat: next.lat,
            lng: next.lng,
            zoom: 12,
            token: Date.now(),
          });
        }
      })
      .catch(() => {
        // Silent fallback to Saudi Arabia center
      });
    return () => {
      active = false;
    };
  }, []);

  // Live watchPosition when navigating or manually recording a trip (unless simulating)
  const isTrackingGps = isNavigating || activeTrip !== null;
  useEffect(() => {
    if (!isTrackingGps || isSimulating) return;

    const handle = startUnifiedGpsWatcher({
      distanceFilterMeters: 4,
      maximumAgeMs: 1000,
      onPosition: (pos) => {
        const coords = { lat: pos.lat, lng: pos.lng };
        if (!isInsideSaudiArabia(coords)) return;

        let heading = pos.heading;
        if (heading === null && prevRealPosRef.current) {
          const moved = haversineDistanceMeters(prevRealPosRef.current, coords);
          if (moved > 3) {
            heading = computeBearing(prevRealPosRef.current, coords);
          }
        }
        prevRealPosRef.current = coords;

        setRealGpsPos({
          ...pos,
          heading,
        });
        setGpsError(null);
      },
      onError: (friendlyMessage) => {
        if (friendlyMessage.includes('رفض')) {
          setGpsError('تم رفض إذن الموقع. يرجى تفعيل صلاحية الموقع للمتابعة.');
        }
      },
    });

    return () => {
      void handle.stop();
    };
  }, [isTrackingGps, isSimulating]);

  // Simulation loop along routeData.path
  useEffect(() => {
    if (!isNavigating || !isSimulating || !routeData || routeData.path.length < 2) {
      return;
    }

    const path = routeData.path;
    const stepStride = Math.max(1, Math.floor(path.length / 80));

    const timer = window.setInterval(() => {
      setSimIndex((prev) => {
        const nextIdx = Math.min(path.length - 1, prev + stepStride);
        const curPt = path[nextIdx];
        const prevPt = path[Math.max(0, nextIdx - 1)];
        const heading = nextIdx > 0 ? computeBearing(prevPt, curPt) : 0;

        setSimPos({
          lat: curPt.lat,
          lng: curPt.lng,
          heading,
          speedKmh: 48,
          accuracy: 5,
          timestamp: Date.now(),
        });

        if (nextIdx >= path.length - 1) {
          setIsSimulating(false);
        }
        return nextIdx;
      });
    }, 450);

    return () => window.clearInterval(timer);
  }, [isNavigating, isSimulating, routeData]);

  const activeUserPos = isSimulating && simPos ? simPos : realGpsPos;
  const activeDestination =
    effectiveStations.find((s) => s.id === activeDestId) ?? null;

  // Record GPS movement points into active trip history
  useEffect(() => {
    if (!activeTrip || !activeUserPos) return;
    recordTripPoint({ lat: activeUserPos.lat, lng: activeUserPos.lng });
  }, [activeTrip, activeUserPos, recordTripPoint]);

  // Off-route detection for real GPS (throttled every 15s)
  useEffect(() => {
    if (
      !isNavigating ||
      isSimulating ||
      !realGpsPos ||
      !routeData ||
      routeData.path.length < 2
    ) {
      return;
    }
    const { distanceToPathMeters } = closestPointOnPath(
      { lat: realGpsPos.lat, lng: realGpsPos.lng },
      routeData.path
    );
    const now = Date.now();
    if (distanceToPathMeters > 65 && now - lastRerouteTimeRef.current > 15000) {
      lastRerouteTimeRef.current = now;
      setRouteOrigin({ lat: realGpsPos.lat, lng: realGpsPos.lng });
      setRouteRefreshToken((t) => t + 1);
    }
  }, [isNavigating, isSimulating, realGpsPos, routeData]);

  // Compute live navigation telemetry
  const navTelemetry = useMemo(() => {
    if (!isNavigating || !activeDestination) {
      return {
        remainingMeters: 0,
        remainingDurationMillis: 0,
        progressPercent: 0,
        activeStepIndex: 0,
        hasArrived: false,
      };
    }

    const pos = activeUserPos ?? routeOrigin;
    if (!pos) {
      return {
        remainingMeters: routeData?.totalDistanceMeters ?? 0,
        remainingDurationMillis: routeData?.totalDurationMillis ?? 0,
        progressPercent: 0,
        activeStepIndex: 0,
        hasArrived: false,
      };
    }

    const directToDest = haversineDistanceMeters(pos, {
      lat: activeDestination.lat,
      lng: activeDestination.lng,
    });

    if (!routeData || routeData.path.length === 0) {
      return {
        remainingMeters: directToDest,
        remainingDurationMillis: (directToDest / 11) * 1000,
        progressPercent: 0,
        activeStepIndex: 0,
        hasArrived: directToDest <= 35,
      };
    }

    const { remainingMeters } = closestPointOnPath(pos, routeData.path);
    const totalMeters = Math.max(1, routeData.totalDistanceMeters);
    const ratio = Math.min(1, Math.max(0, remainingMeters / totalMeters));
    const remainingDurationMillis = routeData.totalDurationMillis * ratio;
    const progressPercent = (1 - ratio) * 100;

    let activeStepIndex = 0;
    if (routeData.steps.length > 0) {
      let bestIdx = 0;
      let minDist = Infinity;
      for (let i = 0; i < routeData.steps.length; i++) {
        const d = haversineDistanceMeters(pos, routeData.steps[i].startLocation);
        if (d < minDist) {
          minDist = d;
          bestIdx = i;
        }
      }
      activeStepIndex = bestIdx;
    }

    const hasArrived = directToDest <= 35 || remainingMeters <= 30;

    return {
      remainingMeters,
      remainingDurationMillis,
      progressPercent,
      activeStepIndex,
      hasArrived,
    };
  }, [isNavigating, activeDestination, activeUserPos, routeOrigin, routeData]);

  const currentNavStep =
    routeData && routeData.steps.length > 0
      ? routeData.steps[
          Math.min(navTelemetry.activeStepIndex, routeData.steps.length - 1)
        ]
      : null;

  const voiceGuide = useArabicVoiceGuide({
    enabled: voiceEnabled,
    isNavigating: isNavigating && activeDestination !== null,
    stationName: activeDestination?.name ?? '',
    stationId: activeDestination?.id ?? null,
    currentStep: currentNavStep,
    activeStepIndex: navTelemetry.activeStepIndex,
    currentPosition: activeUserPos,
    hasArrived: navTelemetry.hasArrived,
    userName: safeArrival.savedUserName,
  });

  const speedRadars = useSpeedRadars({
    authReady,
    isAdmin: canManage,
    currentPosition: activeUserPos,
    voiceEnabled,
    voiceVolume: voiceGuide.volume,
    userName: safeArrival.savedUserName,
    isNavigating: isNavigating && activeDestination !== null,
  });

  // Mark station visited and save completed trip when arrived
  useEffect(() => {
    if (isNavigating && navTelemetry.hasArrived && activeDestId) {
      markVisited(activeDestId);
      finishTrip(
        activeUserPos ? { lat: activeUserPos.lat, lng: activeUserPos.lng } : null
      );
    }
  }, [
    isNavigating,
    navTelemetry.hasArrived,
    activeDestId,
    markVisited,
    finishTrip,
    activeUserPos,
  ]);

  const handleLocateMe = useCallback(() => {
    if (realGpsPos) {
      setFocusTarget({
        lat: realGpsPos.lat,
        lng: realGpsPos.lng,
        zoom: 14,
        token: Date.now(),
      });
      return;
    }
    void getCurrentRealGpsPosition(10000)
      .then((next) => {
        if (!isInsideSaudiArabia(next)) {
          setGpsError('موقعك الحالي خارج حدود السعودية — الخريطة مخصصة للسعودية فقط.');
          return;
        }
        prevRealPosRef.current = { lat: next.lat, lng: next.lng };
        setRealGpsPos(next);
        setGpsError(null);
        setFocusTarget({
          lat: next.lat,
          lng: next.lng,
          zoom: 14,
          token: Date.now(),
        });
      })
      .catch((err) => {
        setGpsError(
          err instanceof Error
            ? err.message
            : 'تعذر تحديد موقعك. تأكد من السماح بإذن الموقع.'
        );
      });
  }, [realGpsPos]);

  const handleSelectStation = useCallback((station: GasStation) => {
    setSelectedStationId(station.id);
    setDetailsOpenAdComposer(false);
    setIsStationDetailsOpen(true);
    setFocusTarget({
      lat: station.lat,
      lng: station.lng,
      zoom: 15,
      token: Date.now(),
    });
  }, []);

  const handleStartNavigation = useCallback(
    (station: GasStation) => {
      setIsPickMode(false);
      setIsSafeArrivalPickMode(false);
      setIsArMode(false);
      setTripPreviewPath(null);
      setTripPreviewTitle(null);
      setSelectedStationId(station.id);
      setActiveDestId(station.id);
      setIsSimulating(false);
      setSimPos(null);
      setSimIndex(0);
      setFollowCamera(true);
      setRouteError(null);

      // Default nearby origin inside Saudi Arabia if GPS isn't active yet
      const fallbackLat = Math.min(
        SAUDI_BOUNDS.north - 0.05,
        Math.max(SAUDI_BOUNDS.south + 0.05, station.lat - 0.025)
      );
      const fallbackLng = Math.min(
        SAUDI_BOUNDS.east - 0.05,
        Math.max(SAUDI_BOUNDS.west + 0.05, station.lng - 0.025)
      );

      const startFrom = realGpsPos
        ? { lat: realGpsPos.lat, lng: realGpsPos.lng }
        : { lat: fallbackLat, lng: fallbackLng };

      // Load saved offline route immediately if offline (or as instant fallback)
      const savedOffline = findSavedRouteForStation(station.id);
      if (!isOnline && savedOffline) {
        setRouteData({
          path: savedOffline.path,
          totalDistanceMeters: savedOffline.totalDistanceMeters,
          totalDurationMillis: savedOffline.totalDurationMillis,
          steps: savedOffline.steps,
        });
      } else {
        setRouteData(null);
      }

      if (!realGpsPos && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            if (!isInsideSaudiArabia(coords)) return;
            setRealGpsPos({
              lat: coords.lat,
              lng: coords.lng,
              heading: pos.coords.heading ?? null,
              speedKmh: null,
              accuracy: pos.coords.accuracy ?? null,
              timestamp: pos.timestamp,
            });
            setRouteOrigin(coords);
            setRouteRefreshToken((t) => t + 1);
          },
          () => {
            setGpsError(
              'لم يتوفر تحديد موقع مباشر — تم تجهيز مسار تجريبي. يمكنك تشغيل "محاكاة السير" أو تفعيل الموقع.'
            );
          },
          { enableHighAccuracy: true, timeout: 6000 }
        );
      }

      startTrip({
        title: station.name,
        stationId: station.id,
        startLocation: startFrom,
      });

      setRouteOrigin(startFrom);
      setRouteRefreshToken((t) => t + 1);
      setIsNavigating(true);
    },
    [realGpsPos, findSavedRouteForStation, isOnline, startTrip]
  );

  const handleStopNavigation = useCallback(() => {
    finishTrip(
      activeUserPos ? { lat: activeUserPos.lat, lng: activeUserPos.lng } : null
    );
    setIsNavigating(false);
    setIsArMode(false);
    setActiveDestId(null);
    setRouteOrigin(null);
    setRouteData(null);
    setRouteError(null);
    setIsSimulating(false);
    setSimPos(null);
    setSimIndex(0);
  }, [finishTrip, activeUserPos]);

  const handleRouteComputed = useCallback(
    (data: ActiveRouteData | null) => {
      setRouteData(data);
      if (data && activeDestination && routeOrigin) {
        saveComputedRoute({
          station: activeDestination,
          origin: routeOrigin,
          route: data,
        });
      }
    },
    [activeDestination, routeOrigin, saveComputedRoute]
  );

  const handleOpenSavedRoute = useCallback(
    (savedRoute: SavedOfflineRoute) => {
      const targetStation: GasStation = effectiveStations.find(
        (s) => s.id === savedRoute.stationId
      ) ?? {
        id: savedRoute.stationId,
        name: savedRoute.stationName,
        lat: savedRoute.destination.lat,
        lng: savedRoute.destination.lng,
        fuelTypes: ['91', '95'],
        createdAt: savedRoute.savedAt,
      };

      setSelectedStationId(targetStation.id);
      setActiveDestId(targetStation.id);
      setRouteOrigin(savedRoute.origin);
      setRouteData({
        path: savedRoute.path,
        totalDistanceMeters: savedRoute.totalDistanceMeters,
        totalDurationMillis: savedRoute.totalDurationMillis,
        steps: savedRoute.steps,
      });
      setRouteError(null);
      setIsSimulating(false);
      setSimPos(null);
      setSimIndex(0);
      setFollowCamera(true);
      if (!isOnline) {
        setForceOfflineMapView(true);
      }
      startTrip({
        title: targetStation.name,
        stationId: targetStation.id,
        startLocation: realGpsPos
          ? { lat: realGpsPos.lat, lng: realGpsPos.lng }
          : savedRoute.origin,
      });
      setIsNavigating(true);
    },
    [effectiveStations, isOnline, startTrip, realGpsPos]
  );

  const handleViewTripOnMap = useCallback((trip: MovementTrip) => {
    setTripPreviewPath(trip.path);
    setTripPreviewTitle(trip.title);
    setFocusTarget({
      lat: trip.endLocation.lat,
      lng: trip.endLocation.lng,
      zoom: 12,
      token: Date.now(),
    });
  }, []);

  const handleToggleSimulation = useCallback(() => {
    if (!routeData || routeData.path.length < 2) return;
    if (isSimulating) {
      setIsSimulating(false);
    } else {
      setSimIndex(0);
      setSimPos({
        lat: routeData.path[0].lat,
        lng: routeData.path[0].lng,
        heading: computeBearing(routeData.path[0], routeData.path[1]),
        speedKmh: 48,
        accuracy: 5,
        timestamp: Date.now(),
      });
      setFollowCamera(true);
      setIsSimulating(true);
    }
  }, [isSimulating, routeData]);

  const handleSaveStation = useCallback(
    async (data: {
      name: string;
      lat: number;
      lng: number;
      address?: string;
      fuelTypes: FuelType[];
      notes?: string;
      imageUrl?: string;
    }) => {
      if (!canManage) return;
      if (editingStation) {
        await updateStation(editingStation.id, data);
        setSelectedStationId(editingStation.id);
      } else {
        const created = await addStation(data);
        if (created) {
          setSelectedStationId(created.id);
          setFocusTarget({
            lat: created.lat,
            lng: created.lng,
            zoom: 14,
            token: Date.now(),
          });
        }
      }
      setIsModalOpen(false);
      setEditingStation(null);
      setPickedCoords(null);
      setModalInitialName(undefined);
      setModalInitialAddress(undefined);
      setSearchedLocation(null);
    },
    [canManage, editingStation, updateStation, addStation]
  );

  const handleUploadStationPhoto = useCallback(
    async (stationId: string, file: File) => {
      if (!canManage) return;
      try {
        const compressed = await compressImageFile(file);
        await updateStation(stationId, { imageUrl: compressed });
      } catch (err) {
        setGpsError(
          err instanceof Error ? err.message : 'تعذر إضافة الصورة المختارة.'
        );
      }
    },
    [canManage, updateStation]
  );

  const handleRemoveStationPhoto = useCallback(
    (stationId: string) => {
      if (!canManage) return;
      void updateStation(stationId, { imageUrl: undefined }).catch(() => {
        setGpsError('تعذر حذف صورة المحطة. يرجى المحاولة مرة أخرى.');
      });
    },
    [canManage, updateStation]
  );

  const handleDeleteStation = useCallback(
    (id: string) => {
      if (!canManage) return;
      if (activeDestId === id) {
        handleStopNavigation();
      }
      if (selectedStationId === id) {
        setSelectedStationId(null);
        setIsStationDetailsOpen(false);
      }
      void deleteAdsForStation(id).catch(() => {
        setGpsError('تعذر حذف بعض إعلانات المحطة المرتبطة.');
      });
      void deleteStation(id).catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        setGpsError(
          msg && !msg.trim().startsWith('{')
            ? `تعذر حذف المحطة: ${msg}`
            : 'تعذر حذف المحطة من قاعدة البيانات.'
        );
      });
    },
    [
      canManage,
      activeDestId,
      selectedStationId,
      deleteAdsForStation,
      deleteStation,
      handleStopNavigation,
    ]
  );

  const handleOpenAllAds = useCallback(() => {
    setAdsInitialStationId(null);
    setAdsOpenComposer(false);
    setIsAdsModalOpen(true);
  }, []);

  const handleOpenStationAds = useCallback((stationId: string) => {
    setSelectedStationId(stationId);
    setDetailsOpenAdComposer(false);
    setIsStationDetailsOpen(true);
  }, []);

  const handleAddStationAd = useCallback((stationId: string) => {
    setSelectedStationId(stationId);
    setDetailsOpenAdComposer(true);
    setIsStationDetailsOpen(true);
  }, []);

  const handleMapPick = useCallback(
    (coords: LatLng) => {
      if (isSafeArrivalPickMode) {
        setIsSafeArrivalPickMode(false);
        setSafeArrivalPickedDest({
          name: `وجهة محددة (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
          lat: coords.lat,
          lng: coords.lng,
        });
        setIsSafeArrivalModalOpen(true);
        return;
      }
      if (isRadarPickMode) {
        setIsRadarPickMode(false);
        setRadarPickedCoords(coords);
        setIsRadarModalOpen(true);
        return;
      }
      if (!canManage) return;
      setIsPickMode(false);
      setEditingStation(null);
      setModalInitialName(undefined);
      setModalInitialAddress(undefined);
      setPickedCoords(coords);
      setIsModalOpen(true);
    },
    [isSafeArrivalPickMode, isRadarPickMode, canManage]
  );

  const handleAdminLogin = useCallback(async () => {
    setAuthError(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      const msg =
        code === 'auth/popup-closed-by-user'
          ? 'تم إغلاق نافذة تسجيل الدخول قبل الإكمال.'
          : code === 'auth/network-request-failed'
            ? 'تعذر الاتصال بالإنترنت أثناء تسجيل الدخول.'
            : 'تعذر تسجيل الدخول بحساب جوجل. يرجى المحاولة مرة أخرى.';
      setAuthError(msg);
      setGpsError(msg);
    }
  }, []);

  const handleSelectSearchedPlace = useCallback((place: SearchedMapLocation) => {
    setSelectedStationId(null);
    setSearchedLocation(place);
    setFocusTarget({
      lat: place.lat,
      lng: place.lng,
      zoom: 15,
      viewport: place.viewport,
      token: Date.now(),
    });
  }, []);

  const selectedStation =
    effectiveStations.find((s) => s.id === selectedStationId) ?? null;

  const showOfflineMapCanvas = !isOnline || forceOfflineMapView;

  const handleOpenMainFromLiveViewer = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('live');
    window.history.pushState({}, '', url.toString());
    setLiveViewerId(null);
  }, []);

  if (liveViewerId) {
    return (
      <APIProvider
        apiKey={MAPS_API_KEY}
        version="weekly"
        language="ar"
        region="SA"
        libraries={['places', 'routes']}
      >
        <LiveShareViewer
          shareId={liveViewerId}
          isOnline={isOnline}
          onOpenMainApp={handleOpenMainFromLiveViewer}
        />
      </APIProvider>
    );
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      version="weekly"
      language="ar"
      region="SA"
      libraries={['places', 'routes']}
    >
      <div className="h-dvh w-screen flex flex-col overflow-hidden bg-slate-50">
        {/* Mandatory Google Maps Demo Key Quota Banner (Arabic) */}
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
            <span>
              تم الوصول إلى حد استخدام خرائط جوجل. إذا كنت مالك التطبيق، يُرجى زيارة{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                موقع مطوري الخرائط
              </a>{' '}
              لتحديث إعدادات حسابك.
            </span>
          </div>
        )}

        {/* Compact Top Bar */}
        <header className="min-h-14 py-1.5 px-3 sm:px-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 z-30">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0 w-full sm:w-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Fuel className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold text-slate-900 whitespace-nowrap truncate leading-tight">
                  محطات جي اويل
                </h1>
                <p className="hidden md:block text-[11px] text-slate-500 truncate leading-tight">
                  تم إنشاء التطبيق بواسطة المهندس يوسف هاني سمير عزالدين
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Radar Speed Alert Button */}
              <button
                type="button"
                onClick={() => setIsRadarModalOpen(true)}
                title="كاشف الرادار وتنبيه السرعة"
                className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-extrabold rounded-xl flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 ${
                  speedRadars.activeRadarAlert
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-red-50 hover:bg-red-100 border border-red-200 text-red-700'
                }`}
              >
                <Radar className="w-4 h-4 shrink-0" />
                <span>الرادار</span>
                {speedRadars.radars.length > 0 && (
                  <span
                    className={`min-w-[18px] h-5 px-1 rounded-md text-[11px] font-bold font-mono-num flex items-center justify-center ${
                      speedRadars.activeRadarAlert
                        ? 'bg-white/25 text-white'
                        : 'bg-red-600/15 text-red-800'
                    }`}
                  >
                    {speedRadars.radars.length}
                  </span>
                )}
              </button>

              {/* Global Ads Button — always anchored on row 1 */}
              <button
                type="button"
                onClick={handleOpenAllAds}
                title="عرض إعلانات وعروض جميع المحطات"
                className="min-h-[40px] px-3 py-1.5 text-xs sm:text-sm font-extrabold rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0"
              >
                <Megaphone className="w-4 h-4 shrink-0" />
                <span>اعلانات</span>
                {stationAds.length > 0 && (
                  <span className="min-w-[20px] h-5 px-1 rounded-md bg-black/15 text-slate-950 text-[11px] font-bold font-mono-num flex items-center justify-center">
                    {stationAds.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">

            {/* Live Location Sharing Primary Button */}
            <button
              type="button"
              onClick={() => setIsLiveShareModalOpen(true)}
              title="مشاركة موقعي المباشر عبر رابط آمن"
              className={`min-h-[40px] px-3 py-1.5 text-xs sm:text-sm font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap ${
                liveShare.session
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span>
                {liveShare.session ? 'موقعي المباشر نشط' : 'مشاركة موقعي المباشر'}
              </span>
            </button>

            {/* Safe Arrival Notification Button */}
            <button
              type="button"
              onClick={() => {
                if (!realGpsPos) handleLocateMe();
                setIsSafeArrivalModalOpen(true);
              }}
              title="وصلت بالسلامة — تنبيه شخص موثوق عند الوصول"
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-bold rounded-xl border flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap ${
                safeArrival.config?.status === 'arrived'
                  ? 'bg-emerald-600 border-emerald-600 text-white animate-pulse'
                  : safeArrival.config
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-emerald-200 hover:bg-emerald-50 text-emerald-800'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {safeArrival.config?.status === 'arrived'
                  ? 'وصلت بالسلامة!'
                  : safeArrival.config
                    ? 'مراقبة الوصول نشطة'
                    : 'وصلت بالسلامة'}
              </span>
            </button>

            {/* One-Tap SOS Emergency Button (Available to All Users) */}
            <button
              type="button"
              onClick={() => {
                if (!realGpsPos) handleLocateMe();
                setIsSosModalOpen(true);
              }}
              title="زر الاستغاثة ومشاركة الموقع المباشر"
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>استغاثة</span>
            </button>

            {!isNavigating && (
              <>
                <button
                  type="button"
                  onClick={() => setIsOfflineModalOpen(true)}
                  title="الخرائط والطرق بدون إنترنت"
                  className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showOfflineMapCanvas
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="hidden lg:inline">بدون إنترنت</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsHistoryModalOpen(true)}
                  title="سجل التحركات والرحلات"
                  className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTrip
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <History className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="hidden lg:inline">التحركات</span>
                </button>
              </>
            )}

            {!isNavigating && canManage && (
              <button
                type="button"
                onClick={() => {
                  setIsPickMode(false);
                  setEditingStation(null);
                  setPickedCoords(null);
                  setIsModalOpen(true);
                }}
                className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">إضافة محطة</span>
              </button>
            )}

            {!isNavigating && (
              <>
                <button
                  type="button"
                  onClick={() => setIsPanelVisible((v) => !v)}
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {isPanelVisible ? (
                    <>
                      <EyeOff className="w-4 h-4 text-slate-600 shrink-0" />
                      <span className="hidden sm:inline">خريطة فاضية</span>
                    </>
                  ) : (
                    <>
                      <List className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>المحطات ({effectiveStations.length})</span>
                    </>
                  )}
                </button>

                {isAdminMode && (
                  <button
                    type="button"
                    onClick={() => setIsLinksModalOpen(true)}
                    title="روابط الأدمن والمستخدمين والتنزيل"
                    className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="hidden lg:inline">الروابط</span>
                  </button>
                )}

                {isAdminMode &&
                  (canManage ? (
                    <div
                      title="وضع الأدمن مفعّل"
                      className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl border bg-emerald-50 border-emerald-300 text-emerald-800 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span className="hidden xl:inline">وضع الأدمن</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAdminLogin()}
                      className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>دخول الأدمن</span>
                    </button>
                  ))}
              </>
            )}

            {!showOfflineMapCanvas && (
              <MapLayersButton
                options={MAIN_MAP_LAYER_OPTIONS}
                value={visualMode}
                onChange={setVisualMode}
                showTraffic={showTraffic}
                onToggleTraffic={() => setShowTraffic((v) => !v)}
              />
            )}

            <button
              type="button"
              onClick={handleLocateMe}
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Crosshair className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="hidden sm:inline">موقعي</span>
            </button>
          </div>
        </header>

        {/* Main Workspace: Sidebar + Full-Bleed Saudi Arabia Map */}
        <div className="flex-1 min-h-0 flex relative">
          {!isNavigating && isPanelVisible && (
            <StationsPanel
              stations={effectiveStations}
              selectedStationId={selectedStationId}
              userPosition={activeUserPos}
              isPickMode={isPickMode}
              isAdminMode={isAdminMode}
              canManage={canManage}
              authChecking={authChecking}
              authError={authError}
              userEmail={user?.email ?? null}
              legacyLocalCount={legacyLocalCount}
              onAdminLogin={() => void handleAdminLogin()}
              onAdminLogout={() => void signOutAccount()}
              onSwitchToUserMode={() => switchMode('user')}
              onSyncLegacyLocal={syncLegacyLocalToCloud}
              onTogglePickMode={() => setIsPickMode((v) => !v)}
              onOpenAddModal={() => {
                setIsPickMode(false);
                setEditingStation(null);
                setPickedCoords(null);
                setIsModalOpen(true);
              }}
              onEditStation={(station) => {
                setEditingStation(station);
                setPickedCoords(null);
                setIsModalOpen(true);
              }}
              onDeleteStation={handleDeleteStation}
              onSelectStation={handleSelectStation}
              onStartNavigation={handleStartNavigation}
              onImportStations={importStations}
              onUploadStationPhoto={(id, file) => {
                void handleUploadStationPhoto(id, file);
              }}
              onRemoveStationPhoto={handleRemoveStationPhoto}
              adsByStationId={adsByStationId}
              totalAdsCount={stationAds.length}
              onOpenAllAds={handleOpenAllAds}
              onOpenStationAds={handleOpenStationAds}
              onAddStationAd={handleAddStationAd}
              onHidePanel={() => setIsPanelVisible(false)}
            />
          )}

          {/* Full-Height Saudi Map Viewport */}
          <main className="flex-1 h-full relative min-w-0">
            {showOfflineMapCanvas ? (
              <OfflineMapFallback
                isOnline={isOnline}
                stations={effectiveStations}
                selectedStationId={selectedStationId}
                activeDestinationId={activeDestId}
                isNavigating={isNavigating}
                userPosition={activeUserPos}
                routeData={routeData}
                savedRoutes={savedRoutes}
                activeRegion={previewRegionPack}
                tripPreviewPath={tripPreviewPath}
                onSelectStation={(st) => {
                  setSearchedLocation(null);
                  handleSelectStation(st);
                }}
                onLocateGps={handleLocateMe}
                onOpenOfflineManager={() => setIsOfflineModalOpen(true)}
                onExitOfflineView={() => {
                  setForceOfflineMapView(false);
                  setPreviewRegionPack(null);
                }}
              />
            ) : (
              <StationMapContent
                stations={effectiveStations}
                selectedStationId={selectedStationId}
                activeDestinationId={activeDestId}
                isNavigating={isNavigating}
                isPickMode={isPickMode || isSafeArrivalPickMode || isRadarPickMode}
                userPosition={activeUserPos}
                routeOrigin={routeOrigin}
                routeRefreshToken={routeRefreshToken}
                followCamera={followCamera}
                visualMode={visualMode}
                showTraffic={showTraffic}
                defaultCenter={DEFAULT_CENTER}
                searchedLocation={searchedLocation}
                tripPreviewPath={tripPreviewPath}
                focusTarget={focusTarget}
                radars={speedRadars.radars}
                activeRadarId={speedRadars.activeRadarAlert?.radar.id ?? null}
                onSelectRadar={(radar) => {
                  setFocusTarget({
                    lat: radar.lat,
                    lng: radar.lng,
                    zoom: 16,
                    token: Date.now(),
                  });
                  setIsRadarModalOpen(true);
                }}
                onSelectStation={(st) => {
                  setSearchedLocation(null);
                  handleSelectStation(st);
                }}
                onMapPick={handleMapPick}
                onCameraUserDrag={() => {
                  if (isNavigating) setFollowCamera(false);
                }}
                onRouteLoadingChange={setRouteLoading}
                onRouteError={setRouteError}
                onRouteComputed={handleRouteComputed}
              />
            )}

            {/* Floating Saudi Arabia Map Search Bar */}
            {!isNavigating && !isPickMode && !isSafeArrivalPickMode && !isRadarPickMode && !showOfflineMapCanvas && (
              <div className="absolute top-3 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[440px] z-30">
                <MapSearchBar
                  stations={effectiveStations}
                  userPosition={activeUserPos}
                  onSelectSavedStation={(st) => {
                    setSearchedLocation(null);
                    handleSelectStation(st);
                  }}
                  onSelectSearchedPlace={handleSelectSearchedPlace}
                  onClearSearchedPlace={() => setSearchedLocation(null)}
                />
              </div>
            )}

            {/* Historical Trip Preview Chip */}
            {!isNavigating && tripPreviewPath && (
              <div className="absolute bottom-5 right-5 z-20 bg-emerald-900 text-white px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-2.5 text-xs">
                <span>مسار رحلة مسجلة: {tripPreviewTitle}</span>
                <button
                  type="button"
                  onClick={() => {
                    setTripPreviewPath(null);
                    setTripPreviewTitle(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-700 font-semibold transition-colors"
                >
                  إخفاء
                </button>
              </div>
            )}

            {/* Map Pick Mode Floating Instruction */}
            {(isPickMode || isSafeArrivalPickMode || isRadarPickMode) && (
              <div className="absolute top-4 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-30 flex justify-center pointer-events-none">
                <div className="pointer-events-auto bg-amber-950 text-amber-50 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-3 text-sm font-medium">
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {isRadarPickMode
                      ? 'اضغط على موقع الرادار على الخريطة لإضافته'
                      : isSafeArrivalPickMode
                        ? 'اضغط على موقع الوجهة على خريطة السعودية لميزة وصلت بالسلامة'
                        : 'اضغط على موقع المحطة في خريطة السعودية لإضافتها'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPickMode(false);
                      setIsSafeArrivalPickMode(false);
                      if (isSafeArrivalPickMode) setIsSafeArrivalModalOpen(true);
                      if (isRadarPickMode) {
                        setIsRadarPickMode(false);
                        setIsRadarModalOpen(true);
                      }
                    }}
                    className="min-h-[36px] px-3 py-1 bg-amber-800 hover:bg-amber-700 rounded-xl text-xs font-semibold whitespace-nowrap"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {/* Non-blocking GPS / Storage Notice */}
            {(gpsError || storageWarning) && (
              <div
                className={`absolute ${
                  !isNavigating && !isPickMode ? 'top-[70px]' : 'top-3'
                } left-3 right-3 sm:left-4 sm:right-auto sm:max-w-md z-20 bg-slate-900/90 text-white text-xs px-3.5 py-2.5 rounded-xl shadow-lg flex items-center justify-between gap-2`}
              >
                <span>{storageWarning || gpsError}</span>
                {gpsError && (
                  <button
                    type="button"
                    onClick={() => setGpsError(null)}
                    aria-label="إغلاق التنبيه"
                    className="p-1 hover:bg-slate-800 rounded-lg shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Searched Place Floating Card — Add Station Here */}
            {!isNavigating && searchedLocation && !selectedStation && !isPickMode && (
              <div
                className={`absolute ${
                  isPanelVisible
                    ? 'hidden lg:flex bottom-5 left-5'
                    : 'flex bottom-5 inset-x-3 sm:inset-x-auto sm:left-5'
                } z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-xl p-4 sm:w-[420px] items-center justify-between gap-3`}
              >
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {searchedLocation.name}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">
                    {searchedLocation.address}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStation(null);
                        setPickedCoords({
                          lat: searchedLocation.lat,
                          lng: searchedLocation.lng,
                        });
                        setModalInitialName(searchedLocation.name);
                        setModalInitialAddress(searchedLocation.address);
                        setIsModalOpen(true);
                      }}
                      className="min-h-[44px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة محطة هنا</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSearchedLocation(null)}
                    aria-label="إغلاق"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Selected Station Google Maps-Style Place Card (Title + Photo Directly Under Title) */}
            {!isNavigating && selectedStation && !isPickMode && (
              <div
                className={`absolute ${
                  isPanelVisible
                    ? 'hidden lg:flex bottom-5 left-5'
                    : 'flex bottom-5 inset-x-3 sm:inset-x-auto sm:left-5'
                } z-20 flex-col bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-2xl p-4 sm:w-[400px] gap-3`}
              >
                <input
                  ref={placeCardPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleUploadStationPhoto(selectedStation.id, file);
                    }
                    if (placeCardPhotoInputRef.current) {
                      placeCardPhotoInputRef.current.value = '';
                    }
                  }}
                  className="hidden"
                />

                {/* Title & Fuel Subtitle */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {selectedStation.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 truncate">
                      {selectedStation.fuelTypes.join('، ')}
                      {activeUserPos
                        ? ` · ${formatDistanceAr(
                            haversineDistanceMeters(activeUserPos, {
                              lat: selectedStation.lat,
                              lng: selectedStation.lng,
                            })
                          )}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStationId(null)}
                    aria-label="إغلاق بطاقة المحطة"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Photo Directly Under Title (Just Like Real Maps) */}
                {selectedStation.imageUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                    <img
                      src={selectedStation.imageUrl}
                      alt={selectedStation.name}
                      className="w-full h-40 object-cover"
                    />
                    {canManage && (
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => placeCardPhotoInputRef.current?.click()}
                          className="min-h-[36px] px-3 py-1.5 bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold rounded-xl shadow flex items-center gap-1.5 transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 text-emerald-600" />
                          <span>تغيير الصورة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStationPhoto(selectedStation.id)}
                          aria-label="حذف الصورة"
                          className="min-h-[36px] px-2.5 py-1.5 bg-red-600/95 hover:bg-red-700 text-white text-xs font-semibold rounded-xl shadow flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : canManage ? (
                  <button
                    type="button"
                    onClick={() => placeCardPhotoInputRef.current?.click()}
                    className="w-full min-h-[56px] px-3.5 py-2.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 text-slate-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <ImagePlus className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>أضف صورة تحت العنوان</span>
                  </button>
                ) : null}

                {/* Selected Station Ads Quick Bar */}
                {((adsByStationId[selectedStation.id]?.length ?? 0) > 0 ||
                  canManage) && (
                  <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenStationAds(selectedStation.id)}
                      className="flex items-center gap-1.5 text-xs font-bold text-amber-900 hover:text-amber-700 transition-colors"
                    >
                      <Megaphone className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        اعلانات المحطة (
                        {adsByStationId[selectedStation.id]?.length ?? 0})
                      </span>
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleAddStationAd(selectedStation.id)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة إعلان</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Action Row */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailsOpenAdComposer(false);
                      setIsStationDetailsOpen(true);
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <span>التفاصيل</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStation(selectedStation);
                        setPickedCoords(null);
                        setIsModalOpen(true);
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>تعديل</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStartNavigation(selectedStation)}
                    className="flex-1 min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>ابدأ التوجيه</span>
                  </button>
                </div>
              </div>
            )}

            {/* Active GPS Navigation HUD */}
            {isNavigating && activeDestination && !isArMode && (
              <NavigationOverlay
                station={activeDestination}
                routeData={routeData}
                routeLoading={routeLoading}
                routeError={routeError}
                onRetryRoute={() => setRouteRefreshToken((t) => t + 1)}
                currentPosition={activeUserPos}
                remainingMeters={navTelemetry.remainingMeters}
                remainingDurationMillis={navTelemetry.remainingDurationMillis}
                progressPercent={navTelemetry.progressPercent}
                activeStepIndex={navTelemetry.activeStepIndex}
                hasArrived={navTelemetry.hasArrived}
                followCamera={followCamera}
                onRecenter={() => {
                  setFollowCamera(true);
                  if (activeUserPos) {
                    setFocusTarget({
                      lat: activeUserPos.lat,
                      lng: activeUserPos.lng,
                      zoom: 17,
                      token: Date.now(),
                    });
                  }
                }}
                isSimulating={isSimulating}
                onToggleSimulation={handleToggleSimulation}
                voiceEnabled={voiceEnabled}
                voiceVolume={voiceGuide.volume}
                isSpeaking={voiceGuide.isSpeaking}
                onToggleVoice={() => setVoiceEnabled((v) => !v)}
                onChangeVoiceVolume={voiceGuide.setVolume}
                onRepeatVoice={voiceGuide.repeatInstruction}
                musicEnabled={voiceGuide.musicEnabled}
                isMusicPlaying={voiceGuide.isMusicPlaying}
                musicVolume={voiceGuide.musicVolume}
                onToggleMusic={voiceGuide.toggleMusic}
                onChangeMusicVolume={voiceGuide.setMusicVolume}
                activeRadarAlert={speedRadars.activeRadarAlert}
                onOpenRadars={() => setIsRadarModalOpen(true)}
                onOpenArMode={() => {
                  if (!realGpsPos) handleLocateMe();
                  setIsArMode(true);
                }}
                onStopNavigation={handleStopNavigation}
                onOpenSos={() => {
                  if (!realGpsPos) handleLocateMe();
                  setIsSosModalOpen(true);
                }}
                isOnline={isOnline}
              />
            )}

            {/* Active AR Camera + Compass Navigation Overlay */}
            {isNavigating && activeDestination && isArMode && (
              <ArNavigationOverlay
                station={activeDestination}
                routeData={routeData}
                currentPosition={realGpsPos}
                remainingMeters={navTelemetry.remainingMeters}
                remainingDurationMillis={navTelemetry.remainingDurationMillis}
                activeStepIndex={navTelemetry.activeStepIndex}
                hasArrived={navTelemetry.hasArrived}
                voiceEnabled={voiceEnabled}
                isSpeaking={voiceGuide.isSpeaking}
                onToggleVoice={() => setVoiceEnabled((v) => !v)}
                onRepeatVoice={voiceGuide.repeatInstruction}
                onRefreshGps={handleLocateMe}
                onExitArMode={() => setIsArMode(false)}
                onStopNavigation={handleStopNavigation}
              />
            )}
          </main>
        </div>

        {/* Add / Edit Station Modal (Admin Only) */}
        <AddStationModal
          isOpen={isModalOpen && canManage}
          editingStation={editingStation}
          pickedCoords={pickedCoords}
          initialName={modalInitialName}
          initialAddress={modalInitialAddress}
          currentPosition={activeUserPos}
          onClose={() => {
            setIsModalOpen(false);
            setEditingStation(null);
            setPickedCoords(null);
            setModalInitialName(undefined);
            setModalInitialAddress(undefined);
          }}
          onRequestMapPick={() => {
            setIsModalOpen(false);
            setIsPickMode(true);
          }}
          onSave={handleSaveStation}
        />

        {/* Separate Admin / User Links & Direct Install Modal (Admin Mode Only) */}
        {isAdminMode && (
          <LinksModal
            isOpen={isLinksModalOpen}
            onClose={() => setIsLinksModalOpen(false)}
            onSwitchMode={switchMode}
          />
        )}

        {/* SOS Emergency Modal */}
        <SosEmergencyModal
          isOpen={isSosModalOpen}
          onClose={() => setIsSosModalOpen(false)}
          currentPosition={activeUserPos}
          stations={effectiveStations}
          contacts={contacts}
          onAddContact={addContact}
          onRemoveContact={removeContact}
          onRefreshGps={handleLocateMe}
        />

        {/* Offline Maps & Saved Routes Modal */}
        <OfflineMapsModal
          isOpen={isOfflineModalOpen}
          onClose={() => setIsOfflineModalOpen(false)}
          isOnline={isOnline}
          forceOfflineMapView={forceOfflineMapView}
          onToggleOfflineMapView={() => {
            setPreviewRegionPack(null);
            setForceOfflineMapView((v) => !v);
          }}
          currentPosition={activeUserPos}
          stations={effectiveStations}
          downloadedRegions={downloadedRegions}
          savedRoutes={savedRoutes}
          onDownloadRegion={(tpl) => {
            downloadRegionPack(tpl);
          }}
          onRemoveRegion={removeRegionPack}
          onDeleteSavedRoute={deleteSavedRoute}
          onLocateGps={handleLocateMe}
          onOpenSavedRoute={handleOpenSavedRoute}
          onPreviewRegion={(pack) => {
            setPreviewRegionPack(pack);
            setForceOfflineMapView(true);
          }}
        />

        {/* Movement & Trip History Modal */}
        <MovementHistoryModal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          trips={trips}
          activeTrip={
            activeTrip
              ? {
                  id: activeTrip.id,
                  title: activeTrip.title,
                  startedAt: activeTrip.startedAt,
                  distanceMeters: activeTrip.distanceMeters,
                  pathLength: activeTrip.path.length,
                }
              : null
          }
          onStartManualTrip={() => {
            handleLocateMe();
            startTrip({
              title: 'رحلة حرة بالموقع المباشر',
              startLocation: activeUserPos
                ? { lat: activeUserPos.lat, lng: activeUserPos.lng }
                : null,
            });
          }}
          onStopManualTrip={() => {
            finishTrip(
              activeUserPos
                ? { lat: activeUserPos.lat, lng: activeUserPos.lng }
                : null
            );
          }}
          onDeleteTrip={deleteTrip}
          onClearHistory={clearHistory}
          onViewTripOnMap={handleViewTripOnMap}
        />

        {/* Live Location Sharing Control Modal */}
        <LiveShareModal
          isOpen={isLiveShareModalOpen}
          onClose={() => setIsLiveShareModalOpen(false)}
          isOnline={isOnline}
          session={liveShare.session}
          shareUrl={liveShare.shareUrl}
          remainingMs={liveShare.remainingMs}
          isStarting={liveShare.isStarting}
          isRevoking={liveShare.isRevoking}
          isRenewing={liveShare.isRenewing}
          gpsError={liveShare.gpsError}
          syncError={liveShare.syncError}
          onStartSharing={liveShare.startSharing}
          onStopSharing={liveShare.stopSharing}
          onRenewShareLink={liveShare.renewShareLink}
        />

        {/* Safe Arrival Geofence & Trusted Contact Modal */}
        <SafeArrivalModal
          isOpen={isSafeArrivalModalOpen}
          onClose={() => setIsSafeArrivalModalOpen(false)}
          config={safeArrival.config}
          savedUserName={safeArrival.savedUserName}
          lastPosition={safeArrival.lastPosition}
          currentAppPosition={realGpsPos}
          distanceToDestinationMeters={safeArrival.distanceToDestinationMeters}
          gpsError={safeArrival.gpsError}
          weakAccuracyNotice={safeArrival.weakAccuracyNotice}
          stations={effectiveStations}
          activeDestination={activeDestination}
          selectedStation={selectedStation}
          searchedLocation={searchedLocation}
          pickedDestination={safeArrivalPickedDest}
          contacts={contacts}
          liveShareUrl={liveShare.shareUrl}
          onAddContact={addContact}
          onRequestMapPickDestination={() => {
            setIsSafeArrivalModalOpen(false);
            setIsPickMode(false);
            setIsSafeArrivalPickMode(true);
          }}
          onActivate={safeArrival.activateSafeArrival}
          onCancel={safeArrival.cancelSafeArrival}
        />

        {/* Station Ads & Global Ads Modal */}
        <AdsModal
          isOpen={isAdsModalOpen}
          onClose={() => {
            setIsAdsModalOpen(false);
            setAdsOpenComposer(false);
          }}
          stations={effectiveStations}
          ads={stationAds}
          adsError={adsError}
          canManage={canManage}
          initialStationId={adsInitialStationId}
          openComposerOnOpen={adsOpenComposer}
          onAddAd={addAd}
          onUpdateAd={updateAd}
          onDeleteAd={deleteAd}
          onSelectStationOnMap={handleSelectStation}
          onStartNavigation={handleStartNavigation}
          sponsoredAd={sponsoredAd}
          sponsoredAdError={sponsoredAdError}
          onSaveSponsoredAd={canManage ? saveSponsoredAd : undefined}
          onDeleteSponsoredAd={canManage ? deleteSponsoredAd : undefined}
          onPreviewSponsoredAd={
            canManage ? (ad) => setPreviewSponsoredAd(ad) : undefined
          }
        />

        {/* Station Details & Ads Showcase Sheet */}
        <StationDetailsModal
          station={isStationDetailsOpen && !isNavigating ? selectedStation : null}
          ads={
            selectedStation ? adsByStationId[selectedStation.id] ?? [] : []
          }
          userPosition={activeUserPos}
          canManage={canManage}
          adsError={adsError}
          openAdComposerInitially={detailsOpenAdComposer}
          onClose={() => {
            setIsStationDetailsOpen(false);
            setDetailsOpenAdComposer(false);
          }}
          onStartNavigation={handleStartNavigation}
          onEditStation={(station) => {
            setEditingStation(station);
            setPickedCoords(null);
            setIsModalOpen(true);
          }}
          onUploadStationPhoto={(id, file) => {
            void handleUploadStationPhoto(id, file);
          }}
          onRemoveStationPhoto={handleRemoveStationPhoto}
          onAddAd={addAd}
          onUpdateAd={updateAd}
          onDeleteAd={deleteAd}
        />

        {/* Privacy Policy & Permission Disclosure Modal */}
        <PrivacyDisclosureModal
          isOpen={isPrivacyModalOpen}
          requireAcceptance={!privacyAccepted}
          initialUserName={safeArrival.savedUserName}
          onAccept={handleAcceptPrivacy}
          onClose={() => setIsPrivacyModalOpen(false)}
        />

        {/* Speed Radar Detector & Admin Manager Modal */}
        <RadarModal
          isOpen={isRadarModalOpen}
          onClose={() => setIsRadarModalOpen(false)}
          canManage={canManage}
          radars={speedRadars.radars}
          radarsError={speedRadars.radarsError}
          isRefreshing={speedRadars.isRefreshingOsm}
          radarAlertEnabled={speedRadars.radarAlertEnabled}
          onToggleRadarAlert={speedRadars.setRadarAlertEnabled}
          currentPosition={activeUserPos}
          pickedCoords={radarPickedCoords}
          userName={safeArrival.savedUserName}
          onRequestPickFromMap={() => {
            setIsRadarModalOpen(false);
            setIsPickMode(false);
            setIsSafeArrivalPickMode(false);
            setIsRadarPickMode(true);
          }}
          onRefreshNearby={speedRadars.refreshNearbyRadars}
          onAddRadar={speedRadars.addRadar}
          onDeleteRadar={speedRadars.deleteRadar}
          onFocusRadar={(radar) => {
            setFocusTarget({
              lat: radar.lat,
              lng: radar.lng,
              zoom: 16,
              token: Date.now(),
            });
          }}
        />

        {/* Automatic Fullscreen Sponsored Ad Overlay (on app launch or admin preview) */}
        {previewSponsoredAd ? (
          <SponsoredAdOverlay
            ad={previewSponsoredAd}
            isPreview
            onClose={() => setPreviewSponsoredAd(null)}
          />
        ) : (
          privacyAccepted &&
          !isPrivacyModalOpen &&
          sponsoredAd &&
          sponsoredAd.isActive &&
          !sponsoredAdDismissed && (
            <SponsoredAdOverlay
              ad={sponsoredAd}
              onClose={() => setSponsoredAdDismissed(true)}
            />
          )
        )}

        <OfflineIndicator />

        {/* App Attribution, Privacy Policy & Compact Direct Download QR Barcode Footer */}
        <footer className="bg-white border-t border-slate-200 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-slate-600 shrink-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate">
              تم إنشاء التطبيق بواسطة المهندس يوسف هاني سمير عزالدين
            </span>
            <button
              type="button"
              onClick={() => setIsPrivacyModalOpen(true)}
              className="text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
            >
              سياسة الخصوصية والاسم
            </button>
            <button
              type="button"
              onClick={() => {
                const spokenName =
                  formatMisterName(safeArrival.savedUserName) || 'مستر هاني';
                void speakArabicNativeOrWeb({
                  text: `بص يا ${spokenName}، قدّامك ميتين متر كده وبعدها خش يمين، على مهلك وخليك رايق!`,
                  volume: 1,
                  withChime: true,
                  onError: () => {
                    setGpsError(
                      'تأكد من رفع صوت الوسائط في جهازك وتفعيل صوت اللغة العربية في إعدادات الجوال.'
                    );
                  },
                });
              }}
              title="سماع مثال لصوت التوجيه العربي"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span>اسمع الصوت</span>
            </button>
          </div>
          <BottomDownloadQr />
        </footer>
      </div>
    </APIProvider>
  );
}
