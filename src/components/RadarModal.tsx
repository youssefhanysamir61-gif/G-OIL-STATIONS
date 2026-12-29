import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Crosshair,
  MapPin,
  Plus,
  Radar,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { GpsPosition, LatLng, SpeedRadar } from '../types/station';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';
import { formatMisterName } from '../utils/directionsAr';
import {
  speakArabicNativeOrWeb,
  stopArabicSpeechNativeOrWeb,
} from '../utils/platform';

interface RadarModalProps {
  isOpen: boolean;
  onClose: () => void;
  canManage: boolean;
  radars: SpeedRadar[];
  radarsError: string | null;
  isRefreshing: boolean;
  radarAlertEnabled: boolean;
  onToggleRadarAlert: (enabled: boolean) => void;
  currentPosition: GpsPosition | null;
  pickedCoords: LatLng | null;
  userName?: string;
  onRequestPickFromMap: () => void;
  onRefreshNearby: (pos: LatLng) => void;
  onAddRadar: (input: {
    lat: number;
    lng: number;
    speedLimitKmh: number;
    recommendedSpeedKmh: number;
    label?: string;
  }) => Promise<SpeedRadar | null>;
  onDeleteRadar: (id: string) => Promise<void>;
  onFocusRadar: (radar: SpeedRadar) => void;
}

const SPEED_PRESETS = [60, 80, 90, 100, 120];

export const RadarModal: React.FC<RadarModalProps> = ({
  isOpen,
  onClose,
  canManage,
  radars,
  radarsError,
  isRefreshing,
  radarAlertEnabled,
  onToggleRadarAlert,
  currentPosition,
  pickedCoords,
  userName = '',
  onRequestPickFromMap,
  onRefreshNearby,
  onAddRadar,
  onDeleteRadar,
  onFocusRadar,
}) => {
  const [label, setLabel] = useState('');
  const [speedLimit, setSpeedLimit] = useState(60);
  const [recommendedSpeed, setRecommendedSpeed] = useState(55);
  const [coords, setCoords] = useState<LatLng | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  useEffect(() => {
    if (pickedCoords) {
      setCoords(pickedCoords);
      setFormError(null);
    }
  }, [pickedCoords]);

  useEffect(() => {
    if (!isOpen) {
      stopArabicSpeechNativeOrWeb();
      setIsTestingVoice(false);
      setFormError(null);
    }
  }, [isOpen]);

  const sortedRadars = useMemo(() => {
    const list = radars.map((r) => ({
      radar: r,
      distance: currentPosition
        ? haversineDistanceMeters(currentPosition, r)
        : null,
    }));
    list.sort((a, b) => {
      if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
      if (a.distance !== null) return -1;
      if (b.distance !== null) return 1;
      return b.radar.createdAt - a.radar.createdAt;
    });
    return list;
  }, [radars, currentPosition]);

  if (!isOpen) return null;

  const handleSpeedPreset = (limitVal: number) => {
    setSpeedLimit(limitVal);
    setRecommendedSpeed(Math.max(20, limitVal - 5));
  };

  const handleUseCurrentGps = () => {
    if (!currentPosition) {
      setFormError('لم يتم تحديد موقعك الحالي بعد. فعّل الموقع أو حدد من الخريطة.');
      return;
    }
    setCoords({ lat: currentPosition.lat, lng: currentPosition.lng });
    setFormError(null);
  };

  const handlePreviewRadarVoice = () => {
    if (isTestingVoice) {
      stopArabicSpeechNativeOrWeb();
      setIsTestingVoice(false);
      return;
    }
    const buddyName = formatMisterName(userName) || 'مستر هاني';
    const phrase = `خلي بالك يا ${buddyName}! فيه رادار بعد تلاتمية متر، هدّي وامشي على ${recommendedSpeed} كيلو عشان تبقى في الأمان!`;
    void speakArabicNativeOrWeb({
      text: phrase,
      volume: 1,
      onStart: () => setIsTestingVoice(true),
      onEnd: () => setIsTestingVoice(false),
      onError: () => setIsTestingVoice(false),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError(null);

    if (!coords) {
      setFormError('يرجى تحديد موقع الرادار باستخدام موقعك الحالي أو من الخريطة.');
      return;
    }
    if (speedLimit < 20 || speedLimit > 180) {
      setFormError('السرعة المقررة يجب أن تكون بين 20 و 180 كم/س.');
      return;
    }
    if (recommendedSpeed < 15 || recommendedSpeed > 175) {
      setFormError('السرعة المنصوح بها يجب أن تكون بين 15 و 175 كم/س.');
      return;
    }

    setSaving(true);
    try {
      const added = await onAddRadar({
        lat: coords.lat,
        lng: coords.lng,
        speedLimitKmh: speedLimit,
        recommendedSpeedKmh: recommendedSpeed,
        label: label.trim() || undefined,
      });
      if (added) {
        setLabel('');
        setCoords(null);
        setFormError(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="radar-modal-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-red-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-700 flex items-center justify-center shrink-0">
              <Radar className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="radar-modal-title" className="text-base font-bold leading-tight">
                كاشف الرادار وتنبيه السرعة
              </h2>
              <p className="text-xs text-red-100">
                ينبّهك بصوت صاحبك: «امشي على {recommendedSpeed} كيلو»
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الرادار"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-100 hover:text-white hover:bg-red-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-sm">
          {/* Driver Voice Alert Toggle & Test */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  التنبيه الصوتي عند الاقتراب من رادار
                </div>
                <p className="text-xs text-slate-600">
                  يخرج الصوت تلقائياً قبل الرادار ويخفض موسيقى الطريق مؤقتاً.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={radarAlertEnabled}
                onClick={() => onToggleRadarAlert(!radarAlertEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  radarAlertEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    radarAlertEnabled ? '-translate-x-6' : '-translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePreviewRadarVoice}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  isTestingVoice
                    ? 'bg-slate-900 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {isTestingVoice ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>إيقاف</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 shrink-0" />
                    <span>اسمع تنبيه الرادار ({recommendedSpeed} كم/س)</span>
                  </>
                )}
              </button>
              {currentPosition && (
                <button
                  type="button"
                  disabled={isRefreshing}
                  onClick={() =>
                    onRefreshNearby({
                      lat: currentPosition.lat,
                      lng: currentPosition.lng,
                    })
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isRefreshing ? 'animate-spin' : ''
                    }`}
                  />
                  <span>تحديث الرادارات القريبة</span>
                </button>
              )}
            </div>
          </div>

          {radarsError && (
            <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {radarsError}
            </p>
          )}

          {/* Admin-only Add New Radar Form */}
          {canManage && (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="rounded-2xl border-2 border-red-200 bg-red-50/40 p-3.5 space-y-3"
            >
              <div className="flex items-center gap-2 font-extrabold text-red-900 text-xs sm:text-sm">
                <Plus className="w-4 h-4 shrink-0" />
                <span>إضافة رادار جديد (للأدمن فقط)</span>
              </div>

              <div>
                <label
                  htmlFor="radar-label"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  اسم أو مكان الرادار (اختياري)
                </label>
                <input
                  id="radar-label"
                  type="text"
                  maxLength={100}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="مثال: رادار طريق الملك فهد"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-700">
                  سرعة الرادار المقررة (كم/س)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SPEED_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSpeedPreset(preset)}
                      className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold font-mono-num border transition-colors ${
                        speedLimit === preset
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    سرعة الرادار
                    <input
                      type="number"
                      min={20}
                      max={180}
                      value={speedLimit}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSpeedLimit(val);
                        if (Number.isFinite(val)) {
                          setRecommendedSpeed(Math.max(15, val - 5));
                        }
                      }}
                      className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num font-bold text-slate-900"
                    />
                  </label>
                  <label className="block text-[11px] font-semibold text-emerald-800">
                    يقول للسائق امشي على
                    <input
                      type="number"
                      min={15}
                      max={175}
                      value={recommendedSpeed}
                      onChange={(e) => setRecommendedSpeed(Number(e.target.value))}
                      className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-emerald-400 bg-emerald-50 text-sm font-mono-num font-bold text-emerald-900"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleUseCurrentGps}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Crosshair className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>موقعي الحالي</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRequestPickFromMap}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>تحديد من الخريطة</span>
                  </button>
                </div>
                {coords && (
                  <p className="text-[11px] font-mono-num text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 text-center" dir="ltr">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </p>
                )}
              </div>

              {formError && (
                <p className="text-xs font-bold text-red-700 bg-red-100 border border-red-200 rounded-lg px-2.5 py-1.5">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{saving ? 'جاري حفظ الرادار...' : 'حفظ الرادار للجميع'}</span>
              </button>
            </form>
          )}

          {/* List of Active Radars */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-slate-800">
                الرادارات المسجّلة والقريبة ({sortedRadars.length})
              </h3>
            </div>

            {sortedRadars.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-600">
                لا توجد رادارات مسجّلة في محيطك حالياً.
                {canManage
                  ? ' يمكنك إضافة رادار جديد من النموذج أعلاه ليصل التنبيه لجميع السائقين.'
                  : ' عند اقترابك من أي رادار مسجّل على الخرائط سيصلك التنبيه الصوتي فوراً.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pl-0.5">
                {sortedRadars.map(({ radar, distance }) => (
                  <div
                    key={radar.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 flex items-center justify-between gap-2.5 hover:border-red-200 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onFocusRadar(radar);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-right"
                    >
                      <div className="w-10 h-10 rounded-full border-[3px] border-red-600 bg-white text-slate-900 flex items-center justify-center font-mono-num font-extrabold text-xs shrink-0">
                        {radar.speedLimitKmh}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <Camera className="w-3 h-3 text-red-600 shrink-0" />
                          <span className="truncate">
                            {radar.label || 'رادار سرعة'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-bold text-emerald-700">
                            امشي على {radar.recommendedSpeedKmh} كم/س
                          </span>
                          {distance !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">
                                {formatDistanceAr(distance)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {radar.source === 'admin' ? 'إدارة' : 'خرائط عامة'}
                          </span>
                        </div>
                      </div>
                    </button>
                    {canManage && radar.source === 'admin' && (
                      <button
                        type="button"
                        onClick={() => void onDeleteRadar(radar.id)}
                        aria-label="حذف الرادار"
                        title="حذف الرادار"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            تعتمد تنبيهات الرادار على مواقع الكاميرات المسجّلة في قاعدة التطبيق والخرائط العامة، ولا تقوم بمسح إشارات الرادار اللاسلكية.
          </p>
        </div>
      </div>
    </div>
  );
};
