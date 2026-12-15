import {
  BeatLevel,
  GapTrainerConfig,
  PolyrhythmConfig,
  PolyStepEvent,
  SoundPack,
  SpeedTrainerConfig,
  StepEvent,
  SubdivisionMode,
  SYNTH_NOTES,
} from '../types/metronome';

export interface EngineSettings {
  bpm: number;
  beatsPerBar: number;
  denominator: 4 | 8;
  subdivision: SubdivisionMode;
  beatPattern: BeatLevel[];
  soundPack: SoundPack;
  synthNote: string;
  volume: number; // 0..1
  subVolume: number; // 0..1
  muted: boolean;
  countInEnabled: boolean;
  polyrhythm: PolyrhythmConfig;
  speedTrainer: SpeedTrainerConfig;
  gapTrainer: GapTrainerConfig;
}

export interface EngineCallbacks {
  onStep: (event: StepEvent) => void;
  onPolyStep: (event: PolyStepEvent) => void;
  onBpmAutoChange: (newBpm: number) => void;
}

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.11;

export class MetronomeEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private pendingUiTimers: Set<number> = new Set();

  // Continuous reference tuner/drone nodes
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private droneActive = false;
  private droneVolume = 0.25;

  private isRunning = false;
  private nextNoteTime = 0;
  private currentBeat = 0;
  private currentSub = 0;
  private barCount = 0;
  private barsSinceSpeedUp = 0;

  // Count-in state
  private inCountIn = false;
  private countInBeat = 0;

  // Polyrhythm parallel timeline
  private nextPolyTime = 0;
  private currentPolyBeat = 0;

  private settings: EngineSettings;
  private callbacks: EngineCallbacks;

  constructor(initialSettings: EngineSettings, callbacks: EngineCallbacks) {
    this.settings = initialSettings;
    this.callbacks = callbacks;
  }

  public updateSettings(next: EngineSettings) {
    const polyJustEnabled = !this.settings.polyrhythm.enabled && next.polyrhythm.enabled;
    const polyChangedCount = this.settings.polyrhythm.beats !== next.polyrhythm.beats;
    this.settings = next;

    if (this.currentBeat >= next.beatsPerBar) {
      this.currentBeat = 0;
      this.currentSub = 0;
    }

    if (this.isRunning && (polyJustEnabled || polyChangedCount)) {
      this.currentPolyBeat = 0;
      if (this.ctx) {
        this.nextPolyTime = Math.max(this.ctx.currentTime + 0.02, this.nextNoteTime);
      }
    }
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.15);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public start() {
    if (this.isRunning) return;
    const ctx = this.ensureContext();
    this.isRunning = true;
    this.currentBeat = 0;
    this.currentSub = 0;
    this.barCount = 0;
    this.barsSinceSpeedUp = 0;
    this.inCountIn = this.settings.countInEnabled;
    this.countInBeat = 0;

    const startTime = ctx.currentTime + 0.05;
    this.nextNoteTime = startTime;

    // Align polyrhythm to start right after count-in bar (or immediately if no count-in)
    const countInOffset = this.inCountIn
      ? this.settings.beatsPerBar * this.getBeatDurationSec()
      : 0;
    this.currentPolyBeat = 0;
    this.nextPolyTime = startTime + countInOffset;

    this.timerId = window.setInterval(() => this.scheduler(), LOOKAHEAD_MS);
  }

  public stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.inCountIn = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.pendingUiTimers.forEach((id) => window.clearTimeout(id));
    this.pendingUiTimers.clear();
  }

  public playSingleBeat(level: BeatLevel = 'accent') {
    const ctx = this.ensureContext();
    this.triggerVoice(ctx, ctx.currentTime + 0.01, level, false);
  }

  /* ========================================================
     REFERENCE TUNER / DRONE GENERATOR
     ======================================================== */

  public startDrone(freq: number, volume?: number) {
    const ctx = this.ensureContext();
    if (typeof volume === 'number') this.droneVolume = volume;

    if (this.droneActive && this.droneOsc1 && this.droneOsc2) {
      const now = ctx.currentTime;
      this.droneOsc1.frequency.setTargetAtTime(freq, now, 0.03);
      this.droneOsc2.frequency.setTargetAtTime(freq * 2, now, 0.03);
      return;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(
      Math.max(0.001, this.droneVolume * 0.45),
      ctx.currentTime + 0.08
    );

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, ctx.currentTime);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, ctx.currentTime);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.22, ctx.currentTime);

    osc1.connect(filter);
    osc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    osc1.start();
    osc2.start();

    this.droneOsc1 = osc1;
    this.droneOsc2 = osc2;
    this.droneGain = master;
    this.droneActive = true;
  }

  public setDroneVolume(vol: number) {
    this.droneVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.droneGain && this.droneActive) {
      this.droneGain.gain.setTargetAtTime(
        Math.max(0.0001, this.droneVolume * 0.45),
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public stopDrone() {
    if (!this.droneActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.droneGain?.gain.setTargetAtTime(0.0001, now, 0.03);
      this.droneOsc1?.stop(now + 0.12);
      this.droneOsc2?.stop(now + 0.12);
    } catch {
      // Ignore already-stopped nodes
    }
    this.droneOsc1 = null;
    this.droneOsc2 = null;
    this.droneGain = null;
    this.droneActive = false;
  }

  public dispose() {
    this.stop();
    this.stopDrone();
  }

  /* ========================================================
     SCHEDULER LOOP
     ======================================================== */

  private getSubCount(): number {
    switch (this.settings.subdivision) {
      case 'quarter':
        return 1;
      case 'eighth':
      case 'swing':
        return 2;
      case 'triplet':
        return 3;
      case 'sixteenth':
        return 4;
    }
  }

  private getBeatDurationSec(): number {
    const quarterSec = 60 / Math.max(20, Math.min(320, this.settings.bpm));
    return this.settings.denominator === 8 ? quarterSec * 0.5 : quarterSec;
  }

  private getStepDurationSec(subIndex: number, subCount: number, beatDurationSec: number): number {
    if (this.settings.subdivision === 'swing' && subCount === 2) {
      return subIndex === 0 ? beatDurationSec * (2 / 3) : beatDurationSec * (1 / 3);
    }
    return beatDurationSec / subCount;
  }

  private isBarSilent(barIdx: number): boolean {
    const { gapTrainer } = this.settings;
    if (!gapTrainer.enabled || gapTrainer.muteBars <= 0) return false;
    const cycleLen = Math.max(1, gapTrainer.playBars + gapTrainer.muteBars);
    return barIdx % cycleLen >= gapTrainer.playBars;
  }

  private scheduler() {
    if (!this.ctx || !this.isRunning) return;

    // 1) Primary meter & subdivision schedule
    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (this.inCountIn) {
        this.scheduleCountInStep(this.nextNoteTime);
        this.advanceCountIn();
      } else {
        this.scheduleCurrentStep(this.nextNoteTime);
        this.advanceStep();
      }
    }

    // 2) Parallel Polyrhythm schedule
    if (this.settings.polyrhythm.enabled && !this.inCountIn) {
      const polyTotal = Math.max(2, this.settings.polyrhythm.beats);
      while (this.nextPolyTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        this.schedulePolyStep(this.nextPolyTime, this.currentPolyBeat, polyTotal);
        const measureDurationSec = this.settings.beatsPerBar * this.getBeatDurationSec();
        this.nextPolyTime += measureDurationSec / polyTotal;
        this.currentPolyBeat = (this.currentPolyBeat + 1) % polyTotal;
      }
    }
  }

  private scheduleCountInStep(time: number) {
    if (!this.ctx) return;
    const beatIndex = this.countInBeat;
    const beatDurationSec = this.getBeatDurationSec();

    if (!this.settings.muted) {
      this.playCountInTick(this.ctx, time, beatIndex === 0);
    }

    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
    const snapshot: StepEvent = {
      beatIndex,
      subIndex: 0,
      subCount: 1,
      barCount: 0,
      isSilentBar: false,
      isCountIn: true,
      countInBeat: beatIndex + 1,
      beatLevel: beatIndex === 0 ? 'accent' : 'normal',
      bpm: this.settings.bpm,
      beatDurationSec,
      barsUntilSpeedUp: this.settings.speedTrainer.everyBars,
      gapCycleIndex: 0,
    };

    const uiId = window.setTimeout(() => {
      this.pendingUiTimers.delete(uiId);
      if (this.isRunning) this.callbacks.onStep(snapshot);
    }, delayMs);
    this.pendingUiTimers.add(uiId);
  }

  private advanceCountIn() {
    this.nextNoteTime += this.getBeatDurationSec();
    this.countInBeat += 1;
    if (this.countInBeat >= this.settings.beatsPerBar) {
      this.inCountIn = false;
      this.countInBeat = 0;
      this.currentBeat = 0;
      this.currentSub = 0;
      this.currentPolyBeat = 0;
      this.nextPolyTime = this.nextNoteTime;
    }
  }

  private scheduleCurrentStep(time: number) {
    if (!this.ctx) return;

    const beatIndex = this.currentBeat;
    const subIndex = this.currentSub;
    const subCount = this.getSubCount();
    const beatLevel: BeatLevel = this.settings.beatPattern[beatIndex] ?? 'normal';
    const beatDurationSec = this.getBeatDurationSec();

    const { gapTrainer, speedTrainer } = this.settings;
    const cycleLen = Math.max(1, gapTrainer.playBars + gapTrainer.muteBars);
    const gapCycleIndex = this.barCount % cycleLen;
    const isSilentBar = this.isBarSilent(this.barCount);

    const isSubdivision = subIndex > 0;
    const shouldPlayAudio = !this.settings.muted && !isSilentBar && beatLevel !== 'mute';

    if (shouldPlayAudio) {
      this.triggerVoice(this.ctx, time, beatLevel, isSubdivision);
    }

    const barsUntilSpeedUp = Math.max(
      1,
      Math.max(1, speedTrainer.everyBars) - this.barsSinceSpeedUp
    );

    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
    const snapshot: StepEvent = {
      beatIndex,
      subIndex,
      subCount,
      barCount: this.barCount + 1,
      isSilentBar,
      isCountIn: false,
      countInBeat: 0,
      beatLevel,
      bpm: this.settings.bpm,
      beatDurationSec,
      barsUntilSpeedUp,
      gapCycleIndex,
    };

    const uiId = window.setTimeout(() => {
      this.pendingUiTimers.delete(uiId);
      if (this.isRunning) {
        this.callbacks.onStep(snapshot);
      }
    }, delayMs);
    this.pendingUiTimers.add(uiId);
  }

  private advanceStep() {
    const subCount = this.getSubCount();
    const beatDurationSec = this.getBeatDurationSec();
    const stepDuration = this.getStepDurationSec(this.currentSub, subCount, beatDurationSec);

    this.nextNoteTime += stepDuration;
    this.currentSub += 1;

    if (this.currentSub >= subCount) {
      this.currentSub = 0;
      this.currentBeat += 1;

      if (this.currentBeat >= this.settings.beatsPerBar) {
        this.currentBeat = 0;
        this.barCount += 1;

        // Re-lock polyrhythm cleanly on every measure downbeat to prevent floating-point drift
        if (this.settings.polyrhythm.enabled) {
          this.currentPolyBeat = 0;
          this.nextPolyTime = this.nextNoteTime;
        }

        // Speed Trainer logic on measure boundary
        const { speedTrainer } = this.settings;
        if (speedTrainer.enabled && this.settings.bpm < speedTrainer.targetBpm) {
          this.barsSinceSpeedUp += 1;
          if (this.barsSinceSpeedUp >= Math.max(1, speedTrainer.everyBars)) {
            this.barsSinceSpeedUp = 0;
            const nextBpm = Math.min(
              speedTrainer.targetBpm,
              this.settings.bpm + Math.max(1, speedTrainer.incrementBpm)
            );
            if (nextBpm !== this.settings.bpm) {
              this.settings = { ...this.settings, bpm: nextBpm };
              this.callbacks.onBpmAutoChange(nextBpm);
            }
          }
        }
      }
    }
  }

  private schedulePolyStep(time: number, polyBeat: number, polyTotal: number) {
    if (!this.ctx) return;
    const isSilent = this.isBarSilent(this.barCount);

    if (!this.settings.muted && !isSilent) {
      this.playPolyVoice(this.ctx, time, polyBeat === 0);
    }

    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
    const uiId = window.setTimeout(() => {
      this.pendingUiTimers.delete(uiId);
      if (this.isRunning) {
        this.callbacks.onPolyStep({ polyBeat, polyTotal });
      }
    }, delayMs);
    this.pendingUiTimers.add(uiId);
  }

  /* ========================================================
     SYNTHESIZED AUDIO VOICES
     ======================================================== */

  private playCountInTick(ctx: AudioContext, time: number, isFirst: boolean) {
    const vol = Math.max(0.05, this.settings.volume * 0.85);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isFirst ? 1560 : 1120, time);
    osc.frequency.exponentialRampToValueAtTime(isFirst ? 1100 : 780, time + 0.03);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol * 0.7, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  private playPolyVoice(ctx: AudioContext, time: number, isDownbeat: boolean) {
    // Distinct resonant clave / crystal chime so cross-rhythms cut clearly through the main pulse
    const vol = Math.max(0.05, this.settings.volume * 0.68);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const freq = isDownbeat ? 1480 : 1175;
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, time + 0.05);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol * (isDownbeat ? 0.65 : 0.48), time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.085);
  }

  private triggerVoice(
    ctx: AudioContext,
    time: number,
    level: BeatLevel,
    isSubdivision: boolean
  ) {
    const masterGain = Math.max(0, Math.min(1, this.settings.volume));
    const subScale = isSubdivision ? Math.max(0.05, this.settings.subVolume) * 0.65 : 1;
    const accentBoost = !isSubdivision && level === 'accent' ? 1.2 : 0.85;
    const gainValue = Math.min(1.15, masterGain * subScale * accentBoost);
    if (gainValue <= 0.001) return;

    switch (this.settings.soundPack) {
      case 'woodblock':
        this.playWoodblock(ctx, time, gainValue, level === 'accent', isSubdivision);
        break;
      case 'mechanical':
        this.playMechanical(ctx, time, gainValue, level === 'accent', isSubdivision);
        break;
      case 'drumkit':
        this.playDrumkit(ctx, time, gainValue, level === 'accent', isSubdivision);
        break;
      case 'synth':
        this.playSynth(ctx, time, gainValue, level === 'accent', isSubdivision);
        break;
    }
  }

  private playWoodblock(
    ctx: AudioContext,
    time: number,
    vol: number,
    isAccent: boolean,
    isSub: boolean
  ) {
    const osc = ctx.createOscillator();
    const body = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    const baseFreq = isSub ? 1180 : isAccent ? 980 : 720;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.18, time);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, time + 0.025);

    body.type = 'sine';
    body.frequency.setValueAtTime(baseFreq * 1.5, time);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(baseFreq * 1.2, time);
    filter.Q.setValueAtTime(4.2, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol * 0.95, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (isSub ? 0.04 : 0.068));

    osc.connect(filter);
    body.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(time);
    body.start(time);
    osc.stop(time + 0.08);
    body.stop(time + 0.08);
  }

  private playMechanical(
    ctx: AudioContext,
    time: number,
    vol: number,
    isAccent: boolean,
    isSub: boolean
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = isSub ? 2400 : isAccent ? 1850 : 1250;

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + 0.018);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(800, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol * 0.55, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(time);
    osc.stop(time + 0.03);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isAccent ? 3600 : 2600, time);
      bp.Q.setValueAtTime(2.5, time);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.55, time);
      nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.016);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(time);
      noise.stop(time + 0.02);
    }
  }

  private playDrumkit(
    ctx: AudioContext,
    time: number,
    vol: number,
    isAccent: boolean,
    isSub: boolean
  ) {
    if (isSub && this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7500, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * 0.5, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
      src.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      src.start(time);
      src.stop(time + 0.04);
      return;
    }

    if (isAccent) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(160, time);
      kick.frequency.exponentialRampToValueAtTime(48, time + 0.085);
      kGain.gain.setValueAtTime(vol * 0.95, time);
      kGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
      kick.connect(kGain);
      kGain.connect(ctx.destination);
      kick.start(time);
      kick.stop(time + 0.12);

      const rim = ctx.createOscillator();
      const rGain = ctx.createGain();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(1650, time);
      rGain.gain.setValueAtTime(vol * 0.4, time);
      rGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.025);
      rim.connect(rGain);
      rGain.connect(ctx.destination);
      rim.start(time);
      rim.stop(time + 0.03);
    } else {
      const stick = ctx.createOscillator();
      const sGain = ctx.createGain();
      stick.type = 'triangle';
      stick.frequency.setValueAtTime(520, time);
      stick.frequency.exponentialRampToValueAtTime(220, time + 0.035);
      sGain.gain.setValueAtTime(vol * 0.6, time);
      sGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      stick.connect(sGain);
      sGain.connect(ctx.destination);
      stick.start(time);
      stick.stop(time + 0.055);

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2200, time);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(vol * 0.45, time);
        nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(ctx.destination);
        src.start(time);
        src.stop(time + 0.05);
      }
    }
  }

  private playSynth(
    ctx: AudioContext,
    time: number,
    vol: number,
    isAccent: boolean,
    isSub: boolean
  ) {
    const found = SYNTH_NOTES.find((n) => n.label === this.settings.synthNote);
    const rootFreq = found ? found.freq : 261.63;
    const freq = isSub ? rootFreq * 1.5 : isAccent ? rootFreq * 2 : rootFreq;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isAccent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol * 0.75, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (isSub ? 0.065 : 0.11));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.12);
  }
}
