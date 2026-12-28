import { useEffect, useState } from 'react';
import { FastForward, Pause, Play, Rewind, X } from 'lucide-react';
import { formatIndonesianDate } from '../data';
import { Track } from '../types';
import { WaveformDots } from './SharedUI';

interface StandbyOverlayProps {
  open: boolean;
  track?: Track;
  currentTime: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export function StandbyOverlay({
  open,
  track,
  currentTime,
  isPlaying,
  onTogglePlay,
  onPrev,
  onNext,
  onClose,
}: StandbyOverlayProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dateStr = formatIndonesianDate();

  let activeLyric = '';
  if (track && track.lyrics.length > 0) {
    track.lyrics.forEach((l) => {
      if (currentTime >= l.t) activeLyric = l.text;
    });
  }

  return (
    <div className="absolute inset-0 z-[95] bg-[#040608] text-white flex flex-col justify-between p-6 overflow-hidden select-none">
      {/* Breathing blurred album cover aura */}
      {track?.cover && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover blur-[85px] scale-125 opacity-45 transition-all duration-1000 ${
              isPlaying ? 'cover-breath' : ''
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#05080b]/70 to-black/92" />
        </div>
      )}

      {/* Top row: Date & Close button */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">
          Layar Ambien · {dateStr}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Keluar dari layar ambien"
          className="tap-press w-10 h-10 rounded-full bg-white/10 backdrop-blur-xl border border-white/15 flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Center: Oversized Standby Clock + Active Lyric */}
      <div className="relative z-10 flex flex-col items-center text-center my-auto space-y-5">
        <div className="flex items-baseline justify-center gap-1 tabular-nums leading-none">
          <span className="text-[76px] font-black tracking-[-0.04em] bg-gradient-to-b from-white via-white/95 to-white/60 bg-clip-text text-transparent drop-shadow-[0_12px_36px_rgba(0,0,0,0.6)]">
            {hh}:{mm}
          </span>
          <span className="text-[20px] font-bold text-[#1ed760] opacity-90">{ss}</span>
        </div>

        {track && (
          <div className="flex flex-col items-center gap-3 max-w-[290px]">
            <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/20 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
              <img
                src={track.cover}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <div className="text-[16px] font-extrabold text-white truncate">{track.title}</div>
              <div className="text-xs font-medium text-white/60 truncate">{track.artist}</div>
            </div>
            {activeLyric && (
              <p className="text-[13px] font-semibold text-[#1ed760]/95 leading-snug line-clamp-2 pt-1">
                &ldquo;{activeLyric}&rdquo;
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom: Minimal Glass Transport Controls */}
      <div className="relative z-10 flex flex-col items-center gap-4">
        <WaveformDots active={isPlaying} color="#1ed760" />
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-white/[0.08] backdrop-blur-2xl border border-white/15 shadow-2xl">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Lagu sebelumnya"
            className="tap-press w-11 h-11 rounded-full flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
          >
            <Rewind className="w-5 h-5 fill-current" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
            className="tap-press w-12 h-12 rounded-full bg-[#1ed760] text-[#041b0c] flex items-center justify-center shadow-[0_0_24px_rgba(30,215,96,0.45)] cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Lagu berikutnya"
            className="tap-press w-11 h-11 rounded-full flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
          >
            <FastForward className="w-5 h-5 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
}
