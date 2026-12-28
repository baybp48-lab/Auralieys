import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Upload,
  Download,
  MoreVertical,
  SignalLow,
  SignalMedium,
  SignalHigh,
  Signal,
  Play,
  Pause,
  Shuffle,
  X,
  Volume2,
  Trash2,
  ExternalLink,
  Heart,
  Music2,
  Headphones,
  AlignLeft,
  Palette,
  Smartphone,
  Gauge,
  Globe,
  HardDrive,
  Link2,
  Plus,
  Check,
  Loader2,
  Sparkles,
  RotateCcw,
  Radio,
  GaugeCircle,
  Clock,
  SlidersHorizontal,
  ShieldCheck,
  Lock,
  UserPen,
  MicOff,
  Bot,
  FolderDown,
  WifiOff,
  History,
  Moon,
  Wand2,
  BookmarkPlus,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { formatTime, SOUND_STYLES } from '../data';
import { DISCOVERY_GENRES, searchOnlineSongs } from '../services/musicSearch';
import { formatBytes, OfflineTrackMeta } from '../services/offlineStore';
import { AtmosphereTheme, PlayerState, Playlist, SoundStyleId, StudioSettings, SubPage, Track } from '../types';
import { CoverCollage, ToggleSwitch, WaveformDots } from './SharedUI';

interface SettingsPagesProps {
  subPage: SubPage;
  tracks: Track[];
  allKnownTracks: Track[];
  playlists: Playlist[];
  selectedPlaylistId: string | null;
  state: PlayerState;
  settings: StudioSettings;
  currentTrack?: Track;
  isPlaying: boolean;
  activeSpotifyId: string | null;
  onActivateSpotify: (playlistId: string) => void;
  onStopSpotify: () => void;
  searchSeedQuery: string;
  sleepRemainingSec: number | null;
  onClearSearchSeed: () => void;
  onClose: () => void;
  onOpenSub: (sub: SubPage) => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onBackupNow: () => void;
  onRestoreBackup: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onOpenFxTab: () => void;
  onPlayTrack: (trackId: string, source?: string) => void;
  onPlayOnlineTrack: (track: Track, saveToLibrary?: boolean) => void;
  onSaveOnlineTrack: (track: Track) => void;
  onPlayPlaylist: (pl: Playlist, shuffle: boolean) => void;
  onOpenPlaylist: (id: string) => void;
  onOpenPlaylistMenu: (id: string) => void;
  onDeletePlaylist: (id: string) => void;
  onUpgradeSpotifyPlaylist: (playlistId: string) => void;
  upgradingSpotifyId?: string | null;
  onOpenTrackMenu: (trackId: string) => void;
  onToggleLove: (trackId: string) => void;
  onClearAllPrompt: () => void;
  onOpenSpotifyImport: () => void;
  onOpenEditProfile: () => void;
  onOpenPinSetup: () => void;
  onDisablePin: () => void;
  onLockNow: () => void;
  offlineList: OfflineTrackMeta[];
  downloadingIds: string[];
  searchHistory: string[];
  onClearSearchHistory: () => void;
  onRecordSearchHistory: (q: string) => void;
  onDownloadOffline: (track: Track) => void;
  onRemoveOffline: (trackId: string) => void;
  onExportOfflineFile: (trackId: string) => void;
  onPlayOfflineTrack: (meta: OfflineTrackMeta) => void;
  onPlayAllOffline: (shuffle: boolean) => void;
  onOpenSuaraSheet: () => void;
  onSelectSoundStyle: (id: SoundStyleId) => void;
  onOpenAi: () => void;
  onOpenSongStudio: () => void;
  onSaveSmartPlaylist: (name: string, trackIds: string[]) => void;
  onToast: (msg: string) => void;
}

const DI_STYLES: { id: StudioSettings['diStyle']; label: string; cls: string }[] = [
  { id: 'malam', label: 'Malam', cls: 'bg-black text-white border-white/15' },
  { id: 'siang', label: 'Siang', cls: 'bg-[#f4f4f6] text-[#09090b] border-black/15' },
  { id: 'embun', label: 'Embun', cls: 'bg-[#22d3ee]/25 text-white border-[#22d3ee]/35 backdrop-blur-md' },
  { id: 'kristal', label: 'Kristal', cls: 'bg-white/15 text-white border-white/25 backdrop-blur-xl' },
  {
    id: 'senja',
    label: 'Senja',
    cls: 'bg-gradient-to-r from-[#27121b] to-[#141222] text-white border-[#ff6b35]/45',
  },
];

const ACCENT_OPTIONS: { id: StudioSettings['appAccent']; label: string; swatch: string }[] = [
  { id: 'Hijau Neon', label: 'Hijau Neon', swatch: '#1ed760' },
  { id: 'Biru Laut', label: 'Biru Laut', swatch: '#3b82f6' },
  { id: 'Senja', label: 'Senja', swatch: '#ff6b35' },
  { id: 'Netral', label: 'Netral', swatch: '#a1a1aa' },
];

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

function cycleVal(current: string, options: string[]): string {
  const idx = options.indexOf(current);
  return options[(idx + 1) % options.length];
}

function IconBadge({
  icon: Icon,
  bg,
  color = 'text-white',
}: {
  icon: typeof Headphones;
  bg: string;
  color?: string;
}) {
  return (
    <span
      className={`w-8 h-8 rounded-[11px] ${bg} ${color} flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]`}
    >
      <Icon className="w-[16px] h-[16px]" />
    </span>
  );
}

export function SettingsPages({
  subPage,
  tracks,
  allKnownTracks,
  playlists,
  selectedPlaylistId,
  state,
  settings,
  currentTrack,
  isPlaying,
  activeSpotifyId,
  onActivateSpotify,
  onStopSpotify,
  searchSeedQuery,
  sleepRemainingSec,
  onClearSearchSeed,
  onClose,
  onOpenSub,
  onUpdateSettings,
  onBackupNow,
  onRestoreBackup,
  onExportJson,
  onImportJson,
  onOpenFxTab,
  onPlayTrack,
  onPlayOnlineTrack,
  onSaveOnlineTrack,
  onPlayPlaylist,
  onOpenPlaylist,
  onOpenPlaylistMenu,
  onDeletePlaylist,
  onUpgradeSpotifyPlaylist,
  upgradingSpotifyId,
  onOpenTrackMenu,
  onToggleLove,
  onClearAllPrompt,
  onOpenSpotifyImport,
  onOpenEditProfile,
  onOpenPinSetup,
  onDisablePin,
  onLockNow,
  offlineList,
  downloadingIds,
  searchHistory,
  onClearSearchHistory,
  onRecordSearchHistory,
  onDownloadOffline,
  onRemoveOffline,
  onExportOfflineFile,
  onPlayOfflineTrack,
  onPlayAllOffline,
  onOpenSuaraSheet,
  onSelectSoundStyle,
  onOpenAi,
  onOpenSongStudio,
  onSaveSmartPlaylist,
  onToast,
}: SettingsPagesProps) {
  const [setSearch, setSetSearch] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchSoundExpanded, setSearchSoundExpanded] = useState(true);
  const [plSearch, setPlSearch] = useState('');
  const [showSpotifyEmbed, setShowSpotifyEmbed] = useState(false);
  const [onlineResults, setOnlineResults] = useState<Track[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [benchText, setBenchText] = useState('Terakhir: cocok Seimbang, 60 fps');

  const offlineIds = new Set(offlineList.map((o) => o.id));
  const downloadingSet = new Set(downloadingIds);
  const totalOfflineBytes = offlineList.reduce((acc, o) => acc + (o.sizeBytes || 0), 0);

  useEffect(() => {
    setPlSearch('');
    setShowSpotifyEmbed(false);
  }, [selectedPlaylistId]);

  const runOnlineSearch = useCallback(async (query: string) => {
    const q = query.trim();
    if (!q) {
      setOnlineResults([]);
      setOnlineError(null);
      setLastSearchedQuery('');
      return;
    }
    setOnlineLoading(true);
    setOnlineError(null);
    setLastSearchedQuery(q);
    onRecordSearchHistory(q);
    try {
      const results = await searchOnlineSongs(q, 24);
      setOnlineResults(results);
      if (results.length === 0) {
        setOnlineError(`Tidak ada lagu online untuk "${q}". Coba kata kunci lain.`);
      }
    } catch {
      setOnlineResults([]);
      setOnlineError('Gagal memuat lagu online. Cek koneksi internet lalu coba lagi.');
    } finally {
      setOnlineLoading(false);
    }
  }, [onRecordSearchHistory]);

  // Auto-trigger search when opened with a seed query from HomeTab (genre card or inline search button)
  useEffect(() => {
    if (subPage === 'search' && searchSeedQuery.trim()) {
      const seed = searchSeedQuery.trim();
      setGlobalSearch(seed);
      runOnlineSearch(seed);
      onClearSearchSeed();
    }
  }, [subPage, searchSeedQuery, runOnlineSearch, onClearSearchSeed]);

  // Debounced live search as user types in full-screen Search
  useEffect(() => {
    if (subPage !== 'search') return;
    const q = globalSearch.trim();
    if (!q) {
      setOnlineResults([]);
      setOnlineError(null);
      setLastSearchedQuery('');
      return;
    }
    if (q === lastSearchedQuery) return;
    const t = window.setTimeout(() => {
      runOnlineSearch(q);
    }, 520);
    return () => window.clearTimeout(t);
  }, [subPage, globalSearch, lastSearchedQuery, runOnlineSearch]);

  if (!subPage) return null;

  const Header = ({
    title,
    subtitle,
    right,
  }: {
    title: string;
    subtitle?: string;
    right?: React.ReactNode;
  }) => (
    <div className="relative z-10 flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/75 backdrop-blur-2xl shrink-0">
      <button
        type="button"
        onClick={onClose}
        aria-label="Kembali"
        className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <div className="flex-1 min-w-0">
        <h2 className="text-[19px] font-extrabold tracking-tight text-[var(--text-primary)] truncate leading-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[11px] font-medium text-[var(--text-secondary)] truncate">{subtitle}</p>
        )}
      </div>
      {right}
    </div>
  );

  const BackdropAura = ({ tint }: { tint?: string }) => (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[260px] overflow-hidden z-0">
      <div
        className="w-full h-full opacity-30 dark:opacity-45 blur-[80px]"
        style={{
          background:
            tint ||
            'radial-gradient(circle at 20% 0%, var(--accent-green), transparent 62%), radial-gradient(circle at 85% 20%, #3b82f6, transparent 58%)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg-main)]/55 to-[var(--bg-main)]" />
    </div>
  );

  const perfChecks = [
    settings.pBlur,
    settings.pLens,
    settings.pLyricBlur,
    settings.pMovingCover,
    settings.pSmoothAnim,
    settings.pHighFps,
    settings.pImgQuality !== 'Hemat',
    settings.pPreload,
    settings.pVideoRes !== '720p',
  ];
  const perfCount = perfChecks.filter(Boolean).length;

  // D. PENGATURAN (Redesigned Aesthetic Auvalys Liquid Glass)
  if (subPage === 'settings') {
    const q = setSearch.trim().toLowerCase();
    const show = (key: string) => !q || key.toLowerCase().includes(q);
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura />
        <Header title="Pengaturan" subtitle="Auvalys Studio · Personalisasi" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          {/* Pinned Search in Settings */}
          <div className="auv-card flex items-center gap-2.5 rounded-full px-3.5 py-2.5">
            <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            <input
              type="text"
              value={setSearch}
              onChange={(e) => setSetSearch(e.target.value)}
              placeholder="Cari menu pengaturan..."
              className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {setSearch && (
              <button
                type="button"
                onClick={() => setSetSearch('')}
                aria-label="Hapus pencarian"
                className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Aesthetic Profile Hero Card */}
          {show('akun profil nama statistik') && (
            <div className="relative overflow-hidden rounded-[24px] p-4 border border-white/15 bg-gradient-to-br from-[#14201b] via-[#101319] to-[#1a1524] text-white shadow-[0_18px_40px_rgba(0,0,0,0.38)]">
              <div className="pointer-events-none absolute -top-12 -right-10 w-36 h-36 rounded-full bg-[#1ed760]/25 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-10 -left-8 w-28 h-28 rounded-full bg-[#3b82f6]/25 blur-2xl" />
              <div className="relative flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={onOpenEditProfile}
                  className="tap-press w-14 h-14 rounded-2xl bg-gradient-to-br from-[#1ed760] to-[#0f766e] text-[#04180b] font-black text-xl flex items-center justify-center shrink-0 shadow-[0_10px_24px_rgba(30,215,96,0.3)] border border-white/25 cursor-pointer"
                  aria-label="Edit profil"
                >
                  {(settings.profileName || 'A').trim().charAt(0).toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={onOpenEditProfile}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[17px] font-extrabold tracking-tight truncate">
                      {settings.profileName || 'Auvalys User'}
                    </span>
                    <Sparkles className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
                  </div>
                  <div className="text-xs text-white/65 truncate">
                    {settings.profileHandle || '@auvalys'} · Edit profil
                  </div>
                </button>
                <button
                  type="button"
                  onClick={onBackupNow}
                  className="tap-press px-3 py-1.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-[11px] font-bold text-white cursor-pointer shrink-0 backdrop-blur-md"
                >
                  Simpan
                </button>
              </div>
              <div className="relative grid grid-cols-3 gap-2 mt-4">
                <div className="rounded-2xl bg-white/[0.07] border border-white/10 px-3 py-2 text-center backdrop-blur-md">
                  <div className="text-[15px] font-extrabold tabular-nums">{tracks.length}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Lagu
                  </div>
                </div>
                <div className="rounded-2xl bg-white/[0.07] border border-white/10 px-3 py-2 text-center backdrop-blur-md">
                  <div className="text-[15px] font-extrabold tabular-nums">{playlists.length}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Playlist
                  </div>
                </div>
                <div className="rounded-2xl bg-white/[0.07] border border-white/10 px-3 py-2 text-center backdrop-blur-md">
                  <div className="text-[15px] font-extrabold tabular-nums">{state.likes.length}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Favorit
                  </div>
                </div>
              </div>
              <div className="relative mt-2.5 text-[10.5px] text-white/50 flex items-center justify-between">
                <span className="truncate">Backup terakhir: {state.lastBackup}</span>
                <button
                  type="button"
                  onClick={onRestoreBackup}
                  className="text-[#1ed760] font-semibold cursor-pointer shrink-0 ml-2 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Pulihkan</span>
                </button>
              </div>
            </div>
          )}

          {/* Audio & Lirik Group */}
          <div className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
              Audio &amp; Pemutaran
            </div>
            <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
              {show('pemutaran kualitas suara kecepatan sleep timer') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('playback')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Headphones} bg="bg-gradient-to-br from-[#1ed760] to-[#059669]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Pemutaran
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {settings.pbQuality} · {settings.pbSpeed}×
                        {sleepRemainingSec !== null ? ` · Tidur ${formatTime(sleepRemainingSec)}` : ''}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('equalizer audio fx bass treble') && (
                <button
                  type="button"
                  onClick={onOpenFxTab}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge
                      icon={SlidersHorizontal}
                      bg="bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8]"
                    />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Audio FX &amp; Visualizer
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Preset {settings.eqPreset} · Bass {settings.bass > 0 ? `+${settings.bass}` : settings.bass} dB
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('lirik gaya ukuran lrc') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('lyrics')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={AlignLeft} bg="bg-gradient-to-br from-[#8b5cf6] to-[#6d28d9]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">Lirik</div>
                      <div className="text-[11px] text-[var(--text-secondary)] capitalize truncate">
                        Gaya {settings.lyrStyle} · {settings.lyrSize} px
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Tampilan & Antarmuka Group */}
          <div className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
              Tampilan &amp; Pengalaman
            </div>
            <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
              {show('tampilan tema gelap terang aksen kaca') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('appearance')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Palette} bg="bg-gradient-to-br from-[#ec4899] to-[#be185d]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Tampilan
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {settings.appAutoTheme
                          ? 'Otomatis'
                          : settings.theme === 'dark'
                          ? 'Gelap'
                          : 'Terang'}{' '}
                        · {settings.appAccent} · {settings.appGlass}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('dynamic island widget kapsul') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('island')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Smartphone} bg="bg-gradient-to-br from-[#06b6d4] to-[#0e7490]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Dynamic Island &amp; Widget
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] capitalize truncate">
                        {settings.diEnabled ? `Aktif · ${settings.diStyle}` : 'Nonaktif'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('performa fps kaca blur') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('performance')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Gauge} bg="bg-gradient-to-br from-[#f97316] to-[#c2410c]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Performa
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {settings.perfMode} · {perfCount}/9 efek aktif
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Data, Keamanan & Spotify Group */}
          <div className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
              Keamanan &amp; Data
            </div>
            <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
              {show('keamanan pin kunci privasi password lock') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('security')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={ShieldCheck} bg="bg-gradient-to-br from-[#10b981] to-[#047857]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Keamanan &amp; Privasi
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {settings.pinHash ? 'Kunci PIN 4 digit aktif' : 'Atur PIN kunci aplikasi'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('ekspor backup json simpan cadangan') && (
                <button
                  type="button"
                  onClick={onExportJson}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Download} bg="bg-gradient-to-br from-[#0ea5e9] to-[#0369a1]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Ekspor Backup JSON
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Unduh semua lagu, playlist &amp; pengaturan
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('impor restore json pulihkan cadangan') && (
                <button
                  type="button"
                  onClick={onImportJson}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Upload} bg="bg-gradient-to-br from-[#6366f1] to-[#4338ca]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Impor Backup JSON
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Pulihkan data dari file .json
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('spotify integrasi link playlist') && (
                <button
                  type="button"
                  onClick={onOpenSpotifyImport}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Link2} bg="bg-gradient-to-br from-[#1ed760] to-[#15803d]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Impor Playlist Spotify
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Tempel tautan playlist / album / lagu
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('umum bahasa info') && (
                <button
                  type="button"
                  onClick={() => onToast('Bahasa: Indonesia · Notifikasi aktif')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Globe} bg="bg-gradient-to-br from-[#64748b] to-[#334155]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Umum
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Indonesia · Notifikasi aktif
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('musik offline unduh download simpan lokal') && (
                <button
                  type="button"
                  onClick={() => onOpenSub('offline')}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={WifiOff} bg="bg-gradient-to-br from-[#1ed760] to-[#047857]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Musik Offline
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                        {offlineList.length} lagu · {formatBytes(totalOfflineBytes)} siap tanpa kuota
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('auralieys ai asisten chat tanya') && (
                <button
                  type="button"
                  onClick={onOpenAi}
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={Bot} bg="bg-gradient-to-br from-[#0ea5e9] to-[#6366f1]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Auralieys AI
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        Tanya fitur, setting suara &amp; rekomendasi lagu
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
              {show('data penyimpanan cache') && (
                <button
                  type="button"
                  onClick={() =>
                    onToast(`${tracks.length} lagu & ${offlineList.length} file offline tersimpan`)
                  }
                  className="tap-press w-full flex items-center justify-between px-3.5 py-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconBadge icon={HardDrive} bg="bg-gradient-to-br from-[#52525b] to-[#27272a]" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Penyimpanan Lokal
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                        {tracks.length} lagu · {playlists.length} playlist tersimpan
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Danger Zone */}
          {show('hapus semua reset data') && (
            <button
              type="button"
              onClick={onClearAllPrompt}
              className="tap-press w-full flex items-center justify-between px-3.5 py-3 rounded-[22px] bg-red-500/10 border border-red-500/25 text-left text-red-400 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <IconBadge icon={Trash2} bg="bg-red-500/20" color="text-red-400" />
                <div>
                  <div className="text-[14px] font-bold">Hapus Semua Lagu &amp; Playlist</div>
                  <div className="text-[11px] text-red-400/75">Kosongkan seluruh pustaka lokal</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      </section>
    );
  }

  // E. PEMUTARAN
  if (subPage === 'playback') {
    const qualities: { id: StudioSettings['pbQuality']; icon: typeof Signal }[] = [
      { id: 'Hemat', icon: SignalLow },
      { id: 'Seimbang', icon: SignalMedium },
      { id: 'Jernih', icon: SignalHigh },
      { id: 'Hi-Fi', icon: Signal },
    ];
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 20% 0%, #1ed760, transparent 60%), radial-gradient(circle at 80% 10%, #0ea5e9, transparent 55%)" />
        <Header title="Pemutaran" subtitle="Kualitas suara, kecepatan & sleep timer" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          <div>
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)] mb-2">
              Kualitas Audio
            </div>
            <div className="grid grid-cols-4 gap-2 mb-2">
              {qualities.map(({ id, icon: Icon }) => {
                const active = settings.pbQuality === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ pbQuality: id });
                      onToast(`Kualitas audio: ${id}`);
                    }}
                    className={`tap-press flex flex-col items-center gap-1.5 py-3 px-1 rounded-2xl border-[1.5px] text-[11.5px] font-semibold cursor-pointer transition-all ${
                      active
                        ? 'border-[#1ed760] bg-[#1ed760]/15 text-[#1ed760] shadow-[0_8px_22px_rgba(30,215,96,0.2)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{id}</span>
                  </button>
                );
              })}
            </div>
            <p className="px-1 text-xs text-[var(--text-secondary)]">
              Mengatur filter kejernihan synth &amp; pemutaran lokal
            </p>
          </div>

          {/* Kecepatan Putar (NEW) */}
          <div className="auv-card rounded-[22px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <IconBadge icon={GaugeCircle} bg="bg-gradient-to-br from-[#3b82f6] to-[#6366f1]" />
                <div>
                  <div className="text-[14px] font-bold text-[var(--text-primary)]">
                    Kecepatan Putar
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Ubah tempo lagu langsung saat diputar
                  </div>
                </div>
              </div>
              <span className="text-xs font-extrabold text-[#1ed760] tabular-nums">
                {settings.pbSpeed}×
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {SPEED_OPTIONS.map((spd) => {
                const active = settings.pbSpeed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ pbSpeed: spd });
                      onToast(`Kecepatan putar: ${spd}×`);
                    }}
                    className={`tap-press py-2 rounded-xl text-xs font-bold tabular-nums cursor-pointer border transition-all ${
                      active
                        ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {spd}×
                  </button>
                );
              })}
            </div>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            {[
              { label: 'Profil suara', key: 'pbCustom' as const, opts: ['Kustom', 'Bawaan', 'Studio'] },
              {
                label: 'Crossfade lagu',
                key: 'pbCrossfade' as const,
                opts: ['Mati', '3 detik', '6 detik', '9 detik', '12 detik'],
              },
              { label: 'Lagu yang menunggu', key: 'pbQueueBehavior' as const, opts: ['Pindahkan', 'Tambahkan'] },
              { label: 'Urutan acak', key: 'pbShuffleMode' as const, opts: ['Acak pintar', 'Acak murni'] },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onUpdateSettings({ [item.key]: cycleVal(settings[item.key], item.opts) })}
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer hover:bg-white/[0.03]"
              >
                <span className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</span>
                <span className="text-xs font-semibold text-[#1ed760]">{settings[item.key]}</span>
              </button>
            ))}
            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">Gapless Playback</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Preload lagu berikutnya agar bebas jeda hening
                </div>
              </div>
              <ToggleSwitch
                checked={settings.pbGapless}
                onChange={() => {
                  const next = !settings.pbGapless;
                  onUpdateSettings({ pbGapless: next });
                  onToast(next ? 'Gapless Playback aktif' : 'Gapless Playback dimatikan');
                }}
                label="Gapless Playback"
              />
            </div>
          </div>

          <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
            Suara Keluar
          </div>
          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <div className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
              <span>Output · {settings.pbBitDepth} · 44,1 kHz · Speaker perangkat</span>
            </div>
            <button
              type="button"
              onClick={onOpenFxTab}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Equalizer &amp; Audio FX</span>
              <span className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>{settings.eqPreset}</span>
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pbLoudness: cycleVal(settings.pbLoudness, ['Asli tiap lagu', 'Setara -14 LUFS']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Kenyaringan lagu</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.pbLoudness}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pbBitDepth: cycleVal(settings.pbBitDepth, ['16-bit', '24-bit', '32-bit']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Presisi</span>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">{settings.pbBitDepth}</span>
            </button>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Utamakan DAC USB</span>
              <ToggleSwitch
                checked={settings.pbUsbDac}
                onChange={() => onUpdateSettings({ pbUsbDac: !settings.pbUsbDac })}
                label="Utamakan DAC USB"
              />
            </div>
          </div>

          <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
            Jam Tidur &amp; Berhenti
          </div>
          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                const next = cycleVal(settings.pbSleepTimer, ['Mati', '15 menit', '30 menit', '60 menit']);
                onUpdateSettings({ pbSleepTimer: next });
                onToast(next === 'Mati' ? 'Jam tidur dimatikan' : `Jam tidur aktif: ${next}`);
              }}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[var(--text-primary)]">
                <Clock className="w-4 h-4 text-[#f59e0b]" />
                <span>Jam tidur</span>
              </span>
              <span className="text-xs font-bold text-[#1ed760] tabular-nums">
                {sleepRemainingSec !== null
                  ? `Sisa ${formatTime(sleepRemainingSec)}`
                  : settings.pbSleepTimer}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pbEndQueue: cycleVal(settings.pbEndQueue, ['Lanjut lagu sejenis', 'Berhenti']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Saat antrean habis</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.pbEndQueue}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pbAudioFocus: cycleVal(settings.pbAudioFocus, ['Jeda', 'Kecilkan suara']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Saat aplikasi lain bersuara</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.pbAudioFocus}</span>
            </button>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Saat layar penuh</span>
              <ToggleSwitch
                checked={settings.pbFullscreenStop}
                onChange={() => onUpdateSettings({ pbFullscreenStop: !settings.pbFullscreenStop })}
                label="Saat layar penuh"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                audioEngine.playTestChime();
                onToast('Nada uji diputar — cek volume');
              }}
              className="tap-press inline-flex items-center justify-center gap-1.5 py-3.5 rounded-full auv-card text-xs font-bold text-[#1ed760] cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              <span>Tes Suara</span>
            </button>
            <button
              type="button"
              onClick={() => onToast('Auvalys Studio dibebaskan dari hemat baterai')}
              className="tap-press py-3.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer shadow-[0_8px_22px_rgba(30,215,96,0.28)]"
            >
              Bebaskan baterai
            </button>
          </div>
        </div>
      </section>
    );
  }

  // F. LIRIK (Settings)
  if (subPage === 'lyrics') {
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 25% 0%, #8b5cf6, transparent 60%), radial-gradient(circle at 80% 10%, #ec4899, transparent 58%)" />
        <Header title="Lirik" subtitle="Gaya tampilan & sinkronisasi .LRC" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          <div
            className="relative overflow-hidden rounded-[24px] p-5 bg-gradient-to-br from-[#1f1b38] via-[#121524] to-[#0b0d13] border border-white/15 text-white space-y-2.5 shadow-[0_20px_44px_rgba(0,0,0,0.45)]"
            style={{ textAlign: settings.lyrAlign }}
          >
            <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[#8b5cf6]/35 blur-3xl" />
            {['Lampu turun pelan-pelan', 'Suara kamu tiba di baris ini', 'Aku jawab dari seberang'].map(
              (txt, i) => {
                const active = i === 1;
                const isChat = settings.lyrStyle === 'chat';
                const duetAlign = settings.lyrDuet ? (i % 2 === 0 ? 'left' : 'right') : settings.lyrAlign;
                return (
                  <div key={txt} style={{ textAlign: duetAlign }}>
                    <span
                      style={{ fontSize: `${Math.min(22, settings.lyrSize)}px` }}
                      className={`font-bold leading-snug inline-block ${
                        isChat
                          ? `px-3.5 py-1.5 rounded-2xl ${
                              active ? 'bg-[#1ed760] text-[#051b0c]' : 'bg-white/12 text-white'
                            }`
                          : active
                          ? 'text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.4)]'
                          : 'text-white/75'
                      } ${!active && settings.lyrDim ? 'opacity-40' : 'opacity-100'}`}
                    >
                      {txt}
                    </span>
                  </div>
                );
              }
            )}
          </div>

          <div>
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)] mb-2">
              Gaya Lirik
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(['baris', 'chat'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onUpdateSettings({ lyrStyle: style })}
                  className={`tap-press py-3 rounded-2xl border-[1.5px] text-sm font-semibold cursor-pointer ${
                    settings.lyrStyle === style
                      ? 'border-[#1ed760] bg-[#1ed760]/12 text-[#1ed760]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  {style === 'baris' ? 'Baris Klasik' : 'Gelembung Chat'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)] mb-2">
              Susunan Baris
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'left', label: 'Rata kiri' },
                  { id: 'center', label: 'Di tengah' },
                  { id: 'right', label: 'Rata kanan' },
                ] as const
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onUpdateSettings({ lyrAlign: al.id })}
                  className={`tap-press py-2.5 rounded-2xl border-[1.5px] text-xs font-semibold cursor-pointer ${
                    settings.lyrAlign === al.id
                      ? 'border-[#1ed760] bg-[#1ed760]/12 text-[#1ed760]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  {al.label}
                </button>
              ))}
            </div>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Duet di dua sisi</span>
              <ToggleSwitch
                checked={settings.lyrDuet}
                onChange={() => onUpdateSettings({ lyrDuet: !settings.lyrDuet })}
                label="Duet di dua sisi"
              />
            </div>
            <div className="px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-[var(--text-primary)]">Ukuran huruf</span>
                <span className="text-xs font-bold text-[#1ed760] tabular-nums">{settings.lyrSize} px</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-[var(--text-secondary)]">A</span>
                <input
                  type="range"
                  min={15}
                  max={26}
                  value={settings.lyrSize}
                  onChange={(e) => onUpdateSettings({ lyrSize: Number(e.target.value) })}
                  className="auv-range flex-1"
                />
                <span className="text-lg font-bold text-[var(--text-primary)]">A</span>
              </div>
            </div>
            {(
              [
                ['Ikuti baris yang dinyanyikan', 'lyrFollow'],
                ['Baris lain dibuat samar', 'lyrDim'],
                ['Titik saat jeda', 'lyrPauseDots'],
                ['Ketuk baris untuk putar dari situ', 'lyrTapSeek'],
                ['Layar penuh tanpa bilah status', 'lyrFullscreen'],
                ['Lirik saat ponsel terkunci', 'lyrLockscreen'],
              ] as const
            ).map(([label, key]) => (
              <div key={key} className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-semibold text-[var(--text-primary)] pr-3">{label}</span>
                <ToggleSwitch
                  checked={settings[key]}
                  onChange={() => onUpdateSettings({ [key]: !settings[key] })}
                  label={label}
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  lyrCoverWord: cycleVal(settings.lyrCoverWord, ['Baris sekarang', 'Judul lagu', 'Mati']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Kata di sampul</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.lyrCoverWord}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  lyrOtherLang: cycleVal(settings.lyrOtherLang, ['Asli lagu', 'Terjemahan ID', 'Romaji']),
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Bahasa lain</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.lyrOtherLang}</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // G. TAMPILAN
  if (subPage === 'appearance') {
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 20% 0%, #ec4899, transparent 60%), radial-gradient(circle at 80% 10%, #8b5cf6, transparent 58%)" />
        <Header title="Tampilan" subtitle="Tema, aksen warna & gaya kaca" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          {/* Miniature Theme Preview Cards */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light', appAutoTheme: false })}
              className={`tap-press rounded-[22px] p-3 border-2 bg-[#f4f4f6] text-[#09090b] text-left cursor-pointer transition-all ${
                settings.theme === 'light'
                  ? 'border-[#1ed760] shadow-[0_10px_28px_rgba(30,215,96,0.22)]'
                  : 'border-black/15'
              }`}
            >
              <div className="rounded-xl bg-white border border-black/10 p-2 space-y-1.5 mb-2.5">
                <div className="h-2.5 w-14 rounded-full bg-zinc-900/80" />
                <div className="flex gap-1.5">
                  <div className="h-7 flex-1 rounded-lg bg-zinc-100 border border-black/5" />
                  <div className="h-7 w-7 rounded-lg bg-[#1ed760]" />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Terang</span>
                {settings.theme === 'light' && <Check className="w-3.5 h-3.5 text-[#15803d]" />}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark', appAutoTheme: false })}
              className={`tap-press rounded-[22px] p-3 border-2 bg-[#0a0a0d] text-[#fafafa] text-left cursor-pointer transition-all ${
                settings.theme === 'dark'
                  ? 'border-[#1ed760] shadow-[0_10px_28px_rgba(30,215,96,0.22)]'
                  : 'border-white/15'
              }`}
            >
              <div className="rounded-xl bg-[#16161c] border border-white/10 p-2 space-y-1.5 mb-2.5">
                <div className="h-2.5 w-14 rounded-full bg-white/80" />
                <div className="flex gap-1.5">
                  <div className="h-7 flex-1 rounded-lg bg-white/10 border border-white/5" />
                  <div className="h-7 w-7 rounded-lg bg-[#1ed760]" />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="inline-flex items-center gap-1">
                  <Moon className="w-3 h-3 text-[#1ed760]" /> Gelap
                </span>
                {settings.theme === 'dark' && <Check className="w-3.5 h-3.5 text-[#1ed760]" />}
              </div>
            </button>
          </div>

          {/* Color Accent Swatches */}
          <div className="auv-card rounded-[22px] p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Aksen Warna
            </div>
            <div className="grid grid-cols-4 gap-2">
              {ACCENT_OPTIONS.map((opt) => {
                const active = settings.appAccent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ appAccent: opt.id })}
                    className={`tap-press flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-2xl border cursor-pointer ${
                      active
                        ? 'border-[var(--text-primary)] bg-white/[0.08]'
                        : 'border-[var(--border-subtle)] bg-transparent'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full border-2 border-white/30 flex items-center justify-center shadow-md"
                      style={{ background: opt.swatch }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-[#051b0c]" />}
                    </span>
                    <span className="text-[10px] font-semibold text-[var(--text-primary)] text-center leading-tight">
                      {opt.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Atmosfer Ruang (Ambient Backdrop Theme - Aesthetic Feature #6) */}
          <div className="auv-card rounded-[22px] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Atmosfer Ruang
              </div>
              <span className="text-[11px] font-semibold text-[#1ed760] capitalize">
                {settings.atmosphere || 'obsidian'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'obsidian' as AtmosphereTheme,
                    label: 'Obsidian Pure',
                    sub: 'Hitam pekat fokus musik',
                    bg: 'from-[#18181b] via-[#09090b] to-[#000000]',
                  },
                  {
                    id: 'aurora' as AtmosphereTheme,
                    label: 'Aurora Borealis',
                    sub: 'Pendar zamrud & biru malam',
                    bg: 'from-[#065f46] via-[#0f172a] to-[#312e81]',
                  },
                  {
                    id: 'velvet' as AtmosphereTheme,
                    label: 'Velvet Twilight',
                    sub: 'Ungu senja hangat estetik',
                    bg: 'from-[#701a75] via-[#311042] to-[#0f172a]',
                  },
                  {
                    id: 'emerald' as AtmosphereTheme,
                    label: 'Emerald Forest',
                    sub: 'Nuansa hutan hijau tenang',
                    bg: 'from-[#064e3b] via-[#022c22] to-[#09090b]',
                  },
                ]
              ).map((thm) => {
                const active = (settings.atmosphere || 'obsidian') === thm.id;
                return (
                  <button
                    key={thm.id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ atmosphere: thm.id });
                      onToast(`Atmosfer: ${thm.label}`);
                    }}
                    className={`tap-press rounded-[18px] p-3 text-left text-white bg-gradient-to-br ${thm.bg} border-2 cursor-pointer transition-all ${
                      active
                        ? 'border-[#1ed760] shadow-[0_10px_24px_rgba(30,215,96,0.22)]'
                        : 'border-white/15 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-extrabold">{thm.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-[#1ed760]" />}
                    </div>
                    <div className="text-[10px] text-white/70 mt-0.5 truncate">{thm.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Tema otomatis</span>
              <ToggleSwitch
                checked={settings.appAutoTheme}
                onChange={() => {
                  const next = !settings.appAutoTheme;
                  const hour = new Date().getHours();
                  onUpdateSettings({
                    appAutoTheme: next,
                    theme: next ? (hour >= 6 && hour < 18 ? 'light' : 'dark') : settings.theme,
                  });
                }}
                label="Tema otomatis"
              />
            </div>
            {(
              [
                ['Efek kaca', 'appGlass', ['Bawaan', 'Pekat', 'Bening']],
                ['Huruf', 'appFont', ['SF Pro', 'Sistem', 'Mono']],
                ['Bobot huruf', 'appFontWeight', ['Biasa', 'Sedang', 'Tebal']],
                ['Ukuran tampilan', 'appDisplaySize', ['Normal', 'Kecil', 'Besar']],
                ['Ikon', 'appIcons', ['Halus', 'Tegas']],
                ['Pemutar penuh', 'appPlayerStyle', ['Klasik Gelap', 'Full Cover']],
                ['Bilah navigasi', 'appNavStyle', ['Pill Kaca', 'Minimal']],
              ] as const
            ).map(([label, key, opts]) => (
              <button
                key={key}
                type="button"
                onClick={() => onUpdateSettings({ [key]: cycleVal(settings[key], [...opts]) })}
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer hover:bg-white/[0.03]"
              >
                <span className="text-sm font-semibold text-[var(--text-primary)]">{label}</span>
                <span className="text-xs font-semibold text-[#1ed760]">{settings[key]}</span>
              </button>
            ))}
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Teks tebal</span>
              <ToggleSwitch
                checked={settings.appBoldText}
                onChange={() => onUpdateSettings({ appBoldText: !settings.appBoldText })}
                label="Teks tebal"
              />
            </div>
          </div>

          <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
            Gerak &amp; Musiman
          </div>
          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Gerak gaya iOS</span>
              <ToggleSwitch
                checked={settings.appIosMotion}
                onChange={() => onUpdateSettings({ appIosMotion: !settings.appIosMotion })}
                label="Gerak gaya iOS"
              />
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Animasi streak</span>
              <ToggleSwitch
                checked={settings.appStreakAnim}
                onChange={() => onUpdateSettings({ appStreakAnim: !settings.appStreakAnim })}
                label="Animasi streak"
              />
            </div>
            <div className="flex items-center justify-between px-4 py-3 gap-3">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">Hiasan tahun baru</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Lampu hias di bagian atas layar
                </div>
              </div>
              <ToggleSwitch
                checked={settings.appNewYearDecor}
                onChange={() => onUpdateSettings({ appNewYearDecor: !settings.appNewYearDecor })}
                label="Hiasan tahun baru"
              />
            </div>
            <button
              type="button"
              onClick={() => onOpenSub('performance')}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Performa</span>
              <span className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>{settings.perfMode}</span>
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // H. DYNAMIC ISLAND
  if (subPage === 'island') {
    const activeStyle = DI_STYLES.find((s) => s.id === settings.diStyle) || DI_STYLES[4];
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 50% 0%, #06b6d4, transparent 58%), radial-gradient(circle at 80% 10%, #ff6b35, transparent 52%)" />
        <Header title="Dynamic Island" subtitle="Kapsul aktif & pratinjau langsung" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          <div className="rounded-[26px] border border-white/15 bg-gradient-to-b from-[#1e1e26] to-[#0d0d11] px-4 py-6 flex flex-col items-center gap-3 shadow-[0_20px_48px_rgba(0,0,0,0.45)]">
            <div
              className={`flex items-center gap-2.5 px-3 py-2 rounded-full border shadow-xl min-w-[235px] max-w-[295px] transition-all ${activeStyle.cls}`}
            >
              {currentTrack?.cover ? (
                <img
                  src={currentTrack.cover}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  className={`w-6 h-6 object-cover shrink-0 ${
                    settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-md'
                  }`}
                />
              ) : (
                <span
                  className={`w-6 h-6 bg-[#1ed760]/25 text-[#1ed760] flex items-center justify-center shrink-0 ${
                    settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-md'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5" />
                </span>
              )}
              <span className="text-xs font-bold flex-1 truncate">
                {currentTrack
                  ? settings.diCapsuleText === 'Artis'
                    ? currentTrack.artist
                    : currentTrack.title
                  : 'Auvalys Studio'}
              </span>
              <WaveformDots active={isPlaying} color="#ff6b35" />
            </div>
            <p className="text-[11px] text-zinc-400">
              Pratinjau kapsul aktif sesuai lagu yang sedang diputar
            </p>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text-primary)]">Aktifkan Dynamic Island</span>
              <ToggleSwitch
                checked={settings.diEnabled}
                onChange={() => onUpdateSettings({ diEnabled: !settings.diEnabled })}
                label="Aktifkan Dynamic Island"
              />
            </div>
            <button
              type="button"
              onClick={() => onToast('Izin overlay aktif')}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Status kapsul</span>
              <span className="text-xs font-semibold text-[#1ed760]">
                {settings.diEnabled ? 'Aktif di atas layar' : 'Disembunyikan'}
              </span>
            </button>
          </div>

          <div>
            <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)] mb-2">
              Gaya Kapsul
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {DI_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdateSettings({ diStyle: st.id })}
                  className={`tap-press px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                    settings.diStyle === st.id
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                      : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            {(
              [
                ['Polos', 'diPlain', ['Hitam', 'Putih', 'Otomatis']],
                ['Kaca', 'diGlass', ['Buram', 'Bening']],
                ['Warna', 'diColorMode', ['Sampul', 'Gradasi']],
                ['Cahaya tepi', 'diGlow', ['Lembut', 'Cerah', 'Mati']],
                ['Teks kapsul', 'diCapsuleText', ['Judul', 'Artis']],
                ['Mode kartu', 'diCardMode', ['Kartu', 'Ringkas']],
                ['Bentuk sampul', 'diCoverShape', ['Kotak', 'Lingkaran']],
                ['Ukuran kapsul', 'diSize', ['Sedang', 'Kecil', 'Lebar']],
                ['Aksi sentuh', 'diTouch', ['Buka kartu', 'Jeda / Putar']],
              ] as const
            ).map(([label, key, opts]) => (
              <button
                key={key}
                type="button"
                onClick={() => onUpdateSettings({ [key]: cycleVal(settings[key], [...opts]) })}
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
              >
                <span className="text-sm font-semibold text-[var(--text-primary)]">{label}</span>
                <span className="text-xs font-semibold text-[#1ed760]">{settings[key]}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ diEnabled: true, diStyle: 'senja', diCapsuleText: 'Judul' });
                onToast('Dynamic Island diatur ulang');
              }}
              className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              Atur ulang
            </button>
            <button
              type="button"
              onClick={() => onToast('Widget Auvalys 4×2 siap ditambahkan')}
              className="tap-press py-3 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-bold cursor-pointer"
            >
              Tambah widget
            </button>
          </div>
        </div>
      </section>
    );
  }

  // I. PERFORMA
  if (subPage === 'performance') {
    const cyclePerfMode = () => {
      const modes: StudioSettings['perfMode'][] = ['Maksimal', 'Seimbang', 'Hemat'];
      const next = modes[(modes.indexOf(settings.perfMode) + 1) % modes.length];
      if (next === 'Maksimal') {
        onUpdateSettings({
          perfMode: next,
          pBlur: true,
          pLens: true,
          pLyricBlur: true,
          pMovingCover: true,
          pSmoothAnim: true,
          pHighFps: true,
          pImgQuality: 'Normal',
          pPreload: true,
          pVideoRes: '1080p',
        });
      } else if (next === 'Seimbang') {
        onUpdateSettings({
          perfMode: next,
          pBlur: true,
          pLens: false,
          pLyricBlur: false,
          pMovingCover: false,
          pSmoothAnim: true,
          pHighFps: true,
          pImgQuality: 'Normal',
          pPreload: true,
          pVideoRes: '1080p',
        });
      } else {
        onUpdateSettings({
          perfMode: next,
          pBlur: false,
          pLens: false,
          pLyricBlur: false,
          pMovingCover: false,
          pSmoothAnim: false,
          pHighFps: false,
          pImgQuality: 'Hemat',
          pPreload: false,
          pVideoRes: '720p',
        });
      }
      onToast(`Mode performa: ${next}`);
    };

    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 25% 0%, #f97316, transparent 58%), radial-gradient(circle at 80% 10%, #dc2626, transparent 55%)" />
        <Header title="Performa" subtitle="Efek visual, kaca buram & kelancaran FPS" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
          <div className="rounded-[24px] p-4 bg-gradient-to-br from-[#ea580c] via-[#dc2626] to-[#7f1d1d] text-white shadow-[0_18px_40px_rgba(220,38,38,0.3)] border border-white/15">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider uppercase text-orange-100">
                Mode performa · {settings.perfMode}
              </span>
              <span className="text-xs font-extrabold tabular-nums">{perfCount}/9 efek</span>
            </div>
            <div className="text-[21px] font-extrabold mt-1">
              {perfCount === 9
                ? 'Semua efek aktif'
                : perfCount >= 5
                ? 'Efek seimbang aktif'
                : 'Mode hemat daya'}
            </div>
            <div className="grid grid-cols-9 gap-1.5 h-[56px] items-end my-3">
              {perfChecks.map((on, i) => (
                <div key={i} className="flex flex-col items-center gap-1 justify-end h-full">
                  <div
                    className={`w-full rounded-md transition-all ${
                      on ? 'h-9 bg-white/95' : 'h-3 bg-white/30'
                    }`}
                  />
                  <span className="text-[9px] tabular-nums opacity-85">{i + 1}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-orange-100 tabular-nums">{perfCount} dari 9 efek visual aktif</p>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={cyclePerfMode}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Mode performa</span>
              <span className="text-xs font-bold text-[#1ed760]">{settings.perfMode}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBenchText('Menguji perangkat...');
                window.setTimeout(() => {
                  setBenchText('Terakhir: cocok Maksimal, 60 fps');
                  onToast('Skor uji: 60 fps stabil');
                }, 850);
              }}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">Tes perangkat</div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums">{benchText}</div>
              </div>
              <span className="text-xs font-bold text-[#1ed760]">Uji</span>
            </button>
          </div>

          <div className="px-1 text-[10.5px] font-bold tracking-[0.1em] uppercase text-[var(--text-secondary)]">
            Rincian (9 efek)
          </div>
          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            {(
              [
                ['Kaca buram', 'pBlur'],
                ['Lensa kaca', 'pLens'],
                ['Blur baris lirik', 'pLyricBlur'],
                ['Sampul bergerak', 'pMovingCover'],
                ['Animasi halus', 'pSmoothAnim'],
                ['Refresh rate tinggi', 'pHighFps'],
                ['Muat layar lebih awal', 'pPreload'],
              ] as const
            ).map(([label, key]) => (
              <div key={key} className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-semibold text-[var(--text-primary)]">{label}</span>
                <ToggleSwitch
                  checked={settings[key]}
                  onChange={() => onUpdateSettings({ [key]: !settings[key], perfMode: 'Kustom' })}
                  label={label}
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pImgQuality: cycleVal(settings.pImgQuality, ['Normal', 'Tinggi', 'Hemat']),
                  perfMode: 'Kustom',
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">Kualitas gambar</span>
              <span className="text-xs text-[var(--text-secondary)]">{settings.pImgQuality}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pVideoRes: cycleVal(settings.pVideoRes, ['1080p', '4K', '720p']),
                  perfMode: 'Kustom',
                })
              }
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Resolusi bagikan
              </span>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {settings.pVideoRes}
              </span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // J. KEAMANAN & PRIVASI (PIN 4 Digit Lokal SHA-256 + Profil)
  if (subPage === 'security') {
    const pinActive = Boolean(settings.pinHash);
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 25% 0%, #10b981, transparent 58%), radial-gradient(circle at 80% 10%, #0ea5e9, transparent 56%)" />
        <Header title="Keamanan & Privasi" subtitle="Kunci PIN lokal & identitas profil" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40 space-y-4">
          <div className="relative overflow-hidden rounded-[24px] p-5 border border-white/15 bg-gradient-to-br from-[#0e2a20] via-[#0e1419] to-[#0b1526] text-white shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
            <div className="pointer-events-none absolute -top-10 -right-8 w-36 h-36 rounded-full bg-[#1ed760]/25 blur-3xl" />
            <div className="relative flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[#1ed760]/20 border border-[#1ed760]/35 text-[#1ed760] flex items-center justify-center shrink-0">
                {pinActive ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
              </div>
              <div className="min-w-0">
                <div className="text-[16px] font-extrabold">
                  {pinActive ? 'Aplikasi Dilindungi PIN' : 'Kunci PIN Belum Aktif'}
                </div>
                <div className="text-xs text-white/65 mt-0.5 leading-snug">
                  {pinActive
                    ? 'PIN disimpan terenkripsi lokal (SHA-256) di perangkatmu.'
                    : 'Aktifkan PIN 4 digit agar hanya kamu yang bisa membuka Auvalys.'}
                </div>
              </div>
            </div>
          </div>

          <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onOpenPinSetup}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <IconBadge icon={Lock} bg="bg-gradient-to-br from-[#1ed760] to-[#059669]" />
                <div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {pinActive ? 'Ubah PIN 4 Digit' : 'Aktifkan PIN 4 Digit'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Diminta otomatis saat aplikasi dibuka
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>

            {pinActive && (
              <button
                type="button"
                onClick={onLockNow}
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <IconBadge icon={ShieldCheck} bg="bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8]" />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Kunci Aplikasi Sekarang
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Uji layar kunci PIN secara langsung
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenEditProfile}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <IconBadge icon={UserPen} bg="bg-gradient-to-br from-[#8b5cf6] to-[#6d28d9]" />
                <div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Edit Profil Lokal
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {settings.profileName} · {settings.profileHandle}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          {pinActive && (
            <button
              type="button"
              onClick={onDisablePin}
              className="tap-press w-full py-3 rounded-full bg-red-500/10 border border-red-500/25 text-red-400 text-xs font-bold cursor-pointer"
            >
              Matikan Kunci PIN
            </button>
          )}
        </div>
      </section>
    );
  }

  // OFFLINE MUSIC MANAGER (100% Tanpa Internet dari IndexedDB + Export ke Perangkat)
  if (subPage === 'offline') {
    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 20% 0%, #1ed760, transparent 58%), radial-gradient(circle at 80% 10%, #0ea5e9, transparent 56%)" />
        <Header
          title="Musik Offline"
          subtitle={`${offlineList.length} lagu · ${formatBytes(totalOfflineBytes)}`}
          right={
            <button
              type="button"
              onClick={onOpenSuaraSheet}
              aria-label="Setelan Suara"
              className="tap-press w-10 h-10 rounded-full auv-card text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-[18px] h-[18px]" />
            </button>
          }
        />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40 space-y-4">
          {/* Hero Summary Card */}
          <div className="relative overflow-hidden rounded-[24px] p-4 border border-white/15 bg-gradient-to-br from-[#0e2a1f] via-[#101418] to-[#0d1926] text-white shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#1ed760] mb-1">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Pemutaran Tanpa Kuota</span>
                </div>
                <div className="text-[20px] font-extrabold tracking-tight tabular-nums">
                  {offlineList.length} Lagu Offline
                </div>
                <p className="text-xs text-white/60 mt-0.5 tabular-nums">
                  Total penyimpanan: {formatBytes(totalOfflineBytes)}
                </p>
              </div>
              {offlineList.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayAllOffline(false)}
                  className="tap-press w-12 h-12 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-lg"
                  aria-label="Putar semua lagu offline"
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              )}
            </div>
            {offlineList.length > 0 && (
              <div className="flex items-center gap-2 mt-3.5">
                <button
                  type="button"
                  onClick={() => onPlayAllOffline(false)}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Putar Semua</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPlayAllOffline(true)}
                  className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/12 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Acak</span>
                </button>
              </div>
            )}
          </div>

          {offlineList.length === 0 ? (
            <div className="auv-card rounded-[24px] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#1ed760]/15 text-[#1ed760] flex items-center justify-center mx-auto">
                <Download className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                  Belum Ada Lagu Offline
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-[260px] mx-auto leading-relaxed">
                  Tekan tombol Unduh di Pencarian atau di Pemutar Penuh supaya lagu bisa diputar kapan saja tanpa internet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenSub('search')}
                className="tap-press inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Cari &amp; Unduh Lagu</span>
              </button>
            </div>
          ) : (
            <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
              {offlineList.map((item) => {
                const active = state.currentTrackId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2.5 p-2 rounded-[16px] transition-colors ${
                      active ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayOfflineTrack(item)}
                      className="tap-press relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                    >
                      <img
                        src={item.cover}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                        {active && isPlaying ? (
                          <WaveformDots active={true} color="#1ed760" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayOfflineTrack(item)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div
                        className={`text-[13.5px] font-bold truncate ${
                          active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                        {item.artist} · {formatTime(item.duration)} · {formatBytes(item.sizeBytes)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportOfflineFile(item.id)}
                      aria-label={`Simpan file ${item.title} ke HP`}
                      title="Ekspor file audio ke perangkat"
                      className="tap-press w-9 h-9 rounded-full flex items-center justify-center text-sky-400 hover:bg-sky-500/15 cursor-pointer shrink-0"
                    >
                      <FolderDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveOffline(item.id)}
                      aria-label={`Hapus ${item.title} dari offline`}
                      className="tap-press w-9 h-9 rounded-full flex items-center justify-center text-red-400/80 hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  // FULL SCREEN SEARCH (Online Search + Inline Sound Settings + Quick History + Offline Download)
  if (subPage === 'search') {
    const q = globalSearch.trim().toLowerCase();
    const matchedTracks = tracks.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q)
    );
    const matchedPlaylists = playlists.filter((p) => !q || p.name.toLowerCase().includes(q));
    const savedIds = new Set(tracks.map((t) => t.id));
    const hasCustomSound =
      settings.soundStyle !== 'asli' ||
      (settings.volumeBoost ?? 145) >= 175 ||
      settings.karaokeMode;

    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 20% 0%, #1ed760, transparent 56%), radial-gradient(circle at 80% 10%, #8b5cf6, transparent 56%)" />
        <div className="relative z-10 flex items-center gap-2 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/75 backdrop-blur-2xl shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian"
            className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runOnlineSearch(globalSearch);
            }}
            className="flex-1 flex items-center gap-2 auv-card rounded-full px-3.5 py-2 min-w-0"
          >
            <Search className="w-4 h-4 text-[#1ed760] shrink-0" />
            <input
              type="text"
              autoFocus
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Cari lagu asli (judul, artis, genre)..."
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {onlineLoading && <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin shrink-0" />}
            {globalSearch && !onlineLoading && (
              <button
                type="button"
                onClick={() => {
                  setGlobalSearch('');
                  setOnlineResults([]);
                  setOnlineError(null);
                  setLastSearchedQuery('');
                }}
                aria-label="Hapus kata kunci"
                className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </form>
          {/* Quick Sound Settings Trigger inside Search */}
          <button
            type="button"
            onClick={onOpenSuaraSheet}
            aria-label="Setelan Suara"
            title="Setelan Suara, Power Amp, Karaoke, Equalizer"
            className={`tap-press w-10 h-10 rounded-full auv-card flex items-center justify-center shrink-0 cursor-pointer ${
              hasCustomSound ? 'text-[#1ed760] border-[#1ed760]/45' : 'text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3.5 pb-40 space-y-4">
          {/* Setelan Suara Cepat Langsung di Halaman Pencarian */}
          <div className="auv-card rounded-[22px] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSearchSoundExpanded((v) => !v)}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#1ed760] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[13.5px] font-extrabold text-[var(--text-primary)] leading-tight">
                    Setelan Suara Cepat
                  </div>
                  <div className="text-[10.5px] text-[var(--text-secondary)] truncate tabular-nums">
                    Gaya {SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label || 'Asli'} · Power {settings.volumeBoost ?? 145}%
                    {settings.karaokeMode ? ' · Karaoke' : ''}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      volumeBoost: (settings.volumeBoost ?? 145) >= 175 ? 120 : 185,
                      volume: Math.max(settings.volume, 92),
                    })
                  }
                  className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-extrabold cursor-pointer border ${
                    (settings.volumeBoost ?? 145) >= 175
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                      : 'bg-[var(--bg-main)] text-[#1ed760] border-[var(--border-subtle)]'
                  }`}
                >
                  Suara Besar+
                </button>
                <button
                  type="button"
                  onClick={onOpenSuaraSheet}
                  className="tap-press px-2.5 py-1 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10.5px] font-bold text-[var(--text-primary)] cursor-pointer"
                >
                  Lengkap
                </button>
              </div>
            </div>

            {searchSoundExpanded && (
              <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
                {/* Horizontal Gaya Suara selector */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {SOUND_STYLES.map((st) => {
                    const active = settings.soundStyle === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onSelectSoundStyle(st.id)}
                        className={`tap-press px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer border ${
                          active
                            ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                            : 'bg-[var(--bg-main)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                {/* Power Amp Slider + Karaoke toggle */}
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-[#1ed760] shrink-0" />
                  <input
                    type="range"
                    min={100}
                    max={200}
                    step={5}
                    value={settings.volumeBoost ?? 145}
                    aria-label="Power Amp Booster di Pencarian"
                    onChange={(e) => onUpdateSettings({ volumeBoost: Number(e.target.value) })}
                    className="auv-range flex-1"
                  />
                  <span className="text-[11px] font-bold text-[#1ed760] tabular-nums w-10 text-right shrink-0">
                    {settings.volumeBoost ?? 145}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !settings.karaokeMode;
                      onUpdateSettings({ karaokeMode: next });
                      onToast(next ? 'Mode Karaoke aktif' : 'Mode Karaoke mati');
                    }}
                    aria-label="Mode Karaoke"
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border ${
                      settings.karaokeMode
                        ? 'bg-[#1ed760]/20 border-[#1ed760] text-[#1ed760]'
                        : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <MicOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Search History Chips */}
          {!q && searchHistory.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                  <History className="w-3.5 h-3.5" />
                  <span>Riwayat Pencarian Cepat</span>
                </div>
                <button
                  type="button"
                  onClick={onClearSearchHistory}
                  className="text-[11px] font-semibold text-red-400 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {searchHistory.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setGlobalSearch(term);
                      runOnlineSearch(term);
                    }}
                    className="tap-press px-3 py-1.5 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] hover:border-[#1ed760]/45 cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Mood & Genre Discovery Cards when query is empty */}
          {!q && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[15px] font-extrabold text-[var(--text-primary)]">
                  Jelajah Genre &amp; Mood
                </h3>
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Ketuk untuk cari lagu asli
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {DISCOVERY_GENRES.map((genre) => (
                  <button
                    key={genre.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearch(genre.query);
                      runOnlineSearch(genre.query);
                    }}
                    className={`tap-press relative overflow-hidden rounded-[20px] p-4 h-[84px] text-left bg-gradient-to-br ${genre.grad} border border-white/15 text-white cursor-pointer shadow-lg`}
                  >
                    <span className="text-[15px] font-extrabold tracking-tight block leading-tight">
                      {genre.label}
                    </span>
                    <span className="text-[10.5px] text-white/75 mt-1 block">
                      Cari &amp; putar full audio
                    </span>
                    <Music2 className="w-10 h-10 text-white/20 absolute -bottom-2 -right-2 rotate-12" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Online Search Results */}
          {q && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[11.5px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
                  Hasil Lagu Online {onlineResults.length > 0 ? `(${onlineResults.length})` : ''}
                </h3>
                {onlineError && !onlineLoading && (
                  <button
                    type="button"
                    onClick={() => runOnlineSearch(globalSearch)}
                    className="text-[11px] font-bold text-[#1ed760] cursor-pointer"
                  >
                    Coba lagi
                  </button>
                )}
              </div>

              {onlineLoading && (
                <div className="auv-card rounded-[22px] p-5 flex items-center justify-center gap-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
                  <span>Mencari lagu &ldquo;{globalSearch}&rdquo;...</span>
                </div>
              )}

              {!onlineLoading && onlineError && (
                <div className="auv-card rounded-[22px] p-4 text-xs text-[var(--text-secondary)] text-center">
                  {onlineError}
                </div>
              )}

              {!onlineLoading && onlineResults.length > 0 && (
                <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
                  {onlineResults.map((tr) => {
                    const isActive = state.currentTrackId === tr.id;
                    const isSaved = savedIds.has(tr.id);
                    const isOffline = offlineIds.has(tr.id);
                    const isDownloading = downloadingSet.has(tr.id);
                    return (
                      <div
                        key={tr.id}
                        className={`flex items-center gap-2 p-2 rounded-[16px] transition-colors ${
                          isActive ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onPlayOnlineTrack(tr, false)}
                          className="tap-press relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                        >
                          {tr.cover ? (
                            <img
                              src={tr.cover}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#1ed760]">
                              <Music2 className="w-5 h-5" />
                            </div>
                          )}
                          <div
                            className={`absolute inset-0 flex items-center justify-center ${
                              isActive ? 'bg-black/45' : 'bg-black/25'
                            }`}
                          >
                            {isActive && isPlaying ? (
                              <Pause className="w-4 h-4 text-[#1ed760] fill-current" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPlayOnlineTrack(tr, false)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div
                            className={`text-[13.5px] font-bold truncate ${
                              isActive ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {tr.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                            {tr.artist} · {tr.mood} · <span className="tabular-nums">{formatTime(tr.duration)}</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => onDownloadOffline(tr)}
                          aria-label={isOffline ? 'Tersimpan offline' : `Unduh offline ${tr.title}`}
                          title={isOffline ? 'Siap diputar offline' : 'Unduh untuk offline'}
                          className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border disabled:opacity-60 ${
                            isOffline
                              ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/40'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {isDownloading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                          ) : isOffline ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isSaved}
                          onClick={() => onSaveOnlineTrack(tr)}
                          aria-label={isSaved ? 'Sudah disimpan' : `Simpan ${tr.title}`}
                          className={`tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold shrink-0 cursor-pointer border ${
                            isSaved
                              ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30 cursor-default'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[#1ed760]'
                          }`}
                        >
                          {isSaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          <span>{isSaved ? 'Ada' : 'Simpan'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Local Library Matches */}
          {matchedTracks.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
                  Pustaka Kamu ({matchedTracks.length})
                </div>
                <button
                  type="button"
                  onClick={() => onPlayTrack(matchedTracks[0].id, 'Pencarian')}
                  className="tap-press inline-flex items-center gap-1 text-[11.5px] font-bold text-[#1ed760] cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Putar</span>
                </button>
              </div>
              <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
                {matchedTracks.map((t) => {
                  const isOffline = offlineIds.has(t.id);
                  const isDownloading = downloadingSet.has(t.id);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center gap-2.5 p-2 rounded-[16px] hover:bg-white/[0.04]"
                    >
                      <button
                        type="button"
                        onClick={() => onPlayTrack(t.id, 'Pencarian')}
                        className="tap-press flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                      >
                        <img
                          src={t.cover}
                          alt={t.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {t.title}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] truncate">
                            {t.artist} · {t.mood} · <span className="tabular-nums">{formatTime(t.duration)}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => onDownloadOffline(t)}
                        aria-label={isOffline ? 'Tersimpan offline' : `Unduh offline ${t.title}`}
                        className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border disabled:opacity-60 ${
                          isOffline
                            ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/40'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {isDownloading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                        ) : isOffline ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Matching Playlists */}
          {matchedPlaylists.length > 0 && (
            <div className="space-y-2">
              <div className="px-0.5 text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
                Playlist ({matchedPlaylists.length})
              </div>
              <div className="space-y-2">
                {matchedPlaylists.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenPlaylist(p.id)}
                    className="tap-press w-full flex items-center gap-3 p-2.5 rounded-[20px] auv-card text-left cursor-pointer"
                  >
                    {p.cover ? (
                      <img
                        src={p.cover}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <CoverCollage trackIds={p.trackIds} tracks={tracks} className="w-12 h-12 rounded-xl" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {p.spotifyEmbedUrl
                          ? `Spotify ${p.spotifyType || 'playlist'}`
                          : `${p.isFav ? state.likes.length : p.countDisplay ?? p.trackIds.length} lagu`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // PLAYLIST DETAIL (Smart Playlists + Native Local & Spotify Playlists)
  const isSmartPlaylist = Boolean(selectedPlaylistId?.startsWith('smart:'));
  let smartMeta: { name: string; subtitle: string; tracks: Track[] } | null = null;
  if (isSmartPlaylist) {
    const counts = state.playCounts || {};
    if (selectedPlaylistId === 'smart:top') {
      const played = allKnownTracks
        .filter((t) => (counts[t.id] || 0) > 0)
        .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
      const list = played.length > 0 ? played.slice(0, 20) : allKnownTracks.slice(0, 6);
      smartMeta = {
        name: 'Sering Diputar',
        subtitle:
          played.length > 0
            ? `Playlist Cerdas · ${list.length} lagu terfavorit berdasarkan frekuensi putar`
            : `Playlist Cerdas · ${list.length} lagu pilihan (putar lagu untuk urutkan otomatis)`,
        tracks: list,
      };
    } else if (selectedPlaylistId === 'smart:likes') {
      const list = allKnownTracks.filter((t) => state.likes.includes(t.id));
      smartMeta = {
        name: 'Lagu Favoritku',
        subtitle: `Playlist Cerdas · ${list.length} lagu yang kamu beri tanda suka`,
        tracks: list,
      };
    } else if (selectedPlaylistId === 'smart:ai') {
      const list = allKnownTracks.filter((t) => t.isAiGenerated);
      smartMeta = {
        name: 'Karya Lagu AI',
        subtitle: `Playlist Cerdas · ${list.length} komposisi orisinal buatan AI Studio`,
        tracks: list,
      };
    } else {
      const list = state.history
        .map((id) => allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      smartMeta = {
        name: 'Baru Diputar',
        subtitle: `Playlist Cerdas · ${list.length} lagu yang baru saja kamu dengar`,
        tracks: list,
      };
    }
  }

  const pl: Playlist | undefined = smartMeta
    ? {
        id: selectedPlaylistId!,
        name: smartMeta.name,
        countDisplay: smartMeta.tracks.length,
        pinned: false,
        trackIds: smartMeta.tracks.map((t) => t.id),
      }
    : playlists.find((p) => p.id === selectedPlaylistId) || playlists[0];

  const plTracks = smartMeta
    ? smartMeta.tracks
    : pl
    ? pl.trackIds
        .map((id) => allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t))
    : [];
  const plQ = plSearch.trim().toLowerCase();
  const filteredPlTracks = plTracks.filter(
    (t) =>
      !plQ ||
      t.title.toLowerCase().includes(plQ) ||
      t.artist.toLowerCase().includes(plQ)
  );
  const isUpgradingThis = Boolean(pl && upgradingSpotifyId === pl.id);

  return (
    <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <BackdropAura />
      <Header
        title={pl ? pl.name : 'Playlist'}
        subtitle={
          smartMeta
            ? smartMeta.subtitle
            : pl
            ? pl.spotifyEmbedUrl && plTracks.length > 0
              ? `Spotify · ${plTracks.length} lagu · Equalizer & FX Aktif`
              : pl.spotifyEmbedUrl
              ? `Spotify ${pl.spotifyType || 'playlist'}`
              : `${pl.countDisplay ?? plTracks.length} lagu`
            : undefined
        }
        right={
          pl ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenFxTab}
                aria-label="Atur Suara & Equalizer"
                title="Atur Suara & Equalizer"
                className="tap-press w-10 h-10 rounded-full auv-card text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-[18px] h-[18px]" />
              </button>
              {!isSmartPlaylist && (
                <>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(pl.id)}
                    aria-label="Hapus playlist"
                    className="tap-press w-10 h-10 rounded-full auv-card text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-[18px] h-[18px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPlaylistMenu(pl.id)}
                    aria-label="Opsi playlist"
                    className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <MoreVertical className="w-[18px] h-[18px]" />
                  </button>
                </>
              )}
            </div>
          ) : undefined
        }
      />
      {!pl ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
          <Music2 className="w-8 h-8 text-[var(--text-muted)]" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">Playlist tidak ditemukan</p>
        </div>
      ) : pl.spotifyEmbedUrl && plTracks.length === 0 ? (
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40 space-y-4">
          <div className="flex items-center gap-3">
            {pl.cover ? (
              <img
                src={pl.cover}
                alt={pl.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-white/10 shadow-lg"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center shrink-0">
                <Music2 className="w-7 h-7" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-extrabold text-[var(--text-primary)] truncate">
                {pl.name}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Ekstrak lagu agar bisa diatur EQ, Kecepatan, Nada, Lirik &amp; Full Lagu
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isUpgradingThis}
            onClick={() => onUpgradeSpotifyPlaylist(pl.id)}
            className="tap-press w-full py-3.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-[0_8px_22px_rgba(30,215,96,0.28)]"
          >
            {isUpgradingThis ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isUpgradingThis ? 'Mengambil Daftar Lagu Spotify...' : 'Muat Lagu ke Pemutar Auvalys (Bisa Disetting EQ/FX)'}</span>
          </button>

          <div className="auv-card rounded-[22px] p-2.5 overflow-hidden">
            {activeSpotifyId === pl.id ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-full bg-[#1ed760]/12 border border-[#1ed760]/25">
                  <span className="text-[11px] font-bold text-[#1ed760] inline-flex items-center gap-1.5">
                    <WaveformDots active={true} color="#1ed760" />
                    <span>Spotify Aktif · Audio lain dijeda otomatis</span>
                  </span>
                  <button
                    type="button"
                    onClick={onStopSpotify}
                    className="tap-press px-2.5 py-0.5 rounded-full bg-black/45 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
                  >
                    Stop
                  </button>
                </div>
                <iframe
                  title={pl.name}
                  src={pl.spotifyEmbedUrl}
                  data-spotify-embed="true"
                  data-spotify-id={pl.id}
                  width="100%"
                  height="420"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  className="rounded-[16px] border-0 bg-black/50 block"
                />
              </div>
            ) : (
              <div className="py-8 px-4 text-center space-y-3">
                <p className="text-xs text-[var(--text-secondary)] max-w-[260px] mx-auto leading-relaxed">
                  Atau buka pemutar embed Spotify asli di bawah.
                </p>
                <button
                  type="button"
                  onClick={() => onActivateSpotify(pl.id)}
                  className="tap-press inline-flex items-center gap-2 px-5 py-2.5 rounded-full auv-card text-[var(--text-primary)] text-xs font-bold cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current text-[#1ed760]" />
                  <span>Buka Widget Spotify</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-5 pb-40 space-y-4">
          <div className="flex flex-col items-center text-center">
            {pl.cover ? (
              <img
                src={pl.cover}
                alt={pl.name}
                referrerPolicy="no-referrer"
                className="w-36 h-36 rounded-2xl object-cover shadow-xl mb-3 border border-white/10"
              />
            ) : (
              <CoverCollage
                trackIds={pl.trackIds}
                tracks={tracks}
                className="w-36 h-36 rounded-2xl shadow-xl mb-3"
              />
            )}
            <h3 className="text-xl font-extrabold text-[var(--text-primary)]">{pl.name}</h3>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
              {pl.spotifyEmbedUrl ? 'Spotify Terhubung · ' : ''}
              {plTracks.length} lagu
              {pl.pinned ? ' · Disematkan' : ''}
            </p>
            {plTracks.length > 0 && (
              <div className="flex items-center gap-2 mt-3.5 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={() => onPlayPlaylist(pl, false)}
                  className="tap-press inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer shadow-[0_8px_22px_rgba(30,215,96,0.28)]"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Putar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPlayPlaylist(pl, true)}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Acak</span>
                </button>
                {isSmartPlaylist && (
                  <button
                    type="button"
                    onClick={() => onSaveSmartPlaylist(pl.name, pl.trackIds)}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[#1ed760] text-xs font-bold cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Simpan Jadi Playlist</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {plTracks.length > 4 && (
            <div className="auv-card flex items-center gap-2 rounded-full px-3.5 py-2">
              <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <input
                type="text"
                value={plSearch}
                onChange={(e) => setPlSearch(e.target.value)}
                placeholder="Cari lagu di playlist ini..."
                className="flex-1 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              {plSearch && (
                <button
                  type="button"
                  onClick={() => setPlSearch('')}
                  aria-label="Hapus cari playlist"
                  className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
            {filteredPlTracks.length === 0 ? (
              <div className="text-center py-8 px-4 space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  {plQ
                    ? 'Tidak ada lagu yang cocok.'
                    : selectedPlaylistId === 'smart:ai'
                    ? 'Kamu belum membuat lagu lewat Studio AI.'
                    : 'Belum ada lagu di playlist ini.'}
                </p>
                {selectedPlaylistId === 'smart:ai' && !plQ && (
                  <button
                    type="button"
                    onClick={onOpenSongStudio}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Bikin Lagu AI Sekarang</span>
                  </button>
                )}
              </div>
            ) : (
              filteredPlTracks.map((t) => {
                const active = t.id === state.currentTrackId;
                const liked = state.likes.includes(t.id);
                const playCount = state.playCounts?.[t.id] || 0;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center gap-2.5 p-2 rounded-[16px] transition-colors ${
                      active ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(t.id, pl.name)}
                      className="tap-press relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                    >
                      <img
                        src={t.cover}
                        alt={t.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {active && (
                        <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                          <WaveformDots active={isPlaying} color="#1ed760" />
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(t.id, pl.name)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div
                        className={`text-[13.5px] font-semibold truncate ${
                          active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {t.artist} · <span className="tabular-nums">{formatTime(t.duration)}</span>
                        {playCount > 0 ? ` · ${playCount}× putar` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLove(t.id)}
                      aria-label={liked ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
                      className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
                        liked ? 'text-[#1ed760]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-[#1ed760]' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTrackMenu(t.id)}
                      aria-label={`Opsi ${t.title}`}
                      className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {pl.spotifyEmbedUrl && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSpotifyEmbed((v) => !v)}
                  className="tap-press flex-1 py-2.5 rounded-full auv-card text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
                >
                  {showSpotifyEmbed ? 'Sembunyikan Widget Spotify' : 'Tampilkan Widget Spotify Asli'}
                </button>
                {pl.spotifyUrl && (
                  <a
                    href={pl.spotifyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[#1ed760] text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Spotify</span>
                  </a>
                )}
              </div>
              {showSpotifyEmbed && (
                <div className="auv-card rounded-[22px] p-2.5 overflow-hidden">
                  {activeSpotifyId === pl.id ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-full bg-[#1ed760]/12 border border-[#1ed760]/25">
                        <span className="text-[11px] font-bold text-[#1ed760] inline-flex items-center gap-1.5">
                          <WaveformDots active={true} color="#1ed760" />
                          <span>Spotify Aktif · Audio Auvalys dijeda</span>
                        </span>
                        <button
                          type="button"
                          onClick={onStopSpotify}
                          className="tap-press px-2.5 py-0.5 rounded-full bg-black/45 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
                        >
                          Stop
                        </button>
                      </div>
                      <iframe
                        title={pl.name}
                        src={pl.spotifyEmbedUrl}
                        data-spotify-embed="true"
                        data-spotify-id={pl.id}
                        width="100%"
                        height="360"
                        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                        loading="lazy"
                        className="rounded-[16px] border-0 bg-black/50 block"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onActivateSpotify(pl.id)}
                      className="tap-press w-full py-2.5 rounded-full bg-[#1ed760]/15 text-[#1ed760] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar di Widget Spotify</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
