import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GpsPosition, LatLng, SafeArrivalConfig } from '../types/station';
import { haversineDistanceMeters } from '../utils/geo';
import {
  nativePreferencesGet,
  nativePreferencesSet,
  requestNotificationPermissionNativeOrWeb,
  showSystemNotificationNativeOrWeb,
  startUnifiedGpsWatcher,
} from '../utils/platform';
import { formatMisterName } from '../utils/directionsAr';

const SAFE_ARRIVAL_KEY = 'ji_oil_safe_arrival_v1';
export const USER_NAME_KEY = 'ji_oil_user_name_v1';

function readStoredConfig(): SafeArrivalConfig | null {
  try {
    const raw = localStorage.getItem(SAFE_ARRIVAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SafeArrivalConfig;
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      !parsed.destination ||
      typeof parsed.destination.lat !== 'number' ||
      typeof parsed.destination.lng !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readStoredUserName(): string {
  try {
    return formatMisterName(localStorage.getItem(USER_NAME_KEY));
  } catch {
    return '';
  }
}

export function buildSafeArrivalMessage(config: SafeArrivalConfig): string {
  const arrivalTime = new Date(config.arrivedAt ?? Date.now()).toLocaleString(
    'ar-SA',
    {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    }
  );
  const mapUrl = `https://maps.google.com/?q=${config.destination.lat.toFixed(
    6
  )},${config.destination.lng.toFixed(6)}`;

  return [
    `✅ وصلت بالسلامة — تطبيق محطات جي اويل`,
    `👤 الاسم: ${config.userName}`,
    `📍 الوجهة: ${config.destinationName}`,
    `🕒 وقت الوصول: ${arrivalTime}`,
    `🗺️ الموقع: ${mapUrl}`,
  ].join('\n');
}

export function useSafeArrival() {
  const [config, setConfig] = useState<SafeArrivalConfig | null>(() =>
    readStoredConfig()
  );
  const [savedUserName, setSavedUserName] = useState<string>(() =>
    readStoredUserName()
  );
  const [lastPosition, setLastPosition] = useState<GpsPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [weakAccuracyNotice, setWeakAccuracyNotice] = useState<string | null>(
    null
  );

  // Anti-false-positive consecutive geofence confirmation counters
  const consecutiveHitsRef = useRef<number>(0);
  const firstHitAtRef = useRef<number | null>(null);
  const notifiedArrivalRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      if (!config) {
        localStorage.removeItem(SAFE_ARRIVAL_KEY);
      } else {
        localStorage.setItem(SAFE_ARRIVAL_KEY, JSON.stringify(config));
      }
    } catch {
      // ignore storage errors
    }
  }, [config]);

  // Hydrate saved user name from native mobile preferences if localStorage was cleared
  useEffect(() => {
    let active = true;
    void nativePreferencesGet(USER_NAME_KEY).then((val) => {
      if (!active || !val) return;
      const clean = formatMisterName(val);
      if (!clean) return;
      setSavedUserName((prev) => (prev ? formatMisterName(prev) : clean));
      try {
        if (!localStorage.getItem(USER_NAME_KEY)) {
          localStorage.setItem(USER_NAME_KEY, clean);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateSavedUserName = useCallback((rawName: string) => {
    const clean = formatMisterName(rawName);
    setSavedUserName(clean);
    try {
      if (clean) {
        localStorage.setItem(USER_NAME_KEY, clean);
      } else {
        localStorage.removeItem(USER_NAME_KEY);
      }
    } catch {
      // ignore storage errors
    }
    void nativePreferencesSet(USER_NAME_KEY, clean);
  }, []);

  const fireSystemArrivalNotification = useCallback(
    (arrivedConfig: SafeArrivalConfig) => {
      const timeStr = new Date(
        arrivedConfig.arrivedAt ?? Date.now()
      ).toLocaleTimeString('ar-SA', {
        hour: '2-digit',
        minute: '2-digit',
      });

      void showSystemNotificationNativeOrWeb(
        'وصلت بالسلامة — محطات جي اويل',
        `${arrivedConfig.userName} وصل إلى ${arrivedConfig.destinationName} الساعة ${timeStr}. اضغط لإرسال التأكيد لـ ${arrivedConfig.contactName}.`
      );
    },
    []
  );

  const activateSafeArrival = useCallback(
    async (params: {
      userName: string;
      destinationName: string;
      destination: LatLng;
      stationId?: string;
      radiusMeters: number;
      contactName: string;
      contactPhone: string;
      consentGranted: boolean;
    }): Promise<boolean> => {
      if (!params.consentGranted) return false;

      const cleanUserName = formatMisterName(params.userName);
      updateSavedUserName(cleanUserName);

      await requestNotificationPermissionNativeOrWeb();

      consecutiveHitsRef.current = 0;
      firstHitAtRef.current = null;
      notifiedArrivalRef.current = false;
      setGpsError(null);
      setWeakAccuracyNotice(null);

      setConfig({
        id: `safe_${Date.now()}`,
        userName: cleanUserName,
        destinationName: params.destinationName.trim(),
        destination: params.destination,
        stationId: params.stationId,
        radiusMeters: params.radiusMeters,
        contactName: params.contactName.trim(),
        contactPhone: params.contactPhone.trim(),
        consentGranted: true,
        startedAt: Date.now(),
        arrivedAt: null,
        status: 'monitoring',
      });
      return true;
    },
    [updateSavedUserName]
  );

  const cancelSafeArrival = useCallback(() => {
    consecutiveHitsRef.current = 0;
    firstHitAtRef.current = null;
    notifiedArrivalRef.current = false;
    setWeakAccuracyNotice(null);
    setGpsError(null);
    setConfig(null);
  }, []);

  // Active real GPS geofence watcher with anti-false-positive confirmation
  const activeConfigId = config && config.status !== 'arrived' ? config.id : null;
  useEffect(() => {
    if (!activeConfigId) {
      return;
    }

    const handle = startUnifiedGpsWatcher({
      backgroundTitle: 'مراقبة «وصلت بالسلامة» نشطة',
      backgroundMessage: 'جاري التحقق من وصولك للوجهة المحددة بأمان.',
      distanceFilterMeters: 15,
      maximumAgeMs: 4000,
      onPosition: (pos) => {
        setLastPosition(pos);
        setGpsError(null);

        setConfig((prev) => {
          if (!prev || prev.id !== activeConfigId || prev.status === 'arrived') {
            return prev;
          }

          const maxAcceptedAccuracy = Math.max(prev.radiusMeters * 1.5, 160);
          if (pos.accuracy !== null && pos.accuracy > maxAcceptedAccuracy) {
            setWeakAccuracyNotice(
              `إشارة تحديد الموقع ضعيفة (±${Math.round(
                pos.accuracy
              )} م) — ننتظر قراءة أدق لتجنب إشعار وصول خاطئ.`
            );
            return prev;
          }
          setWeakAccuracyNotice(null);

          const dist = haversineDistanceMeters(pos, prev.destination);
          if (dist <= prev.radiusMeters) {
            consecutiveHitsRef.current += 1;
            if (firstHitAtRef.current === null) {
              firstHitAtRef.current = Date.now();
            }
            const dwellMs = Date.now() - firstHitAtRef.current;

            // Confirm arrival only after 2 consecutive valid hits OR >= 6s inside geofence
            if (consecutiveHitsRef.current >= 2 || dwellMs >= 6000) {
              const arrivedConfig: SafeArrivalConfig = {
                ...prev,
                status: 'arrived',
                arrivedAt: Date.now(),
              };
              if (!notifiedArrivalRef.current) {
                notifiedArrivalRef.current = true;
                fireSystemArrivalNotification(arrivedConfig);
              }
              return arrivedConfig;
            }

            return { ...prev, status: 'verifying' };
          } else {
            consecutiveHitsRef.current = 0;
            firstHitAtRef.current = null;
            return prev.status === 'verifying'
              ? { ...prev, status: 'monitoring' }
              : prev;
          }
        });
      },
      onError: (friendlyMessage) => {
        setGpsError(friendlyMessage);
      },
    });

    return () => {
      void handle.stop();
    };
  }, [activeConfigId, fireSystemArrivalNotification]);

  const distanceToDestinationMeters = useMemo(() => {
    if (!config || !lastPosition) return null;
    return haversineDistanceMeters(lastPosition, config.destination);
  }, [config, lastPosition]);

  return {
    config,
    savedUserName,
    updateSavedUserName,
    lastPosition,
    distanceToDestinationMeters,
    gpsError,
    weakAccuracyNotice,
    activateSafeArrival,
    cancelSafeArrival,
  };
}
