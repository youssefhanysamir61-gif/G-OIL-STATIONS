import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CameraOff,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Flag,
  Map as MapIcon,
  Navigation,
  RefreshCw,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ActiveRouteData, GasStation, GpsPosition } from '../types/station';
import { useDeviceCompass } from '../hooks/useDeviceCompass';
import {
  computeBearing,
  formatDistanceAr,
  formatDurationAr,
  formatEtaTimeAr,
  haversineDistanceMeters,
} from '../utils/geo';
import { ensureArabicInstruction } from '../utils/directionsAr';

interface ArNavigationOverlayProps {
  station: GasStation;
  routeData: ActiveRouteData | null;
  currentPosition: GpsPosition | null;
  remainingMeters: number;
  remainingDurationMillis: number;
  activeStepIndex: number;
  hasArrived: boolean;
  voiceEnabled: boolean;
  isSpeaking: boolean;
  onToggleVoice: () => void;
  onRepeatVoice: () => void;
  onRefreshGps: () => void;
  onExitArMode: () => void;
  onStopNavigation: () => void;
}

type CameraStatus = 'requesting' | 'active' | 'fallback';

function renderStepIcon(maneuver: string, className = 'w-7 h-7 text-white shrink-0') {
  const m = (maneuver || '').toUpperCase();
  if (m.includes('UTURN') || m.includes('U_TURN')) {
    return <RotateCcw className={className} />;
  }
  if (m.includes('SLIGHT_RIGHT') || m.includes('KEEP_RIGHT')) {
    return <CornerUpRight className={className} />;
  }
  if (m.includes('SLIGHT_LEFT') || m.includes('KEEP_LEFT')) {
    return <CornerUpLeft className={className} />;
  }
  if (m.includes('RIGHT')) {
    return <ArrowRight className={className} />;
  }
  if (m.includes('LEFT')) {
    return <ArrowLeft className={className} />;
  }
  if (m.includes('DESTINATION') || m.includes('ARRIVE')) {
    return <Flag className={className} />;
  }
  return <ArrowUp className={className} />;
}

function normalizeDeltaDeg(targetBearing: number, headingDeg: number): number {
  return ((targetBearing - headingDeg + 540) % 360) - 180;
}

export const ArNavigationOverlay: React.FC<ArNavigationOverlayProps> = ({
  station,
  routeData,
  currentPosition,
  remainingMeters,
  remainingDurationMillis,
  activeStepIndex,
  hasArrived,
  voiceEnabled,
  isSpeaking,
  onToggleVoice,
  onRepeatVoice,
  onRefreshGps,
  onExitArMode,
  onStopNavigation,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('requesting');
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);

  const {
    headingDeg,
    needsPermission: compassNeedsPermission,
    permissionDenied: compassDenied,
    source: headingSource,
    requestCompassPermission,
  } = useDeviceCompass(true, currentPosition?.heading ?? null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCameraStream();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraStatus('fallback');
      setCameraNotice(
        'المتصفح أو الجهاز لا يدعم الكاميرا — تم تفعيل وضع الملاحة البديل بالبوصلة والاتجاهات.'
      );
      return;
    }

    setCameraStatus('requesting');
    setCameraNotice(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraStatus('active');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      setCameraStatus('fallback');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraNotice(
          'تم رفض إذن الكاميرا — تم التحويل تلقائياً إلى وضع الملاحة البديل بالبوصلة والموقع المباشر.'
        );
      } else {
        setCameraNotice(
          'تعذر تشغيل الكاميرا الخلفية على هذا الجهاز — تم التحويل تلقائياً لوضع الملاحة البديل.'
        );
      }
    }
  }, [stopCameraStream]);

  useEffect(() => {
    void startCamera();
    return () => {
      stopCameraStream();
    };
  }, [startCamera, stopCameraStream]);

  const currentStep =
    routeData && routeData.steps.length > 0
      ? routeData.steps[Math.min(activeStepIndex, routeData.steps.length - 1)]
      : null;

  const targetWaypoint = useMemo(() => {
    if (currentStep) return currentStep.endLocation;
    return { lat: station.lat, lng: station.lng };
  }, [currentStep, station.lat, station.lng]);

  const distanceToNextTurn = useMemo(() => {
    if (currentPosition) {
      return haversineDistanceMeters(currentPosition, targetWaypoint);
    }
    return currentStep?.distanceMeters ?? remainingMeters;
  }, [currentPosition, targetWaypoint, currentStep, remainingMeters]);

  const targetBearing = useMemo(() => {
    if (!currentPosition) return null;
    return computeBearing(currentPosition, targetWaypoint);
  }, [currentPosition, targetWaypoint]);

  const relativeDelta = useMemo(() => {
    if (targetBearing === null || headingDeg === null) return null;
    return normalizeDeltaDeg(targetBearing, headingDeg);
  }, [targetBearing, headingDeg]);

  const isOffAxisLeft = relativeDelta !== null && relativeDelta < -55;
  const isOffAxisRight = relativeDelta !== null && relativeDelta > 55;
  const clampedRoadShiftPx =
    relativeDelta !== null
      ? Math.max(-96, Math.min(96, (relativeDelta / 55) * 96))
      : 0;
  const roadArrowTiltDeg =
    relativeDelta !== null
      ? Math.max(-42, Math.min(42, relativeDelta * 0.65))
      : 0;

  return (
    <div className="absolute inset-0 z-40 bg-slate-950 text-white flex flex-col justify-between overflow-hidden select-none">
      {/* Live Rear Camera Feed or Compass Fallback Grid */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          cameraStatus === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {cameraStatus !== 'active' && (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.22)_0%,rgba(15,23,42,0.96)_65%,#020617_100%)]">
          {/* Horizon & Compass Radar Backdrop for Non-AR Fallback Mode */}
          <div className="absolute inset-x-0 top-1/2 h-px bg-emerald-400/20" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-emerald-400/20" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 sm:w-80 sm:h-80 rounded-full border border-emerald-400/25" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 sm:w-52 sm:h-52 rounded-full border border-emerald-400/35" />
        </div>
      )}

      {/* Subtle top/bottom contrast vignette over camera feed */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-transparent to-slate-950/85" />

      {/* Top AR Maneuver & Sensor Bar */}
      <div className="relative z-10 p-3 sm:p-4 space-y-2 max-w-2xl w-full mx-auto">
        <div className="bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-2xl p-3 sm:p-3.5 shadow-2xl flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                hasArrived ? 'bg-emerald-600' : 'bg-blue-600'
              }`}
            >
              {hasArrived ? (
                <Flag className="w-7 h-7 text-white" />
              ) : (
                renderStepIcon(currentStep?.maneuver ?? '')
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-emerald-300 font-mono-num">
                <span className="font-bold text-sm">
                  {hasArrived ? 'وصلت للوجهة' : formatDistanceAr(distanceToNextTurn)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {cameraStatus === 'active'
                    ? 'ملاحة بالواقع المعزز'
                    : 'الوضع البديل (بوصلة + موقع)'}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold text-white line-clamp-2 mt-0.5">
                {hasArrived
                  ? `لقد وصلت إلى ${station.name}`
                  : ensureArabicInstruction(
                      currentStep?.instructions,
                      currentStep?.maneuver,
                      station.name
                    )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRepeatVoice}
              aria-label="إعادة التوجيه الصوتي"
              title="إعادة التوجيه الصوتي"
              className={`min-h-[40px] min-w-[40px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition-colors ${
                isSpeaking ? 'text-emerald-400' : 'text-slate-200'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceEnabled ? 'كتم المرشد الصوتي' : 'تشغيل المرشد الصوتي'}
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition-colors"
            >
              {voiceEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
            </button>
          </div>
        </div>

        {/* Sensor / Permission Prompts (Only shown when needed) */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {compassNeedsPermission && !compassDenied && (
            <button
              type="button"
              onClick={() => void requestCompassPermission()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-lg"
            >
              <Compass className="w-4 h-4" />
              <span>تفعيل بوصلة الهاتف لتوجيه الأسهم</span>
            </button>
          )}

          {!currentPosition && (
            <button
              type="button"
              onClick={onRefreshGps}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg"
            >
              <Crosshair className="w-4 h-4" />
              <span>تفعيل الموقع لتحديد الاتجاه</span>
            </button>
          )}

          {cameraStatus === 'fallback' && (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold flex items-center gap-1.5 shadow-lg"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
              <span>إعادة محاولة تشغيل الكاميرا</span>
            </button>
          )}
        </div>

        {cameraNotice && (
          <div className="bg-slate-900/85 border border-amber-500/40 text-amber-200 text-xs px-3 py-2 rounded-xl flex items-center gap-2 justify-center text-center">
            <CameraOff className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{cameraNotice}</span>
          </div>
        )}
      </div>

      {/* Center AR 3D Projected Road Guidance Arrow */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 pointer-events-none">
        {hasArrived ? (
          <div className="bg-emerald-600/95 backdrop-blur-md border-2 border-emerald-300 rounded-3xl px-6 py-5 text-center shadow-2xl">
            <Flag className="w-12 h-12 text-white mx-auto mb-2" />
            <div className="text-lg font-bold">وصلت بالسلامة إلى الوجهة</div>
            <div className="text-sm text-emerald-100 mt-0.5">{station.name}</div>
          </div>
        ) : (
          <div className="relative w-full max-w-md h-64 flex flex-col items-center justify-center">
            {/* Off-Axis Left Indicator */}
            {isOffAxisLeft && (
              <div className="absolute left-2 top-1/2 -translate-y-1/2 bg-blue-600/95 border border-blue-300 rounded-2xl px-3.5 py-2.5 flex items-center gap-2 shadow-2xl animate-pulse">
                <ArrowLeft className="w-7 h-7 text-white" />
                <div className="text-xs font-bold">
                  <div>استدر يساراً</div>
                  <div className="font-mono-num text-blue-100">
                    {Math.round(Math.abs(relativeDelta ?? 0))}°
                  </div>
                </div>
              </div>
            )}

            {/* Off-Axis Right Indicator */}
            {isOffAxisRight && (
              <div className="absolute right-2 top-1/2 -translate-y-1/2 bg-blue-600/95 border border-blue-300 rounded-2xl px-3.5 py-2.5 flex items-center gap-2 shadow-2xl animate-pulse">
                <div className="text-xs font-bold text-left">
                  <div>استدر يميناً</div>
                  <div className="font-mono-num text-blue-100">
                    {Math.round(Math.abs(relativeDelta ?? 0))}°
                  </div>
                </div>
                <ArrowRight className="w-7 h-7 text-white" />
              </div>
            )}

            {/* 3D Road Surface Projected Arrow */}
            <div
              className="transition-transform duration-150 flex flex-col items-center"
              style={{
                transform: `translateX(${clampedRoadShiftPx}px) perspective(520px) rotateX(44deg) rotateZ(${roadArrowTiltDeg}deg)`,
              }}
            >
              {/* Leading Chevrons along the Road */}
              <div className="w-24 h-10 rounded-xl bg-emerald-400/25 border-t-4 border-emerald-300 flex items-center justify-center mb-2 shadow-[0_0_24px_rgba(16,185,129,0.5)]">
                <ArrowUp className="w-7 h-7 text-emerald-200" />
              </div>
              <div className="w-32 h-28 rounded-2xl bg-emerald-500/85 border-2 border-emerald-200 shadow-[0_0_36px_rgba(16,185,129,0.75)] flex flex-col items-center justify-center">
                <Navigation className="w-14 h-14 text-white fill-white/25" />
              </div>
            </div>

            {/* Distance & Bearing Pill Floating Above Arrow */}
            <div className="mt-5 px-4 py-1.5 rounded-xl bg-slate-900/90 border border-emerald-400/50 text-xs sm:text-sm font-bold text-emerald-300 font-mono-num shadow-xl flex items-center gap-2">
              <span>المنعطف القادم: {formatDistanceAr(distanceToNextTurn)}</span>
              {targetBearing !== null && (
                <>
                  <span className="text-slate-500">|</span>
                  <span>الاتجاه: {Math.round(targetBearing)}°</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom AR Telemetry & Switch Controls */}
      <div className="relative z-10 p-3 sm:p-4 max-w-2xl w-full mx-auto">
        <div className="bg-slate-900/92 backdrop-blur-md border border-slate-700/80 rounded-2xl p-3.5 shadow-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div>
                <div className="text-lg font-bold text-emerald-400 font-mono-num">
                  {formatDurationAr(remainingDurationMillis)}
                </div>
                <div className="text-[11px] text-slate-400">الوقت المتبقي</div>
              </div>
              <div className="h-7 w-px bg-slate-700" />
              <div>
                <div className="text-lg font-bold text-white font-mono-num">
                  {formatDistanceAr(remainingMeters)}
                </div>
                <div className="text-[11px] text-slate-400">المسافة للوجهة</div>
              </div>
              <div className="hidden sm:block h-7 w-px bg-slate-700" />
              <div className="hidden sm:block">
                <div className="text-sm font-semibold text-slate-200 font-mono-num">
                  {formatEtaTimeAr(remainingDurationMillis)}
                </div>
                <div className="text-[11px] text-slate-400">الوصول المتوقع</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onExitArMode}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MapIcon className="w-4 h-4 text-blue-600" />
                <span>العودة للخريطة</span>
              </button>
              <button
                type="button"
                onClick={onStopNavigation}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
              >
                إنهاء
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="truncate font-medium text-slate-200">
              الوجهة: {station.name}
            </span>
            <span className="font-mono-num flex items-center gap-2">
              <span>
                {headingDeg !== null
                  ? `البوصلة: ${Math.round(headingDeg)}° (${
                      headingSource === 'compass' ? 'مستشعر الهاتف' : 'الموقع'
                    })`
                  : 'في انتظار مستشعر البوصلة'}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
