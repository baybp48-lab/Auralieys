import { HelpCircle, Settings, Headphones, ChevronRight, SlidersHorizontal, Radio, Infinity as InfinityIcon, Trophy, Timer, Bot, WifiOff } from 'lucide-react';
import { formatIndonesianDate, formatTime, PRESET_COVER_MAP } from '../data';
import { PlayerState, StudioSettings, Track } from '../types';
import { PWAInstallButton } from './PwaInstallKit';

interface YouTabProps {
  tracks: Track[];
  state: PlayerState;
  settings: StudioSettings;
  offlineCount: number;
  focusRemainingSec?: number | null;
  onOpenFocusTimer: () => void;
  onOpenSettings: () => void;
  onOpenFxTab: () => void;
  onOpenAi: () => void;
  onOpenOffline: () => void;
  onPlayTrack: (trackId: string, source?: string) => void;
  onOpenSheet: (type: 'help' | 'profile' | 'titik' | 'room' | 'quiz' | '2026' | 'history') => void;
  onToast: (msg: string) => void;
}

const HOUR_BARS = [
  12, 8, 6, 4, 4, 7, 14, 22, 34, 40, 36, 42, 46, 52, 60, 92, 100, 86, 68, 58, 64, 55, 38, 20,
];

export function YouTab({
  tracks,
  state,
  settings,
  offlineCount,
  focusRemainingSec,
  onOpenFocusTimer,
  onOpenSettings,
  onOpenFxTab,
  onOpenAi,
  onOpenOffline,
  onPlayTrack,
  onOpenSheet,
  onToast,
}: YouTabProps) {
  const todayStr = formatIndonesianDate();
  const mins = Math.floor(state.todayListenSec / 60);
  const ringPct = Math.min(100, Math.round((mins / 30) * 100));
  const circumference = 175.9;
  const dashOffset = circumference - (ringPct / 100) * circumference;

  const recentTracks = state.history
    .map((id) => tracks.find((t) => t.id === id))
    .filter((t): t is Track => Boolean(t));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-0.5">
        <h1 className="text-[31px] font-extrabold tracking-[-0.03em] leading-none text-[var(--text-primary)]">
          Kamu
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSheet('help')}
            aria-label="Bantuan"
            className="tap-press auv-card w-10 h-10 rounded-full text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Pengaturan"
            className="tap-press auv-card w-10 h-10 rounded-full text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Profile Card */}
      <div className="auv-card rounded-[22px] p-4">
        <button
          type="button"
          onClick={() => onOpenSheet('profile')}
          className="tap-press w-full flex items-center gap-3 text-left mb-3 cursor-pointer"
        >
          <div className="w-[52px] h-[52px] rounded-full bg-gradient-to-br from-[#1ed760] to-[#0f766e] text-[#04180b] text-xl font-extrabold flex items-center justify-center shrink-0">
            {(settings.profileName || 'A').trim().charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[17px] font-bold text-[var(--text-primary)] truncate">
              {settings.profileName || 'Auvalys User'}
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate">
              {settings.profileHandle || '@auvalys'} · Edit profil
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
        </button>

        <div className="flex items-center gap-2 flex-wrap">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenAi}
            className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-[#1ed760] to-[#0ea5e9] text-[#041b0c] text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-[0_6px_18px_rgba(30,215,96,0.28)]"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Auralieys AI</span>
          </button>
          <button
            type="button"
            onClick={onOpenOffline}
            className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap tabular-nums"
          >
            <WifiOff className="w-3.5 h-3.5 text-[#1ed760]" />
            <span>Offline ({offlineCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSheet('quiz')}
            className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1ed760]/18 border border-[#1ed760]/30 text-[#1ed760] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Tebak Lagu</span>
          </button>
          <button
            type="button"
            onClick={onOpenFocusTimer}
            className={`tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer whitespace-nowrap border ${
              focusRemainingSec !== null && focusRemainingSec !== undefined
                ? 'bg-violet-500/25 border-violet-400/50 text-violet-200'
                : 'bg-[var(--bg-elevated)] border-transparent text-[var(--text-primary)]'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            <span className="tabular-nums">
              {focusRemainingSec !== null && focusRemainingSec !== undefined
                ? `Fokus ${formatTime(focusRemainingSec)}`
                : 'Mode Fokus'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSheet('room')}
            className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Dengar Bersama</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSheet('titik')}
            className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <InfinityIcon className="w-3.5 h-3.5" />
            <span>Statistik</span>
          </button>
        </div>
      </div>

      {/* Hari ini */}
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Hari ini</h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">{todayStr}</p>
      </div>

      <button
        type="button"
        onClick={() => onToast(`Total dengar hari ini: ${formatTime(state.todayListenSec)}`)}
        className="tap-press auv-card w-full rounded-[22px] p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Headphones className="w-4 h-4 text-[#1ed760]" />
            <span>Waktu dengar</span>
          </div>
          <div className="text-[26px] font-extrabold tracking-tight text-[var(--text-primary)] tabular-nums mt-1">
            {mins} mnt
          </div>
          <div className="text-xs text-[var(--text-secondary)] tabular-nums">
            dari target harian 30 mnt · {state.streakDays} hari beruntun
          </div>
        </div>
        <svg width="70" height="70" viewBox="0 0 70 70" className="shrink-0">
          <circle cx="35" cy="35" r="28" fill="none" stroke="var(--bg-elevated)" strokeWidth="6" />
          <circle
            cx="35"
            cy="35"
            r="28"
            fill="none"
            stroke="#1ed760"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 35 35)"
          />
          <text
            x="35"
            y="39"
            textAnchor="middle"
            fill="var(--text-primary)"
            fontSize="13"
            fontWeight="700"
            className="tabular-nums"
          >
            {ringPct}%
          </text>
        </svg>
      </button>

      {/* Terakhir diputar */}
      {recentTracks.length > 0 && (
        <div>
          <h3 className="text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] mb-2">
            Terakhir diputar
          </h3>
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {recentTracks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onPlayTrack(t.id, 'Terakhir diputar')}
                className="tap-press w-[74px] shrink-0 text-left cursor-pointer"
              >
                <img
                  src={t.cover}
                  alt={t.title}
                  referrerPolicy="no-referrer"
                  className="w-[74px] h-[74px] rounded-[14px] object-cover block mb-1"
                />
                <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {t.title}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Aktivitas 2x2 Grid */}
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
          Aktivitas · Pekan ini
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="auv-card rounded-[22px] p-3.5 flex flex-col justify-between min-h-[132px]">
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">Pekan ini</div>
              <div className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                {mins} mnt
              </div>
            </div>
            <div className="flex items-center justify-between gap-1">
              {['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((day, idx) => (
                <div key={`${day}-${idx}`} className="flex flex-col items-center gap-1 text-[10px] text-[var(--text-muted)]">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      idx === 0 ? 'bg-[#1ed760] ring-2 ring-[#1ed760]/35' : 'bg-[var(--bg-elevated)]'
                    }`}
                  />
                  <span>{day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="auv-card rounded-[22px] p-3.5 flex flex-col justify-between min-h-[132px]">
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">Koleksi Lagu</div>
              <div className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                {tracks.length}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenSheet('history')}
              className="tap-press w-full py-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
            >
              Riwayat
            </button>
          </div>

          <div className="auv-card rounded-[22px] p-3.5 flex flex-col justify-between min-h-[132px]">
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">Dengar Bersama</div>
              <div className="text-[11.5px] text-[var(--text-secondary)] leading-snug mt-0.5">
                Bagikan ruang dengar dengan teman.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenSheet('room')}
              className="tap-press w-full py-2 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
            >
              Buka ruang
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenFxTab}
            className="tap-press auv-card text-left rounded-[22px] p-3.5 flex flex-col justify-between min-h-[132px] cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--text-primary)]">Equalizer &amp; FX</span>
                <SlidersHorizontal className="w-4 h-4 text-[#1ed760]" />
              </div>
              <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                {settings.eqPreset === 'Mati' ? 'Gaya Konser · Mati' : `Gaya ${settings.eqPreset} · Aktif`}
              </div>
            </div>
            <svg width="100%" height="28" viewBox="0 0 120 28" aria-hidden="true">
              <rect x="8" y="8" width="10" height="18" rx="4" fill="#1ed760" />
              <rect x="30" y="3" width="10" height="23" rx="4" fill="#1ed760" />
              <rect x="52" y="11" width="10" height="15" rx="4" fill="var(--text-secondary)" />
              <rect x="74" y="5" width="10" height="21" rx="4" fill="#1ed760" />
              <rect x="96" y="10" width="10" height="16" rx="4" fill="var(--text-secondary)" />
            </svg>
          </button>
        </div>
      </div>

      {/* Ringkasan */}
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
          Ringkasan Studio
        </h2>
        <div className="relative overflow-hidden rounded-[24px] p-[19px] border border-white/15 text-white shadow-[0_18px_40px_rgba(0,0,0,0.42)]">
          <img
            src={PRESET_COVER_MAP.t2}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-[6px] opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#2e77e6]/78 via-[#1d4ed8]/68 to-[#090d1a]/95" />
          <div className="relative z-[1]">
            <p className="text-[10.5px] font-bold tracking-[0.1em] uppercase text-blue-100/90 mb-1">
              Auvalys Studio
            </p>
            <div className="text-[22px] font-extrabold tracking-[-0.02em] leading-tight">
              {tracks.length} lagu · {state.likes.length} favorit
            </div>
            <p className="text-[13px] text-blue-100/90 mt-1">
              Atur koleksi lagu lokal atau putar playlist Spotify langsung dari aplikasi.
            </p>
            <div className="flex items-center gap-2 mt-4 flex-wrap">
              <button
                type="button"
                onClick={onOpenSettings}
                className="tap-press px-4 py-2 rounded-full bg-white text-[#09090b] text-xs font-bold cursor-pointer shadow-lg"
              >
                Buka Pengaturan
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Pola Dengar 24 jam */}
      <div className="auv-card rounded-[22px] p-4">
        <p className="text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] mb-1.5">
          Pola dengar · 28 hari
        </p>
        <div className="text-[15.5px] font-bold text-[var(--text-primary)] leading-snug">
          Kamu paling sering dengar musik pukul 15.00–18.00
        </div>
        <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
          39% dari total waktu dengar kamu
        </p>
        <div className="h-[72px] flex items-end gap-[3px] my-3">
          {HOUR_BARS.map((val, hr) => (
            <div
              key={hr}
              className={`flex-1 rounded-t-[3px] ${
                hr >= 15 && hr <= 18 ? 'bg-[#1ed760]' : 'bg-[var(--bg-elevated)]'
              }`}
              style={{ height: `${val}%` }}
            />
          ))}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {recentTracks[0] ? (
            <>
              Terakhir diputar <strong className="text-[var(--text-primary)]">{recentTracks[0].title}</strong>
            </>
          ) : (
            'Belum ada riwayat putar lokal'
          )}
        </p>
      </div>

      {/* Lainnya */}
      <div>
        <h3 className="text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] mb-2">
          Lainnya
        </h3>
        <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
          {[
            { label: 'Riwayat', action: () => onOpenSheet('history') },
            { label: 'Statistik', action: () => onOpenSheet('2026') },
            { label: 'Pengaturan', action: onOpenSettings },
          ].map((row) => (
            <button
              key={row.label}
              type="button"
              onClick={row.action}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              <span>{row.label}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
