import { CarFront, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, X } from 'lucide-react';
import { formatTime } from '../data';
import { RepeatMode, Track } from '../types';

interface CarModeOverlayProps {
  open: boolean;
  track: Track;
  isPlaying: boolean;
  liked: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  currentTime: number;
  accentColor: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (sec: number) => void;
}

export function CarModeOverlay({
  open,
  track,
  isPlaying,
  liked,
  shuffle,
  repeat,
  currentTime,
  accentColor,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleLike,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
}: CarModeOverlayProps) {
  if (!open) return null;

  const pct = track.duration > 0 ? Math.min(100, (currentTime / track.duration) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col justify-between bg-[#050709] text-white px-5 pt-6 pb-8 select-none overflow-hidden"
      style={{
        background: `radial-gradient(circle at 50% 18%, ${accentColor}38 0%, rgba(5,7,9,0.96) 58%, #040507 100%)`,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[#1ed760]">
          <span className="w-10 h-10 rounded-full bg-[#1ed760]/15 flex items-center justify-center">
            <CarFront className="w-5 h-5" />
          </span>
          <span className="text-sm font-extrabold tracking-[0.08em] uppercase text-white/85">
            Mode Berkendara
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Mode Berkendara"
          className="tap-press inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/12 border border-white/15 text-sm font-bold text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
          <span>Tutup</span>
        </button>
      </div>

      {/* Center Song Display — Giant Readable Type */}
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 min-h-0 px-2">
        {track.cover && (
          <img
            src={track.cover}
            alt={track.title}
            referrerPolicy="no-referrer"
            className="w-28 h-28 sm:w-36 sm:h-36 rounded-[24px] object-cover shadow-2xl border border-white/15"
            style={{
              boxShadow: `0 22px 60px rgba(0,0,0,0.65), 0 0 42px ${accentColor}45`,
            }}
          />
        )}
        <div className="max-w-[92vw] space-y-2">
          <h2 className="text-[32px] sm:text-[42px] font-black tracking-[-0.03em] leading-[1.08] text-white line-clamp-2">
            {track.title}
          </h2>
          <p className="text-[20px] sm:text-[24px] font-semibold text-white/70 truncate">
            {track.artist}
          </p>
        </div>
      </div>

      {/* Progress & Giant Driving Controls */}
      <div className="space-y-6 w-full max-w-[680px] mx-auto">
        <div className="space-y-2">
          <input
            type="range"
            min={0}
            max={Math.max(1, track.duration)}
            step={1}
            value={Math.min(currentTime, track.duration || 1)}
            aria-label="Posisi lagu mode berkendara"
            onChange={(e) => onSeek(Number(e.target.value))}
            className="auv-range w-full h-3"
            style={{
              background: `linear-gradient(to right, #1ed760 ${pct}%, rgba(255,255,255,0.2) ${pct}%)`,
            }}
          />
          <div className="flex items-center justify-between text-base font-bold text-white/75 tabular-nums">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(track.duration)}</span>
          </div>
        </div>

        {/* Extra-wide Primary Buttons */}
        <div className="grid grid-cols-3 gap-3.5 items-stretch">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Lagu sebelumnya"
            className="tap-press min-h-[96px] rounded-[28px] bg-white/10 active:bg-white/20 border border-white/12 flex items-center justify-center cursor-pointer"
          >
            <SkipBack className="w-11 h-11 text-white fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
            className="tap-press min-h-[96px] rounded-[28px] bg-[#1ed760] text-[#041b0c] shadow-[0_12px_36px_rgba(30,215,96,0.42)] flex items-center justify-center cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-12 h-12 fill-current" />
            ) : (
              <Play className="w-12 h-12 fill-current ml-1.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Lagu berikutnya"
            className="tap-press min-h-[96px] rounded-[28px] bg-white/10 active:bg-white/20 border border-white/12 flex items-center justify-center cursor-pointer"
          >
            <SkipForward className="w-11 h-11 text-white fill-current" />
          </button>
        </div>

        {/* Oversized Secondary Row */}
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={onToggleShuffle}
            className={`tap-press min-h-[60px] rounded-[20px] flex items-center justify-center gap-2 text-sm font-bold cursor-pointer border ${
              shuffle
                ? 'bg-[#1ed760]/20 border-[#1ed760]/50 text-[#1ed760]'
                : 'bg-white/[0.06] border-white/10 text-white/75'
            }`}
          >
            <Shuffle className="w-6 h-6" />
            <span>Acak</span>
          </button>

          <button
            type="button"
            onClick={onToggleLike}
            className={`tap-press min-h-[60px] rounded-[20px] flex items-center justify-center gap-2 text-sm font-bold cursor-pointer border ${
              liked
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-400'
                : 'bg-white/[0.06] border-white/10 text-white/75'
            }`}
          >
            <Heart className={`w-6 h-6 ${liked ? 'fill-current' : ''}`} />
            <span>{liked ? 'Disukai' : 'Suka'}</span>
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            className={`tap-press min-h-[60px] rounded-[20px] flex items-center justify-center gap-2 text-sm font-bold cursor-pointer border ${
              repeat !== 'off'
                ? 'bg-[#1ed760]/20 border-[#1ed760]/50 text-[#1ed760]'
                : 'bg-white/[0.06] border-white/10 text-white/75'
            }`}
          >
            {repeat === 'one' ? <Repeat1 className="w-6 h-6" /> : <Repeat className="w-6 h-6" />}
            <span>{repeat === 'one' ? 'Ulang 1' : repeat === 'all' ? 'Ulang' : 'Normal'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
