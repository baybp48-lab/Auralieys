import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { formatTime } from '../data';

export interface FocusModeOption {
  id: string;
  label: string;
  minutes: number;
}

export const FOCUS_MODES: FocusModeOption[] = [
  { id: '15', label: '15 mnt Cepat', minutes: 15 },
  { id: '25', label: '25 mnt Fokus', minutes: 25 },
  { id: '45', label: '45 mnt Deep', minutes: 45 },
  { id: '5', label: '5 mnt Rehat', minutes: 5 },
];

interface FocusTimerSheetProps {
  open: boolean;
  running: boolean;
  totalSec: number;
  remainingSec: number;
  completedSessions: number;
  onSelectMode: (minutes: number) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onClose: () => void;
}

export function FocusTimerSheet({
  open,
  running,
  totalSec,
  remainingSec,
  completedSessions,
  onSelectMode,
  onToggleRun,
  onReset,
  onClose,
}: FocusTimerSheetProps) {
  if (!open) return null;

  const pct = totalSec > 0 ? Math.min(100, Math.max(0, ((totalSec - remainingSec) / totalSec) * 100)) : 0;
  const r = 68;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (pct / 100) * circ;

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-[105] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] rounded-[30px] border border-white/15 bg-gradient-to-b from-[#151a1f] to-[#0a0c10] p-5 text-white shadow-[0_32px_90px_rgba(0,0,0,0.85)] space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-violet-500/20 text-violet-300 flex items-center justify-center">
              <Timer className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-[17px] font-extrabold leading-tight">Mode Fokus Musik</h3>
              <p className="text-[11px] text-white/55 tabular-nums">
                {completedSessions} sesi fokus selesai
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Mode Fokus"
            className="tap-press w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Circular Timer Ring */}
        <div className="relative w-[164px] h-[164px] mx-auto flex items-center justify-center">
          <svg width="164" height="164" viewBox="0 0 164 164" className="-rotate-90">
            <circle cx="82" cy="82" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="10" />
            <circle
              cx="82"
              cy="82"
              r={r}
              fill="none"
              stroke={running ? '#a78bfa' : '#1ed760'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[36px] font-extrabold tracking-tight tabular-nums leading-none">
              {formatTime(remainingSec)}
            </span>
            <span className="text-[11px] font-semibold text-white/50 mt-1.5">
              {running ? 'Sedang fokus...' : remainingSec === 0 ? 'Selesai!' : 'Siap dimulai'}
            </span>
          </div>
        </div>

        {/* Duration presets */}
        <div className="grid grid-cols-2 gap-2">
          {FOCUS_MODES.map((m) => {
            const active = totalSec === m.minutes * 60;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMode(m.minutes)}
                className={`tap-press py-2.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                    : 'bg-white/[0.06] border-white/10 text-white/70 hover:bg-white/[0.1]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset timer"
            className="tap-press w-12 h-12 rounded-full bg-white/10 text-white/80 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleRun}
            className="tap-press flex-1 h-12 rounded-full bg-[#1ed760] text-[#051b0c] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            {running ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{running ? 'Jeda Fokus' : 'Mulai Fokus'}</span>
          </button>
        </div>
        <p className="text-[11px] text-center text-white/45 leading-snug">
          Musik otomatis dijeda &amp; bunyi bel lembut berbunyi saat waktu selesai.
        </p>
      </div>
    </div>
  );
}
