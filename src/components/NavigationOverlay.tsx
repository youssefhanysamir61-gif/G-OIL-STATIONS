import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Music,
  Navigation,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import type { ActiveRadarAlert } from '../hooks/useSpeedRadars';
import { ActiveRouteData, GasStation, GpsPosition } from '../types/station';
import {
  formatDistanceAr,
  formatDurationAr,
  formatEtaTimeAr,
} from '../utils/geo';
import { ensureArabicInstruction } from '../utils/directionsAr';
import { isPlayStoreBuild } from '../utils/platform';

interface NavigationOverlayProps {
  station: GasStation;
  routeData: ActiveRouteData | null;
  routeLoading: boolean;
  routeError: string | null;
  onRetryRoute: () => void;
  currentPosition: GpsPosition | null;
  remainingMeters: number;
  remainingDurationMillis: number;
  progressPercent: number;
  activeStepIndex: number;
  hasArrived: boolean;
  followCamera: boolean;
  onRecenter: () => void;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  voiceEnabled: boolean;
  voiceVolume: number;
  isSpeaking: boolean;
  onToggleVoice: () => void;
  onChangeVoiceVolume: (volume: number) => void;
  onRepeatVoice: () => void;
  musicEnabled?: boolean;
  isMusicPlaying?: boolean;
  musicVolume?: number;
  onToggleMusic?: () => void;
  onChangeMusicVolume?: (volume: number) => void;
  activeRadarAlert?: ActiveRadarAlert | null;
  onOpenRadars?: () => void;
  onOpenArMode?: () => void;
  onStopNavigation: () => void;
  onOpenSos?: () => void;
  isOnline?: boolean;
}

function renderManeuverIcon(maneuver: string) {
  const m = (maneuver || '').toUpperCase();
  if (m.includes('UTURN') || m.includes('U_TURN')) {
    return <RotateCcw className="w-7 h-7 text-white shrink-0" />;
  }
  if (m.includes('SLIGHT_RIGHT') || m.includes('KEEP_RIGHT')) {
    return <CornerUpRight className="w-7 h-7 text-white shrink-0" />;
  }
  if (m.includes('SLIGHT_LEFT') || m.includes('KEEP_LEFT')) {
    return <CornerUpLeft className="w-7 h-7 text-white shrink-0" />;
  }
  if (m.includes('RIGHT')) {
    return <ArrowRight className="w-7 h-7 text-white shrink-0" />;
  }
  if (m.includes('LEFT')) {
    return <ArrowLeft className="w-7 h-7 text-white shrink-0" />;
  }
  if (m.includes('DESTINATION') || m.includes('ARRIVE')) {
    return <Flag className="w-7 h-7 text-white shrink-0" />;
  }
  return <ArrowUp className="w-7 h-7 text-white shrink-0" />;
}

export const NavigationOverlay: React.FC<NavigationOverlayProps> = ({
  station,
  routeData,
  routeLoading,
  routeError,
  onRetryRoute,
  currentPosition,
  remainingMeters,
  remainingDurationMillis,
  progressPercent,
  activeStepIndex,
  hasArrived,
  followCamera,
  onRecenter,
  isSimulating,
  onToggleSimulation,
  voiceEnabled,
  voiceVolume,
  isSpeaking,
  onToggleVoice,
  onChangeVoiceVolume,
  onRepeatVoice,
  musicEnabled = true,
  isMusicPlaying = false,
  musicVolume = 0.55,
  onToggleMusic,
  onChangeMusicVolume,
  activeRadarAlert = null,
  onOpenRadars,
  onOpenArMode,
  onStopNavigation,
  onOpenSos,
  isOnline = true,
}) => {
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

  const currentStep =
    routeData && routeData.steps.length > 0
      ? routeData.steps[Math.min(activeStepIndex, routeData.steps.length - 1)]
      : null;

  return (
    <>
      {/* Top Turn-by-Turn Maneuver HUD */}
      <div className="pointer-events-none absolute top-3 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-[420px] z-30 flex flex-col gap-2">
        {hasArrived ? (
          <div className="pointer-events-auto bg-emerald-700 text-white rounded-2xl shadow-xl border border-emerald-500 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                <Flag className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold truncate">
                  وصلت إلى {station.name}
                </p>
                <p className="text-xs text-emerald-100">
                  تمت المتابعة بنجاح حتى موقع المحطة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onStopNavigation}
              className="min-h-[44px] px-4 py-2 bg-white text-emerald-800 font-bold text-sm rounded-xl hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
            >
              إنهاء
            </button>
          </div>
        ) : routeLoading && !routeData ? (
          <div className="pointer-events-auto bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Navigation className="w-5 h-5 text-emerald-400 animate-spin" />
              <span className="text-sm font-medium">
                جاري حساب أفضل مسار إلى {station.name}...
              </span>
            </div>
            <button
              type="button"
              onClick={onStopNavigation}
              className="min-h-[40px] px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 rounded-lg whitespace-nowrap"
            >
              إلغاء
            </button>
          </div>
        ) : routeError ? (
          <div className="pointer-events-auto bg-red-900/95 backdrop-blur-md text-white rounded-2xl shadow-xl p-4 flex items-center justify-between gap-3">
            <p className="text-sm">{routeError}</p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRetryRoute}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white text-red-900 rounded-lg whitespace-nowrap"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={onStopNavigation}
                className="min-h-[40px] px-3 py-1.5 text-xs bg-red-800 rounded-lg whitespace-nowrap"
              >
                إغلاق
              </button>
            </div>
          </div>
        ) : currentStep ? (
          <div className="pointer-events-auto bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-xl border border-slate-700/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                  {renderManeuverIcon(currentStep.maneuver)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-emerald-300 font-mono-num">
                    <span>{formatDistanceAr(currentStep.distanceMeters)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      خطوة {activeStepIndex + 1} من {routeData?.steps.length ?? 1}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-semibold leading-snug text-white line-clamp-2 mt-0.5">
                    {ensureArabicInstruction(
                      currentStep.instructions,
                      currentStep.maneuver,
                      station.name
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onRepeatVoice}
                  aria-label="إعادة النطق الصوتي للتوجيه"
                  title="إعادة النطق الصوتي للتوجيه"
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 transition-colors ${
                    isSpeaking ? 'text-emerald-400' : 'text-slate-200'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowVoiceSettings((v) => !v)}
                  aria-label="التحكم في مستوى صوت المرشد"
                  title="التحكم في مستوى صوت المرشد"
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl transition-colors ${
                    showVoiceSettings
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                {onToggleMusic && (
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    aria-label={
                      isMusicPlaying
                        ? 'إيقاف موسيقى الطريق'
                        : 'تشغيل موسيقى الطريق'
                    }
                    title={
                      isMusicPlaying
                        ? 'موسيقى الطريق شغالة — اضغط للإيقاف'
                        : 'تشغيل موسيقى الطريق في المسافات الطويلة'
                    }
                    className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl transition-colors ${
                      isMusicPlaying
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : musicEnabled
                          ? 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-500'
                    }`}
                  >
                    <Music className="w-4 h-4" />
                  </button>
                )}
                {onOpenRadars && (
                  <button
                    type="button"
                    onClick={onOpenRadars}
                    aria-label="الرادارات وتنبيه السرعة"
                    title="الرادارات وتنبيه السرعة"
                    className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl transition-colors ${
                      activeRadarAlert
                        ? 'bg-red-600 text-white animate-pulse'
                        : 'bg-slate-800 hover:bg-slate-700 text-red-400'
                    }`}
                  >
                    <Radar className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleVoice}
                  aria-label={voiceEnabled ? 'كتم التوجيه الصوتي' : 'تفعيل التوجيه الصوتي'}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  {voiceEnabled ? (
                    <Volume2 className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-5 h-5 text-slate-400" />
                  )}
                </button>
              </div>
            </div>

            {showVoiceSettings && (
              <div className="pt-2.5 border-t border-slate-800 space-y-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <span className="text-slate-300 font-medium whitespace-nowrap w-20">
                    صوت التوجيه
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(voiceVolume * 100)}
                    onChange={(e) => onChangeVoiceVolume(Number(e.target.value) / 100)}
                    aria-label="مستوى صوت المرشد الصوتي العربي"
                    className="flex-1 accent-emerald-500 cursor-pointer"
                  />
                  <span className="font-mono-num text-emerald-300 font-bold w-10 text-left">
                    {Math.round(voiceVolume * 100)}%
                  </span>
                </div>
                {onChangeMusicVolume && (
                  <div className="flex items-center gap-3">
                    <span className="text-slate-300 font-medium whitespace-nowrap w-20">
                      موسيقى الطريق
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(musicVolume * 100)}
                      onChange={(e) =>
                        onChangeMusicVolume(Number(e.target.value) / 100)
                      }
                      aria-label="مستوى صوت موسيقى الطريق"
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-amber-300 font-bold w-10 text-left">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}

        {activeRadarAlert && !hasArrived && (
          <button
            type="button"
            onClick={onOpenRadars}
            className={`pointer-events-auto w-full rounded-2xl shadow-xl border-2 px-3.5 py-2.5 flex items-center justify-between gap-3 text-right transition-colors ${
              activeRadarAlert.isOverspeeding
                ? 'bg-red-600 border-white text-white animate-pulse'
                : 'bg-amber-500 border-white text-slate-950'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-11 h-11 rounded-full border-[3px] border-red-600 bg-white text-slate-900 flex items-center justify-center font-mono-num font-extrabold text-sm shrink-0">
                {activeRadarAlert.radar.speedLimitKmh}
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold truncate">
                  {activeRadarAlert.isOverspeeding
                    ? 'هدّي السرعة! رادار قريب أمامك'
                    : 'رادار سرعة أمامك'}
                </div>
                <div className="text-xs font-bold opacity-95">
                  امشي على{' '}
                  <span className="font-mono-num">
                    {activeRadarAlert.radar.recommendedSpeedKmh}
                  </span>{' '}
                  كم/س · {formatDistanceAr(activeRadarAlert.distanceMeters)}
                </div>
              </div>
            </div>
            <Radar className="w-6 h-6 shrink-0" />
          </button>
        )}
      </div>

      {/* Bottom Live GPS Telemetry & Controls */}
      <div className="pointer-events-none absolute bottom-4 inset-x-3 sm:inset-x-4 z-30 flex flex-col items-center gap-2.5">
        {!followCamera && (
          <div className="pointer-events-auto">
            <button
              type="button"
              onClick={onRecenter}
              className="min-h-[44px] px-4 py-2 bg-white text-slate-900 font-semibold text-sm rounded-xl shadow-lg border border-slate-200 flex items-center gap-2 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Compass className="w-4 h-4 text-blue-600" />
              <span>إعادة التمركز على موقعي</span>
            </button>
          </div>
        )}

        <div className="pointer-events-auto w-full max-w-2xl bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 p-3.5 sm:p-4">
          {/* Progress Line */}
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-3">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Live Telemetry Metrics */}
            <div className="flex items-center gap-4 sm:gap-6">
              <div>
                <div className="text-lg sm:text-xl font-bold text-emerald-700 font-mono-num">
                  {formatDurationAr(remainingDurationMillis)}
                </div>
                <div className="text-xs text-slate-500">الوقت المتبقي</div>
              </div>

              <div className="h-8 w-px bg-slate-200" aria-hidden="true" />

              <div>
                <div className="text-lg sm:text-xl font-bold text-slate-900 font-mono-num">
                  {formatDistanceAr(remainingMeters)}
                </div>
                <div className="text-xs text-slate-500">المسافة</div>
              </div>

              <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />

              <div className="hidden sm:block">
                <div className="text-base font-semibold text-slate-800 font-mono-num">
                  {formatEtaTimeAr(remainingDurationMillis)}
                </div>
                <div className="text-xs text-slate-500">الوصول المتوقع</div>
              </div>

              {currentPosition?.speedKmh != null && currentPosition.speedKmh > 0 && (
                <>
                  <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
                  <div className="hidden sm:block">
                    <div className="text-base font-semibold text-slate-800 font-mono-num">
                      {Math.round(currentPosition.speedKmh)} كم/س
                    </div>
                    <div className="text-xs text-slate-500">السرعة</div>
                  </div>
                </>
              )}
            </div>

            {/* Navigation Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenArMode && !hasArrived && (
                <button
                  type="button"
                  onClick={onOpenArMode}
                  title="تشغيل الملاحة بالكاميرا والواقع المعزز"
                  className="min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>كاميرا الواقع المعزز</span>
                </button>
              )}

              {onOpenSos && (
                <button
                  type="button"
                  onClick={onOpenSos}
                  title="إرسال استغاثة وموقعي المباشر"
                  className="min-h-[44px] px-3 py-2 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-bold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>استغاثة</span>
                </button>
              )}

              {!isPlayStoreBuild() &&
                routeData &&
                routeData.path.length > 1 &&
                !hasArrived && (
                <button
                  type="button"
                  onClick={onToggleSimulation}
                  title="تشغيل أو إيقاف محاكاة القيادة على المسار"
                  className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    isSimulating
                      ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {isSimulating ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>إيقاف المحاكاة</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>محاكاة السير</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onStopNavigation}
                className="min-h-[44px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs sm:text-sm rounded-xl transition-colors whitespace-nowrap"
              >
                إنهاء التوجيه
              </button>
            </div>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate font-medium text-slate-700">
              الوجهة: {station.name}
            </span>
            <span className="font-mono-num shrink-0 flex items-center gap-1.5">
              {!isOnline && (
                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <WifiOff className="w-3.5 h-3.5" />
                  بدون إنترنت
                </span>
              )}
              <span>{isSimulating ? 'وضع المحاكاة' : 'تتبع مباشر'}</span>
            </span>
          </div>
        </div>
      </div>
    </>
  );
};
