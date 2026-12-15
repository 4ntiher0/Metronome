import { BeatLevel } from '../types/metronome';

interface PendulumVisualizerProps {
  isPlaying: boolean;
  activeBeat: number;
  beatLevel: BeatLevel;
  beatDurationSec: number;
  isSilentBar: boolean;
  isCountIn: boolean;
  countInBeat: number;
  pulseTick: number;
}

export function PendulumVisualizer({
  isPlaying,
  activeBeat,
  beatLevel,
  beatDurationSec,
  isSilentBar,
  isCountIn,
  countInBeat,
  pulseTick,
}: PendulumVisualizerProps) {
  const swingDeg = !isPlaying ? 0 : activeBeat % 2 === 0 ? -34 : 34;
  const isAccent = isPlaying && beatLevel === 'accent' && !isSilentBar;
  const isMutedBeat = isPlaying && (beatLevel === 'mute' || isSilentBar);

  return (
    <div className="pendulum-stage" aria-hidden="true">
      <svg viewBox="0 0 320 156" className="pendulum-svg">
        <defs>
          <linearGradient id="arcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="armGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop
              offset="100%"
              stopColor={isCountIn ? '#fde047' : isAccent ? '#c084fc' : '#38bdf8'}
            />
          </linearGradient>
          <filter id="pendulumGlow">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          d="M 54 134 A 118 118 0 0 1 266 134"
          fill="none"
          stroke="url(#arcGrad)"
          strokeWidth="2"
          strokeDasharray="4 4"
        />
        <path
          d="M 78 138 A 92 92 0 0 1 242 138"
          fill="none"
          stroke="rgba(56, 189, 248, 0.16)"
          strokeWidth="1"
        />

        {[-34, -17, 0, 17, 34].map((deg) => (
          <g key={deg} transform={`translate(160, 140) rotate(${deg})`}>
            <line
              x1="0"
              y1="-112"
              x2="0"
              y2={deg === 0 ? '-124' : '-119'}
              stroke={deg === 0 ? '#a855f7' : 'rgba(148, 163, 196, 0.4)'}
              strokeWidth={deg === 0 ? '2' : '1.4'}
            />
          </g>
        ))}

        {isPlaying && !isMutedBeat && (
          <circle
            key={pulseTick}
            cx="160"
            cy="140"
            r="16"
            fill="none"
            stroke={isCountIn ? '#fde047' : isAccent ? '#a855f7' : '#38bdf8'}
            strokeWidth={isAccent ? '2.5' : '1.5'}
            className="pendulum-shockwave"
          />
        )}

        <g
          style={{
            transformOrigin: '160px 140px',
            transform: `rotate(${swingDeg}deg)`,
            transition: isPlaying
              ? `transform ${Math.max(0.09, Math.min(0.85, beatDurationSec * 0.92))}s cubic-bezier(0.36, 0, 0.2, 1)`
              : 'transform 0.4s ease-out',
          }}
        >
          <line
            x1="160"
            y1="140"
            x2="160"
            y2="24"
            stroke="url(#armGrad)"
            strokeWidth="3.5"
            strokeLinecap="round"
            filter="url(#pendulumGlow)"
            opacity={isMutedBeat ? 0.35 : 1}
          />
          <polygon
            points="160,34 170,46 160,58 150,46"
            fill={
              isMutedBeat
                ? '#334155'
                : isCountIn
                  ? '#fde047'
                  : isAccent
                    ? '#c084fc'
                    : '#38bdf8'
            }
            stroke="#ffffff"
            strokeWidth="1.2"
            filter="url(#pendulumGlow)"
          />
        </g>

        <circle cx="160" cy="140" r="9" fill="#090e1f" stroke="#38bdf8" strokeWidth="2.2" />
        <circle
          cx="160"
          cy="140"
          r="3.5"
          fill={
            isCountIn
              ? '#fde047'
              : isSilentBar
                ? '#fbbf24'
                : isAccent
                  ? '#c084fc'
                  : '#38bdf8'
          }
        />
      </svg>

      {isPlaying && isCountIn && (
        <div className="countin-badge">COUNT-IN // BEAT {countInBeat}</div>
      )}

      {isPlaying && !isCountIn && isSilentBar && (
        <div className="silent-bar-badge">SILENT BAR // INTERNAL CLOCK TEST</div>
      )}
    </div>
  );
}
