// Warm, soothing procedural chill road-trip background music engine using Web Audio API.
// Works 100% offline with zero external audio files and automatically ducks when voice guidance speaks.
import { ensureAudioContext } from './platform';

interface ChordVoicing {
  bass: number;
  pad: number[];
  arp: number[];
}

// Relaxed late-afternoon coastal drive progression: Cmaj7 -> Am7 -> Fmaj7 -> G6
const ROAD_CHORDS: ChordVoicing[] = [
  {
    bass: 130.81, // C3
    pad: [261.63, 329.63, 392.0, 493.88], // C4 E4 G4 B4
    arp: [523.25, 493.88, 392.0, 329.63, 392.0, 493.88, 659.25, 493.88],
  },
  {
    bass: 110.0, // A2
    pad: [220.0, 261.63, 329.63, 392.0], // A3 C4 E4 G4
    arp: [440.0, 392.0, 329.63, 261.63, 329.63, 392.0, 523.25, 392.0],
  },
  {
    bass: 87.31, // F2
    pad: [220.0, 261.63, 329.63, 349.23], // A3 C4 E4 F4
    arp: [349.23, 440.0, 523.25, 440.0, 329.63, 440.0, 523.25, 349.23],
  },
  {
    bass: 98.0, // G2
    pad: [196.0, 246.94, 329.63, 392.0], // G3 B3 E4 G4
    arp: [392.0, 329.63, 293.66, 329.63, 392.0, 493.88, 587.33, 493.88],
  },
];

const EIGHTH_NOTE_MS = 340; // ~88 BPM laid-back groove
const MAX_MASTER_GAIN = 0.24; // Warm background level that never overpowers navigation voice

let masterGain: GainNode | null = null;
let filterNode: BiquadFilterNode | null = null;
let delayNode: DelayNode | null = null;
let feedbackGain: GainNode | null = null;
let tickTimer: number | null = null;
let isRunning = false;
let isDucked = false;
let baseVolume = 0.55;
let stepCounter = 0;

function computeEffectiveGain(): number {
  const safeVol = Math.min(1, Math.max(0, baseVolume));
  const duckMultiplier = isDucked ? 0.16 : 1.0;
  return MAX_MASTER_GAIN * safeVol * duckMultiplier;
}

function applyGainRamp(target: number, durationSec: number): void {
  if (!masterGain) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
    masterGain.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + durationSec);
  } catch {
    // ignore Web Audio scheduling errors
  }
}

function ensureGraph(): AudioContext | null {
  const ctx = ensureAudioContext();
  if (!ctx) return null;

  if (!masterGain || !filterNode) {
    filterNode = ctx.createBiquadFilter();
    filterNode.type = 'lowpass';
    filterNode.frequency.value = 1450;
    filterNode.Q.value = 0.7;

    delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = 0.34;
    feedbackGain = ctx.createGain();
    feedbackGain.gain.value = 0.26;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.22;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    // Warm filtered dry path + soft atmospheric delay echo
    filterNode.connect(masterGain);
    filterNode.connect(delayNode);
    delayNode.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    delayNode.connect(wetGain);
    wetGain.connect(masterGain);
    masterGain.connect(ctx.destination);
  }

  return ctx;
}

function playSoftTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  type: OscillatorType,
  peakGain: number,
  attackSec: number,
  releaseSec: number,
  detuneCents = 0
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (detuneCents) {
    osc.detune.setValueAtTime(detuneCents, now);
  }
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peakGain, now + attackSec);
  env.gain.exponentialRampToValueAtTime(0.0001, now + attackSec + releaseSec);

  osc.connect(env);
  env.connect(dest);
  osc.start(now);
  osc.stop(now + attackSec + releaseSec + 0.05);
}

function playBeatStep(): void {
  if (!isRunning || !filterNode) return;
  const ctx = ensureAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const chordIdx = Math.floor(stepCounter / 8) % ROAD_CHORDS.length;
  const beatInBar = stepCounter % 8;
  const chord = ROAD_CHORDS[chordIdx];

  // Trigger warm Rhodes pad chord + deep bass at start of each bar
  if (beatInBar === 0) {
    playSoftTone(ctx, filterNode, chord.bass, 'triangle', 0.34, 0.08, 2.55);
    chord.pad.forEach((note, idx) => {
      playSoftTone(
        ctx,
        filterNode!,
        note,
        'sine',
        0.13,
        0.38,
        2.6,
        idx % 2 === 0 ? -4 : 4
      );
    });
  }

  // Gentle bass heartbeat on beat 4
  if (beatInBar === 4) {
    playSoftTone(ctx, filterNode, chord.bass * 1.5, 'sine', 0.12, 0.06, 1.1);
  }

  // Delicate electric-piano arpeggio note
  const arpNote = chord.arp[beatInBar];
  if (arpNote && (beatInBar % 2 === 0 || beatInBar === 5 || beatInBar === 7)) {
    playSoftTone(ctx, filterNode, arpNote, 'sine', 0.11, 0.025, 0.85);
  }

  stepCounter = (stepCounter + 1) % (ROAD_CHORDS.length * 8);
}

export function startRoadMusic(volume = 0.55): void {
  baseVolume = Math.min(1, Math.max(0, volume));
  const ctx = ensureGraph();
  if (!ctx) return;

  if (isRunning) {
    applyGainRamp(computeEffectiveGain(), 0.7);
    return;
  }

  isRunning = true;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  applyGainRamp(computeEffectiveGain(), 1.5);
  playBeatStep();
  tickTimer = window.setInterval(playBeatStep, EIGHTH_NOTE_MS);
}

export function stopRoadMusic(): void {
  if (!isRunning) return;
  isRunning = false;
  if (tickTimer !== null) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
  applyGainRamp(0.0001, 0.9);
}

export function setRoadMusicDucked(ducked: boolean): void {
  isDucked = ducked;
  if (isRunning) {
    applyGainRamp(computeEffectiveGain(), ducked ? 0.22 : 0.75);
  }
}

export function setRoadMusicVolume(volume: number): void {
  baseVolume = Math.min(1, Math.max(0, volume));
  if (isRunning) {
    applyGainRamp(computeEffectiveGain(), 0.25);
  }
}

export function isRoadMusicActive(): boolean {
  return isRunning;
}
