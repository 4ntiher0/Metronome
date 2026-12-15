import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  Flame,
  Gauge,
  Hand,
  Layers,
  Music2,
  Play,
  Radio,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { MetronomeEngine } from '../audio/metronomeEngine';
import { PendulumVisualizer } from './PendulumVisualizer';
import {
  BeatLevel,
  CHROMATIC_DRONE_NOTES,
  DEFAULT_PRESETS,
  GapTrainerConfig,
  getTempoMarking,
  GUITAR_TUNING_NOTES,
  MetronomePreset,
  PolyrhythmConfig,
  POLYRHYTHM_OPTIONS,
  PolyStepEvent,
  SOUND_PACKS,
  SoundPack,
  SpeedTrainerConfig,
  StepEvent,
  SUBDIVISIONS,
  SubdivisionMode,
  SYNTH_NOTES,
  TIME_SIGNATURES,
  TunerNote,
} from '../types/metronome';

const PRESETS_STORAGE_KEY = 'pulse_engine_presets_v2';

function clampBpm(val: number): number {
  return Math.max(30, Math.min(300, Math.round(val)));
}

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function loadSavedPresets(): MetronomePreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PRESETS;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export interface PulseEngineAppProps {
  embedded?: boolean;
}

export function PulseEngineApp({ embedded = false }: PulseEngineAppProps) {
  const [bpm, setBpm] = useState(120);
  const [speedStartBpm, setSpeedStartBpm] = useState(120);
  const [timeSigId, setTimeSigId] = useState('4/4');
  const [subdivision, setSubdivision] = useState<SubdivisionMode>('quarter');
  const [beatPattern, setBeatPattern] = useState<BeatLevel[]>([
    'accent',
    'normal',
    'normal',
    'normal',
  ]);
  const [soundPack, setSoundPack] = useState<SoundPack>('woodblock');
  const [synthNote, setSynthNote] = useState('C4');
  const [volume, setVolume] = useState(0.8);
  const [subVolume, setSubVolume] = useState(0.65);
  const [muted, setMuted] = useState(false);

  // Stage Flash & 1-Bar Count-In
  const [visualFlash, setVisualFlash] = useState(true);
  const [countInEnabled, setCountInEnabled] = useState(false);

  // Polyrhythm Layer
  const [polyrhythm, setPolyrhythm] = useState<PolyrhythmConfig>({
    enabled: false,
    beats: 3,
  });
  const [activePolyBeat, setActivePolyBeat] = useState(-1);

  // Reference Tuner / Drone
  const [dronePlaying, setDronePlaying] = useState(false);
  const [droneNote, setDroneNote] = useState<TunerNote>(CHROMATIC_DRONE_NOTES[0]); // A4 440Hz
  const [droneVolume, setDroneVolume] = useState(0.35);

  // Practice Trainers
  const [speedTrainer, setSpeedTrainer] = useState<SpeedTrainerConfig>({
    enabled: false,
    incrementBpm: 4,
    everyBars: 4,
    targetBpm: 160,
  });

  const [gapTrainer, setGapTrainer] = useState<GapTrainerConfig>({
    enabled: false,
    playBars: 3,
    muteBars: 1,
  });

  // Live Playback Telemetry
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeBeat, setActiveBeat] = useState(-1);
  const [activeSub, setActiveSub] = useState(0);
  const [barCount, setBarCount] = useState(0);
  const [isSilentBar, setIsSilentBar] = useState(false);
  const [isCountIn, setIsCountIn] = useState(false);
  const [countInBeat, setCountInBeat] = useState(0);
  const [barsUntilSpeedUp, setBarsUntilSpeedUp] = useState(4);
  const [gapCycleIndex, setGapCycleIndex] = useState(0);
  const [lastBeatLevel, setLastBeatLevel] = useState<BeatLevel>('accent');
  const [lastBeatDurationSec, setLastBeatDurationSec] = useState(0.5);
  const [pulseTick, setPulseTick] = useState(0);
  const [flashTone, setFlashTone] = useState<'none' | 'normal' | 'accent' | 'countin' | 'silent'>('none');

  // Practice session elapsed seconds
  const [sessionSec, setSessionSec] = useState(0);

  // Tap tempo state
  const tapTimesRef = useRef<number[]>([]);
  const [tapFeedback, setTapFeedback] = useState<string>('');
  const flashTimerRef = useRef<number | null>(null);

  // Presets / Setlist
  const [presets, setPresets] = useState<MetronomePreset[]>(loadSavedPresets);
  const [presetName, setPresetName] = useState('');

  const timeSig = useMemo(
    () => TIME_SIGNATURES.find((t) => t.id === timeSigId) ?? TIME_SIGNATURES[2],
    [timeSigId]
  );

  const subDef = useMemo(
    () => SUBDIVISIONS.find((s) => s.id === subdivision) ?? SUBDIVISIONS[0],
    [subdivision]
  );

  const visualFlashRef = useRef(visualFlash);
  visualFlashRef.current = visualFlash;

  const engineRef = useRef<MetronomeEngine | null>(null);

  if (!engineRef.current) {
    engineRef.current = new MetronomeEngine(
      {
        bpm,
        beatsPerBar: timeSig.beats,
        denominator: timeSig.denominator,
        subdivision,
        beatPattern,
        soundPack,
        synthNote,
        volume,
        subVolume,
        muted,
        countInEnabled,
        polyrhythm,
        speedTrainer,
        gapTrainer,
      },
      {
        onStep: (ev: StepEvent) => {
          setActiveBeat(ev.beatIndex);
          setActiveSub(ev.subIndex);
          setBarCount(ev.barCount);
          setIsSilentBar(ev.isSilentBar);
          setIsCountIn(ev.isCountIn);
          setCountInBeat(ev.countInBeat);
          setBarsUntilSpeedUp(ev.barsUntilSpeedUp);
          setGapCycleIndex(ev.gapCycleIndex);
          setLastBeatLevel(ev.beatLevel);
          setLastBeatDurationSec(ev.beatDurationSec);
          if (ev.subIndex === 0) {
            setPulseTick((t) => t + 1);
            if (visualFlashRef.current && ev.beatLevel !== 'mute') {
              const tone = ev.isCountIn
                ? 'countin'
                : ev.isSilentBar
                  ? 'silent'
                  : ev.beatLevel === 'accent'
                    ? 'accent'
                    : 'normal';
              setFlashTone(tone);
              if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
              flashTimerRef.current = window.setTimeout(() => setFlashTone('none'), 165);
            }
          }
        },
        onPolyStep: (ev: PolyStepEvent) => {
          setActivePolyBeat(ev.polyBeat);
        },
        onBpmAutoChange: (nextBpm: number) => {
          setBpm(nextBpm);
        },
      }
    );
  }

  // Sync engine settings live without stopping playback
  useEffect(() => {
    engineRef.current?.updateSettings({
      bpm,
      beatsPerBar: timeSig.beats,
      denominator: timeSig.denominator,
      subdivision,
      beatPattern,
      soundPack,
      synthNote,
      volume,
      subVolume,
      muted,
      countInEnabled,
      polyrhythm,
      speedTrainer,
      gapTrainer,
    });
  }, [
    bpm,
    timeSig,
    subdivision,
    beatPattern,
    soundPack,
    synthNote,
    volume,
    subVolume,
    muted,
    countInEnabled,
    polyrhythm,
    speedTrainer,
    gapTrainer,
  ]);

  // Clean up audio scheduler + drone on unmount
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      engineRef.current?.dispose();
    };
  }, []);

  // Practice session timer
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setSessionSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  // Persist presets
  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    } catch {
      // Ignore quota errors
    }
  }, [presets]);

  // Sync drone volume while active
  useEffect(() => {
    engineRef.current?.setDroneVolume(droneVolume);
  }, [droneVolume]);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (prev) {
        engineRef.current?.stop();
        setActiveBeat(-1);
        setActiveSub(0);
        setActivePolyBeat(-1);
        setIsSilentBar(false);
        setIsCountIn(false);
        setFlashTone('none');
        return false;
      } else {
        setSpeedStartBpm(bpm);
        setBarsUntilSpeedUp(speedTrainer.everyBars);
        setGapCycleIndex(0);
        engineRef.current?.start();
        return true;
      }
    });
  }, [bpm, speedTrainer.everyBars]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current;

    if (taps.length > 0 && now - taps[taps.length - 1] > 2500) {
      tapTimesRef.current = [now];
      setTapFeedback('1 TAP');
      engineRef.current?.playSingleBeat('normal');
      return;
    }

    taps.push(now);
    if (taps.length > 6) taps.shift();

    if (taps.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < taps.length; i++) {
        totalDiff += taps[i] - taps[i - 1];
      }
      const avgMs = totalDiff / (taps.length - 1);
      if (avgMs > 0) {
        const nextBpm = clampBpm(60000 / avgMs);
        setBpm(nextBpm);
        setTapFeedback(`${nextBpm} BPM`);
      }
    } else {
      setTapFeedback('TAP AGAIN');
    }

    if (!isPlaying) {
      engineRef.current?.playSingleBeat('normal');
    }
  }, [isPlaying]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isEditing) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        handleTapTempo();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setBpm((b) => clampBpm(b + 1));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setBpm((b) => clampBpm(b - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setBpm((b) => clampBpm(b + 5));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setBpm((b) => clampBpm(b - 5));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, handleTapTempo]);

  const handleSelectTimeSig = (id: string) => {
    const found = TIME_SIGNATURES.find((t) => t.id === id);
    if (!found) return;
    setTimeSigId(found.id);
    setBeatPattern([...found.defaultPattern]);
  };

  const cycleBeatPad = (index: number) => {
    setBeatPattern((prev) => {
      const next = [...prev];
      const cur = next[index] ?? 'normal';
      next[index] = cur === 'accent' ? 'normal' : cur === 'normal' ? 'mute' : 'accent';
      return next;
    });
  };

  const selectDroneNote = (note: TunerNote) => {
    setDroneNote(note);
    if (dronePlaying) {
      engineRef.current?.startDrone(note.freq, droneVolume);
    }
  };

  const toggleDrone = () => {
    if (dronePlaying) {
      engineRef.current?.stopDrone();
      setDronePlaying(false);
    } else {
      engineRef.current?.startDrone(droneNote.freq, droneVolume);
      setDronePlaying(true);
    }
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim() || `${timeSig.label} @ ${bpm} BPM`;
    const newPreset: MetronomePreset = {
      id: `preset-${Date.now()}`,
      name: trimmed,
      bpm,
      timeSignatureId: timeSigId,
      subdivision,
      soundPack,
      synthNote,
      beatPattern: [...beatPattern],
      polyrhythm: { ...polyrhythm },
    };
    setPresets((prev) => [newPreset, ...prev]);
    setPresetName('');
  };

  const applyPreset = (preset: MetronomePreset) => {
    setBpm(clampBpm(preset.bpm));
    setTimeSigId(preset.timeSignatureId);
    setSubdivision(preset.subdivision);
    setSoundPack(preset.soundPack);
    setSynthNote(preset.synthNote);
    setBeatPattern([...preset.beatPattern]);
    if (preset.polyrhythm) {
      setPolyrhythm({ ...preset.polyrhythm });
    } else {
      setPolyrhythm((p) => ({ ...p, enabled: false }));
    }
  };

  const deletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  // Speed Trainer progress calculation
  const speedDenominator = Math.max(1, speedTrainer.targetBpm - speedStartBpm);
  const speedProgressPct =
    bpm >= speedTrainer.targetBpm
      ? 100
      : Math.max(0, Math.min(100, Math.round(((bpm - speedStartBpm) / speedDenominator) * 100)));

  const gapTotalBars = Math.max(1, gapTrainer.playBars + gapTrainer.muteBars);

  const telemetryBar = (
    <div className="header-telemetry">
      <div className="telemetry-chip">
        <span className="telemetry-label">BARS</span>
        <span className="telemetry-value">{String(barCount).padStart(3, '0')}</span>
      </div>
      <div className="telemetry-chip">
        <span className="telemetry-label">SESSION</span>
        <span className="telemetry-value">{formatTimer(sessionSec)}</span>
      </div>
      <button
        type="button"
        className="pulse-btn secondary compact"
        onClick={() => {
          setSessionSec(0);
          setBarCount(0);
        }}
        title="Reset Session Timer & Bar Counter"
      >
        <RotateCcw size={13} />
        <span>RESET</span>
      </button>
      <button
        type="button"
        className={`pulse-btn compact ${muted ? 'playing' : 'secondary'}`}
        onClick={() => setMuted((m) => !m)}
        title="Toggle Mute (M)"
      >
        {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        <span>{muted ? 'MUTED' : 'LIVE'}</span>
      </button>
    </div>
  );

  const content = (
    <>
      {embedded && (
        <div className="pulse-embedded-bar">
          <div className="brand-block">
            <div className="brand-icon">
              <Activity size={19} />
            </div>
            <div>
              <div className="brand-title">4NTIHER0 // PULSE ENGINE</div>
              <div className="brand-sub">
                <span className={`live-dot ${isPlaying ? 'playing' : ''}`} />
                <span>{isPlaying ? 'CLOCK LOCKED' : 'STANDBY'}</span>
                <span>•</span>
                <span>PRJ-03 LIVE DEPLOYMENT</span>
              </div>
            </div>
          </div>
          {telemetryBar}
        </div>
      )}

      <div className="pulse-grid">
        {/* LEFT COLUMN: TEMPO DECK, BEAT SEQUENCER & POLYRHYTHM */}
        <div className="pulse-col">
          {/* MASTER TEMPO & PENDULUM DECK */}
          <section className={`pulse-panel tempo-core-panel flash-${flashTone}`}>
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Gauge size={16} style={{ color: 'var(--accent-bright)' }} />
                <h2 className="pulse-panel-title">Tempo Core // Master Clock</h2>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`pulse-chip ${countInEnabled ? 'active' : ''}`}
                  onClick={() => setCountInEnabled((c) => !c)}
                  title="Play 1-bar count-in before starting"
                >
                  1-BAR COUNT-IN
                </button>
                <button
                  type="button"
                  className={`pulse-chip ${visualFlash ? 'active' : ''}`}
                  onClick={() => setVisualFlash((v) => !v)}
                  title="Toggle glowing visual beat flash"
                >
                  <Sparkles size={11} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                  FLASH
                </button>
              </div>
            </div>

            <div className="pulse-panel-body">
              <PendulumVisualizer
                isPlaying={isPlaying}
                activeBeat={activeBeat}
                beatLevel={lastBeatLevel}
                beatDurationSec={lastBeatDurationSec}
                isSilentBar={isSilentBar}
                isCountIn={isCountIn}
                countInBeat={countInBeat}
                pulseTick={pulseTick}
              />

              <div className="bpm-hero">
                <button
                  type="button"
                  className="step-btn"
                  onClick={() => setBpm((b) => clampBpm(b - 5))}
                  title="Decrease 5 BPM (Left Arrow)"
                >
                  -5
                </button>
                <button
                  type="button"
                  className="step-btn"
                  onClick={() => setBpm((b) => clampBpm(b - 1))}
                  title="Decrease 1 BPM (Down Arrow)"
                >
                  -1
                </button>

                <div className="bpm-readout-wrap">
                  <input
                    type="number"
                    aria-label="Beats Per Minute"
                    className="bpm-number-input"
                    min={30}
                    max={300}
                    value={bpm}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      if (!Number.isNaN(parsed)) setBpm(clampBpm(parsed));
                    }}
                  />
                  <span className="bpm-marking">
                    BPM • {getTempoMarking(bpm)} • {timeSig.label}
                  </span>
                </div>

                <button
                  type="button"
                  className="step-btn"
                  onClick={() => setBpm((b) => clampBpm(b + 1))}
                  title="Increase 1 BPM (Up Arrow)"
                >
                  +1
                </button>
                <button
                  type="button"
                  className="step-btn"
                  onClick={() => setBpm((b) => clampBpm(b + 5))}
                  title="Increase 5 BPM (Right Arrow)"
                >
                  +5
                </button>
              </div>

              <input
                type="range"
                aria-label="Tempo Slider"
                className="pulse-range"
                min={30}
                max={300}
                value={bpm}
                onChange={(e) => setBpm(clampBpm(parseInt(e.target.value, 10)))}
              />
              <div className="range-scale">
                <span>30 LARGO</span>
                <span>120 ALLEGRO</span>
                <span>200 PRESTO</span>
                <span>300 MAX</span>
              </div>

              <div className="transport-row">
                <button
                  type="button"
                  className={`pulse-btn ${isPlaying ? 'playing' : ''}`}
                  onClick={togglePlay}
                >
                  {isPlaying ? <Square size={16} /> : <Play size={16} />}
                  <span>{isPlaying ? 'STOP CLOCK' : 'START CLOCK'}</span>
                </button>

                <button type="button" className="pulse-btn secondary" onClick={handleTapTempo}>
                  <Hand size={15} />
                  <span>{tapFeedback || 'TAP TEMPO'}</span>
                </button>

                <button
                  type="button"
                  className="pulse-btn secondary"
                  onClick={() => engineRef.current?.playSingleBeat('accent')}
                  title="Preview Single Accent Beat"
                >
                  <Zap size={15} />
                  <span>TEST</span>
                </button>
              </div>
            </div>
          </section>

          {/* INTERACTIVE BEAT SEQUENCER & TIME SIGNATURES */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Sliders size={16} style={{ color: 'var(--accent-violet)' }} />
                <h2 className="pulse-panel-title">Beat Grid &amp; Subdivisions</h2>
              </div>
              <button
                type="button"
                className="pulse-chip"
                onClick={() => setBeatPattern([...timeSig.defaultPattern])}
              >
                RESET ACCENTS
              </button>
            </div>

            <div className="pulse-panel-body">
              <div className="control-label-row">
                <span>CLICK PADS TO CYCLE: ACCENT → NORMAL → MUTE</span>
                <span style={{ color: 'var(--accent-bright)' }}>
                  BEAT {activeBeat >= 0 ? activeBeat + 1 : '–'} / {timeSig.beats}
                </span>
              </div>

              <div className="beat-pads-grid">
                {Array.from({ length: timeSig.beats }).map((_, idx) => {
                  const level = beatPattern[idx] ?? 'normal';
                  const isActive = isPlaying && activeBeat === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`beat-pad ${level} ${isActive ? 'active' : ''} ${
                        isSilentBar ? 'silent' : ''
                      }`}
                      onClick={() => cycleBeatPad(idx)}
                    >
                      <span className="beat-pad-num">{idx + 1}</span>
                      <div className="beat-bars">
                        <span className="beat-bar b1" style={{ height: '10px' }} />
                        <span className="beat-bar b2" style={{ height: '18px' }} />
                        <span className="beat-bar b3" style={{ height: '26px' }} />
                      </div>
                      <span className="beat-pad-state">{level}</span>
                    </button>
                  );
                })}
              </div>

              {subDef.count > 1 && (
                <div className="sub-dots-row" aria-label="Subdivision Pulse">
                  <span
                    className="font-mono"
                    style={{ fontSize: '0.64rem', color: 'var(--text-dim)', marginRight: '0.4rem' }}
                  >
                    SUB PULSE:
                  </span>
                  {Array.from({ length: subDef.count }).map((_, sIdx) => (
                    <span
                      key={sIdx}
                      className={`sub-dot ${isPlaying && activeSub === sIdx ? 'active' : ''}`}
                    />
                  ))}
                </div>
              )}

              <div className="control-group">
                <div className="control-label-row">
                  <span>TIME SIGNATURE</span>
                  <span style={{ color: 'var(--accent-violet)' }}>{timeSig.label}</span>
                </div>
                <div className="chip-grid">
                  {TIME_SIGNATURES.map((sig) => (
                    <button
                      key={sig.id}
                      type="button"
                      className={`pulse-chip ${timeSigId === sig.id ? 'active' : ''}`}
                      onClick={() => handleSelectTimeSig(sig.id)}
                    >
                      {sig.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="control-group">
                <div className="control-label-row">
                  <span>SUBDIVISION / FEEL</span>
                  <span style={{ color: 'var(--accent-bright)' }}>{subDef.label}</span>
                </div>
                <div className="chip-grid">
                  {SUBDIVISIONS.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      className={`pulse-chip ${subdivision === sub.id ? 'active' : ''}`}
                      onClick={() => setSubdivision(sub.id)}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* POLYRHYTHM LAYER */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Layers size={16} style={{ color: '#22d3ee' }} />
                <h2 className="pulse-panel-title">Polyrhythm Cross-Layer</h2>
              </div>
              <button
                type="button"
                className={`pulse-chip ${polyrhythm.enabled ? 'active' : ''}`}
                onClick={() =>
                  setPolyrhythm((p) => {
                    if (p.enabled) setActivePolyBeat(-1);
                    return { ...p, enabled: !p.enabled };
                  })
                }
              >
                {polyrhythm.enabled
                  ? `ACTIVE • ${timeSig.beats}:${polyrhythm.beats}`
                  : 'OFFLINE'}
              </button>
            </div>

            <div className="pulse-panel-body">
              <div className="control-label-row">
                <span>SECONDARY PULSE PER MEASURE (RATIO {timeSig.beats} : {polyrhythm.beats})</span>
                <span style={{ color: '#22d3ee' }}>CLAVE CHIME</span>
              </div>

              <div className="chip-grid" style={{ marginBottom: '0.85rem' }}>
                {POLYRHYTHM_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`pulse-chip ${
                      polyrhythm.beats === count ? 'active' : ''
                    }`}
                    onClick={() => setPolyrhythm({ enabled: true, beats: count })}
                  >
                    {timeSig.beats}:{count} ({count} Beats)
                  </button>
                ))}
              </div>

              <div className="poly-led-row">
                {Array.from({ length: polyrhythm.beats }).map((_, idx) => {
                  const lit = isPlaying && polyrhythm.enabled && !isCountIn && activePolyBeat === idx;
                  return (
                    <div key={idx} className={`poly-led ${lit ? 'lit' : ''} ${idx === 0 ? 'downbeat' : ''}`}>
                      <span>P{idx + 1}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: SOUND ENGINE, TUNER/DRONE, PRACTICE TRAINER, SETLIST */}
        <div className="pulse-col">
          {/* SOUND ENGINE & MIXER */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Music2 size={16} style={{ color: 'var(--accent-bright)' }} />
                <h2 className="pulse-panel-title">Sound Pack &amp; Mixer</h2>
              </div>
              <span className="pulse-panel-code">{soundPack.toUpperCase()}</span>
            </div>

            <div className="pulse-panel-body">
              <div className="control-group">
                <div className="sound-pack-grid">
                  {SOUND_PACKS.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      className={`sound-pack-btn ${soundPack === pack.id ? 'active' : ''}`}
                      onClick={() => {
                        setSoundPack(pack.id);
                        if (!isPlaying) {
                          setTimeout(() => engineRef.current?.playSingleBeat('accent'), 20);
                        }
                      }}
                    >
                      <div className="sound-pack-name">{pack.label}</div>
                      <div className="sound-pack-desc">{pack.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {soundPack === 'synth' && (
                <div className="control-group">
                  <div className="control-label-row">
                    <span>SYNTH ROOT PITCH</span>
                    <span style={{ color: 'var(--accent-bright)' }}>{synthNote}</span>
                  </div>
                  <select
                    className="pulse-select"
                    value={synthNote}
                    onChange={(e) => setSynthNote(e.target.value)}
                  >
                    {SYNTH_NOTES.map((n) => (
                      <option key={n.label} value={n.label}>
                        {n.label} ({n.freq.toFixed(1)} Hz)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="control-group">
                <div className="control-label-row">
                  <span>MASTER VOLUME</span>
                  <span style={{ color: 'var(--accent-bright)' }}>
                    {Math.round(volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="pulse-range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                />
              </div>

              <div className="control-group">
                <div className="control-label-row">
                  <span>SUBDIVISION LEVEL</span>
                  <span style={{ color: 'var(--accent-violet)' }}>
                    {Math.round(subVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="pulse-range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={subVolume}
                  onChange={(e) => setSubVolume(parseFloat(e.target.value))}
                />
              </div>
            </div>
          </section>

          {/* REFERENCE TUNER / DRONE */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Radio size={16} style={{ color: 'var(--accent-bright)' }} />
                <h2 className="pulse-panel-title">Reference Tuner // Drone</h2>
              </div>
              <span className="pulse-panel-code">
                {droneNote.label} • {droneNote.freq.toFixed(1)} Hz
              </span>
            </div>

            <div className="pulse-panel-body">
              <div className="control-label-row">
                <span>QUICK REFERENCE &amp; GUITAR STANDARD (E-A-D-G-B-E)</span>
              </div>

              <div className="tuner-quick-grid">
                <button
                  type="button"
                  className={`tuner-note-btn ${
                    droneNote.label === 'A4' ? 'active' : ''
                  }`}
                  onClick={() => selectDroneNote(CHROMATIC_DRONE_NOTES[0])}
                >
                  <strong>A4</strong>
                  <span>440 Hz</span>
                </button>
                {GUITAR_TUNING_NOTES.map((note) => (
                  <button
                    key={note.label}
                    type="button"
                    className={`tuner-note-btn ${
                      droneNote.label === note.label ? 'active' : ''
                    }`}
                    onClick={() => selectDroneNote(note)}
                  >
                    <strong>{note.label}</strong>
                    <span>{note.subLabel}</span>
                  </button>
                ))}
              </div>

              <div className="tuner-controls-row">
                <select
                  aria-label="Chromatic Drone Pitch"
                  className="pulse-select"
                  value={droneNote.label}
                  onChange={(e) => {
                    const found = [...CHROMATIC_DRONE_NOTES, ...GUITAR_TUNING_NOTES].find(
                      (n) => n.label === e.target.value
                    );
                    if (found) selectDroneNote(found);
                  }}
                >
                  {CHROMATIC_DRONE_NOTES.map((n) => (
                    <option key={n.label} value={n.label}>
                      {n.label} ({n.freq.toFixed(1)} Hz)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className={`pulse-btn compact ${dronePlaying ? 'playing' : ''}`}
                  onClick={toggleDrone}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {dronePlaying ? <Square size={13} /> : <Play size={13} />}
                  <span>{dronePlaying ? 'STOP DRONE' : 'PLAY DRONE'}</span>
                </button>
              </div>

              <div className="control-group" style={{ marginTop: '0.75rem' }}>
                <div className="control-label-row">
                  <span>DRONE LEVEL</span>
                  <span style={{ color: 'var(--accent-bright)' }}>
                    {Math.round(droneVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="pulse-range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={droneVolume}
                  onChange={(e) => setDroneVolume(parseFloat(e.target.value))}
                />
              </div>
            </div>
          </section>

          {/* PRACTICE TRAINER MODULE WITH LIVE VISUALIZERS */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Flame size={16} style={{ color: 'var(--accent-violet)' }} />
                <h2 className="pulse-panel-title">Practice Trainer</h2>
              </div>
              <span className="pulse-panel-code">
                {speedTrainer.enabled || gapTrainer.enabled ? 'ACTIVE' : 'OFFLINE'}
              </span>
            </div>

            <div className="pulse-panel-body">
              {/* Speed Trainer */}
              <div className={`trainer-box ${speedTrainer.enabled ? 'enabled' : ''}`}>
                <div className="trainer-head">
                  <div className="trainer-title">
                    <Zap size={14} style={{ color: 'var(--accent-bright)' }} />
                    <span>Speed Ramping Trainer</span>
                  </div>
                  <button
                    type="button"
                    className={`pulse-chip ${speedTrainer.enabled ? 'active' : ''}`}
                    onClick={() => {
                      setSpeedStartBpm(bpm);
                      setSpeedTrainer((s) => ({ ...s, enabled: !s.enabled }));
                    }}
                  >
                    {speedTrainer.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="trainer-fields">
                  <div className="mini-field">
                    <label>+BPM Step</label>
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={speedTrainer.incrementBpm}
                      onChange={(e) =>
                        setSpeedTrainer((s) => ({
                          ...s,
                          incrementBpm: Math.max(1, parseInt(e.target.value, 10) || 1),
                        }))
                      }
                    />
                  </div>
                  <div className="mini-field">
                    <label>Every N Bars</label>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={speedTrainer.everyBars}
                      onChange={(e) =>
                        setSpeedTrainer((s) => ({
                          ...s,
                          everyBars: Math.max(1, parseInt(e.target.value, 10) || 1),
                        }))
                      }
                    />
                  </div>
                  <div className="mini-field">
                    <label>Target BPM</label>
                    <input
                      type="number"
                      min={40}
                      max={300}
                      value={speedTrainer.targetBpm}
                      onChange={(e) =>
                        setSpeedTrainer((s) => ({
                          ...s,
                          targetBpm: clampBpm(parseInt(e.target.value, 10) || 160),
                        }))
                      }
                    />
                  </div>
                </div>

                {speedTrainer.enabled && (
                  <div className="trainer-live-viz">
                    <div className="trainer-viz-meta">
                      <span>
                        {bpm} → {speedTrainer.targetBpm} BPM
                      </span>
                      <strong style={{ color: 'var(--accent-bright)' }}>
                        {bpm >= speedTrainer.targetBpm
                          ? 'TARGET REACHED!'
                          : isPlaying
                            ? `NEXT +${speedTrainer.incrementBpm} IN ${barsUntilSpeedUp} BAR${barsUntilSpeedUp === 1 ? '' : 'S'}`
                            : `READY (+${speedTrainer.incrementBpm} / ${speedTrainer.everyBars} BARS)`}
                      </strong>
                    </div>
                    <div className="trainer-progress-track">
                      <div
                        className="trainer-progress-fill"
                        style={{ width: `${speedProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Silent Bar / Gap Trainer */}
              <div className={`trainer-box ${gapTrainer.enabled ? 'enabled' : ''}`}>
                <div className="trainer-head">
                  <div className="trainer-title">
                    <Timer size={14} style={{ color: 'var(--accent-violet)' }} />
                    <span>Silent Bar / Gap Trainer</span>
                  </div>
                  <button
                    type="button"
                    className={`pulse-chip ${gapTrainer.enabled ? 'active' : ''}`}
                    onClick={() => setGapTrainer((g) => ({ ...g, enabled: !g.enabled }))}
                  >
                    {gapTrainer.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="trainer-fields two">
                  <div className="mini-field">
                    <label>Play Bars</label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={gapTrainer.playBars}
                      onChange={(e) =>
                        setGapTrainer((g) => ({
                          ...g,
                          playBars: Math.max(1, parseInt(e.target.value, 10) || 1),
                        }))
                      }
                    />
                  </div>
                  <div className="mini-field">
                    <label>Silent Bars</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={gapTrainer.muteBars}
                      onChange={(e) =>
                        setGapTrainer((g) => ({
                          ...g,
                          muteBars: Math.max(1, parseInt(e.target.value, 10) || 1),
                        }))
                      }
                    />
                  </div>
                </div>

                {gapTrainer.enabled && (
                  <div className="trainer-live-viz">
                    <div className="trainer-viz-meta">
                      <span>CYCLE ({gapTrainer.playBars} ON / {gapTrainer.muteBars} SILENT)</span>
                      <strong style={{ color: isSilentBar ? '#fde047' : 'var(--accent-bright)' }}>
                        {!isPlaying ? 'STANDBY' : isSilentBar ? 'SILENT BAR' : 'AUDIBLE'}
                      </strong>
                    </div>
                    <div className="gap-dots-row">
                      {Array.from({ length: gapTotalBars }).map((_, i) => {
                        const isSilentSlot = i >= gapTrainer.playBars;
                        const isCurrent = isPlaying && !isCountIn && gapCycleIndex === i;
                        return (
                          <span
                            key={i}
                            className={`gap-dot ${isSilentSlot ? 'silent-slot' : 'play-slot'} ${
                              isCurrent ? 'current' : ''
                            }`}
                            title={isSilentSlot ? 'Silent Bar' : 'Audible Bar'}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* SAVED SETLIST / PRESETS */}
          <section className="pulse-panel">
            <div className="pulse-panel-head">
              <div className="pulse-panel-title-wrap">
                <Bookmark size={16} style={{ color: 'var(--accent-bright)' }} />
                <h2 className="pulse-panel-title">Song Setlist // Presets</h2>
              </div>
              <span className="pulse-panel-code">{presets.length} SAVED</span>
            </div>

            <div className="pulse-panel-body">
              <form className="preset-save-row" onSubmit={handleSavePreset}>
                <input
                  type="text"
                  className="pulse-text-input"
                  placeholder="Song / groove name..."
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                />
                <button type="submit" className="pulse-btn compact">
                  <Save size={14} />
                  <span>SAVE</span>
                </button>
              </form>

              <div className="preset-list">
                {presets.map((preset) => (
                  <div key={preset.id} className="preset-item">
                    <button
                      type="button"
                      className="preset-info-btn"
                      onClick={() => applyPreset(preset)}
                    >
                      <div className="preset-name">{preset.name}</div>
                      <div className="preset-meta">
                        {preset.bpm} BPM • {preset.timeSignatureId} •{' '}
                        {preset.subdivision.toUpperCase()} • {preset.soundPack.toUpperCase()}
                        {preset.polyrhythm?.enabled ? ` • POLY :${preset.polyrhythm.beats}` : ''}
                      </div>
                    </button>

                    <button
                      type="button"
                      className="preset-del-btn"
                      onClick={() => deletePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      {embedded && (
        <div className="pulse-embedded-kbd">
          <span>
            <span className="kbd-tag">SPACE</span>Play/Stop
          </span>
          <span>
            <span className="kbd-tag">T</span>Tap Tempo
          </span>
          <span>
            <span className="kbd-tag">↑/↓</span>±1 BPM
          </span>
          <span>
            <span className="kbd-tag">←/→</span>±5 BPM
          </span>
          <span>
            <span className="kbd-tag">M</span>Mute
          </span>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="pulse-embedded-root">{content}</div>;
  }

  return (
    <div className="pulse-shell">
      <div className="pulse-backdrop" aria-hidden="true" />

      <header className="pulse-header">
        <div className="pulse-header-inner">
          <div className="brand-block">
            <div className="brand-icon">
              <Activity size={20} />
            </div>
            <div>
              <div className="brand-title">4NTIHER0 // PULSE ENGINE</div>
              <div className="brand-sub">
                <span className={`live-dot ${isPlaying ? 'playing' : ''}`} />
                <span>{isPlaying ? 'CLOCK LOCKED' : 'STANDBY'}</span>
                <span>•</span>
                <span>WEB AUDIO LOOKAHEAD</span>
              </div>
            </div>
          </div>

          {telemetryBar}
        </div>
      </header>

      <main className="pulse-main">{content}</main>

      <footer className="pulse-footer">
        <div className="pulse-footer-inner">
          <div className="kbd-list">
            <span>
              <span className="kbd-tag">SPACE</span>Play/Stop
            </span>
            <span>
              <span className="kbd-tag">T</span>Tap Tempo
            </span>
            <span>
              <span className="kbd-tag">↑/↓</span>±1 BPM
            </span>
            <span>
              <span className="kbd-tag">←/→</span>±5 BPM
            </span>
            <span>
              <span className="kbd-tag">M</span>Mute
            </span>
          </div>
          <div>4NTIHER0 // PULSE ENGINE v2.0</div>
        </div>
      </footer>
    </div>
  );
}
