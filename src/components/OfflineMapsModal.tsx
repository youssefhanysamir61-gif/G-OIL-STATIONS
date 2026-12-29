import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Compass,
  Crosshair,
  Download,
  Map as MapIcon,
  Navigation,
  Route as RouteIcon,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  GasStation,
  GpsPosition,
  OfflineRegionPack,
  SavedOfflineRoute,
} from '../types/station';
import {
  RegionTemplate,
  SAUDI_REGION_TEMPLATES,
} from '../hooks/useOfflineMaps';
import {
  computeBearing,
  formatDistanceAr,
  formatDurationAr,
  haversineDistanceMeters,
} from '../utils/geo';

interface OfflineMapsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isOnline: boolean;
  forceOfflineMapView: boolean;
  onToggleOfflineMapView: () => void;
  currentPosition: GpsPosition | null;
  stations: GasStation[];
  downloadedRegions: OfflineRegionPack[];
  savedRoutes: SavedOfflineRoute[];
  onDownloadRegion: (template: RegionTemplate) => void;
  onRemoveRegion: (id: string) => void;
  onDeleteSavedRoute: (id: string) => void;
  onLocateGps: () => void;
  onOpenSavedRoute: (route: SavedOfflineRoute) => void;
  onPreviewRegion: (pack: OfflineRegionPack) => void;
}

function getArabicDirection(bearing: number): string {
  const dirs = [
    'الشمال',
    'الشمال الشرقي',
    'الشرق',
    'الجنوب الشرقي',
    'الجنوب',
    'الجنوب الغربي',
    'الغرب',
    'الشمال الغربي',
  ];
  return dirs[Math.round(bearing / 45) % 8];
}

export const OfflineMapsModal: React.FC<OfflineMapsModalProps> = ({
  isOpen,
  onClose,
  isOnline,
  forceOfflineMapView,
  onToggleOfflineMapView,
  currentPosition,
  stations,
  downloadedRegions,
  savedRoutes,
  onDownloadRegion,
  onRemoveRegion,
  onDeleteSavedRoute,
  onLocateGps,
  onOpenSavedRoute,
  onPreviewRegion,
}) => {
  const nearestStation = useMemo(() => {
    if (!currentPosition || stations.length === 0) return null;
    let best = stations[0];
    let minDist = haversineDistanceMeters(currentPosition, {
      lat: best.lat,
      lng: best.lng,
    });
    for (let i = 1; i < stations.length; i++) {
      const d = haversineDistanceMeters(currentPosition, {
        lat: stations[i].lat,
        lng: stations[i].lng,
      });
      if (d < minDist) {
        minDist = d;
        best = stations[i];
      }
    }
    const bearing = computeBearing(currentPosition, {
      lat: best.lat,
      lng: best.lng,
    });
    return {
      station: best,
      distanceMeters: minDist,
      direction: getArabicDirection(bearing),
    };
  }, [currentPosition, stations]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-maps-title"
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
              <WifiOff className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="offline-maps-title" className="text-base font-bold leading-tight">
                الخرائط والطرق بدون إنترنت
              </h2>
              <p className="text-xs text-slate-300">
                تحميل خرائط المناطق، تحديد الموقع المباشر، وعرض الطرق المحفوظة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الخرائط بدون إنترنت"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto">
          {/* Offline GPS Locator + Map View Toggle */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-blue-600" />
                  <span>تحديد موقعك بدون إنترنت عبر الأقمار الصناعية</span>
                </div>
                <p className="text-xs text-blue-800/80 mt-0.5">
                  يعمل عبر الأقمار الصناعية للهاتف حتى في المناطق التي لا تتوفر فيها شبكة إنترنت.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold ${
                  isOnline
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {isOnline ? 'متصل بالإنترنت' : 'وضع عدم الاتصال'}
              </span>
            </div>

            {currentPosition ? (
              <div className="bg-white rounded-xl border border-blue-100 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500">الإحداثيات الحالية: </span>
                  <span className="font-bold text-slate-900 font-mono-num" dir="ltr">
                    {currentPosition.lat.toFixed(5)}, {currentPosition.lng.toFixed(5)}
                  </span>
                  {currentPosition.accuracy && (
                    <span className="text-slate-500 mr-2 font-mono-num">
                      (دقة ±{Math.round(currentPosition.accuracy)} م)
                    </span>
                  )}
                </div>
                {nearestStation && (
                  <div className="text-emerald-800 font-semibold">
                    أقرب محطة: {nearestStation.station.name} ·{' '}
                    {formatDistanceAr(nearestStation.distanceMeters)} باتجاه{' '}
                    {nearestStation.direction}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-blue-100 p-2.5 text-xs text-slate-600">
                اضغط «تحديد موقعي الآن» لقراءة موقعك المباشر.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onLocateGps}
                className="flex-1 min-w-[170px] min-h-[44px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Crosshair className="w-4 h-4 shrink-0" />
                <span>تحديد موقعي الآن</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleOfflineMapView();
                  onClose();
                }}
                className={`flex-1 min-w-[170px] min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  forceOfflineMapView
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                }`}
              >
                <MapIcon className="w-4 h-4 shrink-0" />
                <span>
                  {forceOfflineMapView
                    ? 'العودة للخريطة الحية'
                    : 'فتح الخريطة بدون إنترنت'}
                </span>
              </button>
            </div>
          </div>

          {/* Regional Map Packs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-emerald-600" />
                <span>تحميل خريطة المنطقة ({downloadedRegions.length} محملة)</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono-num">
                إجمالي المحطات المحفوظة: {stations.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAUDI_REGION_TEMPLATES.map((tpl) => {
                const downloaded = downloadedRegions.find((r) => r.id === tpl.id);
                const liveInRegionCount = stations.filter(
                  (s) =>
                    s.lat >= tpl.bounds.south &&
                    s.lat <= tpl.bounds.north &&
                    s.lng >= tpl.bounds.west &&
                    s.lng <= tpl.bounds.east
                ).length;

                return (
                  <div
                    key={tpl.id}
                    className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${
                      downloaded
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900 leading-snug">
                          {tpl.name}
                        </h4>
                        {downloaded && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 font-mono-num">
                        {liveInRegionCount} محطة داخل المنطقة
                        {downloaded
                          ? ` · تم التحميل ${new Date(
                              downloaded.downloadedAt
                            ).toLocaleDateString('ar-SA')}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onDownloadRegion(tpl)}
                        className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                          downloaded
                            ? 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{downloaded ? 'تحديث البيانات' : 'تحميل المنطقة'}</span>
                      </button>

                      {downloaded && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onPreviewRegion(downloaded);
                              onClose();
                            }}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                          >
                            عرض
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveRegion(downloaded.id)}
                            aria-label={`حذف خريطة ${tpl.name}`}
                            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Saved Offline Routes */}
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <RouteIcon className="w-4 h-4 text-blue-600" />
                <span>الطرق المحفوظة ({savedRoutes.length})</span>
              </h3>
              <span className="text-xs text-slate-500">
                تُحفظ تلقائياً عند بدء أي توجيه
              </span>
            </div>

            {savedRoutes.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                لا توجد طرق محفوظة بعد. عند بدء التوجيه لأي محطة، سيتم حفظ الطريق تلقائياً لتتمكن من عرضه بدون إنترنت لاحقاً.
              </div>
            ) : (
              <div className="space-y-2">
                {savedRoutes.map((route) => (
                  <div
                    key={route.id}
                    className="p-3 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        الطريق إلى {route.stationName}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 font-mono-num">
                        {formatDistanceAr(route.totalDistanceMeters)} ·{' '}
                        {formatDurationAr(route.totalDurationMillis)} ·{' '}
                        {route.steps.length} خطوة توجيه
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSavedRoute(route);
                          onClose();
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>فتح المسار</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedRoute(route.id)}
                        aria-label={`حذف طريق ${route.stationName}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
