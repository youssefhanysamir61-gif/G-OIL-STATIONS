import { useCallback, useEffect, useRef, useState } from 'react';
import {
  doc,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  GpsPosition,
  LiveShareDurationMode,
  LiveShareSession,
} from '../types/station';
import { haversineDistanceMeters } from '../utils/geo';
import {
  getCurrentRealGpsPosition,
  getPublicWebOrigin,
  nativePreferencesGet,
  nativePreferencesSet,
  startUnifiedGpsWatcher,
} from '../utils/platform';

const LIVE_SHARE_STORAGE_KEY = 'ji_oil_live_share_session_v1';

const DURATION_MS_MAP: Record<Exclude<LiveShareDurationMode, 'manual'>, number> = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '3h': 3 * 60 * 60 * 1000,
};

// Battery & quota friendly update thresholds
const MIN_UPDATE_INTERVAL_MS = 4500;
const HEARTBEAT_INTERVAL_MS = 20000;
const MIN_MOVE_METERS = 10;

function generateRandomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeSha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

function readStoredSession(): LiveShareSession | null {
  try {
    const raw = localStorage.getItem(LIVE_SHARE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveShareSession;
    if (
      !parsed ||
      typeof parsed.shareId !== 'string' ||
      parsed.shareId.length < 32 ||
      typeof parsed.ownerKey !== 'string' ||
      parsed.ownerKey.length < 32
    ) {
      return null;
    }
    if (
      typeof parsed.expiresAtMs === 'number' &&
      Date.now() >= parsed.expiresAtMs
    ) {
      localStorage.removeItem(LIVE_SHARE_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredSession(session: LiveShareSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(LIVE_SHARE_STORAGE_KEY);
      void nativePreferencesSet(LIVE_SHARE_STORAGE_KEY, null);
    } else {
      const serialized = JSON.stringify(session);
      localStorage.setItem(LIVE_SHARE_STORAGE_KEY, serialized);
      void nativePreferencesSet(LIVE_SHARE_STORAGE_KEY, serialized);
    }
  } catch {
    // ignore storage errors
  }
}

export function buildLiveShareUrl(shareId: string): string {
  const origin = getPublicWebOrigin();
  if (!origin) return '';
  return `${origin}/?live=${encodeURIComponent(shareId)}`;
}

export function useLiveLocationShare(isOnline: boolean) {
  const [session, setSession] = useState<LiveShareSession | null>(() =>
    readStoredSession()
  );
  const [isStarting, setIsStarting] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [isRenewing, setIsRenewing] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const sessionRef = useRef<LiveShareSession | null>(session);
  const lastSyncPosRef = useRef<{ lat: number; lng: number } | null>(
    session?.lastPosition
      ? { lat: session.lastPosition.lat, lng: session.lastPosition.lng }
      : null
  );
  const lastSyncTimeRef = useRef<number>(session?.lastUpdatedAt ?? 0);
  const writeInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    sessionRef.current = session;
    saveStoredSession(session);
  }, [session]);

  // Restore from native Preferences if WebView localStorage was cleared
  useEffect(() => {
    if (sessionRef.current) return;
    let active = true;
    void nativePreferencesGet(LIVE_SHARE_STORAGE_KEY).then((raw) => {
      if (!active || !raw || sessionRef.current) return;
      try {
        const parsed = JSON.parse(raw) as LiveShareSession;
        if (
          parsed &&
          typeof parsed.shareId === 'string' &&
          parsed.shareId.length >= 32 &&
          typeof parsed.ownerKey === 'string' &&
          parsed.ownerKey.length >= 32 &&
          (parsed.expiresAtMs === null || Date.now() < parsed.expiresAtMs)
        ) {
          setSession(parsed);
        }
      } catch {
        // ignore invalid backup JSON
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const commitLocationUpdate = useCallback(
    async (
      targetSession: LiveShareSession,
      pos: GpsPosition,
      keepActive: boolean
    ) => {
      if (writeInFlightRef.current) return;
      if (
        keepActive &&
        targetSession.expiresAtMs !== null &&
        Date.now() >= targetSession.expiresAtMs
      ) {
        return;
      }

      writeInFlightRef.current = true;
      try {
        const nonce = generateRandomHex(12);
        const proof = await computeSha256Hex(
          `${targetSession.ownerKey}:${nonce}`
        );
        const batch = writeBatch(db);
        const shareRef = doc(db, 'liveShares', targetSession.shareId);
        const controlRef = doc(db, 'liveShareControls', targetSession.shareId);

        batch.update(controlRef, {
          nonce,
          proof,
          updatedAt: serverTimestamp(),
        });

        batch.update(shareRef, {
          lat: pos.lat,
          lng: pos.lng,
          accuracy: pos.accuracy ?? 50,
          heading: pos.heading,
          speedKmh: pos.speedKmh,
          isActive: keepActive,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        lastSyncPosRef.current = { lat: pos.lat, lng: pos.lng };
        lastSyncTimeRef.current = Date.now();
        setSyncError(null);

        if (keepActive) {
          setSession((prev) =>
            prev && prev.shareId === targetSession.shareId
              ? {
                  ...prev,
                  lastUpdatedAt: Date.now(),
                  lastPosition: pos,
                }
              : prev
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission')) {
          setSyncError('انتهت صلاحية الجلسة أو تم إيقافها.');
          try {
            handleFirestoreError(
              err,
              OperationType.UPDATE,
              `liveShares/${targetSession.shareId}`
            );
          } catch {
            // logged cleanly via handleFirestoreError
          }
        } else {
          setSyncError('تعذر مزامنة الموقع مؤقتاً — سيتم إعادة المحاولة عند استقرار الإنترنت.');
        }
      } finally {
        writeInFlightRef.current = false;
      }
    },
    []
  );

  const stopSharing = useCallback(async () => {
    const active = sessionRef.current;
    setIsRevoking(true);
    setGpsError(null);

    if (active) {
      const pos: GpsPosition = active.lastPosition ?? {
        lat: 24.7136,
        lng: 46.6753,
        heading: null,
        speedKmh: null,
        accuracy: 50,
        timestamp: Date.now(),
      };
      try {
        await commitLocationUpdate(active, pos, false);
      } catch {
        // best-effort server revocation even if offline
      }
    }

    lastSyncPosRef.current = null;
    lastSyncTimeRef.current = 0;
    setSession(null);
    setSyncError(null);
    setIsRevoking(false);
  }, [commitLocationUpdate]);

  // 1-second timer for remaining countdown & automatic expiration cleanup
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (session.expiresAtMs !== null && current >= session.expiresAtMs) {
        void stopSharing();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, stopSharing]);

  // Real GPS watchPosition (with Android Foreground Service in Capacitor APK) while live sharing is active
  const activeShareId = session?.shareId ?? null;
  useEffect(() => {
    if (!activeShareId) {
      return;
    }

    const handle = startUnifiedGpsWatcher({
      backgroundTitle: 'مشاركة موقعي المباشر نشطة',
      backgroundMessage: 'يتم تحديث موقعك المباشر بأمان — اضغط لإيقاف المشاركة في أي وقت.',
      distanceFilterMeters: MIN_MOVE_METERS,
      maximumAgeMs: 5000,
      onPosition: (pos) => {
        setGpsError(null);

        const curSession = sessionRef.current;
        if (!curSession || curSession.shareId !== activeShareId) return;

        // Always keep local UI coordinates crisp
        setSession((prev) =>
          prev && prev.shareId === activeShareId
            ? { ...prev, lastPosition: pos }
            : prev
        );

        if (!isOnline) {
          setSyncError(
            'انقطع الاتصال بالإنترنت — جاري انتظار عودة الشبكة لتحديث موقعك.'
          );
          return;
        }

        const now = Date.now();
        const elapsed = now - lastSyncTimeRef.current;
        const moved = lastSyncPosRef.current
          ? haversineDistanceMeters(lastSyncPosRef.current, {
              lat: pos.lat,
              lng: pos.lng,
            })
          : Number.POSITIVE_INFINITY;

        const shouldPush =
          (moved >= MIN_MOVE_METERS && elapsed >= MIN_UPDATE_INTERVAL_MS) ||
          elapsed >= HEARTBEAT_INTERVAL_MS;

        if (shouldPush) {
          void commitLocationUpdate(curSession, pos, true);
        }
      },
      onError: (friendlyMessage) => {
        setGpsError(friendlyMessage);
      },
    });

    return () => {
      void handle.stop();
    };
  }, [activeShareId, isOnline, commitLocationUpdate]);

  // Immediately push latest GPS when network returns online
  useEffect(() => {
    if (!isOnline) return;
    const cur = sessionRef.current;
    if (cur && cur.lastPosition) {
      void commitLocationUpdate(cur, cur.lastPosition, true);
    }
  }, [isOnline, commitLocationUpdate]);

  const startSharing = useCallback(
    async (durationMode: LiveShareDurationMode): Promise<boolean> => {
      if (!isOnline) {
        setSyncError('لا يمكن إنشاء رابط مشاركة مباشر بدون اتصال بالإنترنت.');
        return false;
      }

      setIsStarting(true);
      setGpsError(null);
      setSyncError(null);

      try {
        const pos = await getCurrentRealGpsPosition(15000);
        const shareId = generateRandomHex(24); // 48 unguessable chars
        const ownerKey = generateRandomHex(24); // 48 secret chars
        const nonce = generateRandomHex(12);
        const proof = await computeSha256Hex(`${ownerKey}:${nonce}`);

        const startedAt = Date.now();
        const expiresAtMs =
          durationMode === 'manual'
            ? null
            : startedAt + DURATION_MS_MAP[durationMode];

        const batch = writeBatch(db);
        const controlRef = doc(db, 'liveShareControls', shareId);
        const shareRef = doc(db, 'liveShares', shareId);

        batch.set(controlRef, {
          ownerKey,
          nonce,
          proof,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(shareRef, {
          lat: pos.lat,
          lng: pos.lng,
          accuracy: pos.accuracy ?? 50,
          heading: pos.heading,
          speedKmh: pos.speedKmh,
          durationMode,
          isActive: true,
          expiresAt:
            expiresAtMs !== null ? Timestamp.fromMillis(expiresAtMs) : null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        const nextSession: LiveShareSession = {
          shareId,
          ownerKey,
          durationMode,
          startedAt,
          expiresAtMs,
          lastUpdatedAt: Date.now(),
          lastPosition: pos,
        };

        lastSyncPosRef.current = { lat: pos.lat, lng: pos.lng };
        lastSyncTimeRef.current = Date.now();
        setSession(nextSession);
        setNowMs(Date.now());
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('GPS') ||
          msg.includes('الموقع') ||
          msg.includes('إذن')
        ) {
          setGpsError(msg);
        } else {
          setSyncError('تعذر إنشاء رابط المشاركة المباشر. تأكد من الاتصال وحاول مرة أخرى.');
          try {
            handleFirestoreError(err, OperationType.CREATE, 'liveShares');
          } catch {
            // logged cleanly
          }
        }
        return false;
      } finally {
        setIsStarting(false);
      }
    },
    [isOnline]
  );

  const renewShareLink = useCallback(
    async (nextDurationMode?: LiveShareDurationMode): Promise<boolean> => {
      const prev = sessionRef.current;
      const modeToUse = nextDurationMode ?? prev?.durationMode ?? '1h';
      setIsRenewing(true);
      try {
        if (prev) {
          await stopSharing();
        }
        return await startSharing(modeToUse);
      } finally {
        setIsRenewing(false);
      }
    },
    [stopSharing, startSharing]
  );

  const remainingMs =
    session && session.expiresAtMs !== null
      ? Math.max(0, session.expiresAtMs - nowMs)
      : null;

  const shareUrl = session ? buildLiveShareUrl(session.shareId) : '';

  return {
    session,
    shareUrl,
    remainingMs,
    isStarting,
    isRevoking,
    isRenewing,
    gpsError,
    syncError,
    startSharing,
    stopSharing,
    renewShareLink,
  };
}
