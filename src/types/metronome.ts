export type SoundPack = 'woodblock' | 'mechanical' | 'drumkit' | 'synth';

export type SubdivisionMode = 'quarter' | 'eighth' | 'triplet' | 'sixteenth' | 'swing';

export type BeatLevel = 'accent' | 'normal' | 'mute';

export interface TimeSignatureDef {
  id: string;
  label: string;
  beats: number;
  denominator: 4 | 8;
  defaultPattern: BeatLevel[];
}

export interface SpeedTrainerConfig {
  enabled: boolean;
  incrementBpm: number;
  everyBars: number;
  targetBpm: number;
}

export interface GapTrainerConfig {
  enabled: boolean;
  playBars: number;
  muteBars: number;
}

export interface PolyrhythmConfig {
  enabled: boolean;
  beats: number; // Secondary pulse count per measure (e.g. 3 against 4)
}

export interface MetronomePreset {
  id: string;
  name: string;
  bpm: number;
  timeSignatureId: string;
  subdivision: SubdivisionMode;
  soundPack: SoundPack;
  synthNote: string;
  beatPattern: BeatLevel[];
  polyrhythm?: PolyrhythmConfig;
}

export interface StepEvent {
  beatIndex: number;
  subIndex: number;
  subCount: number;
  barCount: number;
  isSilentBar: boolean;
  isCountIn: boolean;
  countInBeat: number;
  beatLevel: BeatLevel;
  bpm: number;
  beatDurationSec: number;
  barsUntilSpeedUp: number;
  gapCycleIndex: number;
}

export interface PolyStepEvent {
  polyBeat: number;
  polyTotal: number;
}

export interface TunerNote {
  label: string;
  subLabel?: string;
  freq: number;
}

export const TIME_SIGNATURES: TimeSignatureDef[] = [
  { id: '2/4', label: '2/4', beats: 2, denominator: 4, defaultPattern: ['accent', 'normal'] },
  { id: '3/4', label: '3/4', beats: 3, denominator: 4, defaultPattern: ['accent', 'normal', 'normal'] },
  { id: '4/4', label: '4/4', beats: 4, denominator: 4, defaultPattern: ['accent', 'normal', 'normal', 'normal'] },
  { id: '5/4', label: '5/4', beats: 5, denominator: 4, defaultPattern: ['accent', 'normal', 'normal', 'accent', 'normal'] },
  { id: '6/8', label: '6/8', beats: 6, denominator: 8, defaultPattern: ['accent', 'normal', 'normal', 'accent', 'normal', 'normal'] },
  { id: '7/8', label: '7/8', beats: 7, denominator: 8, defaultPattern: ['accent', 'normal', 'accent', 'normal', 'accent', 'normal', 'normal'] },
  { id: '9/8', label: '9/8', beats: 9, denominator: 8, defaultPattern: ['accent', 'normal', 'normal', 'accent', 'normal', 'normal', 'accent', 'normal', 'normal'] },
  { id: '12/8', label: '12/8', beats: 12, denominator: 8, defaultPattern: ['accent', 'normal', 'normal', 'accent', 'normal', 'normal', 'accent', 'normal', 'normal', 'accent', 'normal', 'normal'] },
];

export const SUBDIVISIONS: { id: SubdivisionMode; label: string; short: string; count: number }[] = [
  { id: 'quarter', label: 'Quarter (1x)', short: '1/4', count: 1 },
  { id: 'eighth', label: 'Eighth (2x)', short: '1/8', count: 2 },
  { id: 'triplet', label: 'Triplet (3x)', short: '1/8T', count: 3 },
  { id: 'sixteenth', label: 'Sixteenth (4x)', short: '1/16', count: 4 },
  { id: 'swing', label: 'Swing (2:1)', short: 'SWG', count: 2 },
];

export const SOUND_PACKS: { id: SoundPack; label: string; desc: string }[] = [
  { id: 'woodblock', label: 'Woodblock', desc: 'Warm resonant wooden knock' },
  { id: 'mechanical', label: 'Mechanical', desc: 'Crisp quartz pendulum click' },
  { id: 'drumkit', label: 'Drumkit', desc: 'Rimshot, snare tap & hi-hat' },
  { id: 'synth', label: 'Synth Tone', desc: 'Tuned oscillator pitch pulse' },
];

export const POLYRHYTHM_OPTIONS = [2, 3, 4, 5, 6, 7];

export const GUITAR_TUNING_NOTES: TunerNote[] = [
  { label: 'E2', subLabel: '6th', freq: 82.41 },
  { label: 'A2', subLabel: '5th', freq: 110.0 },
  { label: 'D3', subLabel: '4th', freq: 146.83 },
  { label: 'G3', subLabel: '3rd', freq: 196.0 },
  { label: 'B3', subLabel: '2nd', freq: 246.94 },
  { label: 'E4', subLabel: '1st', freq: 329.63 },
];

export const CHROMATIC_DRONE_NOTES: TunerNote[] = [
  { label: 'A4', subLabel: '440 Hz REF', freq: 440.0 },
  { label: 'C3', freq: 130.81 },
  { label: 'C#3', freq: 138.59 },
  { label: 'D3', freq: 146.83 },
  { label: 'D#3', freq: 155.56 },
  { label: 'E3', freq: 164.81 },
  { label: 'F3', freq: 174.61 },
  { label: 'F#3', freq: 185.0 },
  { label: 'G3', freq: 196.0 },
  { label: 'G#3', freq: 207.65 },
  { label: 'A3', freq: 220.0 },
  { label: 'A#3', freq: 233.08 },
  { label: 'B3', freq: 246.94 },
  { label: 'C4', freq: 261.63 },
  { label: 'D4', freq: 293.66 },
  { label: 'E4', freq: 329.63 },
  { label: 'F4', freq: 349.23 },
  { label: 'G4', freq: 392.0 },
  { label: 'B4', freq: 493.88 },
];

export const SYNTH_NOTES: { label: string; freq: number }[] = [
  { label: 'C2', freq: 65.41 },
  { label: 'D2', freq: 73.42 },
  { label: 'E2', freq: 82.41 },
  { label: 'F2', freq: 87.31 },
  { label: 'G2', freq: 98.0 },
  { label: 'A2', freq: 110.0 },
  { label: 'B2', freq: 123.47 },
  { label: 'C3', freq: 130.81 },
  { label: 'D3', freq: 146.83 },
  { label: 'E3', freq: 164.81 },
  { label: 'F3', freq: 174.61 },
  { label: 'G3', freq: 196.0 },
  { label: 'A3', freq: 220.0 },
  { label: 'B3', freq: 246.94 },
  { label: 'C4', freq: 261.63 },
  { label: 'D4', freq: 293.66 },
  { label: 'E4', freq: 329.63 },
  { label: 'F4', freq: 349.23 },
  { label: 'G4', freq: 392.0 },
  { label: 'A4', freq: 440.0 },
  { label: 'B4', freq: 493.88 },
];

export const DEFAULT_PRESETS: MetronomePreset[] = [
  {
    id: 'preset-warmup',
    name: 'Warmup Groove',
    bpm: 80,
    timeSignatureId: '4/4',
    subdivision: 'eighth',
    soundPack: 'woodblock',
    synthNote: 'C4',
    beatPattern: ['accent', 'normal', 'normal', 'normal'],
  },
  {
    id: 'preset-rock',
    name: 'Standard Rock',
    bpm: 120,
    timeSignatureId: '4/4',
    subdivision: 'quarter',
    soundPack: 'drumkit',
    synthNote: 'A3',
    beatPattern: ['accent', 'normal', 'accent', 'normal'],
  },
  {
    id: 'preset-poly43',
    name: '4:3 Polyrhythm Drill',
    bpm: 100,
    timeSignatureId: '4/4',
    subdivision: 'quarter',
    soundPack: 'woodblock',
    synthNote: 'C4',
    beatPattern: ['accent', 'normal', 'normal', 'normal'],
    polyrhythm: { enabled: true, beats: 3 },
  },
  {
    id: 'preset-odd78',
    name: 'Prog Odd Meter',
    bpm: 136,
    timeSignatureId: '7/8',
    subdivision: 'quarter',
    soundPack: 'woodblock',
    synthNote: 'E3',
    beatPattern: ['accent', 'normal', 'accent', 'normal', 'accent', 'normal', 'normal'],
  },
];

export function getTempoMarking(bpm: number): string {
  if (bpm < 45) return 'Grave';
  if (bpm < 60) return 'Largo';
  if (bpm < 72) return 'Adagio';
  if (bpm < 92) return 'Andante';
  if (bpm < 112) return 'Moderato';
  if (bpm < 136) return 'Allegro';
  if (bpm < 168) return 'Vivace';
  if (bpm < 200) return 'Presto';
  return 'Prestissimo';
}
