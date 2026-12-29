import { useCallback, useEffect, useRef, useState } from 'react';

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationStaticWithPerm {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function smoothAngle(prev: number | null, next: number, alpha = 0.28): number {
  if (prev === null) return normalizeDeg(next);
  const diff = ((next - prev + 540) % 360) - 180;
  return normalizeDeg(prev + diff * alpha);
}

export function useDeviceCompass(enabled: boolean, gpsHeading: number | null) {
  const [compassHeading, setCompassHeading] = useState<number | null>(null);
  const [hasCompassSensor, setHasCompassSensor] = useState(false);
  const [needsPermission, setNeedsPermission] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return false;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationStaticWithPerm;
    return typeof ctor?.requestPermission === 'function';
  });
  const [permissionDenied, setPermissionDenied] = useState(false);
  const smoothedRef = useRef<number | null>(null);

  const requestCompassPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return false;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationStaticWithPerm;
    if (typeof ctor?.requestPermission !== 'function') {
      setNeedsPermission(false);
      return true;
    }
    try {
      const result = await ctor.requestPermission();
      if (result === 'granted') {
        setNeedsPermission(false);
        setPermissionDenied(false);
        return true;
      }
      setPermissionDenied(true);
      return false;
    } catch {
      setPermissionDenied(true);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || needsPermission) {
      return;
    }
    if (!('DeviceOrientationEvent' in window)) {
      return;
    }

    const handleOrientation = (ev: Event) => {
      const e = ev as DeviceOrientationEventWithWebkit;
      let heading: number | null = null;

      if (
        typeof e.webkitCompassHeading === 'number' &&
        !Number.isNaN(e.webkitCompassHeading)
      ) {
        heading = e.webkitCompassHeading;
      } else if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        // Screen orientation compensation where supported
        const screenAngle =
          typeof window.screen?.orientation?.angle === 'number'
            ? window.screen.orientation.angle
            : 0;
        heading = normalizeDeg(360 - e.alpha + screenAngle);
      }

      if (heading !== null) {
        setHasCompassSensor(true);
        const nextSmooth = smoothAngle(smoothedRef.current, heading);
        smoothedRef.current = nextSmooth;
        setCompassHeading(nextSmooth);
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [enabled, needsPermission]);

  const effectiveHeading =
    compassHeading !== null
      ? compassHeading
      : gpsHeading !== null
        ? normalizeDeg(gpsHeading)
        : null;

  const source: 'compass' | 'gps' | 'none' =
    compassHeading !== null ? 'compass' : gpsHeading !== null ? 'gps' : 'none';

  return {
    headingDeg: effectiveHeading,
    hasCompassSensor,
    needsPermission,
    permissionDenied,
    source,
    requestCompassPermission,
  };
}
