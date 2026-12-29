import { useCallback, useEffect, useRef, useState } from 'react';
import { GpsPosition, NavigationStep } from '../types/station';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';
import {
  ensureArabicInstruction,
  formatMisterName,
  toEgyptianSpokenInstruction,
} from '../utils/directionsAr';
import {
  speakArabicNativeOrWeb,
  stopArabicSpeechNativeOrWeb,
} from '../utils/platform';
import {
  setRoadMusicDucked,
  setRoadMusicVolume,
  startRoadMusic,
  stopRoadMusic,
} from '../utils/roadMusic';

const VOLUME_STORAGE_KEY = 'ji_oil_voice_volume_v2';
const MUSIC_ENABLED_KEY = 'ji_oil_road_music_enabled_v1';
const MUSIC_VOLUME_KEY = 'ji_oil_road_music_vol_v1';

const LONG_STRETCH_START_METERS = 450;
const LONG_STRETCH_STOP_METERS = 240;

function readStoredVolume(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0 && val <= 1) return val;
    return fallback;
  } catch {
    return fallback;
  }
}

function readStoredMusicEnabled(): boolean {
  try {
    const raw = localStorage.getItem(MUSIC_ENABLED_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

function cleanSpokenName(raw?: string): string {
  return formatMisterName(raw);
}

function buildBuddyCallout(userName?: string): string {
  const name = cleanSpokenName(userName);
  return name ? `يا ${name}` : 'يا صاحبي';
}

function buildStepPhrase(
  instruction: string,
  distanceMeters: number,
  stage: 'intro' | 'preturn' | 'imminent',
  userName?: string,
  stepIndex = 0,
  musicEnabled = true
): string {
  const clean = toEgyptianSpokenInstruction(instruction);
  const distText = formatDistanceAr(distanceMeters);
  const buddy = buildBuddyCallout(userName);
  const v = Math.abs(stepIndex) % 3;

  if (stage === 'imminent') {
    if (!clean) {
      return `أيوة ${buddy}، دلوقتي جهّز نفسك للّفة اللي جاية`;
    }
    const templates = [
      `أيوة ${buddy}، دلوقتي ${clean}`,
      `يلا حالا ${buddy}، ${clean}`,
      `دلوقتي ${buddy}، ${clean}، على مهلك`,
    ];
    return templates[v];
  }

  if (stage === 'preturn') {
    if (!clean) {
      return `خلي بالك ${buddy}، كمان ${distText} فيه لفة`;
    }
    const templates = [
      `خلي بالك ${buddy}، بعد ${distText}، ${clean}`,
      `جهّز نفسك ${buddy}، كمان ${distText}، ${clean}`,
      `قربنا ${buddy}! بعد ${distText}، ${clean}`,
    ];
    return templates[v];
  }

  // Long comfortable cruising stretch — mention music warmly when enabled!
  if (distanceMeters >= LONG_STRETCH_START_METERS) {
    if (musicEnabled) {
      if (!clean) {
        return `يلا بينا ${buddy}، قدّامنا ${distText} طوالي، خليك رايق وأنا مشغّللك موسيقى على الطريق`;
      }
      const longTemplates = [
        `يلا بينا ${buddy}، قدّامنا ${distText} طوالي، خليك رايق وأنا مشغّللك موسيقى، وبعدها ${clean}`,
        `الطريق رايق ${buddy}! كمّل ${distText} مع شوية موسيقى، وبعدين ${clean}`,
        `على مهلك ${buddy}، لسه ${distText}، هسمّعك موسيقى لحد ما نقرّب ونقولك ${clean}`,
      ];
      return longTemplates[v];
    }
    return clean
      ? `الطريق رايق ${buddy}، كمّل ${distText} وبعدها ${clean}`
      : `ماشيين تمام ${buddy}، كمّل طوالي مسافة ${distText}`;
  }

  if (!clean) {
    return `تمام ${buddy}، كمّل طوالي لمسافة ${distText}`;
  }

  const normalTemplates = [
    `بص ${buddy}، كمّل ${distText} وبعدها ${clean}`,
    `تمام ${buddy}، امشي ${distText} وبعدين ${clean}`,
    `على مهلك ${buddy}، قدّامك ${distText} وبعدها ${clean}`,
  ];
  return normalTemplates[v];
}

interface UseArabicVoiceGuideParams {
  enabled: boolean;
  isNavigating: boolean;
  stationName: string;
  stationId: string | null;
  currentStep: NavigationStep | null;
  activeStepIndex: number;
  currentPosition: GpsPosition | null;
  hasArrived: boolean;
  userName?: string;
}

export function useArabicVoiceGuide({
  enabled,
  isNavigating,
  stationName,
  stationId,
  currentStep,
  activeStepIndex,
  currentPosition,
  hasArrived,
  userName = '',
}: UseArabicVoiceGuideParams) {
  const [volume, setVolumeState] = useState<number>(() =>
    readStoredVolume(VOLUME_STORAGE_KEY, 1.0)
  );
  const [musicEnabled, setMusicEnabledState] = useState<boolean>(() =>
    readStoredMusicEnabled()
  );
  const [musicVolume, setMusicVolumeState] = useState<number>(() =>
    readStoredVolume(MUSIC_VOLUME_KEY, 0.55)
  );
  const [musicForcedOn, setMusicForcedOn] = useState(false);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const spokenKeysRef = useRef<Set<string>>(new Set());
  const lastSpokenAtRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);

  const setVolume = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setVolumeState(clamped);
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore quota errors
    }
  }, []);

  const setMusicVolume = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setMusicVolumeState(clamped);
    setRoadMusicVolume(clamped);
    try {
      localStorage.setItem(MUSIC_VOLUME_KEY, String(clamped));
    } catch {
      // ignore quota errors
    }
  }, []);

  const toggleMusic = useCallback(() => {
    if (isMusicPlaying) {
      // Currently playing -> user wants to mute road music
      setMusicEnabledState(false);
      setMusicForcedOn(false);
      stopRoadMusic();
      setIsMusicPlaying(false);
      try {
        localStorage.setItem(MUSIC_ENABLED_KEY, 'false');
      } catch {
        // ignore quota errors
      }
      return;
    }

    // Currently off -> enable and start immediately so driver can enjoy it right away
    setMusicEnabledState(true);
    setMusicForcedOn(true);
    startRoadMusic(musicVolume);
    setIsMusicPlaying(true);
    try {
      localStorage.setItem(MUSIC_ENABLED_KEY, 'true');
    } catch {
      // ignore quota errors
    }
  }, [isMusicPlaying, musicVolume]);

  const stopSpeaking = useCallback(() => {
    stopArabicSpeechNativeOrWeb();
    setRoadMusicDucked(false);
    setIsSpeaking(false);
  }, []);

  const speakArabic = useCallback(
    (text: string, urgent = false) => {
      if (!enabled || volume <= 0.01) {
        return;
      }

      const now = Date.now();
      if (!urgent && now - lastSpokenAtRef.current < 3200) {
        return;
      }

      lastSpokenAtRef.current = now;
      setRoadMusicDucked(true);
      void speakArabicNativeOrWeb({
        text,
        volume,
        onStart: () => {
          setIsSpeaking(true);
          setRoadMusicDucked(true);
        },
        onEnd: () => {
          setIsSpeaking(false);
          setRoadMusicDucked(false);
        },
        onError: () => {
          setIsSpeaking(false);
          setRoadMusicDucked(false);
        },
      });
    },
    [enabled, volume]
  );

  // Reset spoken milestones and music override when destination changes
  useEffect(() => {
    spokenKeysRef.current.clear();
    lastSpokenAtRef.current = 0;
    if (!isNavigating) {
      setMusicForcedOn(false);
      stopSpeaking();
      stopRoadMusic();
      setIsMusicPlaying(false);
    }
  }, [stationId, isNavigating, stopSpeaking]);

  // Auto-play relaxing road music on long quiet stretches with no imminent turns
  useEffect(() => {
    if (!isNavigating || hasArrived || !musicEnabled) {
      stopRoadMusic();
      setIsMusicPlaying(false);
      return;
    }

    const distToTurn =
      currentStep && currentPosition
        ? haversineDistanceMeters(currentPosition, currentStep.endLocation)
        : currentStep?.distanceMeters ?? 0;

    if (musicForcedOn || !currentStep || distToTurn >= LONG_STRETCH_START_METERS) {
      startRoadMusic(musicVolume);
      setIsMusicPlaying(true);
    } else if (distToTurn <= LONG_STRETCH_STOP_METERS) {
      stopRoadMusic();
      setIsMusicPlaying(false);
    }
  }, [
    isNavigating,
    hasArrived,
    musicEnabled,
    musicForcedOn,
    musicVolume,
    currentStep,
    currentPosition,
  ]);

  // Clear manual force-on when stepping into a new turn if driver wants auto behavior later
  useEffect(() => {
    if (hasArrived) {
      setMusicForcedOn(false);
    }
  }, [hasArrived]);

  // Keep screen awake and register MediaSession metadata for background continuity
  useEffect(() => {
    if (!isNavigating || typeof navigator === 'undefined') return;

    let cancelled = false;
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release?: () => Promise<void> }>;
      };
    };

    const acquireWakeLock = async () => {
      if (!navWithWakeLock.wakeLock || cancelled) return;
      try {
        wakeLockRef.current = await navWithWakeLock.wakeLock.request('screen');
      } catch {
        // Wake lock optional on unsupported browsers
      }
    };

    void acquireWakeLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isNavigating) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `صاحب الطريق — ${stationName}`,
          artist: 'محطات جي اويل',
          album: 'توجيه صوتي وموسيقى الطريق',
        });
        navigator.mediaSession.playbackState =
          enabled || isMusicPlaying ? 'playing' : 'paused';
      } catch {
        // ignore if MediaMetadata unsupported
      }
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (wakeLockRef.current?.release) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [isNavigating, stationName, enabled, isMusicPlaying]);

  // Trigger anti-spam distance-aware friendly buddy voice alerts
  useEffect(() => {
    if (!isNavigating || !enabled) return;

    if (hasArrived) {
      const arrivalKey = `arrived:${stationId ?? stationName}`;
      if (!spokenKeysRef.current.has(arrivalKey)) {
        spokenKeysRef.current.add(arrivalKey);
        const buddy = buildBuddyCallout(userName);
        speakArabic(
          `حمد الله على السلامة ${buddy}! وصلنا بالسلامة لـ ${stationName}، نوّرت الدنيا`,
          true
        );
      }
      return;
    }

    if (!currentStep) return;

    const introKey = `intro:${activeStepIndex}`;
    const instruction = ensureArabicInstruction(
      currentStep.instructions,
      currentStep.maneuver,
      stationName
    );

    if (!spokenKeysRef.current.has(introKey)) {
      spokenKeysRef.current.add(introKey);
      speakArabic(
        buildStepPhrase(
          instruction,
          currentStep.distanceMeters,
          'intro',
          userName,
          activeStepIndex,
          musicEnabled
        ),
        true
      );
      return;
    }

    if (currentPosition) {
      const distToTurn = haversineDistanceMeters(
        currentPosition,
        currentStep.endLocation
      );

      if (distToTurn <= 65) {
        const immKey = `imminent:${activeStepIndex}`;
        if (!spokenKeysRef.current.has(immKey)) {
          spokenKeysRef.current.add(immKey);
          speakArabic(
            buildStepPhrase(
              instruction,
              distToTurn,
              'imminent',
              userName,
              activeStepIndex,
              musicEnabled
            ),
            true
          );
        }
      } else if (distToTurn <= 230 && currentStep.distanceMeters > 340) {
        const preKey = `preturn:${activeStepIndex}`;
        if (!spokenKeysRef.current.has(preKey)) {
          spokenKeysRef.current.add(preKey);
          speakArabic(
            buildStepPhrase(
              instruction,
              distToTurn,
              'preturn',
              userName,
              activeStepIndex,
              musicEnabled
            )
          );
        }
      }
    }
  }, [
    isNavigating,
    enabled,
    hasArrived,
    stationId,
    stationName,
    currentStep,
    activeStepIndex,
    currentPosition,
    userName,
    musicEnabled,
    speakArabic,
  ]);

  const repeatInstruction = useCallback(() => {
    if (!isNavigating) return;
    const buddy = buildBuddyCallout(userName);
    if (hasArrived) {
      speakArabic(
        `وصلنا خلاص ${buddy} لـ ${stationName}، ألف حمد الله على السلامة`,
        true
      );
      return;
    }
    if (currentStep) {
      const dist = currentPosition
        ? haversineDistanceMeters(currentPosition, currentStep.endLocation)
        : currentStep.distanceMeters;
      speakArabic(
        buildStepPhrase(
          ensureArabicInstruction(
            currentStep.instructions,
            currentStep.maneuver,
            stationName
          ),
          dist,
          dist <= 75 ? 'imminent' : 'preturn',
          userName,
          activeStepIndex,
          musicEnabled
        ),
        true
      );
    }
  }, [
    isNavigating,
    hasArrived,
    stationName,
    currentStep,
    currentPosition,
    userName,
    activeStepIndex,
    musicEnabled,
    speakArabic,
  ]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopRoadMusic();
    };
  }, [stopSpeaking]);

  return {
    volume,
    setVolume,
    musicEnabled,
    musicVolume,
    isMusicPlaying,
    toggleMusic,
    setMusicVolume,
    isSpeaking,
    repeatInstruction,
    stopSpeaking,
  };
}

