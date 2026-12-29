import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation, Position } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';
import type {
  BackgroundGeolocationPlugin,
  Location as BgLocation,
} from '@capacitor-community/background-geolocation';
import { GpsPosition } from '../types/station';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
  'BackgroundGeolocation'
);

const DEFAULT_PUBLIC_WEB_URL =
  'https://ais-pre-cnce55enwgydhcncjqeo74-1035491862835.europe-west2.run.app';

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isPlayStoreBuild(): boolean {
  return import.meta.env.VITE_PLAY_STORE_BUILD === 'true';
}

export function getPublicWebOrigin(): string {
  const configured = (import.meta.env.VITE_PUBLIC_WEB_URL || '')
    .trim()
    .replace(/\/+$/, '');

  if (isNativePlatform()) {
    return configured || DEFAULT_PUBLIC_WEB_URL;
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return configured || DEFAULT_PUBLIC_WEB_URL;
}

export async function nativePreferencesSet(
  key: string,
  value: string | null
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    if (value === null) {
      await Preferences.remove({ key });
    } else {
      await Preferences.set({ key, value });
    }
  } catch {
    // ignore native preference write errors
  }
}

export async function nativePreferencesGet(
  key: string
): Promise<string | null> {
  if (!isNativePlatform()) return null;
  try {
    const res = await Preferences.get({ key });
    return res.value ?? null;
  } catch {
    return null;
  }
}

function mapCapacitorPosition(pos: Position): GpsPosition {
  const heading =
    typeof pos.coords.heading === 'number' &&
    !Number.isNaN(pos.coords.heading) &&
    pos.coords.heading >= 0 &&
    pos.coords.heading <= 360
      ? pos.coords.heading
      : null;

  const speedKmh =
    typeof pos.coords.speed === 'number' &&
    !Number.isNaN(pos.coords.speed) &&
    pos.coords.speed >= 0
      ? Math.min(500, pos.coords.speed * 3.6)
      : null;

  const accuracy =
    typeof pos.coords.accuracy === 'number' &&
    !Number.isNaN(pos.coords.accuracy) &&
    pos.coords.accuracy >= 0
      ? Math.min(50000, pos.coords.accuracy)
      : 50;

  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    heading,
    speedKmh,
    accuracy,
    timestamp: pos.timestamp || Date.now(),
  };
}

function mapBgLocation(loc: BgLocation): GpsPosition {
  const heading =
    typeof loc.bearing === 'number' &&
    !Number.isNaN(loc.bearing) &&
    loc.bearing >= 0 &&
    loc.bearing <= 360
      ? loc.bearing
      : null;

  const speedKmh =
    typeof loc.speed === 'number' && !Number.isNaN(loc.speed) && loc.speed >= 0
      ? Math.min(500, loc.speed * 3.6)
      : null;

  const accuracy =
    typeof loc.accuracy === 'number' &&
    !Number.isNaN(loc.accuracy) &&
    loc.accuracy >= 0
      ? Math.min(50000, loc.accuracy)
      : 50;

  return {
    lat: loc.latitude,
    lng: loc.longitude,
    heading,
    speedKmh,
    accuracy,
    timestamp: loc.time || Date.now(),
  };
}

function mapBrowserPosition(pos: GeolocationPosition): GpsPosition {
  const heading =
    typeof pos.coords.heading === 'number' &&
    !Number.isNaN(pos.coords.heading) &&
    pos.coords.heading >= 0 &&
    pos.coords.heading <= 360
      ? pos.coords.heading
      : null;

  const speedKmh =
    typeof pos.coords.speed === 'number' &&
    !Number.isNaN(pos.coords.speed) &&
    pos.coords.speed >= 0
      ? Math.min(500, pos.coords.speed * 3.6)
      : null;

  const accuracy =
    typeof pos.coords.accuracy === 'number' &&
    !Number.isNaN(pos.coords.accuracy) &&
    pos.coords.accuracy >= 0
      ? Math.min(50000, pos.coords.accuracy)
      : 50;

  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    heading,
    speedKmh,
    accuracy,
    timestamp: pos.timestamp || Date.now(),
  };
}

export function formatGpsPermissionOrSignalError(codeOrMsg: unknown): string {
  const str = String(codeOrMsg ?? '').toLowerCase();
  if (
    str.includes('denied') ||
    str.includes('permission') ||
    str.includes('not_authorized') ||
    codeOrMsg === 1
  ) {
    return 'تم رفض إذن الوصول إلى الموقع. يرجى تفعيل صلاحية الموقع من إعدادات الجهاز.';
  }
  if (str.includes('timeout') || codeOrMsg === 3) {
    return 'استغرق تحديد الموقع وقتاً طويلاً. يرجى المحاولة مرة أخرى في مكان مفتوح.';
  }
  if (str.includes('unavailable') || str.includes('disabled') || codeOrMsg === 2) {
    return 'تعذر تحديد موقعك حالياً. تأكد من تفعيل خدمة الموقع في جهازك.';
  }
  return 'حدث خطأ أثناء قراءة الموقع.';
}

export async function getCurrentRealGpsPosition(
  timeoutMs = 15000
): Promise<GpsPosition> {
  if (isNativePlatform()) {
    try {
      const perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
        await Geolocation.requestPermissions();
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0,
      });
      return mapCapacitorPosition(pos);
    } catch (err) {
      throw new Error(formatGpsPermissionOrSignalError(err));
    }
  }

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('الجهاز لا يدعم تحديد الموقع الحقيقي.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(mapBrowserPosition(pos)),
      (err) => reject(new Error(formatGpsPermissionOrSignalError(err.code))),
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: timeoutMs,
      }
    );
  });
}

export interface GpsWatcherHandle {
  stop: () => Promise<void>;
}

export function startUnifiedGpsWatcher(options: {
  onPosition: (pos: GpsPosition) => void;
  onError?: (friendlyMessage: string) => void;
  backgroundTitle?: string;
  backgroundMessage?: string;
  distanceFilterMeters?: number;
  maximumAgeMs?: number;
}): GpsWatcherHandle {
  let disposed = false;
  let bgWatcherId: string | null = null;
  let capWatchId: string | null = null;
  let webWatchId: number | null = null;

  const startWebFallback = () => {
    if (disposed || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!disposed) options.onPosition(mapBrowserPosition(pos));
      },
      (err) => {
        if (!disposed && options.onError) {
          options.onError(formatGpsPermissionOrSignalError(err.code));
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: options.maximumAgeMs ?? 4000,
        timeout: 15000,
      }
    );
  };

  if (isNativePlatform()) {
    const startNative = async () => {
      if (options.backgroundTitle && options.backgroundMessage) {
        try {
          const id = await BackgroundGeolocation.addWatcher(
            {
              backgroundTitle: options.backgroundTitle,
              backgroundMessage: options.backgroundMessage,
              requestPermissions: true,
              stale: false,
              distanceFilter: options.distanceFilterMeters ?? 10,
            },
            (location, error) => {
              if (disposed) return;
              if (error) {
                if (options.onError) {
                  options.onError(
                    formatGpsPermissionOrSignalError(
                      error.code || error.message
                    )
                  );
                }
                return;
              }
              if (location) {
                options.onPosition(mapBgLocation(location));
              }
            }
          );
          if (disposed) {
            await BackgroundGeolocation.removeWatcher({ id }).catch(() => {});
          } else {
            bgWatcherId = id;
          }
          return;
        } catch {
          // Fall through to @capacitor/geolocation foreground watcher
        }
      }

      try {
        const id = await Geolocation.watchPosition(
          {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: options.maximumAgeMs ?? 4000,
          },
          (pos, err) => {
            if (disposed) return;
            if (err) {
              if (options.onError) {
                options.onError(formatGpsPermissionOrSignalError(err));
              }
              return;
            }
            if (pos) {
              options.onPosition(mapCapacitorPosition(pos));
            }
          }
        );
        if (disposed) {
          await Geolocation.clearWatch({ id }).catch(() => {});
        } else {
          capWatchId = id;
        }
      } catch {
        startWebFallback();
      }
    };

    void startNative();
  } else {
    startWebFallback();
  }

  return {
    stop: async () => {
      disposed = true;
      if (bgWatcherId !== null) {
        const id = bgWatcherId;
        bgWatcherId = null;
        await BackgroundGeolocation.removeWatcher({ id }).catch(() => {});
      }
      if (capWatchId !== null) {
        const id = capWatchId;
        capWatchId = null;
        await Geolocation.clearWatch({ id }).catch(() => {});
      }
      if (
        webWatchId !== null &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(webWatchId);
        webWatchId = null;
      }
    },
  };
}

let activeSpeechUtterance: SpeechSynthesisUtterance | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeTtsAbort: AbortController | null = null;
const clientTtsCache = new Map<string, ArrayBuffer>();
const MAX_CLIENT_TTS_CACHE = 40;

export function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function getTtsEndpointUrl(): string {
  if (!isNativePlatform()) {
    return '/api/tts';
  }
  const base = getPublicWebOrigin().replace(/\/+$/, '');
  return base ? `${base}/api/tts` : '';
}

function cacheClientTts(key: string, data: ArrayBuffer): void {
  if (clientTtsCache.has(key)) {
    clientTtsCache.delete(key);
  }
  clientTtsCache.set(key, data);
  if (clientTtsCache.size > MAX_CLIENT_TTS_CACHE) {
    const oldest = clientTtsCache.keys().next().value;
    if (oldest) clientTtsCache.delete(oldest);
  }
}

async function playAmplifiedWav(
  wavBytes: ArrayBuffer,
  volume: number,
  onStart?: () => void,
  onEnd?: () => void
): Promise<boolean> {
  const ctx = ensureAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    // decodeAudioData detaches the buffer, so pass a copy
    const decoded = await ctx.decodeAudioData(wavBytes.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = decoded;

    // Loudness boost (up to ~1.9x) + compressor so voice is super loud and clean without clipping
    const gainNode = ctx.createGain();
    const clampedVol = Math.min(1, Math.max(0.1, volume));
    gainNode.gain.value = 1.9 * clampedVol;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;

    source.connect(gainNode);
    gainNode.connect(compressor);
    compressor.connect(ctx.destination);

    if (activeBufferSource) {
      try {
        activeBufferSource.stop();
      } catch {
        // ignore if already stopped
      }
      activeBufferSource = null;
    }

    activeBufferSource = source;
    onStart?.();
    await new Promise<void>((resolve) => {
      source.onended = () => {
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
        resolve();
      };
      source.start(0);
    });
    onEnd?.();
    return true;
  } catch {
    return false;
  }
}

function pickBestWebArabicVoiceFromList(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const norm = (s: string) => s.toLowerCase().replace(/_/g, '-');
  return (
    voices.find((v) => norm(v.lang) === 'ar-eg') ||
    voices.find((v) => norm(v.lang).startsWith('ar-eg')) ||
    voices.find((v) => norm(v.lang) === 'ar-sa') ||
    voices.find((v) => norm(v.lang).startsWith('ar-')) ||
    voices.find((v) => norm(v.lang) === 'ar') ||
    voices.find((v) => /arabic|عرب/i.test(v.name)) ||
    null
  );
}

async function waitForWebVoices(timeoutMs = 700): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const initial = window.speechSynthesis.getVoices();
  if (initial && initial.length > 0) return initial;

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onChanged);
      window.clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices() || []);
    };
    const onChanged = () => {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        finish();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    window.speechSynthesis.addEventListener('voiceschanged', onChanged);
  });
}

export async function speakArabicNativeOrWeb(params: {
  text: string;
  volume: number;
  withChime?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): Promise<void> {
  const { text, volume, onStart, onEnd, onError } = params;
  const cleanText = text.replace(/\s+/g, ' ').trim();
  const safeVolume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
  const loudVolume = safeVolume <= 0.01 ? 0 : Math.max(0.85, safeVolume);

  if (!cleanText || loudVolume <= 0.01) {
    onEnd?.();
    return;
  }

  // Stop any previous speech cleanly and unlock AudioContext inside user gesture
  stopArabicSpeechNativeOrWeb();
  ensureAudioContext();

  // 1. Primary: High-clarity loud Egyptian Arabic voice via server /api/tts (works on all browsers & phones!)
  const endpoint = getTtsEndpointUrl();
  if (endpoint) {
    const cachedWav = clientTtsCache.get(cleanText);
    if (cachedWav) {
      const played = await playAmplifiedWav(cachedWav, loudVolume, onStart, onEnd);
      if (played) return;
    }

    const controller = new AbortController();
    activeTtsAbort = controller;
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    try {
      onStart?.();
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText }),
        signal: controller.signal,
      });
      if (resp.ok && !controller.signal.aborted) {
        const wavBytes = await resp.arrayBuffer();
        if (wavBytes.byteLength > 44 && !controller.signal.aborted) {
          cacheClientTts(cleanText, wavBytes);
          const played = await playAmplifiedWav(wavBytes, loudVolume, undefined, onEnd);
          if (played) return;
        }
      }
    } catch {
      // Aborted by user stop? Do not fall back to another voice.
      if (activeTtsAbort !== controller) {
        return;
      }
      // Otherwise fall through to native/local TTS offline fallback
    } finally {
      window.clearTimeout(timeout);
      if (activeTtsAbort === controller) {
        activeTtsAbort = null;
      }
    }
  }

  // 2. Fallback (offline / Capacitor native): Device TTS on loud playback channel
  if (isNativePlatform()) {
    try {
      onStart?.();
      await TextToSpeech.stop().catch(() => {});

      const langsToTry = ['ar-EG', 'ar-SA', 'ar'];
      let spoke = false;
      for (const lang of langsToTry) {
        try {
          await TextToSpeech.speak({
            text: cleanText,
            lang,
            rate: 0.94,
            pitch: 1.0,
            volume: loudVolume,
            category: 'playback',
            queueStrategy: QueueStrategy.Flush,
          });
          spoke = true;
          break;
        } catch {
          // try next Arabic locale
        }
      }
      if (spoke) {
        onEnd?.();
        return;
      }
    } catch {
      // Fallback to Web speechSynthesis if native TTS engine unavailable
    }
  }

  // 3. Final fallback: Web speechSynthesis
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.();
    return;
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
      await new Promise((r) => window.setTimeout(r, 70));
    }
    if (synth.paused) {
      synth.resume();
    }

    const voices = await waitForWebVoices(700);
    const bestVoice = pickBestWebArabicVoiceFromList(voices);

    const trySpeak = (langFallback: string, canRetry: boolean) => {
      const utter = new SpeechSynthesisUtterance(cleanText);
      activeSpeechUtterance = utter;

      if (bestVoice && langFallback === 'auto') {
        utter.voice = bestVoice;
        utter.lang = bestVoice.lang;
      } else {
        utter.lang = langFallback === 'auto' ? 'ar-EG' : langFallback;
      }
      utter.volume = 1.0;
      utter.rate = 0.94;
      utter.pitch = 1.0;

      utter.onstart = () => onStart?.();
      utter.onend = () => {
        if (activeSpeechUtterance === utter) activeSpeechUtterance = null;
        onEnd?.();
      };
      utter.onerror = () => {
        if (activeSpeechUtterance === utter) activeSpeechUtterance = null;
        if (canRetry) {
          const nextLang =
            utter.lang.toLowerCase().startsWith('ar-eg') ? 'ar-SA' : 'ar';
          window.setTimeout(() => trySpeak(nextLang, false), 60);
        } else {
          onError?.();
        }
      };

      synth.resume();
      synth.speak(utter);
    };

    trySpeak('auto', true);
  } catch {
    onError?.();
  }
}

export function stopArabicSpeechNativeOrWeb(): void {
  if (activeTtsAbort) {
    const ctrl = activeTtsAbort;
    activeTtsAbort = null;
    ctrl.abort();
  }
  if (activeBufferSource) {
    const src = activeBufferSource;
    activeBufferSource = null;
    try {
      src.onended = null;
      src.stop();
    } catch {
      // ignore if already stopped
    }
  }
  activeSpeechUtterance = null;
  if (isNativePlatform()) {
    void TextToSpeech.stop().catch(() => {});
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function requestNotificationPermissionNativeOrWeb(): Promise<void> {
  if (isNativePlatform()) {
    try {
      const check = await LocalNotifications.checkPermissions();
      if (check.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
      await LocalNotifications.createChannel({
        id: 'safe_arrival',
        name: 'وصلت بالسلامة',
        description: 'تنبيهات تأكيد الوصول الآمن إلى الوجهة',
        importance: 4,
        vibration: true,
      }).catch(() => {});
    } catch {
      // ignore if notifications unavailable
    }
    return;
  }

  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'default'
  ) {
    try {
      await Notification.requestPermission();
    } catch {
      // ignore optional permission errors
    }
  }
}

export async function showSystemNotificationNativeOrWeb(
  title: string,
  body: string
): Promise<void> {
  if (isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 2147483000) || 1001,
              title,
              body,
              channelId: 'safe_arrival',
            },
          ],
        });
      }
      return;
    } catch {
      // ignore native notification error
    }
  }

  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
      });
    } catch {
      // ignore notification errors on restricted environments
    }
  }
}

export async function shareNativeOrWeb(payload: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (isNativePlatform()) {
    try {
      await Share.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
        dialogTitle: payload.title,
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('abort')) {
        return 'cancelled';
      }
      return 'unsupported';
    }
  }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      return 'unsupported';
    }
  }

  return 'unsupported';
}
