import { useState } from 'react';
import { Activity, Guitar, Minus, Plus, RotateCcw, Volume2 } from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { Track } from '../types';

interface ChordShape {
  name: string;
  // 6 strings from low E to high e: -1 = muted (X), 0 = open (O), >0 = fret number
  frets: [number, number, number, number, number, number];
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OPEN_STRING_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4

export const CHORD_SHAPES: Record<string, ChordShape> = {
  A: { name: 'A', frets: [-1, 0, 2, 2, 2, 0] },
  Am: { name: 'Am', frets: [-1, 0, 2, 2, 1, 0] },
  C: { name: 'C', frets: [-1, 3, 2, 0, 1, 0] },
  D: { name: 'D', frets: [-1, -1, 0, 2, 3, 2] },
  Dm: { name: 'Dm', frets: [-1, -1, 0, 2, 3, 1] },
  E: { name: 'E', frets: [0, 2, 2, 1, 0, 0] },
  Em: { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
  F: { name: 'F', frets: [1, 3, 3, 2, 1, 1] },
  G: { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
  Bm: { name: 'Bm', frets: [-1, 2, 4, 4, 3, 2] },
};

const PROGRESSIONS: string[][] = [
  ['A', 'E', 'F', 'D'],
  ['C', 'G', 'Am', 'F'],
  ['G', 'D', 'Em', 'C'],
  ['Am', 'F', 'C', 'G'],
  ['Em', 'C', 'G', 'D'],
  ['A', 'D', 'E', 'A'],
];

export function transposeChordName(shapeName: string, semitones: number): string {
  const isMinor = shapeName.endsWith('m');
  const root = isMinor ? shapeName.slice(0, -1) : shapeName;
  const idx = NOTES.indexOf(root);
  if (idx === -1) return shapeName;
  const next = NOTES[(idx + semitones + 120) % 12];
  return isMinor ? `${next}m` : next;
}

export function getTrackChordProgression(title: string, capo: number) {
  const hash = title.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const prog = PROGRESSIONS[hash % PROGRESSIONS.length];
  const baseKey = transposeChordName(prog[0], capo);
  return {
    shapes: prog,
    baseKey,
    transposed: prog.map((s) => transposeChordName(s, capo)),
  };
}

function getChordFrequencies(shape: ChordShape, capo: number): number[] {
  return shape.frets
    .map((fret, i) => {
      if (fret < 0) return 0;
      const midi = OPEN_STRING_MIDI[i] + fret + capo;
      return 440 * Math.pow(2, (midi - 69) / 12);
    })
    .filter((f) => f > 0);
}

export function ChordDiagram({
  frets,
  size = 'lg',
}: {
  frets: [number, number, number, number, number, number];
  size?: 'lg' | 'sm';
}) {
  const w = size === 'lg' ? 148 : 66;
  const h = size === 'lg' ? 168 : 74;
  const padX = size === 'lg' ? 18 : 9;
  const padTop = size === 'lg' ? 26 : 12;
  const padBot = size === 'lg' ? 14 : 6;
  const gridW = w - padX * 2;
  const gridH = h - padTop - padBot;
  const numFrets = 5;
  const stringGap = gridW / 5;
  const fretGap = gridH / numFrets;
  const dotR = size === 'lg' ? 9 : 3.8;
  const markY = size === 'lg' ? 12 : 5.5;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="select-none shrink-0">
      {/* String open / muted markers */}
      {frets.map((fret, sIdx) => {
        const x = padX + sIdx * stringGap;
        if (fret < 0) {
          const d = size === 'lg' ? 5 : 2.1;
          return (
            <g key={`m-${sIdx}`} stroke="rgba(255,255,255,0.68)" strokeWidth={size === 'lg' ? 2.2 : 1.1} strokeLinecap="round">
              <line x1={x - d} y1={markY - d} x2={x + d} y2={markY + d} />
              <line x1={x + d} y1={markY - d} x2={x - d} y2={markY + d} />
            </g>
          );
        }
        if (fret === 0) {
          return (
            <circle
              key={`o-${sIdx}`}
              cx={x}
              cy={markY}
              r={size === 'lg' ? 5.5 : 2.2}
              fill="none"
              stroke="rgba(255,255,255,0.72)"
              strokeWidth={size === 'lg' ? 2 : 1}
            />
          );
        }
        return null;
      })}

      {/* Nut bar */}
      <line
        x1={padX}
        y1={padTop}
        x2={padX + gridW}
        y2={padTop}
        stroke="rgba(255,255,255,0.65)"
        strokeWidth={size === 'lg' ? 4 : 2}
        strokeLinecap="round"
      />

      {/* Fret lines */}
      {Array.from({ length: numFrets }).map((_, fIdx) => {
        const y = padTop + (fIdx + 1) * fretGap;
        return (
          <line
            key={`f-${fIdx}`}
            x1={padX}
            y1={y}
            x2={padX + gridW}
            y2={y}
            stroke="rgba(255,255,255,0.2)"
            strokeWidth={size === 'lg' ? 1.5 : 0.8}
          />
        );
      })}

      {/* String lines */}
      {Array.from({ length: 6 }).map((_, sIdx) => {
        const x = padX + sIdx * stringGap;
        return (
          <line
            key={`s-${sIdx}`}
            x1={x}
            y1={padTop}
            x2={x}
            y2={padTop + gridH}
            stroke="rgba(255,255,255,0.26)"
            strokeWidth={size === 'lg' ? 1.5 : 0.8}
          />
        );
      })}

      {/* Finger dots */}
      {frets.map((fret, sIdx) => {
        if (fret <= 0 || fret > numFrets) return null;
        const x = padX + sIdx * stringGap;
        const y = padTop + (fret - 0.5) * fretGap;
        return (
          <circle
            key={`d-${sIdx}`}
            cx={x}
            cy={y}
            r={dotR}
            fill={size === 'lg' ? '#60a5fa' : '#7aa2f7'}
            className={size === 'lg' ? 'drop-shadow-[0_0_8px_rgba(96,165,250,0.6)]' : ''}
          />
        );
      })}
    </svg>
  );
}

interface GuitarChordViewProps {
  track: Track;
  currentTime: number;
  capo: number;
  onChangeCapo: (capo: number) => void;
  onToast: (msg: string) => void;
}

export function GuitarChordView({
  track,
  currentTime,
  capo,
  onChangeCapo,
  onToast,
}: GuitarChordViewProps) {
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [tappedBpm, setTappedBpm] = useState<number | null>(null);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimes.filter((t) => now - t < 2400);
    const next = [...recent, now].slice(-6);
    setTapTimes(next);
    if (next.length >= 2) {
      let sum = 0;
      for (let i = 1; i < next.length; i++) {
        sum += next[i] - next[i - 1];
      }
      const avgMs = sum / (next.length - 1);
      const calcBpm = Math.max(45, Math.min(210, Math.round(60000 / avgMs)));
      setTappedBpm(calcBpm);
    }
  };

  // Deterministic progression selection per song
  const hash = track.title.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const prog = PROGRESSIONS[hash % PROGRESSIONS.length];

  // Each chord lasts 4 beats at track BPM (or user tapped BPM)
  const bpm = tappedBpm || Math.max(72, Math.min(145, track.synth?.bpm || 100));
  const barSec = (60 / bpm) * 4;
  const stepFloat = currentTime / barSec;
  const curIdx = Math.floor(stepFloat) % prog.length;
  const nextIdx = (curIdx + 1) % prog.length;
  const chordProgressPct = Math.min(100, Math.max(0, (stepFloat - Math.floor(stepFloat)) * 100));

  const curShapeKey = prog[curIdx];
  const nextShapeKey = prog[nextIdx];
  const curShape = CHORD_SHAPES[curShapeKey] || CHORD_SHAPES.A;
  const nextShape = CHORD_SHAPES[nextShapeKey] || CHORD_SHAPES.E;

  const baseKey = transposeChordName(prog[0], capo);
  const curSound = transposeChordName(curShape.name, capo);
  const nextSound = transposeChordName(nextShape.name, capo);

  const strum = (shape: ChordShape, label: string) => {
    audioEngine.playChordStrum(getChordFrequencies(shape, capo));
    onToast(`Bunyi chord ${label}`);
  };

  return (
    <div className="flex flex-col gap-3 w-full my-auto py-2">
      {/* Capo & Key Control Pill */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/12 backdrop-blur-xl">
        <div className="flex items-center gap-1.5 min-w-0">
          <Guitar className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
          <span className="text-[11px] font-semibold text-white/85 truncate tabular-nums">
            Versi mudah · Capo {capo} · Kunci dasar: {baseKey}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onChangeCapo(Math.max(0, capo - 1))}
            aria-label="Turunkan Capo"
            className="tap-press w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onChangeCapo(Math.min(7, capo + 1))}
            aria-label="Naikkan Capo"
            className="tap-press w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Active Chord Card */}
      <button
        type="button"
        onClick={() => strum(curShape, `${curShape.name} (${curSound})`)}
        className="tap-press w-full flex items-center justify-between px-6 py-5 rounded-[28px] bg-white/[0.07] hover:bg-white/[0.1] border border-white/12 backdrop-blur-2xl text-left cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
      >
        <div className="space-y-1.5">
          <div className="text-[64px] font-extrabold leading-none tracking-tight text-white">
            {curShape.name}
          </div>
          <div className="text-[13.5px] font-semibold text-white/60">
            Bunyi: <span className="text-white/90">{curSound}</span>
          </div>
          <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#60a5fa] pt-2">
            <Volume2 className="w-3 h-3" />
            <span>Ketuk untuk petik</span>
          </div>
        </div>
        <ChordDiagram frets={curShape.frets} size="lg" />
      </button>

      {/* Next Chord Progress Card */}
      <button
        type="button"
        onClick={() => strum(nextShape, `${nextShape.name} (${nextSound})`)}
        className="tap-press w-full flex items-center gap-4 px-5 py-3.5 rounded-[24px] bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 backdrop-blur-xl text-left cursor-pointer"
      >
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="text-[11px] font-semibold text-white/50">Berikutnya</div>
          <div className="flex items-baseline gap-2">
            <span className="text-[28px] font-extrabold leading-none text-white">{nextShape.name}</span>
            <span className="text-[11px] font-medium text-white/45">({nextSound})</span>
          </div>
          <div className="h-[3.5px] rounded-full bg-white/12 overflow-hidden mt-1.5">
            <div
              className="h-full bg-[#60a5fa] rounded-full transition-all duration-100"
              style={{ width: `${chordProgressPct}%` }}
            />
          </div>
        </div>
        <ChordDiagram frets={nextShape.frets} size="sm" />
      </button>

      {/* Progression chips & Tap Tempo BPM Detector */}
      <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
        <div className="flex items-center gap-1.5">
          {prog.map((ch, idx) => {
            const active = idx === curIdx;
            return (
              <button
                key={`${ch}-${idx}`}
                type="button"
                onClick={() => strum(CHORD_SHAPES[ch] || CHORD_SHAPES.A, ch)}
                className={`tap-press px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#60a5fa] text-[#041322] shadow-[0_0_16px_rgba(96,165,250,0.45)]'
                    : 'bg-white/[0.07] text-white/55 border border-white/10'
                }`}
              >
                {ch}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTapTempo}
            className="tap-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/14 text-[11px] font-bold text-white cursor-pointer tabular-nums"
          >
            <Activity className="w-3 h-3 text-[#1ed760]" />
            <span>Tap BPM: {bpm}</span>
          </button>
          {tappedBpm !== null && (
            <button
              type="button"
              onClick={() => {
                setTappedBpm(null);
                setTapTimes([]);
                onToast('BPM kembali ke tempo lagu asli');
              }}
              aria-label="Reset BPM"
              className="tap-press w-6 h-6 rounded-full bg-white/10 text-white/75 flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
