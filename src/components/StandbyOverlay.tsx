import { useEffect, useState } from 'react';
import { FastForward, Moon, Pause, Play, Rewind, Sun, X } from 'lucide-react';
import { formatIndonesianDate, formatTime } from '../data';
import { useDominantCoverColor } from '../services/coverColor';
import { Track } from '../types';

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

type AmbientMood = 'kaca' | 'redup' | 'malam';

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
  const [mood, setMood] = useState<AmbientMood>('kaca');
  const [controlsVisible, setControlsVisible] = useState(true);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const accentColor = useDominantCoverColor(track?.cover, track?.c1 || '#d4d4d8');

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    setControlsVisible(true);
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  // Subtle gyro parallax motion when resting on a stand or tilting phone
  useEffect(() => {
    if (!open || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    let lastEmit = 0;
    const handleOrientation = (e: DeviceOrientationEvent) => {
      const t = performance.now();
      if (t - lastEmit < 48) return;
      lastEmit = t;
      const g = typeof e.gamma === 'number' ? Math.max(-22, Math.min(22, e.gamma)) : 0;
      const b = typeof e.beta === 'number' ? Math.max(-22, Math.min(22, e.beta - 45)) : 0;
      setTilt({ x: g * 0.45, y: b * 0.3 });
    };
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => window.removeEventListener('deviceorientation', handleOrientation, true);
  }, [open]);

  if (!open) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const colonLit = now.getSeconds() % 2 === 0;
  const dateStr = formatIndonesianDate();

  let activeLyric = '';
  if (track && track.lyrics.length > 0) {
    track.lyrics.forEach((l) => {
      if (currentTime >= l.t) activeLyric = l.text;
    });
  }

  const pct = track ? Math.min(100, Math.max(0, (currentTime / Math.max(1, track.duration)) * 100)) : 0;
  const remaining = track ? Math.max(0, track.duration - currentTime) : 0;

  const isNight = mood === 'malam';
  const isDim = mood === 'redup';

  const cycleMood = () => {
    setMood((m) => (m === 'kaca' ? 'redup' : m === 'redup' ? 'malam' : 'kaca'));
  };

  return (
    <div
      onClick={() => setControlsVisible((v) => !v)}
      className="fixed inset-0 z-[95] overflow-hidden select-none bg-[#050608] text-white flex flex-col justify-between p-5 sm:p-8 lg:p-12 transition-colors duration-700"
    >
      {/* Full-bleed seamless blurred album cover atmosphere */}
      {track?.cover && !isNight && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`absolute left-1/2 top-1/2 w-[145%] h-[145%] max-w-none object-cover blur-[56px] sm:blur-[72px] saturate-[1.35] transition-all duration-1000 will-change-transform ${
              isDim ? 'brightness-[0.36]' : 'brightness-[0.66]'
            } ${isPlaying ? 'cover-breath' : ''}`}
            style={{
              transform: `translate3d(calc(-50% + ${(-tilt.x * 1.1).toFixed(1)}px), calc(-50% + ${(-tilt.y * 1.1).toFixed(1)}px), 0) scale(1.06)`,
            }}
          />
          {/* Subtle secondary color echo */}
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-opacity duration-1000"
            style={{
              opacity: isDim ? 0.16 : 0.28,
              background: `radial-gradient(ellipse 65% 60% at 68% 48%, ${accentColor}88 0%, transparent 70%)`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: isDim
                ? 'radial-gradient(circle at 50% 50%, rgba(4,5,8,0.34) 0%, rgba(3,4,6,0.78) 100%)'
                : 'radial-gradient(circle at 50% 50%, rgba(8,10,14,0.14) 0%, rgba(4,5,8,0.52) 100%)',
            }}
          />
        </div>
      )}

      {/* Calm deep red bedside ambience when Night Mode is active */}
      {isNight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 60% at 50% 45%, rgba(127,29,29,0.28) 0%, rgba(10,2,4,0.96) 72%, #000000 100%)',
          }}
        />
      )}

      {/* Minimal Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 flex items-center justify-between gap-3 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-25 hover:opacity-100'
        }`}
      >
        <div
          className={`text-[12px] sm:text-[13px] font-medium tracking-[0.02em] ${
            isNight ? 'text-red-300/75' : 'text-white/72'
          }`}
        >
          {dateStr}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleMood}
            aria-label="Ubah suasana layar ambien"
            title="Ubah suasana: Kaca, Redup, atau Malam"
            className={`tap-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
              isNight
                ? 'bg-red-950/40 border-red-500/25 text-red-200/90 hover:bg-red-900/45'
                : 'bg-white/[0.12] border-white/24 text-white/90 hover:bg-white/[0.2]'
            }`}
          >
            {isNight ? (
              <Moon className="w-3.5 h-3.5" />
            ) : isDim ? (
              <Moon className="w-3.5 h-3.5 opacity-80" />
            ) : (
              <Sun className="w-3.5 h-3.5" />
            )}
            <span>{isNight ? 'Malam' : isDim ? 'Redup' : 'Kaca'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Keluar dari layar ambien"
            className={`tap-press w-9 h-9 rounded-full backdrop-blur-xl border flex items-center justify-center cursor-pointer transition-colors ${
              isNight
                ? 'bg-red-950/40 border-red-500/25 text-red-200/90 hover:bg-red-900/45'
                : 'bg-white/[0.12] border-white/24 text-white/90 hover:bg-white/[0.2]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Stage: Harmonious Portrait / Landscape Split */}
      <div
        className="relative z-10 flex-1 min-h-0 flex flex-col landscape:flex-row md:flex-row items-center justify-center gap-7 sm:gap-10 lg:gap-16 max-w-5xl w-full mx-auto py-4"
        style={{
          transform: `perspective(1200px) translate3d(${(tilt.x * 0.45).toFixed(1)}px, ${(tilt.y * 0.35).toFixed(1)}px, 0)`,
          willChange: 'transform',
        }}
      >
        {/* Clock & Quiet Lyric Column */}
        <div className="flex flex-col items-center landscape:items-start md:items-start text-center landscape:text-left md:text-left min-w-0">
          <div
            className={`flex items-center tabular-nums leading-[0.9] tracking-[-0.045em] font-semibold ${
              isNight
                ? 'text-red-300/90 drop-shadow-[0_0_32px_rgba(220,38,38,0.28)]'
                : 'text-white drop-shadow-[0_12px_40px_rgba(0,0,0,0.34)]'
            }`}
            style={{ fontSize: 'clamp(4.4rem, 13vw, 9.2rem)' }}
          >
            <span>{hh}</span>
            <span
              className={`inline-block mx-0.5 sm:mx-1 transition-opacity duration-500 ${
                colonLit ? 'opacity-90' : 'opacity-28'
              }`}
            >
              :
            </span>
            <span>{mm}</span>
          </div>

          {activeLyric ? (
            <p
              className={`mt-4 max-w-[360px] text-[14.5px] sm:text-[17px] font-medium leading-snug line-clamp-2 ${
                isNight ? 'text-red-200/65' : 'text-white/82'
              }`}
              style={{ textShadow: isNight ? 'none' : '0 2px 14px rgba(0,0,0,0.28)' }}
            >
              {activeLyric}
            </p>
          ) : (
            track && (
              <p
                className={`mt-3 text-[13px] font-medium ${
                  isNight ? 'text-red-200/50' : 'text-white/60'
                }`}
              >
                {isPlaying ? 'Sedang diputar' : 'Dijeda'}
              </p>
            )
          )}
        </div>

        {/* Floating Glass Artwork & Minimal Track Progress Card */}
        {track && (
          <div
            className={`w-full max-w-[270px] sm:max-w-[292px] rounded-[28px] p-3.5 sm:p-4 backdrop-blur-2xl border space-y-3 transition-all duration-700 ${
              isNight
                ? 'bg-red-950/20 border-red-500/20 shadow-[0_20px_50px_rgba(0,0,0,0.65)]'
                : 'border-white/28 shadow-[0_26px_64px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.45)]'
            }`}
            style={
              !isNight
                ? {
                    background: isDim
                      ? 'linear-gradient(145deg, rgba(255,255,255,0.10), rgba(255,255,255,0.04))'
                      : 'linear-gradient(145deg, rgba(255,255,255,0.18), rgba(255,255,255,0.07))',
                  }
                : undefined
            }
          >
            <div className="flex items-center gap-3.5">
              <div className="relative w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-[18px] overflow-hidden shrink-0 border border-white/22 shadow-[0_12px_28px_rgba(0,0,0,0.4)]">
                <img
                  src={track.cover}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover transition-all duration-700 ${
                    isNight ? 'brightness-50 saturate-0 opacity-75' : isPlaying ? 'cover-breath' : ''
                  }`}
                />
                {isNight && (
                  <div aria-hidden="true" className="absolute inset-0 bg-red-950/55 mix-blend-multiply" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div
                  className={`text-[15.5px] font-bold tracking-[-0.02em] truncate leading-tight ${
                    isNight ? 'text-red-200/90' : 'text-white'
                  }`}
                >
                  {track.title}
                </div>
                <div
                  className={`text-[12.5px] font-medium truncate ${
                    isNight ? 'text-red-300/55' : 'text-white/75'
                  }`}
                >
                  {track.artist}
                </div>
              </div>
            </div>

            {/* Whisper-thin translucent pill progress bar */}
            <div className="space-y-1">
              <div
                className={`w-full h-[4px] rounded-full overflow-hidden ${
                  isNight ? 'bg-red-950/80' : 'bg-white/22'
                }`}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    isNight ? 'bg-red-400/75' : 'bg-white'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div
                className={`flex items-center justify-between text-[10.5px] font-medium tabular-nums ${
                  isNight ? 'text-red-300/50' : 'text-white/65'
                }`}
              >
                <span>{formatTime(currentTime)}</span>
                <span>-{formatTime(remaining)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom: Minimal Liquid Glass Transport Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 flex items-center justify-center transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-20 hover:opacity-100'
        }`}
      >
        <div
          className={`inline-flex items-center gap-5 sm:gap-7 px-6 py-2.5 rounded-full backdrop-blur-2xl border transition-colors ${
            isNight
              ? 'bg-red-950/30 border-red-500/22 text-red-200/90'
              : 'bg-white/[0.14] border-white/28 text-white shadow-[0_14px_34px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.4)]'
          }`}
        >
          <button
            type="button"
            onClick={onPrev}
            aria-label="Lagu sebelumnya"
            className="tap-press w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/14 cursor-pointer transition-colors"
          >
            <Rewind className="w-5 h-5 fill-current" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
            className={`tap-press w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
              isNight
                ? 'bg-red-400/22 text-red-100 hover:bg-red-400/32'
                : 'bg-white text-[#101216] shadow-[0_6px_18px_rgba(0,0,0,0.28)]'
            }`}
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
            className="tap-press w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/14 cursor-pointer transition-colors"
          >
            <FastForward className="w-5 h-5 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
}
