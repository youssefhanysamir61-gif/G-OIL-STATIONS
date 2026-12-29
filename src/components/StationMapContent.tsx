import React, { useEffect, useRef } from 'react';
import {
  Map as GoogleMap,
  MapMouseEvent,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Camera, Fuel, MapPin } from 'lucide-react';
import {
  ActiveRouteData,
  GasStation,
  GpsPosition,
  LatLng,
  NavigationStep,
  SpeedRadar,
} from '../types/station';
import { notifyQuotaExceededIfNeeded } from '../utils/geo';
import { ensureArabicInstruction } from '../utils/directionsAr';
import { CustomMapOverlay } from './CustomMapOverlay';

export type MapVisualMode =
  | 'clean-empty'
  | 'clean-roads'
  | 'hybrid'
  | 'satellite'
  | 'terrain';

// Strict geographical bounds for the Kingdom of Saudi Arabia
export const SAUDI_BOUNDS: google.maps.LatLngBoundsLiteral = {
  north: 32.16,
  south: 16.38,
  west: 34.49,
  east: 55.67,
};

// Ultra-clean Saudi map: hides ALL default Google POIs, businesses, transit, country labels, and clutter
const ULTRA_EMPTY_STYLE: google.maps.MapTypeStyle[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.country', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.local', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.arterial', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.highway', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape', stylers: [{ color: '#f4f6f8' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#e2e8f0' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#cbd5e1' }] },
  { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.local', elementType: 'geometry.fill', stylers: [{ color: '#ffffff' }] },
  { featureType: 'water', stylers: [{ color: '#dbeafe' }] },
];

// Clean roads map: keeps street names for navigation, hides ALL POIs & other gas stations
const CLEAN_ROADS_STYLE: google.maps.MapTypeStyle[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.man_made', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];

interface StationMapContentProps {
  stations: GasStation[];
  selectedStationId: string | null;
  activeDestinationId: string | null;
  isNavigating: boolean;
  isPickMode: boolean;
  userPosition: GpsPosition | null;
  routeOrigin: LatLng | null;
  routeRefreshToken: number;
  followCamera: boolean;
  visualMode: MapVisualMode;
  showTraffic: boolean;
  defaultCenter: LatLng;
  searchedLocation: { name: string; lat: number; lng: number } | null;
  tripPreviewPath?: LatLng[] | null;
  focusTarget: {
    lat: number;
    lng: number;
    zoom?: number;
    viewport?: google.maps.LatLngBounds;
    token: number;
  } | null;
  onSelectStation: (station: GasStation) => void;
  onMapPick: (coords: LatLng) => void;
  onCameraUserDrag: () => void;
  onRouteLoadingChange: (loading: boolean) => void;
  onRouteError: (error: string | null) => void;
  onRouteComputed: (data: ActiveRouteData | null) => void;
  radars?: SpeedRadar[];
  activeRadarId?: string | null;
  onSelectRadar?: (radar: SpeedRadar) => void;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function extractLatLng(loc: unknown): LatLng {
  if (!loc || typeof loc !== 'object') return { lat: 0, lng: 0 };
  const record = loc as {
    location?: { lat?: number | (() => number); lng?: number | (() => number) };
    lat?: number | (() => number);
    lng?: number | (() => number);
  };
  const target = record.location ?? record;
  const lat =
    typeof target.lat === 'function' ? target.lat() : Number(target.lat ?? 0);
  const lng =
    typeof target.lng === 'function' ? target.lng() : Number(target.lng ?? 0);
  return { lat, lng };
}

const MapEffectsLayer: React.FC<{
  destinationStation: GasStation | null;
  isNavigating: boolean;
  routeOrigin: LatLng | null;
  routeRefreshToken: number;
  userPosition: GpsPosition | null;
  followCamera: boolean;
  showTraffic: boolean;
  tripPreviewPath?: LatLng[] | null;
  focusTarget: {
    lat: number;
    lng: number;
    zoom?: number;
    viewport?: google.maps.LatLngBounds;
    token: number;
  } | null;
  onCameraUserDrag: () => void;
  onRouteLoadingChange: (loading: boolean) => void;
  onRouteError: (error: string | null) => void;
  onRouteComputed: (data: ActiveRouteData | null) => void;
}> = ({
  destinationStation,
  isNavigating,
  routeOrigin,
  routeRefreshToken,
  userPosition,
  followCamera,
  showTraffic,
  tripPreviewPath,
  focusTarget,
  onCameraUserDrag,
  onRouteLoadingChange,
  onRouteError,
  onRouteComputed,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const tripPolylineRef = useRef<google.maps.Polyline | null>(null);
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);

  const onRouteComputedRef = useRef(onRouteComputed);
  const onRouteLoadingRef = useRef(onRouteLoadingChange);
  const onRouteErrorRef = useRef(onRouteError);
  const onCameraUserDragRef = useRef(onCameraUserDrag);

  useEffect(() => {
    onRouteComputedRef.current = onRouteComputed;
    onRouteLoadingRef.current = onRouteLoadingChange;
    onRouteErrorRef.current = onRouteError;
    onCameraUserDragRef.current = onCameraUserDrag;
  });

  // Focus pan when user searches, clicks a station, or clicks "My Location"
  const focusLat = focusTarget?.lat ?? null;
  const focusLng = focusTarget?.lng ?? null;
  const focusZoom = focusTarget?.zoom ?? null;
  const focusViewport = focusTarget?.viewport ?? null;
  const focusToken = focusTarget?.token ?? 0;

  useEffect(() => {
    if (!map || focusLat === null || focusLng === null || focusToken === 0) {
      return;
    }
    if (focusViewport) {
      map.fitBounds(focusViewport, { top: 80, bottom: 80, left: 40, right: 40 });
      return;
    }
    map.panTo({ lat: focusLat, lng: focusLng });
    if (focusZoom !== null) {
      map.setZoom(focusZoom);
    }
  }, [map, focusLat, focusLng, focusZoom, focusViewport, focusToken]);

  // Pause camera follow when user manually drags the map
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      onCameraUserDragRef.current();
    });
    return () => {
      listener.remove();
    };
  }, [map]);

  // Real-time live traffic layer toggle
  useEffect(() => {
    if (!map) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new google.maps.TrafficLayer();
    }
    trafficLayerRef.current.setMap(showTraffic ? map : null);
  }, [map, showTraffic]);

  // Smooth camera follow during active navigation
  const userLat = userPosition?.lat ?? null;
  const userLng = userPosition?.lng ?? null;
  useEffect(() => {
    if (!map || !isNavigating || !followCamera || userLat === null || userLng === null) {
      return;
    }
    map.panTo({ lat: userLat, lng: userLng });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 16) {
      map.setZoom(17);
    }
  }, [map, isNavigating, followCamera, userLat, userLng]);

  // Primitive keys for route computation to avoid infinite useEffect loops
  const originLat = isNavigating && routeOrigin ? routeOrigin.lat : null;
  const originLng = isNavigating && routeOrigin ? routeOrigin.lng : null;
  const destLat = isNavigating && destinationStation ? destinationStation.lat : null;
  const destLng = isNavigating && destinationStation ? destinationStation.lng : null;

  useEffect(() => {
    if (
      !isNavigating ||
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onRouteComputedRef.current(null);
      onRouteErrorRef.current(null);
      onRouteLoadingRef.current(false);
      return;
    }

    if (!routesLib || !map) {
      return;
    }

    const requestKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:${routeRefreshToken}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        routingPreference: 'TRAFFIC_AWARE',
        language: 'ar',
        region: 'SA',
        units: google.maps.UnitSystem.METRIC,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onRouteErrorRef.current(null);
    onRouteLoadingRef.current(true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        onRouteLoadingRef.current(false);

        if (!routes || routes.length === 0) {
          onRouteComputedRef.current(null);
          onRouteErrorRef.current('لم يتم العثور على مسار قيادة لهذه المحطة.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#2563EB',
            strokeOpacity: 0.94,
            strokeWeight: 7,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, {
            top: 110,
            bottom: 160,
            left: 48,
            right: 48,
          });
        }

        const rawPath = (primaryRoute.path ?? []).map((pt) => extractLatLng(pt));

        const steps: NavigationStep[] = [];
        const legs = primaryRoute.legs ?? [];
        for (const leg of legs) {
          for (const step of leg.steps ?? []) {
            const maneuver = step.maneuver ?? 'STRAIGHT';
            steps.push({
              instructions: ensureArabicInstruction(
                step.instructions,
                maneuver,
                destinationStation?.name
              ),
              maneuver,
              distanceMeters: step.distanceMeters ?? 0,
              durationMillis: step.staticDurationMillis ?? 0,
              startLocation: extractLatLng(step.startLocation),
              endLocation: extractLatLng(step.endLocation),
            });
          }
        }

        onRouteComputedRef.current({
          path: rawPath,
          totalDistanceMeters: primaryRoute.distanceMeters ?? 0,
          totalDurationMillis: primaryRoute.durationMillis ?? 0,
          steps,
          viewport: primaryRoute.viewport ?? undefined,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        onRouteLoadingRef.current(false);
        onRouteComputedRef.current(null);
        notifyQuotaExceededIfNeeded(err);
        console.error('Route computation failed:', err);
        onRouteErrorRef.current('تعذر حساب المسار. تأكد من الاتصال وحاول مرة أخرى.');
      });

    return () => {
      cancelled = true;
    };
  }, [
    routesLib,
    map,
    isNavigating,
    originLat,
    originLng,
    destLat,
    destLng,
    routeRefreshToken,
  ]);

  // Render historical trip preview path when selected from Movement History
  useEffect(() => {
    if (tripPolylineRef.current) {
      tripPolylineRef.current.setMap(null);
      tripPolylineRef.current = null;
    }
    if (!map || !tripPreviewPath || tripPreviewPath.length < 2) return;

    const poly = new google.maps.Polyline({
      path: tripPreviewPath,
      strokeColor: '#059669',
      strokeOpacity: 0.9,
      strokeWeight: 5,
      map,
    });
    tripPolylineRef.current = poly;

    return () => {
      poly.setMap(null);
    };
  }, [map, tripPreviewPath]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      if (tripPolylineRef.current) {
        tripPolylineRef.current.setMap(null);
        tripPolylineRef.current = null;
      }
      if (trafficLayerRef.current) {
        trafficLayerRef.current.setMap(null);
        trafficLayerRef.current = null;
      }
    };
  }, []);

  return null;
};

export const StationMapContent: React.FC<StationMapContentProps> = ({
  stations,
  selectedStationId,
  activeDestinationId,
  isNavigating,
  isPickMode,
  userPosition,
  routeOrigin,
  routeRefreshToken,
  followCamera,
  visualMode,
  showTraffic,
  defaultCenter,
  searchedLocation,
  tripPreviewPath,
  focusTarget,
  onSelectStation,
  onMapPick,
  onCameraUserDrag,
  onRouteLoadingChange,
  onRouteError,
  onRouteComputed,
  radars = [],
  activeRadarId = null,
  onSelectRadar,
}) => {
  const activeDestination =
    stations.find((s) => s.id === activeDestinationId) ?? null;

  const handleMapClick = (ev: MapMouseEvent) => {
    if (!isPickMode || !ev.detail.latLng) return;
    onMapPick({
      lat: ev.detail.latLng.lat,
      lng: ev.detail.latLng.lng,
    });
  };

  const mapTypeId =
    visualMode === 'satellite'
      ? 'satellite'
      : visualMode === 'hybrid'
        ? 'hybrid'
        : visualMode === 'terrain'
          ? 'terrain'
          : 'roadmap';
  const mapStyles =
    visualMode === 'clean-empty'
      ? ULTRA_EMPTY_STYLE
      : visualMode === 'clean-roads'
        ? CLEAN_ROADS_STYLE
        : undefined;

  return (
    <GoogleMap
      defaultCenter={defaultCenter}
      defaultZoom={6}
      minZoom={5}
      restriction={{
        latLngBounds: SAUDI_BOUNDS,
        strictBounds: true,
      }}
      mapTypeId={mapTypeId}
      styles={mapStyles}
      clickableIcons={false}
      gestureHandling="greedy"
      disableDefaultUI={false}
      streetViewControl={false}
      mapTypeControl={false}
      fullscreenControl={false}
      onClick={handleMapClick}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className={`w-full h-full ${isPickMode ? 'cursor-crosshair' : ''}`}
    >
      <MapEffectsLayer
        destinationStation={activeDestination}
        isNavigating={isNavigating}
        routeOrigin={routeOrigin}
        routeRefreshToken={routeRefreshToken}
        userPosition={userPosition}
        followCamera={followCamera}
        showTraffic={showTraffic}
        tripPreviewPath={tripPreviewPath}
        focusTarget={focusTarget}
        onCameraUserDrag={onCameraUserDrag}
        onRouteLoadingChange={onRouteLoadingChange}
        onRouteError={onRouteError}
        onRouteComputed={onRouteComputed}
      />

      {/* User's Exclusively Added Gas Stations ONLY with Custom Name Above Each Station */}
      {stations.map((station) => {
        const isSelected = station.id === selectedStationId;
        const isDestination = station.id === activeDestinationId && isNavigating;

        return (
          <CustomMapOverlay
            key={station.id}
            position={{ lat: station.lat, lng: station.lng }}
            zIndex={isDestination ? 50 : isSelected ? 40 : 20}
            anchor="bottom"
            onClick={() => onSelectStation(station)}
          >
            <div className="flex flex-col items-center cursor-pointer group select-none">
              {/* Custom Station Name Label + Optional Photo Directly Under Title Above Pin */}
              <div
                className={`rounded-xl shadow-lg mb-1.5 overflow-hidden transition-transform ${
                  station.imageUrl ? 'w-[148px] sm:w-[164px] p-1.5' : 'px-3 py-1 max-w-[200px]'
                } ${
                  isDestination
                    ? 'bg-blue-700 text-white ring-2 ring-white scale-105'
                    : isSelected
                      ? 'bg-emerald-700 text-white ring-2 ring-white scale-105'
                      : 'bg-white text-slate-900 border border-slate-200 group-hover:scale-105'
                }`}
              >
                <div
                  className={`text-xs sm:text-sm font-bold truncate text-center ${
                    station.imageUrl ? 'px-1' : 'whitespace-nowrap'
                  }`}
                >
                  {station.name}
                </div>
                {station.imageUrl && (
                  <img
                    src={station.imageUrl}
                    alt={station.name}
                    className="w-full h-14 object-cover rounded-lg mt-1 bg-slate-100"
                  />
                )}
              </div>

              {/* Gas Station Pin */}
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg border-2 border-white transition-transform ${
                  isDestination
                    ? 'bg-blue-600 text-white scale-110'
                    : isSelected
                      ? 'bg-emerald-600 text-white scale-110'
                      : 'bg-emerald-600 text-white group-hover:scale-105'
                }`}
              >
                <Fuel className="w-5 h-5" />
              </div>
              <div
                className={`w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[7px] -mt-0.5 ${
                  isDestination ? 'border-t-blue-600' : 'border-t-emerald-600'
                }`}
              />
            </div>
          </CustomMapOverlay>
        );
      })}

      {/* Registered Speed Radars & Live OpenStreetMap Speed Cameras */}
      {radars.map((radar) => {
        const isActiveRadar = radar.id === activeRadarId;
        return (
          <CustomMapOverlay
            key={radar.id}
            position={{ lat: radar.lat, lng: radar.lng }}
            zIndex={isActiveRadar ? 55 : 28}
            anchor="center"
            onClick={() => onSelectRadar?.(radar)}
          >
            <div
              className={`relative flex flex-col items-center cursor-pointer select-none ${
                isActiveRadar ? 'scale-125' : ''
              } transition-transform`}
              title={`${radar.label || 'رادار سرعة'} — امشي على ${radar.recommendedSpeedKmh} كم/س`}
            >
              {isActiveRadar && (
                <span className="absolute inset-0 rounded-full bg-red-500/35 animate-ping" />
              )}
              <div className="relative w-9 h-9 rounded-full border-[3px] border-red-600 bg-white shadow-lg flex items-center justify-center font-mono-num text-[11px] font-extrabold text-slate-900">
                {radar.speedLimitKmh}
                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white border border-white flex items-center justify-center">
                  <Camera className="w-2.5 h-2.5" />
                </span>
              </div>
            </div>
          </CustomMapOverlay>
        );
      })}

      {/* Temporary Searched Place Pin on Saudi Map */}
      {searchedLocation && !isNavigating && (
        <CustomMapOverlay
          position={{ lat: searchedLocation.lat, lng: searchedLocation.lng }}
          zIndex={35}
          anchor="bottom"
        >
          <div className="flex flex-col items-center select-none">
            <div className="px-3 py-1 rounded-xl text-xs font-bold shadow-lg mb-1.5 whitespace-nowrap max-w-[200px] truncate bg-slate-900 text-white border border-slate-700">
              {searchedLocation.name}
            </div>
            <div className="w-9 h-9 rounded-full bg-slate-900 text-white border-2 border-white shadow-lg flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[7px] -mt-0.5 border-t-slate-900" />
          </div>
        </CustomMapOverlay>
      )}

      {/* Live GPS Vehicle / User Position Marker */}
      {userPosition && (
        <CustomMapOverlay
          position={{ lat: userPosition.lat, lng: userPosition.lng }}
          zIndex={60}
          anchor="center"
        >
          <div className="w-11 h-11 rounded-full bg-blue-500/20 flex items-center justify-center pointer-events-none">
            <div
              className="w-8 h-8 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center transition-transform duration-200"
              style={{
                transform: `rotate(${userPosition.heading ?? 0}deg)`,
              }}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 text-white fill-current"
                aria-hidden="true"
              >
                <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
              </svg>
            </div>
          </div>
        </CustomMapOverlay>
      )}
    </GoogleMap>
  );
};
