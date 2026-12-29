import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  Fuel,
  Minus,
  Navigation,
  Plus,
  WifiOff,
} from 'lucide-react';
import {
  ActiveRouteData,
  GasStation,
  GpsPosition,
  LatLng,
  OfflineRegionPack,
  SavedOfflineRoute,
} from '../types/station';
import { SAUDI_BOUNDS } from './StationMapContent';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';

interface OfflineMapFallbackProps {
  isOnline: boolean;
  stations: GasStation[];
  selectedStationId: string | null;
  activeDestinationId: string | null;
  isNavigating: boolean;
  userPosition: GpsPosition | null;
  routeData: ActiveRouteData | null;
  savedRoutes: SavedOfflineRoute[];
  activeRegion: OfflineRegionPack | null;
  tripPreviewPath?: LatLng[] | null;
  onSelectStation: (station: GasStation) => void;
  onLocateGps: () => void;
  onOpenOfflineManager: () => void;
  onExitOfflineView?: () => void;
}

const SAUDI_LANDMARKS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'الرياض', lat: 24.7136, lng: 46.6753 },
  { name: 'جدة', lat: 21.4858, lng: 39.1925 },
  { name: 'مكة المكرمة', lat: 21.3891, lng: 39.8579 },
  { name: 'المدينة المنورة', lat: 24.5247, lng: 39.5692 },
  { name: 'الدمام', lat: 26.4207, lng: 50.0888 },
  { name: 'تبوك', lat: 28.3835, lng: 36.5662 },
  { name: 'أبها', lat: 18.2164, lng: 42.5053 },
  { name: 'حائل', lat: 27.5114, lng: 41.7208 },
];

export const OfflineMapFallback: React.FC<OfflineMapFallbackProps> = ({
  isOnline,
  stations,
  selectedStationId,
  activeDestinationId,
  isNavigating,
  userPosition,
  routeData,
  savedRoutes,
  activeRegion,
  tripPreviewPath,
  onSelectStation,
  onLocateGps,
  onOpenOfflineManager,
  onExitOfflineView,
}) => {
  const [zoomFactor, setZoomFactor] = useState(1);
  const [focusOnUser, setFocusOnUser] = useState(false);

  const bounds = useMemo(() => {
    if (focusOnUser && userPosition) {
      const spanLat = 1.6 / zoomFactor;
      const spanLng = 2.2 / zoomFactor;
      return {
        north: Math.min(SAUDI_BOUNDS.north, userPosition.lat + spanLat),
        south: Math.max(SAUDI_BOUNDS.south, userPosition.lat - spanLat),
        east: Math.min(SAUDI_BOUNDS.east, userPosition.lng + spanLng),
        west: Math.max(SAUDI_BOUNDS.west, userPosition.lng - spanLng),
      };
    }

    const base = activeRegion?.bounds ?? {
      north: SAUDI_BOUNDS.north,
      south: SAUDI_BOUNDS.south,
      east: SAUDI_BOUNDS.east,
      west: SAUDI_BOUNDS.west,
    };

    if (zoomFactor <= 1) return base;

    const cLat = (base.north + base.south) / 2;
    const cLng = (base.east + base.west) / 2;
    const halfLat = (base.north - base.south) / (2 * zoomFactor);
    const halfLng = (base.east - base.west) / (2 * zoomFactor);

    return {
      north: cLat + halfLat,
      south: cLat - halfLat,
      east: cLng + halfLng,
      west: cLng - halfLng,
    };
  }, [activeRegion, focusOnUser, userPosition, zoomFactor]);

  const projectPoint = (pt: LatLng): { x: number; y: number } => {
    const lngSpan = Math.max(0.01, bounds.east - bounds.west);
    const latSpan = Math.max(0.01, bounds.north - bounds.south);
    const x = ((pt.lng - bounds.west) / lngSpan) * 1000;
    const y = ((bounds.north - pt.lat) / latSpan) * 700;
    return { x, y };
  };

  const toPolylinePoints = (path: LatLng[]): string =>
    path
      .map((p) => {
        const { x, y } = projectPoint(p);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div className="w-full h-full relative bg-[#eef3f7] overflow-hidden select-none">
      {/* Top Offline Banner */}
      <div className="absolute top-3 right-3 left-3 sm:left-auto z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-slate-900/95 text-white px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-2 text-xs">
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-semibold">
            {activeRegion
              ? `خريطة بدون إنترنت: ${activeRegion.name}`
              : 'وضع الخريطة بدون إنترنت (الموقع المحلي)'}
          </span>
          <button
            type="button"
            onClick={onOpenOfflineManager}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold transition-colors"
          >
            إدارة المناطق والطرق
          </button>
          {isOnline && onExitOfflineView && (
            <button
              type="button"
              onClick={onExitOfflineView}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors"
            >
              العودة للخريطة المباشرة
            </button>
          )}
        </div>
      </div>

      {/* Vector Offline Map SVG */}
      <svg
        viewBox="0 0 1000 700"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
        aria-label="خريطة المملكة العربية السعودية بدون إنترنت"
      >
        <defs>
          <pattern
            id="offline-grid"
            width="50"
            height="50"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 50 0 L 0 0 0 50"
              fill="none"
              stroke="#dbe4ed"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        <rect width="1000" height="700" fill="#f2f6fa" />
        <rect width="1000" height="700" fill="url(#offline-grid)" />

        {/* Saved Offline Routes */}
        {savedRoutes.map((route) => {
          if (route.path.length < 2) return null;
          const isActiveRoute =
            isNavigating && route.stationId === activeDestinationId;
          return (
            <polyline
              key={route.id}
              points={toPolylinePoints(route.path)}
              fill="none"
              stroke={isActiveRoute ? '#2563eb' : '#64748b'}
              strokeWidth={isActiveRoute ? 5 : 2.5}
              strokeDasharray={isActiveRoute ? undefined : '6 5'}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={isActiveRoute ? 0.95 : 0.55}
            />
          );
        })}

        {/* Active Online/Loaded Route */}
        {isNavigating && routeData && routeData.path.length >= 2 && (
          <polyline
            points={toPolylinePoints(routeData.path)}
            fill="none"
            stroke="#2563eb"
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Direct GPS Guidance Line when navigating offline without saved road polyline */}
        {isNavigating &&
          userPosition &&
          activeDestinationId &&
          (!routeData || routeData.path.length < 2) &&
          (() => {
            const dest = stations.find((s) => s.id === activeDestinationId);
            if (!dest) return null;
            return (
              <polyline
                points={toPolylinePoints([
                  { lat: userPosition.lat, lng: userPosition.lng },
                  { lat: dest.lat, lng: dest.lng },
                ])}
                fill="none"
                stroke="#2563eb"
                strokeWidth={4}
                strokeDasharray="10 6"
                strokeLinecap="round"
              />
            );
          })()}

        {/* Historical / Previewed Trip Path */}
        {tripPreviewPath && tripPreviewPath.length >= 2 && (
          <polyline
            points={toPolylinePoints(tripPreviewPath)}
            fill="none"
            stroke="#059669"
            strokeWidth={4.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Major Saudi Cities Orientation Labels */}
        {SAUDI_LANDMARKS.map((city) => {
          const { x, y } = projectPoint(city);
          if (x < -40 || x > 1040 || y < -40 || y > 740) return null;
          return (
            <g key={city.name} transform={`translate(${x}, ${y})`}>
              <circle r="3" fill="#94a3b8" />
              <text
                y="-8"
                textAnchor="middle"
                fill="#64748b"
                fontSize="12"
                fontWeight="600"
              >
                {city.name}
              </text>
            </g>
          );
        })}

        {/* Cached Gas Stations */}
        {stations.map((station) => {
          const { x, y } = projectPoint(station);
          if (x < -60 || x > 1060 || y < -60 || y > 760) return null;
          const isSelected = station.id === selectedStationId;
          const isDest = isNavigating && station.id === activeDestinationId;
          const pinColor = isDest
            ? '#2563eb'
            : isSelected
              ? '#047857'
              : '#059669';

          return (
            <g
              key={station.id}
              transform={`translate(${x}, ${y})`}
              onClick={() => onSelectStation(station)}
              className="cursor-pointer"
            >
              <rect
                x="-68"
                y="-48"
                width="136"
                height="24"
                rx="8"
                fill={isDest || isSelected ? pinColor : '#ffffff'}
                stroke={isDest || isSelected ? '#ffffff' : '#cbd5e1'}
                strokeWidth="1.5"
              />
              <text
                y="-32"
                textAnchor="middle"
                fill={isDest || isSelected ? '#ffffff' : '#0f172a'}
                fontSize="12"
                fontWeight="700"
              >
                {station.name.length > 16
                  ? `${station.name.slice(0, 15)}…`
                  : station.name}
              </text>
              <circle
                r={isSelected || isDest ? 13 : 10}
                cy="-8"
                fill={pinColor}
                stroke="#ffffff"
                strokeWidth="2.5"
              />
            </g>
          );
        })}

        {/* Live Offline GPS User Marker */}
        {userPosition &&
          (() => {
            const { x, y } = projectPoint(userPosition);
            return (
              <g transform={`translate(${x}, ${y})`}>
                <circle r="24" fill="#3b82f6" fillOpacity="0.18" />
                <g transform={`rotate(${userPosition.heading ?? 0})`}>
                  <circle
                    r="11"
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <path d="M0 -7 L5 5 L0 2.5 L-5 5 Z" fill="#ffffff" />
                </g>
              </g>
            );
          })()}
      </svg>

      {/* Bottom Right Zoom & GPS Controls */}
      <div className="absolute bottom-24 sm:bottom-6 right-4 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            setFocusOnUser(true);
            onLocateGps();
          }}
          title="تحديد موقعي"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white hover:bg-slate-50 border border-slate-200 shadow-lg flex items-center justify-center text-blue-600 transition-colors"
        >
          <Crosshair className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setZoomFactor((z) => Math.min(8, z * 1.5))}
          aria-label="تكبير الخريطة"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white hover:bg-slate-50 border border-slate-200 shadow-lg flex items-center justify-center text-slate-800 transition-colors"
        >
          <Plus className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoomFactor((z) => {
              const next = Math.max(1, z / 1.5);
              if (next <= 1.05) setFocusOnUser(false);
              return next;
            });
          }}
          aria-label="تصغير الخريطة"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-white hover:bg-slate-50 border border-slate-200 shadow-lg flex items-center justify-center text-slate-800 transition-colors"
        >
          <Minus className="w-5 h-5" />
        </button>
      </div>

      {/* Offline Info Footer Card when not navigating */}
      {!isNavigating && userPosition && stations.length > 0 && (
        <div className="hidden sm:flex absolute bottom-6 left-1/2 -translate-x-1/2 z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-lg px-4 py-2 items-center gap-3 text-xs">
          <Fuel className="w-4 h-4 text-emerald-600 shrink-0" />
          {(() => {
            let best = stations[0];
            let minDist = haversineDistanceMeters(userPosition, best);
            for (let i = 1; i < stations.length; i++) {
              const d = haversineDistanceMeters(userPosition, stations[i]);
              if (d < minDist) {
                minDist = d;
                best = stations[i];
              }
            }
            return (
              <>
                <span className="text-slate-700 font-medium">
                  أقرب محطة لك الآن: <strong className="text-slate-900">{best.name}</strong>{' '}
                  ({formatDistanceAr(minDist)})
                </span>
                <button
                  type="button"
                  onClick={() => onSelectStation(best)}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1 transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>تحديد</span>
                </button>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};
