import React, { useEffect, useRef, useState } from 'react';
import { Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Clock,
  Compass,
  ExternalLink,
  Fuel,
  Loader2,
  MapPinOff,
  Radio,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { db } from '../firebase';
import { LiveShareDurationMode, LiveSharePublicState } from '../types/station';
import { CustomMapOverlay } from './CustomMapOverlay';
import { MapLayerOption, MapLayersButton } from './MapLayersButton';

type ViewerMapType = 'roadmap' | 'hybrid' | 'satellite' | 'terrain';

const VIEWER_MAP_LAYER_OPTIONS: readonly MapLayerOption<ViewerMapType>[] = [
  {
    id: 'roadmap',
    label: 'طرق حديثة',
    description: 'أحدث شبكة طرق وأسماء الشوارع',
  },
  {
    id: 'hybrid',
    label: 'هجين (قمر + طرق)',
    description: 'صور قمر صناعي مع الطرق والأسماء',
  },
  {
    id: 'satellite',
    label: 'قمر صناعي',
    description: 'صور جوية حديثة',
  },
  {
    id: 'terrain',
    label: 'تضاريس',
    description: 'المرتفعات والوديان مع الطرق',
  },
];

interface LiveShareViewerProps {
  shareId: string;
  isOnline: boolean;
  onOpenMainApp: () => void;
}

const CLEAN_VIEWER_STYLE: google.maps.MapTypeStyle[] = [
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

function isValidShareToken(token: string): boolean {
  return (
    typeof token === 'string' &&
    token.length >= 32 &&
    token.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(token)
  );
}

function formatAgoAr(updatedAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSec < 5) return 'الآن';
  if (diffSec < 60) return `منذ ${diffSec} ثانية`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const hrs = Math.floor(mins / 60);
  return `منذ ${hrs} ساعة`;
}

function formatRemainingAr(expiresAtMs: number | null, nowMs: number): string {
  if (expiresAtMs === null) return 'مفتوحة حتى الإيقاف اليدوي';
  const diff = Math.max(0, expiresAtMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0
    ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`;
}

function getAccuracyMeta(accuracy: number): {
  label: string;
  toneClass: string;
} {
  const m = Math.round(accuracy);
  if (m <= 20) {
    return {
      label: `دقة عالية (±${m} م)`,
      toneClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    };
  }
  if (m <= 65) {
    return {
      label: `دقة متوسطة (±${m} م)`,
      toneClass: 'text-blue-700 bg-blue-50 border-blue-200',
    };
  }
  return {
    label: `دقة تقريبية (±${m} م)`,
    toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
  };
}

const ViewerMapController: React.FC<{
  lat: number;
  lng: number;
  follow: boolean;
  showTraffic: boolean;
  recenterToken: number;
  onUserDrag: () => void;
}> = ({ lat, lng, follow, showTraffic, recenterToken, onUserDrag }) => {
  const map = useMap();
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      onUserDrag();
    });
    return () => listener.remove();
  }, [map, onUserDrag]);

  useEffect(() => {
    if (!map) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new google.maps.TrafficLayer();
    }
    trafficLayerRef.current.setMap(showTraffic ? map : null);
  }, [map, showTraffic]);

  useEffect(() => {
    return () => {
      if (trafficLayerRef.current) {
        trafficLayerRef.current.setMap(null);
        trafficLayerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!map || !follow) return;
    map.panTo({ lat, lng });
    const z = map.getZoom();
    if (typeof z === 'number' && z < 15) {
      map.setZoom(16);
    }
  }, [map, lat, lng, follow, recenterToken]);

  return null;
};

export const LiveShareViewer: React.FC<LiveShareViewerProps> = ({
  shareId,
  isOnline,
  onOpenMainApp,
}) => {
  const [status, setStatus] = useState<
    'loading' | 'active' | 'expired_or_stopped' | 'invalid' | 'network_error'
  >(() => (isValidShareToken(shareId) ? 'loading' : 'invalid'));
  const [liveData, setLiveData] = useState<LiveSharePublicState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [follow, setFollow] = useState(true);
  const [recenterToken, setRecenterToken] = useState(0);
  const [mapType, setMapType] = useState<ViewerMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setLiveData((prev) => {
        if (prev && prev.expiresAtMs !== null && current >= prev.expiresAtMs) {
          setStatus('expired_or_stopped');
          return null;
        }
        return prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isValidShareToken(shareId)) {
      setStatus('invalid');
      setLiveData(null);
      return;
    }

    setStatus('loading');
    const docRef = doc(db, 'liveShares', shareId);
    const unsubscribe = onSnapshot(
      docRef,
      (snap) => {
        if (!snap.exists()) {
          setLiveData(null);
          setStatus('expired_or_stopped');
          return;
        }
        const raw = snap.data() as {
          lat?: number;
          lng?: number;
          accuracy?: number;
          heading?: number | null;
          speedKmh?: number | null;
          durationMode?: LiveShareDurationMode;
          isActive?: boolean;
          expiresAt?: { toMillis?: () => number } | null;
          createdAt?: { toMillis?: () => number } | null;
          updatedAt?: { toMillis?: () => number } | null;
        };

        if (
          raw.isActive !== true ||
          typeof raw.lat !== 'number' ||
          typeof raw.lng !== 'number'
        ) {
          setLiveData(null);
          setStatus('expired_or_stopped');
          return;
        }

        const expiresAtMs = raw.expiresAt?.toMillis
          ? raw.expiresAt.toMillis()
          : null;
        if (expiresAtMs !== null && Date.now() >= expiresAtMs) {
          setLiveData(null);
          setStatus('expired_or_stopped');
          return;
        }

        setLiveData({
          shareId,
          lat: raw.lat,
          lng: raw.lng,
          accuracy: typeof raw.accuracy === 'number' ? raw.accuracy : 50,
          heading: typeof raw.heading === 'number' ? raw.heading : null,
          speedKmh: typeof raw.speedKmh === 'number' ? raw.speedKmh : null,
          durationMode: raw.durationMode ?? '1h',
          isActive: true,
          expiresAtMs,
          createdAtMs: raw.createdAt?.toMillis
            ? raw.createdAt.toMillis()
            : Date.now(),
          updatedAtMs: raw.updatedAt?.toMillis
            ? raw.updatedAt.toMillis()
            : Date.now(),
        });
        setStatus('active');
      },
      (err) => {
        const msg = err.message.toLowerCase();
        if (msg.includes('permission') || msg.includes('insufficient')) {
          setLiveData(null);
          setStatus('expired_or_stopped');
        } else {
          setStatus('network_error');
        }
      }
    );

    return () => unsubscribe();
  }, [shareId]);

  const accuracyMeta = liveData
    ? getAccuracyMeta(liveData.accuracy)
    : null;

  return (
    <div className="h-dvh w-screen flex flex-col overflow-hidden bg-slate-50">
      {/* Header */}
      <header className="min-h-14 py-2 px-3 sm:px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Fuel className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
              متابعة الموقع المباشر — محطات جي اويل
            </h1>
            <p className="text-[11px] text-slate-500 truncate leading-tight">
              {status === 'active'
                ? 'البث المباشر نشط · يتحدث تلقائياً مع الحركة'
                : 'رابط مشاركة موقع خاص'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status === 'active' && (
            <MapLayersButton
              options={VIEWER_MAP_LAYER_OPTIONS}
              value={mapType}
              onChange={setMapType}
              showTraffic={showTraffic}
              onToggleTraffic={() => setShowTraffic((v) => !v)}
            />
          )}
          <button
            type="button"
            onClick={onOpenMainApp}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            خريطة المحطات
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 relative">
        {!isOnline && (
          <div className="absolute top-3 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 bg-amber-900 text-amber-50 px-4 py-2 rounded-xl shadow-lg text-xs flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>انقطع الاتصال بالإنترنت — ستعود التحديثات تلقائياً فور عودة الشبكة.</span>
          </div>
        )}

        {status === 'loading' ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center space-y-3">
            <Loader2 className="w-9 h-9 text-blue-600 animate-spin" />
            <p className="text-sm font-bold text-slate-800">
              جاري التحقق من رابط المشاركة المباشر...
            </p>
          </div>
        ) : status === 'invalid' || status === 'expired_or_stopped' ? (
          <div className="h-full w-full flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-xl p-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
                {status === 'invalid' ? (
                  <ShieldAlert className="w-7 h-7" />
                ) : (
                  <MapPinOff className="w-7 h-7" />
                )}
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                {status === 'invalid'
                  ? 'رابط المشاركة غير صالح'
                  : 'انتهت صلاحية رابط المشاركة'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {status === 'invalid'
                  ? 'هذا الرابط غير مكتمل أو غير صحيح، ولا يمكن عرض أي موقع بدون رابط صالح.'
                  : 'تم إيقاف مشاركة الموقع من قِبل صاحبه أو انتهت المدة المحددة للرابط.'}
              </p>
              <button
                type="button"
                onClick={onOpenMainApp}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                فتح تطبيق محطات جي اويل
              </button>
            </div>
          </div>
        ) : status === 'network_error' && !liveData ? (
          <div className="h-full w-full flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-xl p-6 text-center space-y-3">
              <WifiOff className="w-10 h-10 text-amber-600 mx-auto" />
              <h2 className="text-base font-bold text-slate-900">
                تعذر الاتصال بخدمة التتبع المباشر
              </h2>
              <p className="text-xs text-slate-600">
                تأكد من اتصال الإنترنت، وسيتم التحديث تلقائياً عند استقرار الشبكة.
              </p>
            </div>
          </div>
        ) : liveData ? (
          <>
            <GoogleMap
              defaultCenter={{ lat: liveData.lat, lng: liveData.lng }}
              defaultZoom={16}
              mapTypeId={mapType}
              styles={mapType === 'roadmap' ? CLEAN_VIEWER_STYLE : undefined}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <ViewerMapController
                lat={liveData.lat}
                lng={liveData.lng}
                follow={follow}
                showTraffic={showTraffic}
                recenterToken={recenterToken}
                onUserDrag={() => setFollow(false)}
              />

              <CustomMapOverlay
                position={{ lat: liveData.lat, lng: liveData.lng }}
                zIndex={60}
                anchor="center"
              >
                <div className="flex flex-col items-center select-none pointer-events-none">
                  <div className="px-2.5 py-1 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-lg mb-1.5 whitespace-nowrap border border-white/20">
                    الموقع المباشر الآن
                  </div>
                  <div className="w-14 h-14 rounded-full bg-blue-500/20 border border-blue-400/40 flex items-center justify-center">
                    <div
                      className="w-9 h-9 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center transition-transform duration-300"
                      style={{
                        transform: `rotate(${liveData.heading ?? 0}deg)`,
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
                </div>
              </CustomMapOverlay>
            </GoogleMap>

            {/* Bottom Live Tracking Telemetry Card */}
            <div className="pointer-events-none absolute bottom-4 inset-x-3 sm:inset-x-4 z-30 flex flex-col items-center gap-2.5">
              {!follow && (
                <button
                  type="button"
                  onClick={() => {
                    setFollow(true);
                    setRecenterToken((t) => t + 1);
                  }}
                  className="pointer-events-auto min-h-[42px] px-4 py-2 rounded-xl bg-white text-slate-900 font-semibold text-xs sm:text-sm shadow-lg border border-slate-200 flex items-center gap-1.5 hover:bg-slate-50 transition-colors"
                >
                  <Compass className="w-4 h-4 text-blue-600" />
                  <span>إعادة التمركز على الموقع المباشر</span>
                </button>
              )}

              <div className="pointer-events-auto w-full max-w-xl bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Radio className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900">
                        الموقع يتحدث تلقائياً الآن
                      </div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          آخر تحديث: {formatAgoAr(liveData.updatedAtMs, nowMs)} (
                          {new Date(liveData.updatedAtMs).toLocaleTimeString(
                            'ar-SA',
                            {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            }
                          )}
                          )
                        </span>
                      </div>
                    </div>
                  </div>

                  {accuracyMeta && (
                    <span
                      className={`px-2.5 py-1 rounded-xl border text-xs font-semibold font-mono-num ${accuracyMeta.toneClass}`}
                    >
                      {accuracyMeta.label}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                  <div>
                    <div className="text-slate-500">الإحداثيات</div>
                    <div
                      className="font-bold text-slate-900 font-mono-num truncate"
                      dir="ltr"
                    >
                      {liveData.lat.toFixed(5)}, {liveData.lng.toFixed(5)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">صلاحية الرابط</div>
                    <div className="font-bold text-slate-900 font-mono-num truncate">
                      {formatRemainingAr(liveData.expiresAtMs, nowMs)}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-center justify-end">
                    <a
                      href={`https://maps.google.com/?q=${liveData.lat.toFixed(
                        6
                      )},${liveData.lng.toFixed(6)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح في الخرائط</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </main>

      <footer className="bg-white border-t border-slate-200 px-3 py-1.5 text-center text-[11px] sm:text-xs font-medium text-slate-600 shrink-0 z-20">
        محطات جي اويل · تم إنشاء التطبيق بواسطة المهندس يوسف هاني سمير عزالدين
      </footer>
    </div>
  );
};
