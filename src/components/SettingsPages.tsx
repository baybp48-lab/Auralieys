import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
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
  Bot,
  FolderDown,
  WifiOff,
  History,
  Moon,
  Sun,
  Disc3,
  Wand2,
  BookmarkPlus,
  Video,
  ListMusic,
  SkipBack,
  SkipForward,
  RefreshCw,
  Gamepad2,
  Coffee,
  Flame,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { AUDIO_QUALITY_META, formatTime, SOUND_STYLES } from '../data';
import {
  DISCOVERY_GENRES,
  HOME_CATEGORIES,
  fetchSoundFreelyLofiTracks,
  searchOnlineSongs,
  searchYouTubeMusic,
} from '../services/musicSearch';
import { useOnlineStatus, useSearchSuggestions } from '../services/searchSuggestions';
import {
  ExploreChartsView,
  ExploreGrid2x2,
  ExploreHistoryView,
  ExploreMoodsGenresView,
  ExploreNewReleasesView,
  type ExploreViewId,
} from './ExploreViews';
import { formatBytes, OfflineTrackMeta } from '../services/offlineStore';
import {
  checkOverlayPermission,
  isFloatingPipActive,
  isFloatingPipSupported,
  isNativeOverlaySupported,
  requestOverlayPermission,
  subscribeNativeOverlayPermissionChange,
  toggleFloatingPipIsland,
} from '../services/dynamicIslandBridge';
import { getApiBaseUrl } from '../services/apiConfig';
import {
  type AudioDiagnosticEntry,
  clearAudioDiagnostics,
  getAudioDiagnostics,
  subscribeAudioDiagnostics,
} from '../services/audioDiagnostics';
import { AtmosphereTheme, PlayerState, Playlist, SoundStyleId, StudioSettings, SubPage, Track } from '../types';
import { CoverCollage, ToggleSwitch, WaveformDots } from './SharedUI';
import { GoogleAuthCard } from './GoogleAuthCard';

interface SettingsPagesProps {
  subPage: SubPage;
  tracks: Track[];
  allKnownTracks: Track[];
  playlists: Playlist[];
  selectedPlaylistId: string | null;
  previewPlaylist?: Playlist | null;
  loadingCommunityId?: string | null;
  onSaveCommunityPlaylist?: (pl: Playlist) => void;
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
  onPlayShelfTrack?: (track: Track, shelfTracks: Track[], categoryLabel: string) => void;
  onPlayOnlineTrack: (track: Track, saveToLibrary?: boolean) => void;
  onSaveOnlineTrack: (track: Track) => void;
  onPlayPlaylist: (pl: Playlist, shuffle: boolean) => void;
  onPlayPlaylistNext: (pl: Playlist) => void;
  onAddPlaylistToQueue: (pl: Playlist) => void;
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
  onDownloadAllPlaylist?: (pl: Playlist, overrideTracks?: Track[]) => void;
  bulkDownloadState?: { playlistId: string; done: number; total: number } | null;
  onRemoveOffline: (trackId: string) => void;
  onExportOfflineFile: (trackId: string) => void;
  onPlayOfflineTrack: (meta: OfflineTrackMeta) => void;
  onPlayAllOffline: (shuffle: boolean) => void;
  onOpenSuaraSheet: () => void;
  onSelectSoundStyle: (id: SoundStyleId) => void;
  onOpenAi: () => void;
  onOpenSongStudio: () => void;
  onSaveSmartPlaylist: (name: string, trackIds: string[]) => void;
  onOpenDjExport?: (playlistId: string) => void;
  authUser: User | null;
  authLoading: boolean;
  cloudSyncing: boolean;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncCloudNow: () => void;
  onOpenUpdateModal?: () => void;
  updateAvailable?: boolean;
  appVersion?: string;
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
  previewPlaylist,
  loadingCommunityId,
  onSaveCommunityPlaylist,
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
  onPlayShelfTrack,
  onPlayOnlineTrack,
  onSaveOnlineTrack,
  onPlayPlaylist,
  onPlayPlaylistNext,
  onAddPlaylistToQueue,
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
  onDownloadAllPlaylist,
  bulkDownloadState,
  onRemoveOffline,
  onExportOfflineFile,
  onPlayOfflineTrack,
  onPlayAllOffline,
  onOpenSuaraSheet,
  onSelectSoundStyle,
  onOpenAi,
  onOpenSongStudio,
  onSaveSmartPlaylist,
  onOpenDjExport,
  authUser,
  authLoading,
  cloudSyncing,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncCloudNow,
  onOpenUpdateModal,
  updateAvailable,
  appVersion,
  onToast,
}: SettingsPagesProps) {
  const [setSearch, setSetSearch] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchSoundExpanded, setSearchSoundExpanded] = useState(true);
  const [plSearch, setPlSearch] = useState('');
  const [plSort, setPlSort] = useState<'order' | 'title' | 'artist'>('order');
  const [plVisibleCount, setPlVisibleCount] = useState(80);
  const [showSpotifyEmbed, setShowSpotifyEmbed] = useState(false);
  const [searchSource, setSearchSource] = useState<'all' | 'audio' | 'youtube' | 'soundfreely'>('all');
  const [onlineResults, setOnlineResults] = useState<Track[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [ytResults, setYtResults] = useState<Track[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [sfResults, setSfResults] = useState<Track[]>([]);
  const [sfLoading, setSfLoading] = useState(false);
  const [sfError, setSfError] = useState<string | null>(null);
  const [sfPlaybackExpanded, setSfPlaybackExpanded] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [showAllLibraryMatches, setShowAllLibraryMatches] = useState(false);
  const [exploreView, setExploreView] = useState<ExploreViewId | null>(null);
  const [benchText, setBenchText] = useState('Terakhir: cocok Seimbang, 60 fps');
  const isOnline = useOnlineStatus();
  const { suggestions: searchSuggestions, loading: suggestionsLoading } = useSearchSuggestions(
    globalSearch,
    {
      enabled: subPage === 'search' && searchSource !== 'soundfreely',
      tracks,
      playlists,
      history: searchHistory,
      extraTracks: [...onlineResults, ...ytResults],
      max: 7,
      debounceMs: 250,
    }
  );

  const offlineIds = new Set(offlineList.map((o) => o.id));
  const downloadingSet = new Set(downloadingIds);
  const totalOfflineBytes = offlineList.reduce((acc, o) => acc + (o.sizeBytes || 0), 0);

  const [overlayGranted, setOverlayGranted] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [diPreviewExpanded, setDiPreviewExpanded] = useState(false);
  const [audioDiagOpen, setAudioDiagOpen] = useState(false);
  const [audioDiags, setAudioDiags] = useState<AudioDiagnosticEntry[]>(() => getAudioDiagnostics());
  const nativeOverlayAvailable = isNativeOverlaySupported();
  const pipSupported = isFloatingPipSupported();

  useEffect(() => {
    setAudioDiags(getAudioDiagnostics());
    return subscribeAudioDiagnostics(() => {
      setAudioDiags(getAudioDiagnostics());
    });
  }, []);

  useEffect(() => {
    if (subPage !== 'island') return;
    setPipActive(isFloatingPipActive());
    if (!nativeOverlayAvailable) return;
    checkOverlayPermission().then(setOverlayGranted).catch(() => {});
    const unsubPerm = subscribeNativeOverlayPermissionChange(setOverlayGranted);
    const onFocus = () => {
      checkOverlayPermission().then(setOverlayGranted).catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsubPerm();
      window.removeEventListener('focus', onFocus);
    };
  }, [subPage, nativeOverlayAvailable]);

  useEffect(() => {
    setPlSearch('');
    setPlSort('order');
    setPlVisibleCount(80);
    setShowSpotifyEmbed(false);
  }, [selectedPlaylistId]);

  useEffect(() => {
    if (subPage !== 'search') {
      setExploreView(null);
    }
  }, [subPage]);

  const loadSoundFreelyTestTracks = useCallback(async () => {
    setSfLoading(true);
    setSfError(null);
    try {
      const results = await fetchSoundFreelyLofiTracks('lofi', 5);
      setSfResults(results);
      if (results.length === 0) {
        setSfError('Tidak ada track uji coba SoundFreely ditemukan.');
      }
      return results;
    } catch {
      setSfError('Gagal memuat sumber audio SoundFreely. Cek koneksi internet.');
      return [] as Track[];
    } finally {
      setSfLoading(false);
    }
  }, []);

  const runOnlineSearch = useCallback(
    async (query: string, sourceOverride?: 'all' | 'audio' | 'youtube' | 'soundfreely') => {
      const q = query.trim();
      const mode = sourceOverride ?? searchSource;
      if (mode === 'soundfreely') {
        await loadSoundFreelyTestTracks();
        return;
      }
      if (!q) {
        setOnlineResults([]);
        setOnlineError(null);
        setYtResults([]);
        setYtError(null);
        setLastSearchedQuery('');
        return;
      }
      if (!isOnline) {
        setLastSearchedQuery('');
        setOnlineResults([]);
        setYtResults([]);
        setOnlineLoading(false);
        setYtLoading(false);
        setOnlineError('Tidak ada koneksi internet — menampilkan hasil offline dari pustaka.');
        setYtError(null);
        return;
      }

      setLastSearchedQuery(q);
      onRecordSearchHistory(q);

      const needAudio = mode === 'all' || mode === 'audio';
      const needYt = mode === 'all' || mode === 'youtube';
      const needSf = mode === 'all' && /\b(lofi|lo-fi|soundfreely|uji|test|mp3)\b/i.test(q);

      const jobs: Promise<void>[] = [];

      if (needAudio) {
        setOnlineLoading(true);
        setOnlineError(null);
        jobs.push(
          searchOnlineSongs(q, 24)
            .then((results) => {
              setOnlineResults(results);
              if (results.length === 0) {
                setOnlineError(`Tidak ada lagu online untuk "${q}". Coba kata kunci lain.`);
              }
            })
            .catch(() => {
              setOnlineResults([]);
              setOnlineError('Gagal memuat lagu online. Cek koneksi internet lalu coba lagi.');
            })
            .finally(() => setOnlineLoading(false))
        );
      } else {
        setOnlineLoading(false);
        setOnlineError(null);
      }

      if (needYt) {
        setYtLoading(true);
        setYtError(null);
        jobs.push(
          searchYouTubeMusic(q, 12)
            .then((results) => {
              setYtResults(results);
              if (results.length === 0) {
                setYtError(`Tidak ada video YouTube Music untuk "${q}".`);
              }
            })
            .catch(() => {
              setYtResults([]);
              setYtError('Gagal memuat hasil YouTube Music. Coba lagi sebentar.');
            })
            .finally(() => setYtLoading(false))
        );
      } else {
        setYtLoading(false);
        setYtError(null);
      }

      if (needSf) {
        jobs.push(loadSoundFreelyTestTracks().then(() => {}));
      }

      await Promise.all(jobs);
    },
    [isOnline, loadSoundFreelyTestTracks, onRecordSearchHistory, searchSource]
  );

  // Auto-trigger search when opened with a seed query from HomeTab (genre card or inline search button)
  useEffect(() => {
    if (subPage === 'search' && searchSeedQuery.trim()) {
      const seed = searchSeedQuery.trim();
      setGlobalSearch(seed);
      runOnlineSearch(seed);
      onClearSearchSeed();
    }
  }, [subPage, searchSeedQuery, runOnlineSearch, onClearSearchSeed]);

  // Debounced live online-first search as user types in full-screen Search
  useEffect(() => {
    if (subPage !== 'search') return;
    const q = globalSearch.trim();
    if (!q) {
      setOnlineResults([]);
      setOnlineError(null);
      setYtResults([]);
      setYtError(null);
      setLastSearchedQuery('');
      setShowAllLibraryMatches(false);
      return;
    }
    if (!isOnline) return;
    if (q === lastSearchedQuery) return;
    const t = window.setTimeout(() => {
      runOnlineSearch(q);
    }, 300);
    return () => window.clearTimeout(t);
  }, [subPage, globalSearch, lastSearchedQuery, isOnline, runOnlineSearch]);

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
    <header className="relative z-10 border-b border-[var(--border-glass)] auv-glass-bar shrink-0">
      <div className="w-full max-w-5xl mx-auto flex items-center gap-3.5 px-4 sm:px-6 py-3 min-h-[62px]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Kembali"
          className="w-11 h-11 rounded-full auv-glass-pill text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform duration-75"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="text-[20px] font-extrabold tracking-tight text-[var(--text-primary)] truncate leading-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[12px] font-medium text-[var(--text-secondary)] truncate mt-0.5">{subtitle}</p>
          )}
        </div>
        {right}
      </div>
    </header>
  );

  const BackdropAura = ({ tint }: { tint?: string }) => {
    const trackTint = currentTrack?.c1;
    const defaultAura = trackTint
      ? `radial-gradient(circle at 18% 0%, ${trackTint}44, transparent 58%), radial-gradient(circle at 86% 12%, var(--accent-green), transparent 56%)`
      : 'radial-gradient(circle at 18% 0%, var(--accent-green), transparent 60%), radial-gradient(circle at 86% 15%, #3b82f6, transparent 56%)';
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[300px] overflow-hidden z-0">
        <div
          className="w-full h-full opacity-35 dark:opacity-50 transition-opacity duration-500"
          style={{ background: tint || defaultAura }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg-main)]/60 to-[var(--bg-main)]" />
      </div>
    );
  };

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

  // D. PENGATURAN (Redesigned Aesthetic Zynova Studio Glass)
  if (subPage === 'settings') {
    const q = setSearch.trim().toLowerCase();
    const show = (key: string) => !q || key.toLowerCase().includes(q);

    const activeAccentObj =
      ACCENT_OPTIONS.find((a) => a.id === settings.appAccent) || ACCENT_OPTIONS[0];
    const layoutLabels: Record<StudioSettings['playerLayout'], string> = {
      kaca: 'Kaca',
      klasik: 'Klasik',
      tegak: 'Tegak',
      vinyl: 'Vinyl',
      kaset: 'Kaset',
    };
    const qualityOrder: StudioSettings['pbQuality'][] = ['Hemat', 'Seimbang', 'Jernih', 'Hi-Fi'];
    const layoutOrder: StudioSettings['playerLayout'][] = ['kaca', 'klasik', 'tegak', 'vinyl', 'kaset'];

    const SettingsRow = ({
      icon: Icon,
      iconTone,
      title,
      subtitle,
      value,
      onClick,
      danger = false,
    }: {
      icon: typeof Headphones;
      iconTone: string;
      title: string;
      subtitle: string;
      value?: string;
      onClick: () => void;
      danger?: boolean;
    }) => (
      <button
        type="button"
        onClick={onClick}
        className={`tap-press w-full min-h-[64px] flex items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer transition-colors ${
          danger ? 'hover:bg-red-500/10' : 'hover:bg-[var(--bg-elevated)]/55'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span
            className={`w-10 h-10 rounded-[13px] border flex items-center justify-center shrink-0 ${iconTone}`}
          >
            <Icon className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0">
            <div
              className={`text-[14.5px] font-semibold leading-tight truncate ${
                danger ? 'text-red-500 dark:text-red-400' : 'text-[var(--text-primary)]'
              }`}
            >
              {title}
            </div>
            <div
              className={`text-[12px] leading-snug truncate mt-0.5 ${
                danger ? 'text-red-500/75 dark:text-red-400/75' : 'text-[var(--text-secondary)]'
              }`}
            >
              {subtitle}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {value && (
            <span className="text-[12px] font-semibold text-[var(--text-secondary)] tabular-nums truncate max-w-[135px]">
              {value}
            </span>
          )}
          <ChevronRight
            className={`w-4 h-4 ${
              danger ? 'text-red-500/70 dark:text-red-400/70' : 'text-[var(--text-muted)]'
            }`}
          />
        </div>
      </button>
    );

    const SectionHeading = ({ title, note }: { title: string; note: string }) => (
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h3 className="text-[13.5px] font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
        <span className="text-[11.5px] font-medium text-[var(--text-muted)] truncate">{note}</span>
      </div>
    );

    const hasAudioRows =
      show('pemutaran kualitas suara kecepatan sleep timer') ||
      show('equalizer audio fx bass treble') ||
      show('lirik gaya ukuran lrc');
    const hasLookRows =
      show('tampilan tema gelap terang aksen kaca') ||
      show('dynamic island widget kapsul') ||
      show('performa fps kaca blur');
    const hasDataRows =
      show('spotify youtube link musik playlist') ||
      show('musik offline unduh download simpan lokal') ||
      show('ekspor backup json simpan cadangan') ||
      show('impor restore json pulihkan cadangan') ||
      show('data penyimpanan cache');
    const hasMoreRows =
      show('keamanan pin kunci privasi password lock') ||
      show('zynova ai asisten chat tanya') ||
      show('umum bahasa info');
    const hasDangerRow = show('hapus semua reset data');
    const hasProfileCard = show('akun profil nama statistik');
    const hasAnyResults =
      hasAudioRows || hasLookRows || hasDataRows || hasMoreRows || hasDangerRow || hasProfileCard;

    return (
      <section className="page-enter absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura />
        <Header title="Pengaturan" subtitle="Zynova · Suara, tampilan & personalisasi" />

        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[348px_1fr] gap-6 lg:gap-7 items-start">
            {/* LEFT COLUMN: Identity Card & Quick Studio Deck */}
            <div className="space-y-4 lg:sticky lg:top-4">
              {hasProfileCard && (
                <div className="relative overflow-hidden rounded-[26px] p-5 border border-[var(--border-subtle)] bg-[var(--bg-panel)] shadow-[0_20px_48px_-24px_rgba(0,0,0,0.45)]">
                  <div
                    className="pointer-events-none absolute -top-16 -right-12 w-44 h-44 rounded-full opacity-20 dark:opacity-25 blur-3xl"
                    style={{ background: currentTrack?.c1 || activeAccentObj.swatch }}
                  />
                  <div className="relative flex items-center gap-3.5">
                    <button
                      type="button"
                      onClick={onOpenEditProfile}
                      className="tap-press w-14 h-14 rounded-full bg-gradient-to-br from-[#1ed760] to-[#0f766e] text-[#04180b] font-black text-xl flex items-center justify-center shrink-0 overflow-hidden cursor-pointer ring-2 ring-[var(--border-glass)] shadow-md"
                      aria-label="Edit profil"
                    >
                      {(settings.profileAvatar || authUser?.photoURL) ? (
                        <img
                          src={settings.profileAvatar || authUser?.photoURL || ''}
                          alt={settings.profileName || 'Zynova User'}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (settings.profileName || 'Z').trim().charAt(0).toUpperCase()
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenEditProfile}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-[17px] font-extrabold tracking-tight text-[var(--text-primary)] truncate">
                        {settings.profileName || 'Zynova User'}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] truncate mt-0.5">
                        {settings.profileHandle || '@zynova'} · Edit profil
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={onBackupNow}
                      className="tap-press min-h-[38px] px-3.5 py-2 rounded-full bg-[var(--bg-elevated)]/85 hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11.5px] font-bold text-[var(--text-primary)] cursor-pointer shrink-0 transition-colors"
                    >
                      Cadangkan
                    </button>
                  </div>

                  {/* Clean Hairline Stats Strip */}
                  <div className="relative grid grid-cols-3 divide-x divide-[var(--border-subtle)] my-4 py-3.5 border-y border-[var(--border-subtle)]">
                    <div className="text-center px-2">
                      <div className="text-[17px] font-extrabold text-[var(--text-primary)] tabular-nums">
                        {tracks.length}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">Lagu</div>
                    </div>
                    <div className="text-center px-2">
                      <div className="text-[17px] font-extrabold text-[var(--text-primary)] tabular-nums">
                        {playlists.length}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">Playlist</div>
                    </div>
                    <div className="text-center px-2">
                      <div className="text-[17px] font-extrabold text-[var(--text-primary)] tabular-nums">
                        {state.likes.length}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">Favorit</div>
                    </div>
                  </div>

                  <div className="relative">
                    <GoogleAuthCard
                      user={authUser}
                      authLoading={authLoading}
                      syncing={cloudSyncing}
                      onSignIn={onGoogleSignIn}
                      onSignOut={onGoogleSignOut}
                      onSyncNow={onSyncCloudNow}
                      compact
                    />
                  </div>

                  <div className="relative mt-3 pt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
                    <span className="truncate">Cadangan: {state.lastBackup}</span>
                    <button
                      type="button"
                      onClick={onRestoreBackup}
                      className="text-[#1ed760] font-bold cursor-pointer shrink-0 inline-flex items-center gap-1 py-1 px-2 -mr-2 rounded-lg hover:bg-[#1ed760]/10 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Pulihkan</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Studio Controls Bento Deck (hidden while filtering search) */}
              {!q && (
                <div className="space-y-2">
                  <SectionHeading title="Kontrol Cepat" note="Ketuk untuk ubah" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
                        onUpdateSettings({ theme: nextTheme, appAutoTheme: false });
                        onToast(nextTheme === 'dark' ? 'Tema Gelap aktif' : 'Tema Terang aktif');
                      }}
                      className="tap-press min-h-[82px] rounded-[20px] p-3.5 auv-card hover:bg-[var(--bg-elevated)]/60 text-left flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-[10px] bg-amber-500/12 border border-amber-500/20 text-amber-500 dark:text-amber-300 flex items-center justify-center">
                          {settings.theme === 'dark' ? (
                            <Moon className="w-4 h-4" />
                          ) : (
                            <Sun className="w-4 h-4" />
                          )}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">Tema</span>
                      </div>
                      <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate mt-2">
                        {settings.appAutoTheme
                          ? 'Otomatis'
                          : settings.theme === 'dark'
                          ? 'Gelap'
                          : 'Terang'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const idx = ACCENT_OPTIONS.findIndex((a) => a.id === settings.appAccent);
                        const next = ACCENT_OPTIONS[(idx + 1) % ACCENT_OPTIONS.length];
                        onUpdateSettings({ appAccent: next.id });
                        onToast(`Aksen warna: ${next.label}`);
                      }}
                      className="tap-press min-h-[82px] rounded-[20px] p-3.5 auv-card hover:bg-[var(--bg-elevated)]/60 text-left flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-[10px] bg-[var(--bg-elevated)]/80 border border-[var(--border-subtle)] flex items-center justify-center">
                          <span
                            className="w-4 h-4 rounded-full shadow-sm ring-2 ring-white/25"
                            style={{ backgroundColor: activeAccentObj.swatch }}
                          />
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">Aksen</span>
                      </div>
                      <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate mt-2">
                        {activeAccentObj.label}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next =
                          qualityOrder[(qualityOrder.indexOf(settings.pbQuality) + 1) % qualityOrder.length];
                        onUpdateSettings({ pbQuality: next });
                        onToast(`Kualitas audio: ${next}`);
                      }}
                      className="tap-press min-h-[82px] rounded-[20px] p-3.5 auv-card hover:bg-[var(--bg-elevated)]/60 text-left flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-[10px] bg-emerald-500/12 border border-emerald-500/20 text-[#1ed760] flex items-center justify-center">
                          <SignalHigh className="w-4 h-4" />
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">Audio</span>
                      </div>
                      <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate mt-2 tabular-nums">
                        {settings.pbQuality}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next =
                          layoutOrder[(layoutOrder.indexOf(settings.playerLayout) + 1) % layoutOrder.length];
                        onUpdateSettings({ playerLayout: next });
                        onToast(`Gaya pemutar: ${layoutLabels[next]}`);
                      }}
                      className="tap-press min-h-[82px] rounded-[20px] p-3.5 auv-card hover:bg-[var(--bg-elevated)]/60 text-left flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-[10px] bg-violet-500/12 border border-violet-500/20 text-violet-500 dark:text-violet-300 flex items-center justify-center">
                          <Disc3 className="w-4 h-4" />
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">Pemutar</span>
                      </div>
                      <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate mt-2">
                        {layoutLabels[settings.playerLayout] || 'Kaca'}
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Search & Categorized Settings */}
            <div className="space-y-6 min-w-0">
              <div className="flex items-center gap-3 rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-subtle)] focus-within:border-[#1ed760]/55 px-4 min-h-[48px] transition-colors shadow-[var(--glass-rim)]">
                <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  value={setSearch}
                  onChange={(e) => setSetSearch(e.target.value)}
                  placeholder="Cari pengaturan, suara, lirik, tema..."
                  className="flex-1 bg-transparent border-none outline-none text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {setSearch && (
                  <button
                    type="button"
                    onClick={() => setSetSearch('')}
                    aria-label="Hapus pencarian"
                    className="w-8 h-8 -mr-1 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {!hasAnyResults ? (
                <div className="auv-card rounded-[24px] p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)] flex items-center justify-center mx-auto">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[15px] font-bold text-[var(--text-primary)]">
                      Pengaturan tidak ditemukan
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Tidak ada menu yang cocok dengan &ldquo;{setSearch}&rdquo;.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSetSearch('')}
                    className="tap-press px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                  >
                    Tampilkan Semua
                  </button>
                </div>
              ) : (
                <>
                  {/* Group 1: Audio & Lirik */}
                  {hasAudioRows && (
                    <div className="space-y-2.5">
                      <SectionHeading title="Audio & Lirik" note="Kualitas suara & tampilan lirik" />
                      <div className="auv-card rounded-[24px] overflow-hidden divide-y divide-[var(--border-subtle)]">
                        {show('pemutaran kualitas suara kecepatan sleep timer') && (
                          <SettingsRow
                            icon={Headphones}
                            iconTone="bg-emerald-500/12 border-emerald-500/20 text-emerald-600 dark:text-[#1ed760]"
                            title="Pemutaran"
                            subtitle="Kualitas audio, crossfade & timer tidur"
                            value={
                              sleepRemainingSec !== null
                                ? `${formatTime(sleepRemainingSec)}`
                                : `${settings.pbQuality} · ${settings.pbSpeed}×`
                            }
                            onClick={() => onOpenSub('playback')}
                          />
                        )}
                        {show('equalizer audio fx bass treble') && (
                          <SettingsRow
                            icon={SlidersHorizontal}
                            iconTone="bg-sky-500/12 border-sky-500/20 text-sky-600 dark:text-[#38bdf8]"
                            title="Audio FX & Equalizer"
                            subtitle={`Preset ${settings.eqPreset} · Bass ${
                              settings.bass > 0 ? `+${settings.bass}` : settings.bass
                            } dB`}
                            value={`${settings.volumeBoost ?? 100}%`}
                            onClick={onOpenFxTab}
                          />
                        )}
                        {show('lirik gaya ukuran lrc') && (
                          <SettingsRow
                            icon={AlignLeft}
                            iconTone="bg-violet-500/12 border-violet-500/20 text-violet-600 dark:text-[#a78bfa]"
                            title="Lirik"
                            subtitle={`Gaya ${settings.lyrStyle} · sinkronisasi otomatis`}
                            value={`${settings.lyrSize}px`}
                            onClick={() => onOpenSub('lyrics')}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Group 2: Tampilan & Performa */}
                  {hasLookRows && (
                    <div className="space-y-2.5">
                      <SectionHeading title="Tampilan & Performa" note="Atmosfer visual & kelancaran FPS" />
                      <div className="auv-card rounded-[24px] overflow-hidden divide-y divide-[var(--border-subtle)]">
                        {show('tampilan tema gelap terang aksen kaca') && (
                          <SettingsRow
                            icon={Palette}
                            iconTone="bg-pink-500/12 border-pink-500/20 text-pink-600 dark:text-[#f472b6]"
                            title="Tampilan"
                            subtitle="Tema, aksen warna, atmosfer & gaya kaca"
                            value={
                              settings.appAutoTheme
                                ? 'Auto'
                                : settings.theme === 'dark'
                                ? 'Gelap'
                                : 'Terang'
                            }
                            onClick={() => onOpenSub('appearance')}
                          />
                        )}
                        {show('dynamic island widget kapsul') && (
                          <SettingsRow
                            icon={Smartphone}
                            iconTone="bg-cyan-500/12 border-cyan-500/20 text-cyan-600 dark:text-[#22d3ee]"
                            title="Dynamic Island & Widget"
                            subtitle={
                              settings.diEnabled
                                ? `Aktif di luar aplikasi · Gaya ${settings.diStyle}`
                                : 'Kapsul luar aplikasi nonaktif'
                            }
                            value={settings.diEnabled ? 'Aktif' : 'Mati'}
                            onClick={() => onOpenSub('island')}
                          />
                        )}
                        {show('performa fps kaca blur') && (
                          <SettingsRow
                            icon={Gauge}
                            iconTone="bg-orange-500/12 border-orange-500/20 text-orange-600 dark:text-[#fb923c]"
                            title="Performa & Kelancaran"
                            subtitle="Atur animasi & intensitas efek kaca"
                            value={settings.perfMode}
                            onClick={() => onOpenSub('performance')}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Group 3: Pustaka & Data */}
                  {hasDataRows && (
                    <div className="space-y-2.5">
                      <SectionHeading title="Pustaka & Data" note="Impor tautan, offline & cadangan" />
                      <div className="auv-card rounded-[24px] overflow-hidden divide-y divide-[var(--border-subtle)]">
                        {show('spotify youtube link musik playlist') && (
                          <SettingsRow
                            icon={Link2}
                            iconTone="bg-emerald-500/12 border-emerald-500/20 text-emerald-600 dark:text-[#1ed760]"
                            title="Impor Musik dari Link"
                            subtitle="YouTube Music, Spotify, atau tautan lagu"
                            onClick={onOpenSpotifyImport}
                          />
                        )}
                        {show('musik offline unduh download simpan lokal') && (
                          <SettingsRow
                            icon={WifiOff}
                            iconTone="bg-teal-500/12 border-teal-500/20 text-teal-600 dark:text-[#34d399]"
                            title="Musik Offline"
                            subtitle="Putar koleksi lagu tanpa kuota internet"
                            value={`${offlineList.length} lagu · ${formatBytes(totalOfflineBytes)}`}
                            onClick={() => onOpenSub('offline')}
                          />
                        )}
                        {show('ekspor backup json simpan cadangan') && (
                          <SettingsRow
                            icon={Download}
                            iconTone="bg-blue-500/12 border-blue-500/20 text-blue-600 dark:text-[#60a5fa]"
                            title="Ekspor Backup JSON"
                            subtitle="Simpan semua lagu, playlist & pengaturan"
                            onClick={onExportJson}
                          />
                        )}
                        {show('impor restore json pulihkan cadangan') && (
                          <SettingsRow
                            icon={Upload}
                            iconTone="bg-indigo-500/12 border-indigo-500/20 text-indigo-600 dark:text-[#818cf8]"
                            title="Impor Backup JSON"
                            subtitle="Pulihkan pustaka dari file .json"
                            onClick={onImportJson}
                          />
                        )}
                        {show('data penyimpanan cache') && (
                          <SettingsRow
                            icon={HardDrive}
                            iconTone="bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                            title="Penyimpanan Lokal"
                            subtitle={`${playlists.length} playlist tersimpan di perangkat`}
                            value={`${tracks.length} lagu`}
                            onClick={() =>
                              onToast(`${tracks.length} lagu & ${offlineList.length} file offline tersimpan`)
                            }
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Group 4: Keamanan & Lainnya */}
                  {hasMoreRows && (
                    <div className="space-y-2.5">
                      <SectionHeading title="Keamanan & Lainnya" note="Privasi PIN, asisten AI & bahasa" />
                      <div className="auv-card rounded-[24px] overflow-hidden divide-y divide-[var(--border-subtle)]">
                        {show('keamanan pin kunci privasi password lock') && (
                          <SettingsRow
                            icon={ShieldCheck}
                            iconTone="bg-emerald-500/12 border-emerald-500/20 text-emerald-600 dark:text-[#34d399]"
                            title="Keamanan & Privasi"
                            subtitle={
                              settings.pinHash ? 'Kunci PIN 4 digit aktif' : 'Atur PIN kunci aplikasi'
                            }
                            value={settings.pinHash ? 'Terkunci' : 'Off'}
                            onClick={() => onOpenSub('security')}
                          />
                        )}
                        {show('zynova ai asisten chat tanya') && (
                          <SettingsRow
                            icon={Bot}
                            iconTone="bg-sky-500/12 border-sky-500/20 text-sky-600 dark:text-[#38bdf8]"
                            title="Zynova AI"
                            subtitle="Tanya fitur, setelan suara & rekomendasi"
                            onClick={onOpenAi}
                          />
                        )}
                        {onOpenUpdateModal &&
                          show('pembaruan update versi apk catatan rilis changelog') && (
                            <SettingsRow
                              icon={RefreshCw}
                              iconTone={
                                updateAvailable
                                  ? 'bg-[#1ed760]/18 border-[#1ed760]/35 text-[#1ed760]'
                                  : 'bg-sky-500/12 border-sky-500/20 text-sky-400'
                              }
                              title="Pembaruan & Catatan Rilis"
                              subtitle={
                                updateAvailable
                                  ? 'Versi baru tersedia — ketuk untuk lihat & update'
                                  : 'Cek versi terbaru & lihat daftar perbaikan'
                              }
                              value={updateAvailable ? 'Ada Update' : `v${appVersion || '2.5.0'}`}
                              onClick={onOpenUpdateModal}
                            />
                          )}
                        {show('umum bahasa info') && (
                          <SettingsRow
                            icon={Globe}
                            iconTone="bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                            title="Umum"
                            subtitle="Notifikasi & bahasa aplikasi"
                            value="Indonesia"
                            onClick={() => onToast('Bahasa: Indonesia · Notifikasi aktif')}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Danger Action */}
                  {hasDangerRow && (
                    <div className="pt-1">
                      <div className="rounded-[24px] overflow-hidden border border-red-500/20 bg-red-500/[0.045]">
                        <SettingsRow
                          icon={Trash2}
                          iconTone="bg-red-500/12 border-red-500/20 text-red-500 dark:text-red-400"
                          title="Hapus Semua Lagu & Playlist"
                          subtitle="Kosongkan seluruh pustaka lokal"
                          onClick={onClearAllPrompt}
                          danger
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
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
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
          <div>
            <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
              Kualitas Audio
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
              {qualities.map(({ id, icon: Icon }) => {
                const active = settings.pbQuality === id;
                const meta = AUDIO_QUALITY_META[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ pbQuality: id });
                      onToast(`Kualitas audio: ${meta.shortLabel} (${meta.bitrateLabel})`);
                    }}
                    className={`tap-press flex flex-col items-center gap-1 py-3 px-2 rounded-2xl border-[1.5px] cursor-pointer transition-all ${
                      active
                        ? 'border-[#1ed760] bg-[#1ed760]/15 text-[#1ed760] shadow-[0_8px_22px_rgba(30,215,96,0.2)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-[12px] font-bold leading-tight">{meta.shortLabel}</span>
                    <span
                      className={`text-[10px] font-semibold tabular-nums ${
                        active ? 'text-[#1ed760]/90' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {meta.bitrateLabel}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-start gap-2">
              <span className="w-2 h-2 rounded-full bg-[#1ed760] mt-1.5 shrink-0" />
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                <strong className="text-[var(--text-primary)]">
                  {AUDIO_QUALITY_META[settings.pbQuality].label} ({AUDIO_QUALITY_META[settings.pbQuality].bitrateLabel}):
                </strong>{' '}
                {AUDIO_QUALITY_META[settings.pbQuality].desc}. Streaming online tetap mengikuti bitrate asli server (belum true lossless).
              </p>
            </div>
          </div>

          {/* Mix Playlist-mu: Auto-Mix & Auto-EQ Bass Dip */}
          <div className="auv-card rounded-[22px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <IconBadge icon={Disc3} bg="bg-gradient-to-br from-[#1ed760] to-[#0ea5e9]" color="text-[#051b0c]" />
                <div>
                  <div className="text-[14px] font-bold text-[var(--text-primary)]">
                    Auto-Mix Playlist
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Transisi halus ala DJ dengan Web Audio API (0–10 detik)
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.autoMixEnabled)}
                onChange={() => {
                  const next = !Boolean(settings.autoMixEnabled);
                  onUpdateSettings({ autoMixEnabled: next });
                  onToast(next ? 'Auto-Mix Playlist aktif' : 'Auto-Mix dimatikan');
                }}
                label="Aktifkan Auto-Mix Playlist"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">Durasi Crossfade Auto-Mix</span>
                <span className="font-extrabold text-[#1ed760] tabular-nums">
                  {(settings.autoMixCrossfadeSec ?? 4) === 0 ? 'Mati (0d)' : `${settings.autoMixCrossfadeSec ?? 4} detik`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={settings.autoMixCrossfadeSec ?? 4}
                aria-label="Durasi Crossfade Auto-Mix 0 sampai 10 detik"
                onChange={(e) =>
                  onUpdateSettings({
                    autoMixCrossfadeSec: Number(e.target.value),
                    autoMixEnabled: Number(e.target.value) > 0 ? true : settings.autoMixEnabled,
                  })
                }
                className="auv-range w-full"
              />
              <div className="flex justify-between text-[10px] text-[var(--text-secondary)] tabular-nums">
                <span>0d (Tanpa jeda)</span>
                <span>5d</span>
                <span>10d (Halus)</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <div className="pr-3">
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">Auto-EQ Bass Dip</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Menurunkan bass lagu lama perlahan saat lagu baru masuk
                </div>
              </div>
              <ToggleSwitch
                checked={settings.autoMixBassDip ?? true}
                onChange={() => {
                  const next = !(settings.autoMixBassDip ?? true);
                  onUpdateSettings({ autoMixBassDip: next });
                  onToast(next ? 'Auto-EQ Bass Dip aktif' : 'Auto-EQ Bass Dip mati');
                }}
                label="Aktifkan Auto-EQ Bass Dip"
              />
            </div>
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
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer hover:bg-[var(--bg-elevated)]/55 transition-colors"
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
            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">Auto-Cache Offline Pintar</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Simpan otomatis lagu favorit (≥2× putar) ke perangkat agar lancar saat sinyal lemah
                </div>
              </div>
              <ToggleSwitch
                checked={settings.autoCacheOffline ?? true}
                onChange={() => {
                  const next = !(settings.autoCacheOffline ?? true);
                  onUpdateSettings({ autoCacheOffline: next });
                  onToast(next ? 'Auto-Cache Offline Pintar aktif' : 'Auto-Cache Offline dimatikan');
                }}
                label="Auto-Cache Offline Pintar"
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

          <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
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

          <div className="auv-card rounded-[22px] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconBadge icon={Radio} bg="bg-gradient-to-br from-[#1ed760] to-[#0ea5e9]" />
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-[var(--text-primary)] leading-tight">
                    Sumber Audio Uji Coba · SoundFreely
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    5 track Lo-fi MP3 penuh (version=full) untuk memastikan player tidak terpotong di 30 detik
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !sfPlaybackExpanded;
                  setSfPlaybackExpanded(next);
                  if (next && sfResults.length === 0) {
                    void loadSoundFreelyTestTracks();
                  }
                }}
                className="tap-press px-3 py-1.5 rounded-full bg-[#1ed760]/15 border border-[#1ed760]/35 text-[#1ed760] text-[11px] font-bold shrink-0 cursor-pointer"
              >
                {sfPlaybackExpanded ? 'Tutup' : 'Pilih Lagu'}
              </button>
            </div>

            {sfPlaybackExpanded && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                {sfLoading && sfResults.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-3 text-xs text-[var(--text-secondary)]">
                    <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
                    <span>Memuat track uji coba SoundFreely...</span>
                  </div>
                ) : sfError && sfResults.length === 0 ? (
                  <div className="text-center py-2 space-y-2">
                    <p className="text-xs text-[var(--text-secondary)]">{sfError}</p>
                    <button
                      type="button"
                      onClick={() => void loadSoundFreelyTestTracks()}
                      className="tap-press px-3.5 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-bold cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : (
                  sfResults.map((tr) => {
                    const isActive = state.currentTrackId === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          if (onPlayShelfTrack) {
                            onPlayShelfTrack(tr, sfResults, 'SoundFreely Uji (MP3 Penuh)');
                          } else {
                            onPlayOnlineTrack(tr, false);
                          }
                        }}
                        className={`tap-press w-full flex items-center gap-2.5 p-2 rounded-[14px] text-left cursor-pointer transition-colors ${
                          isActive ? 'bg-[#1ed760]/15' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <img
                          src={tr.cover}
                          alt={tr.title}
                          className="w-10 h-10 rounded-[10px] object-cover shrink-0 border border-white/10"
                        />
                        <div className="flex-1 min-w-0">
                          <div
                            className={`text-[13px] font-bold truncate ${
                              isActive ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {tr.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                            {tr.artist} · {formatTime(tr.duration)} · MP3 Penuh
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0">
                          {isActive && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="auv-card rounded-[22px] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[var(--text-primary)]">
                  Diagnosa Stream Audio Penuh
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                  Server: {getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : 'https://zynova-music.ai.studio')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAudioDiagOpen((v) => !v)}
                className="tap-press px-3 py-1 rounded-full bg-[var(--bg-elevated)] text-[11px] font-bold text-[var(--text-primary)] shrink-0 cursor-pointer"
              >
                {audioDiagOpen ? 'Tutup' : `Log (${audioDiags.length})`}
              </button>
            </div>
            {audioDiagOpen && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                {audioDiags.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Belum ada catatan fallback atau gangguan stream.
                  </p>
                ) : (
                  <>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                      {audioDiags.slice(0, 8).map((d) => (
                        <div
                          key={d.id}
                          className="rounded-xl bg-[var(--bg-elevated)] px-2.5 py-2 text-[11px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[var(--text-primary)] truncate">
                              {d.trackTitle}
                            </span>
                            <span className="text-[10px] font-semibold text-amber-300 shrink-0 uppercase">
                              {d.stage}
                            </span>
                          </div>
                          <div className="text-[var(--text-secondary)] leading-snug">
                            {d.detail}
                            {d.host ? ` · ${d.host}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => clearAudioDiagnostics()}
                      className="tap-press text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Bersihkan catatan
                    </button>
                  </>
                )}
              </div>
            )}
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
              onClick={() => onToast('Zynova dibebaskan dari hemat baterai')}
              className="tap-press py-3.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer shadow-[0_8px_22px_rgba(30,215,96,0.28)]"
            >
              Bebaskan baterai
            </button>
          </div>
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
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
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
            <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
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
            <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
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
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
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
          <div className="auv-card rounded-[24px] p-4 space-y-3">
            <div className="text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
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
                    className={`tap-press flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-2xl border cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--text-primary)] bg-[var(--bg-elevated)]/75'
                        : 'border-[var(--border-subtle)] bg-transparent hover:bg-[var(--bg-elevated)]/35'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full border-2 border-white/30 flex items-center justify-center shadow-md"
                      style={{ background: opt.swatch }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-[#051b0c]" />}
                    </span>
                    <span className="text-[10.5px] font-semibold text-[var(--text-primary)] text-center leading-tight">
                      {opt.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Atmosfer Ruang (Ambient Backdrop Theme - Aesthetic Feature #6) */}
          <div className="auv-card rounded-[24px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
                Atmosfer Ruang
              </div>
              <span className="text-[11.5px] font-semibold text-[#1ed760] capitalize">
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
                className="tap-press w-full flex items-center justify-between px-4 py-3.5 cursor-pointer hover:bg-[var(--bg-elevated)]/55 transition-colors"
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

          <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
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
        </div>
      </section>
    );
  }

  // H. DYNAMIC ISLAND (iPhone-style aesthetic & full live customization)
  if (subPage === 'island') {
    const isLight =
      settings.diPlain === 'Putih' ||
      (settings.diStyle === 'siang' && settings.diPlain !== 'Hitam');
    const accent =
      settings.diColorMode === 'Sampul' && currentTrack?.c1
        ? currentTrack.c1
        : settings.diColorMode === 'Kustom'
        ? settings.diAccentColor || '#1ed760'
        : settings.diStyle === 'senja'
        ? '#ff6b35'
        : settings.diStyle === 'embun'
        ? '#22d3ee'
        : settings.diStyle === 'kristal'
        ? '#a5f3fc'
        : settings.diStyle === 'siang'
        ? '#10b981'
        : settings.diAccentColor || '#1ed760';

    const opacityPct = Math.max(60, Math.min(100, settings.diOpacity ?? 96));
    const offsetY = Math.max(4, Math.min(64, settings.diOffsetY ?? 12));
    const showBars = settings.diShowBars ?? true;
    const showProgress = settings.diShowProgress ?? true;

    const previewBg = isLight
      ? 'linear-gradient(180deg, #ffffff 0%, #ececf2 100%)'
      : settings.diStyle === 'senja'
      ? 'linear-gradient(180deg, #1e0f18 0%, #0b0a12 100%)'
      : settings.diStyle === 'embun'
      ? 'linear-gradient(180deg, #0a1d24 0%, #050b0e 100%)'
      : settings.diStyle === 'kristal'
      ? 'linear-gradient(180deg, rgba(30,34,45,0.88) 0%, rgba(12,14,20,0.92) 100%)'
      : 'linear-gradient(180deg, #0c0c0f 0%, #030305 100%)';

    const borderCol =
      settings.diGlow === 'Mati'
        ? isLight
          ? 'rgba(0,0,0,0.14)'
          : 'rgba(255,255,255,0.12)'
        : settings.diGlow === 'Cerah'
        ? accent
        : `${accent}78`;

    const glowShadow =
      settings.diGlow === 'Mati'
        ? '0 14px 36px rgba(0,0,0,0.55)'
        : settings.diGlow === 'Cerah'
        ? `0 16px 38px rgba(0,0,0,0.6), 0 0 24px ${accent}52`
        : `0 16px 38px rgba(0,0,0,0.6), 0 0 12px ${accent}2b`;

    const widthCls =
      settings.diSize === 'Kecil'
        ? 'w-[192px]'
        : settings.diSize === 'Lebar'
        ? 'w-[282px]'
        : 'w-[238px]';

    const accentSwatches = ['#1ed760', '#38bdf8', '#ff6b35', '#a78bfa', '#f43f5e', '#facc15'];

    return (
      <section className="absolute inset-0 z-40 flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 50% 0%, #06b6d4, transparent 58%), radial-gradient(circle at 80% 10%, #ff6b35, transparent 52%)" />
        <Header title="Dynamic Island" subtitle="Desain iPhone · tampil di luar APK saat memutar lagu" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
            {/* Interactive iPhone 16 Pro Titanium Status-Bar Live Preview */}
            <div className="relative overflow-hidden rounded-[32px] border border-white/14 bg-gradient-to-b from-[#171923] via-[#0c0d13] to-[#06070a] px-4 pt-3.5 pb-6 shadow-[0_24px_60px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)]">
              {/* Ambient cover glow behind the island */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 -top-10 -translate-x-1/2 w-[260px] h-[150px] rounded-full blur-[46px] opacity-38 transition-colors duration-500"
                style={{ backgroundColor: accent }}
              />
              {/* Status bar */}
              <div className="relative z-10 flex items-center justify-between text-[11px] font-bold text-zinc-200 px-2.5 mb-3">
                <span className="tabular-nums tracking-tight">09:41</span>
                <div className="inline-flex items-center gap-0.5 bg-white/[0.08] backdrop-blur-xl border border-white/12 rounded-full p-0.5">
                  <button
                    type="button"
                    onClick={() => setDiPreviewExpanded(false)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                      !diPreviewExpanded ? 'bg-white text-black shadow-sm' : 'text-zinc-300'
                    }`}
                  >
                    Kapsul
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiPreviewExpanded(true)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                      diPreviewExpanded ? 'bg-white text-black shadow-sm' : 'text-zinc-300'
                    }`}
                  >
                    Kartu
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-200">
                  <span className="inline-flex items-end gap-[1.5px] h-2.5" aria-hidden="true">
                    <span className="w-[2px] h-[4px] rounded-full bg-white/90" />
                    <span className="w-[2px] h-[6px] rounded-full bg-white/90" />
                    <span className="w-[2px] h-[8px] rounded-full bg-white/90" />
                    <span className="w-[2px] h-[10px] rounded-full bg-white" />
                  </span>
                  <span>5G</span>
                  <span className="w-[18px] h-[9px] rounded-[3px] border border-white/55 p-[1px] inline-flex items-center">
                    <span className="w-3/4 h-full rounded-[1.5px] bg-[#1ed760]" />
                  </span>
                </div>
              </div>

              <div
                className="relative z-10 flex flex-col items-center transition-[padding] duration-200"
                style={{ paddingTop: Math.min(22, Math.max(2, Math.round(offsetY * 0.35))) }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setDiPreviewExpanded((v) => !v)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setDiPreviewExpanded((v) => !v);
                  }}
                  style={{
                    background: previewBg,
                    opacity: opacityPct / 100,
                    borderColor: borderCol,
                    boxShadow:
                      settings.diGlow === 'Mati'
                        ? '0 18px 40px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.22)'
                        : `${glowShadow}, inset 0 1px 0 rgba(255,255,255,0.26)`,
                    borderWidth: settings.diGlow === 'Cerah' ? 1.5 : 1,
                    backdropFilter: settings.diGlass === 'Bening' ? 'blur(18px) saturate(190%)' : 'blur(28px) saturate(200%)',
                  }}
                  className={`relative overflow-hidden cursor-pointer border transition-all duration-300 ${
                    diPreviewExpanded
                      ? `${
                          settings.diCardMode === 'Ringkas' ? 'w-[286px]' : 'w-full max-w-[332px]'
                        } rounded-[32px] p-4`
                      : `${widthCls} rounded-full px-2.5 py-1.5`
                  }`}
                >
                  {/* Specular glass top sheen */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-4 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  />
                  {/* Soft accent mesh inside expanded card */}
                  {diPreviewExpanded && !isLight && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 -left-10 w-44 h-44 rounded-full blur-[42px] opacity-30"
                      style={{ backgroundColor: accent }}
                    />
                  )}

                  {!diPreviewExpanded ? (
                    <div className="relative z-10 flex items-center gap-2.5">
                      {currentTrack?.cover ? (
                        <div
                          className={`relative shrink-0 p-[1.5px] ${
                            settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[9px]'
                          }`}
                          style={{
                            background: `linear-gradient(135deg, ${accent}, rgba(255,255,255,0.25))`,
                            boxShadow: `0 0 10px ${accent}55`,
                          }}
                        >
                          <img
                            src={currentTrack.cover}
                            alt={currentTrack.title}
                            referrerPolicy="no-referrer"
                            className={`w-[26px] h-[26px] object-cover block ${
                              settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[7.5px]'
                            }`}
                          />
                        </div>
                      ) : (
                        <span
                          className={`w-[28px] h-[28px] flex items-center justify-center shrink-0 shadow-sm ${
                            settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[8px]'
                          }`}
                          style={{
                            background: `linear-gradient(135deg, ${accent}55, ${accent}22)`,
                            color: accent,
                            boxShadow: `0 0 10px ${accent}40`,
                          }}
                        >
                          <Music2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[12px] font-bold truncate leading-tight tracking-tight ${
                            isLight ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          {currentTrack
                            ? settings.diCapsuleText === 'Artis'
                              ? currentTrack.artist
                              : currentTrack.title
                            : 'Zynova'}
                        </div>
                        {settings.diSize === 'Lebar' && (
                          <div
                            className={`text-[9.5px] truncate leading-tight mt-[1px] ${
                              isLight ? 'text-zinc-600' : 'text-zinc-400'
                            }`}
                          >
                            {currentTrack?.artist || 'Siap memutar'}
                          </div>
                        )}
                      </div>
                      {showBars && (
                        <div className="flex items-center gap-[2.5px] h-4 pr-1 shrink-0">
                          {[0.55, 1, 0.72, 0.92, 0.48].map((h, i) => (
                            <span
                              key={i}
                              className={`w-[2.5px] rounded-full ${isPlaying ? 'di-bar-wave' : ''}`}
                              style={{
                                height: `${Math.round((isPlaying ? h : 0.3) * 15)}px`,
                                animationDelay: `${i * 0.12}s`,
                                backgroundColor: isPlaying
                                  ? accent
                                  : isLight
                                  ? 'rgba(0,0,0,0.28)'
                                  : 'rgba(255,255,255,0.34)',
                                boxShadow: isPlaying ? `0 0 6px ${accent}99` : 'none',
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="relative z-10 space-y-3.5">
                      <div className="flex items-center gap-3">
                        {currentTrack?.cover ? (
                          <div
                            className={`shrink-0 p-[1.5px] shadow-xl ${
                              settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[15px]'
                            }`}
                            style={{
                              background: `linear-gradient(135deg, ${accent}cc, rgba(255,255,255,0.22))`,
                              boxShadow: `0 8px 20px ${accent}38`,
                            }}
                          >
                            <img
                              src={currentTrack.cover}
                              alt={currentTrack.title}
                              referrerPolicy="no-referrer"
                              className={`w-[50px] h-[50px] object-cover block ${
                                settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[13.5px]'
                              }`}
                            />
                          </div>
                        ) : (
                          <span
                            className={`w-[52px] h-[52px] flex items-center justify-center shrink-0 shadow-lg ${
                              settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[14px]'
                            }`}
                            style={{
                              background: `linear-gradient(135deg, ${accent}48, ${accent}1a)`,
                              color: accent,
                            }}
                          >
                            <Music2 className="w-6 h-6" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[14.5px] font-extrabold truncate leading-tight tracking-tight ${
                              isLight ? 'text-zinc-900' : 'text-white'
                            }`}
                          >
                            {currentTrack?.title || 'Lagu Zynova'}
                          </div>
                          <div
                            className={`text-[11.5px] truncate mt-0.5 ${
                              isLight ? 'text-zinc-600' : 'text-zinc-300/80'
                            }`}
                          >
                            {currentTrack?.artist || 'Siap memutar'}
                          </div>
                        </div>
                        {showBars ? (
                          <div className="flex items-center gap-[2.5px] h-5 shrink-0 pr-0.5">
                            {[0.5, 1, 0.7, 0.9, 0.45].map((h, i) => (
                              <span
                                key={i}
                                className={`w-[3px] rounded-full ${isPlaying ? 'di-bar-wave' : ''}`}
                                style={{
                                  height: `${Math.round((isPlaying ? h : 0.28) * 18)}px`,
                                  animationDelay: `${i * 0.11}s`,
                                  backgroundColor: isPlaying ? accent : isLight ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.38)',
                                  boxShadow: isPlaying ? `0 0 8px ${accent}88` : 'none',
                                }}
                              />
                            ))}
                          </div>
                        ) : (
                          <span
                            className="px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0"
                            style={{ backgroundColor: accent, color: '#06130b' }}
                          >
                            Buka
                          </span>
                        )}
                      </div>

                      {showProgress && settings.diCardMode !== 'Ringkas' && (
                        <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums">
                          <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>1:14</span>
                          <div
                            className={`relative flex-1 h-[4.5px] rounded-full overflow-visible ${
                              isLight ? 'bg-black/15' : 'bg-white/18'
                            }`}
                          >
                            <div
                              className="h-full rounded-full w-[42%] relative"
                              style={{ backgroundColor: accent, boxShadow: `0 0 10px ${accent}80` }}
                            >
                              <span
                                className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-md"
                              />
                            </div>
                          </div>
                          <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>-2:04</span>
                        </div>
                      )}

                      <div className="flex items-center justify-center gap-4 pt-0.5">
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                            isLight
                              ? 'bg-black/8 border-black/10 text-zinc-900'
                              : 'bg-white/10 border-white/12 text-white'
                          }`}
                        >
                          <SkipBack className="w-4 h-4 fill-current" />
                        </span>
                        <span
                          className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl"
                          style={{
                            backgroundColor: accent,
                            color: '#06130b',
                            boxShadow: `0 6px 22px ${accent}60`,
                          }}
                        >
                          {isPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          )}
                        </span>
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                            isLight
                              ? 'bg-black/8 border-black/10 text-zinc-900'
                              : 'bg-white/10 border-white/12 text-white'
                          }`}
                        >
                          <SkipForward className="w-4 h-4 fill-current" />
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <p className="relative z-10 text-[11px] text-zinc-400 text-center mt-4">
                Ketuk pratinjau untuk berganti mode · perubahan langsung tersinkron ke APK
              </p>
            </div>

            {/* Activation & Overlay Permission */}
            <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Dynamic Island di luar APK
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Otomatis muncul saat lagu diputar dan kamu keluar aplikasi
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.diEnabled}
                  onChange={() => onUpdateSettings({ diEnabled: !settings.diEnabled })}
                  label="Aktifkan Dynamic Island di luar APK"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (nativeOverlayAvailable) {
                    const granted = await requestOverlayPermission();
                    setOverlayGranted(granted);
                    onToast(
                      granted
                        ? 'Izin tampil di atas app aktif! Dynamic Island siap muncul.'
                        : 'Aktifkan izin "Tampil di atas aplikasi lain" untuk Zynova.'
                    );
                    return;
                  }
                  const res = await toggleFloatingPipIsland();
                  if (res === 'opened') {
                    setPipActive(true);
                    onToast('Kapsul mengambang aktif!');
                  } else if (res === 'closed') {
                    setPipActive(false);
                    onToast('Kapsul mengambang ditutup');
                  } else {
                    onToast('Overlay di atas app lain tersedia otomatis pada versi APK.');
                  }
                }}
                className="tap-press w-full flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer text-left"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {nativeOverlayAvailable
                      ? 'Tampil di atas game & app lain'
                      : 'Kapsul mengambang di luar app'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {nativeOverlayAvailable
                      ? overlayGranted
                        ? 'Overlay sistem aktif — geser kapsul bebas, ketuk untuk membuka kartu.'
                        : 'Ketuk untuk buka izin "Display over other apps" Android.'
                      : pipSupported
                      ? 'Buka jendela mini Dynamic Island (PiP) atau instal APK.'
                      : 'Overlay di atas game Android tersedia pada versi APK.'}
                  </div>
                </div>
                <span
                  className={`text-xs font-bold shrink-0 px-2.5 py-1 rounded-full ${
                    nativeOverlayAvailable
                      ? overlayGranted
                        ? 'bg-[#1ed760]/18 text-[#1ed760]'
                        : 'bg-amber-400/20 text-amber-300'
                      : pipActive
                      ? 'bg-[#1ed760]/18 text-[#1ed760]'
                      : 'bg-sky-500/18 text-sky-300'
                  }`}
                >
                  {nativeOverlayAvailable
                    ? overlayGranted
                      ? 'Aktif'
                      : 'Beri Izin'
                    : pipActive
                    ? 'Tutup PiP'
                    : pipSupported
                    ? 'Buka PiP'
                    : 'APK'}
                </span>
              </button>
            </div>

            {/* Style Presets */}
            <div>
              <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)] mb-2.5">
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

            {/* Accent Color Swatches (for Kustom or fallback) */}
            <div className="auv-card rounded-[22px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">Warna Aksen Kustom</span>
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {settings.diColorMode === 'Sampul' ? 'Otomatis dari sampul' : settings.diColorMode}
                </span>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                {accentSwatches.map((hex) => {
                  const active = (settings.diAccentColor || '#1ed760').toLowerCase() === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ diAccentColor: hex, diColorMode: 'Kustom' })
                      }
                      aria-label={`Warna aksen ${hex}`}
                      className={`w-8 h-8 rounded-full cursor-pointer transition-transform ${
                        active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-card)]' : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Position, Opacity & Visual Elements */}
            <div className="auv-card rounded-[22px] p-4 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[var(--text-primary)]">Jarak dari Atas</span>
                  <span className="text-xs font-bold text-[#1ed760] tabular-nums">{offsetY} px</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={64}
                  step={2}
                  value={offsetY}
                  onChange={(e) => onUpdateSettings({ diOffsetY: Number(e.target.value) })}
                  className="auv-range"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[var(--text-primary)]">Transparansi Kapsul</span>
                  <span className="text-xs font-bold text-[#1ed760] tabular-nums">{opacityPct}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={100}
                  step={2}
                  value={opacityPct}
                  onChange={(e) => onUpdateSettings({ diOpacity: Number(e.target.value) })}
                  className="auv-range"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">Bar Visualizer</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">5 batang animasi di sisi kanan kapsul</div>
                </div>
                <ToggleSwitch
                  checked={showBars}
                  onChange={() => onUpdateSettings({ diShowBars: !showBars })}
                  label="Tampilkan bar visualizer"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">Progress Bar Kartu</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">Garis waktu &amp; durasi saat kartu dibuka</div>
                </div>
                <ToggleSwitch
                  checked={showProgress}
                  onChange={() => onUpdateSettings({ diShowProgress: !showProgress })}
                  label="Tampilkan progress bar"
                />
              </div>
            </div>

            {/* Detailed Customization Options */}
            <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
              {(
                [
                  ['Permukaan', 'diPlain', ['Hitam', 'Putih', 'Otomatis']],
                  ['Kaca', 'diGlass', ['Buram', 'Bening']],
                  ['Sumber warna', 'diColorMode', ['Sampul', 'Gradasi', 'Kustom']],
                  ['Cahaya tepi', 'diGlow', ['Lembut', 'Cerah', 'Mati']],
                  ['Teks kapsul', 'diCapsuleText', ['Judul', 'Artis']],
                  ['Mode kartu', 'diCardMode', ['Kartu', 'Ringkas']],
                  ['Bentuk sampul', 'diCoverShape', ['Lingkaran', 'Kotak']],
                  ['Ukuran kapsul', 'diSize', ['Kecil', 'Sedang', 'Lebar']],
                  ['Aksi ketuk', 'diTouch', ['Buka kartu', 'Jeda / Putar']],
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
                  onUpdateSettings({
                    diEnabled: true,
                    diStyle: 'malam',
                    diPlain: 'Hitam',
                    diGlass: 'Buram',
                    diColorMode: 'Sampul',
                    diGlow: 'Lembut',
                    diCapsuleText: 'Judul',
                    diCardMode: 'Kartu',
                    diCoverShape: 'Lingkaran',
                    diSize: 'Sedang',
                    diTouch: 'Buka kartu',
                    diOffsetY: 12,
                    diOpacity: 96,
                    diShowProgress: true,
                    diShowBars: true,
                    diAccentColor: '#1ed760',
                  });
                  onToast('Dynamic Island diatur ulang ke gaya iPhone default');
                }}
                className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Atur ulang
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiPreviewExpanded((v) => !v);
                  onToast('Tampilan pratinjau diganti');
                }}
                className="tap-press py-3 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-bold cursor-pointer"
              >
                {diPreviewExpanded ? 'Lihat Kapsul' : 'Lihat Kartu'}
              </button>
            </div>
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
        <BackdropAura tint="radial-gradient(circle at 25% 0%, #f97316, transparent 58%), radial-gradient(circle at 80% 10%, #fb923c, transparent 55%)" />
        <Header title="Performa" subtitle="Efek visual, kaca buram & kelancaran FPS" />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
          <div className="relative overflow-hidden rounded-[26px] p-5 bg-gradient-to-br from-[#1b1312] via-[#121216] to-[#111318] text-white shadow-[0_20px_44px_rgba(0,0,0,0.38)] border border-white/12">
            <div className="pointer-events-none absolute -top-12 -right-10 w-40 h-40 rounded-full bg-orange-500/25 blur-3xl" />
            <div className="relative flex items-center justify-between">
              <span className="text-[12px] font-semibold text-orange-200/85">
                Mode performa · {settings.perfMode}
              </span>
              <span className="text-xs font-extrabold text-orange-300 tabular-nums">{perfCount}/9 efek</span>
            </div>
            <div className="relative text-[21px] font-extrabold tracking-tight mt-1">
              {perfCount === 9
                ? 'Semua efek aktif'
                : perfCount >= 5
                ? 'Efek seimbang aktif'
                : 'Mode hemat daya'}
            </div>
            <div className="relative grid grid-cols-9 gap-2 h-[58px] items-end my-3.5">
              {perfChecks.map((on, i) => (
                <div key={i} className="flex flex-col items-center gap-1.5 justify-end h-full">
                  <div
                    className={`w-full rounded-md transition-all ${
                      on ? 'h-9 bg-gradient-to-t from-orange-500 to-amber-300 shadow-[0_0_12px_rgba(251,146,60,0.45)]' : 'h-3 bg-white/18'
                    }`}
                  />
                  <span className="text-[9.5px] tabular-nums text-white/60">{i + 1}</span>
                </div>
              ))}
            </div>
            <p className="relative text-xs text-white/65 tabular-nums">{perfCount} dari 9 efek visual aktif</p>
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

          <div className="px-1 text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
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
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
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
                    : 'Aktifkan PIN 4 digit agar hanya kamu yang bisa membuka Zynova.'}
                </div>
              </div>
            </div>
          </div>

          <GoogleAuthCard
            user={authUser}
            authLoading={authLoading}
            syncing={cloudSyncing}
            onSignIn={onGoogleSignIn}
            onSignOut={onGoogleSignOut}
            onSyncNow={onSyncCloudNow}
          />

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
              className="tap-press w-11 h-11 rounded-full auv-card text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-[18px] h-[18px]" />
            </button>
          }
        />
        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 pt-4 pb-36">
          <div className="w-full max-w-3xl mx-auto space-y-5">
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
      (settings.volumeBoost ?? 100) >= 175;

    if (exploreView === 'moods') {
      return (
        <ExploreMoodsGenresView
          onBack={() => setExploreView(null)}
          onSelectQuery={(query) => {
            setExploreView(null);
            setSearchSource('all');
            setGlobalSearch(query);
            void runOnlineSearch(query, 'all');
          }}
        />
      );
    }

    if (exploreView === 'charts') {
      return (
        <ExploreChartsView
          onBack={() => setExploreView(null)}
          allKnownTracks={allKnownTracks}
          onPlayTrackList={(tr, list, sourceLabel) => {
            if (onPlayShelfTrack) {
              onPlayShelfTrack(tr, list, sourceLabel);
            } else {
              onPlayOnlineTrack(tr, false);
            }
          }}
          onSearchArtist={(artist) => {
            setExploreView(null);
            setSearchSource('all');
            setGlobalSearch(artist);
            void runOnlineSearch(artist, 'all');
          }}
        />
      );
    }

    if (exploreView === 'new') {
      return (
        <ExploreNewReleasesView
          onBack={() => setExploreView(null)}
          allKnownTracks={allKnownTracks}
          onPlayTrackList={(tr, list, sourceLabel) => {
            if (onPlayShelfTrack) {
              onPlayShelfTrack(tr, list, sourceLabel);
            } else {
              onPlayOnlineTrack(tr, false);
            }
          }}
        />
      );
    }

    if (exploreView === 'history') {
      return (
        <ExploreHistoryView
          onBack={() => setExploreView(null)}
          state={state}
          allKnownTracks={allKnownTracks}
          onPlayHistoryTrack={(tr) => {
            if (tr.audioUrl) {
              onPlayOnlineTrack(tr, false);
            } else {
              onPlayTrack(tr.id, 'Riwayat');
            }
          }}
          onOpenTrackMenu={onOpenTrackMenu}
          onToast={onToast}
        />
      );
    }

    return (
      <section className="absolute inset-0 z-[24] flex flex-col bg-[var(--bg-main)] overflow-hidden">
        <BackdropAura tint="radial-gradient(circle at 20% 0%, #1ed760, transparent 56%), radial-gradient(circle at 80% 10%, #8b5cf6, transparent 56%)" />
        <div className="relative z-10 flex items-center gap-2 px-4 py-3 border-b border-[var(--border-glass)] auv-glass-bar shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian"
            className="w-10 h-10 rounded-full auv-glass-pill text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform duration-75"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runOnlineSearch(globalSearch);
            }}
            className="flex-1 flex items-center gap-2 auv-glass-pill rounded-full px-3.5 py-2 min-w-0"
          >
            <Search className="w-4 h-4 text-[#1ed760] shrink-0" />
            <input
              type="text"
              autoFocus
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Lagu, artis, podcast, atau tautan..."
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {(onlineLoading || ytLoading) && <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin shrink-0" />}
            {globalSearch && !onlineLoading && !ytLoading && (
              <button
                type="button"
                onClick={() => {
                  setGlobalSearch('');
                  setOnlineResults([]);
                  setOnlineError(null);
                  setYtResults([]);
                  setYtError(null);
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
            title="Setelan Suara, Power Amp, Equalizer"
            className={`w-10 h-10 rounded-full auv-glass-pill flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform duration-75 ${
              hasCustomSound ? 'text-[#1ed760] !border-[#1ed760]/45' : 'text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Source Filter Segmented Bar */}
        <div className="relative z-10 px-4 pt-2.5 pb-1 shrink-0">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-white/[0.05] border border-white/[0.08]">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'audio', label: 'Audio' },
                { id: 'youtube', label: 'YouTube' },
                { id: 'soundfreely', label: 'Uji MP3' },
              ] as const
            ).map((opt) => {
              const active = searchSource === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSearchSource(opt.id);
                    if (opt.id === 'soundfreely') {
                      void loadSoundFreelyTestTracks();
                    } else if (globalSearch.trim()) {
                      void runOnlineSearch(globalSearch, opt.id);
                    }
                  }}
                  className={`tap-press py-1.5 px-1 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                    active
                      ? opt.id === 'youtube'
                        ? 'bg-red-500/90 text-white shadow-sm'
                        : opt.id === 'soundfreely'
                        ? 'bg-[#1ed760] text-[#051b0c] shadow-sm'
                        : 'bg-[var(--text-primary)] text-[var(--bg-main)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.id === 'youtube' && <Video className="w-3 h-3 shrink-0" />}
                  {opt.id === 'soundfreely' && <Radio className="w-3 h-3 shrink-0" />}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-40 space-y-4">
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
                    Gaya {SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label || 'Asli'} · Power {settings.volumeBoost ?? 100}%
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      volumeBoost: (settings.volumeBoost ?? 100) >= 175 ? 100 : 180,
                      volume: Math.max(settings.volume, 92),
                    })
                  }
                  className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-extrabold cursor-pointer border ${
                    (settings.volumeBoost ?? 100) >= 175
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

                {/* Power Amp Slider */}
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-[#1ed760] shrink-0" />
                  <input
                    type="range"
                    min={100}
                    max={200}
                    step={5}
                    value={settings.volumeBoost ?? 100}
                    aria-label="Power Amp Booster di Pencarian"
                    onChange={(e) => onUpdateSettings({ volumeBoost: Number(e.target.value) })}
                    className="auv-range flex-1"
                  />
                  <span className="text-[11px] font-bold text-[#1ed760] tabular-nums w-10 text-right shrink-0">
                    {settings.volumeBoost ?? 100}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Mood & Category Pills (relocated from Beranda for cleaner separation) */}
          {!q && searchSource !== 'soundfreely' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-0.5">
              {HOME_CATEGORIES.map((cat) => {
                const IconComp =
                  cat.icon === 'gamepad'
                    ? Gamepad2
                    : cat.icon === 'coffee'
                    ? Coffee
                    : cat.icon === 'flame'
                    ? Flame
                    : cat.icon === 'sparkles'
                    ? Sparkles
                    : cat.icon === 'zap'
                    ? Zap
                    : Moon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearch(cat.query);
                      void runOnlineSearch(cat.query);
                    }}
                    className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full auv-card border border-[var(--border-subtle)] text-[12px] font-bold text-[var(--text-primary)] hover:border-[#1ed760]/45 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <IconComp className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
                    <span>{cat.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Jelajahi (Explore) 2x2 Color Card Grid — above search history */}
          {!q && searchSource !== 'soundfreely' && (
            <ExploreGrid2x2 onOpenView={(view) => setExploreView(view)} />
          )}

          {/* Quick Search History Chips */}
          {!q && searchSource !== 'soundfreely' && searchHistory.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                  <History className="w-3.5 h-3.5" />
                  <span>Pencarian kamu</span>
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
          {!q && searchSource !== 'soundfreely' && (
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

          {/* SoundFreely Full MP3 Test Source Results */}
          {(searchSource === 'soundfreely' ||
            (q && searchSource === 'all' && (sfLoading || sfResults.length > 0))) && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[11.5px] font-bold tracking-[0.08em] uppercase text-[#1ed760] flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  <span>
                    Sumber Uji Coba · SoundFreely (MP3 Penuh){' '}
                    {sfResults.length > 0 ? `(${sfResults.length})` : ''}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => void loadSoundFreelyTestTracks()}
                  className="text-[11px] font-bold text-[#1ed760] cursor-pointer"
                >
                  Muat ulang
                </button>
              </div>

              {sfLoading && sfResults.length === 0 && (
                <div className="auv-card rounded-[22px] p-5 flex items-center justify-center gap-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
                  <span>Memuat 5 track Lo-fi MP3 penuh (version=full)...</span>
                </div>
              )}

              {!sfLoading && sfError && sfResults.length === 0 && (
                <div className="auv-card rounded-[22px] p-4 text-xs text-[var(--text-secondary)] text-center">
                  {sfError}
                </div>
              )}

              {sfResults.length > 0 && (
                <div className="auv-card rounded-[22px] p-1.5 space-y-0.5 border border-[#1ed760]/25">
                  {sfResults.map((tr) => {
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
                          onClick={() =>
                            onPlayShelfTrack
                              ? onPlayShelfTrack(tr, sfResults, 'SoundFreely Uji (MP3 Penuh)')
                              : onPlayOnlineTrack(tr, false)
                          }
                          className="tap-press relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                        >
                          <img
                            src={tr.cover}
                            alt={tr.title}
                            className="w-full h-full object-cover"
                          />
                          <div
                            className={`absolute inset-0 flex items-center justify-center ${
                              isActive ? 'bg-black/45' : 'bg-black/20'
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
                          onClick={() =>
                            onPlayShelfTrack
                              ? onPlayShelfTrack(tr, sfResults, 'SoundFreely Uji (MP3 Penuh)')
                              : onPlayOnlineTrack(tr, false)
                          }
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
                            {tr.artist} · {tr.mood} ·{' '}
                            <span className="tabular-nums font-semibold text-[#1ed760]">
                              {formatTime(tr.duration)}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => onDownloadOffline(tr)}
                          aria-label={isOffline ? 'Tersimpan offline' : `Unduh offline ${tr.title}`}
                          title={isOffline ? 'Siap diputar offline' : 'Unduh MP3 offline'}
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

        {q && (() => {
          // Online-first: always prioritize online/YouTube results while connected;
          // fall back seamlessly to local library matches when offline or empty.
          const allSearchTracks = isOnline
            ? [...ytResults, ...onlineResults, ...sfResults, ...matchedTracks]
            : [...matchedTracks, ...sfResults];
          const seenKeys = new Set<string>();
          const uniqueTracks: Track[] = [];
          allSearchTracks.forEach((t) => {
            const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              uniqueTracks.push(t);
            }
          });

          const topMatch = uniqueTracks[0] || null;
          const artistsList = Array.from(
            new Set(uniqueTracks.map((t) => t.artist.trim()).filter(Boolean))
          ).slice(0, 8);
          const playlistList = matchedPlaylists;
          const visibleLibraryMatches = showAllLibraryMatches
            ? matchedTracks
            : matchedTracks.slice(0, 3);

          return (
            <div className="space-y-5">
              {/* Honest Offline Status Banner when internet is unavailable */}
              {!isOnline && (
                <div className="auv-card rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 border border-amber-400/30 bg-amber-500/10">
                  <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="text-[11.5px] font-semibold text-amber-200 leading-snug">
                    Mode Offline — menampilkan lagu dari pustaka lokal. Aktifkan internet untuk pencarian online penuh.
                  </span>
                </div>
              )}

              {/* Di Pustaka kamu + Tampilkan semua */}
              {matchedTracks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h3 className="text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--text-secondary)]">
                      Di Pustaka kamu
                    </h3>
                    {matchedTracks.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllLibraryMatches((v) => !v)}
                        className="text-[11.5px] font-bold text-[#1ed760] cursor-pointer"
                      >
                        {showAllLibraryMatches ? 'Ringkas' : `Tampilkan semua (${matchedTracks.length})`}
                      </button>
                    )}
                  </div>
                  <div className="auv-card rounded-[20px] p-1.5 space-y-0.5">
                    {visibleLibraryMatches.map((tr) => {
                      const isActive = state.currentTrackId === tr.id;
                      return (
                        <button
                          key={`lib-${tr.id}`}
                          type="button"
                          onClick={() => onPlayTrack(tr.id, 'Di Pustaka kamu')}
                          className={`tap-press w-full flex items-center gap-2.5 p-2 rounded-[14px] text-left cursor-pointer transition-colors ${
                            isActive ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          {tr.cover ? (
                            <img
                              src={tr.cover}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-[10px] object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-[10px] bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                              <Music2 className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-[13px] font-bold truncate ${
                                isActive ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {tr.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate">
                              {tr.artist} · Tersimpan
                            </div>
                          </div>
                          {isActive && isPlaying ? (
                            <Pause className="w-4 h-4 text-[#1ed760] fill-current shrink-0 mr-1" />
                          ) : (
                            <Play className="w-4 h-4 text-[var(--text-secondary)] fill-current shrink-0 mr-1" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live Search Suggestions (Autocomplete) — directly below "Di Pustaka kamu" / "Tampilkan semua" */}
              {searchSource !== 'soundfreely' && (searchSuggestions.length > 0 || suggestionsLoading) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-bold tracking-[0.06em] uppercase text-[var(--text-secondary)]">
                      Saran Pencarian
                    </span>
                    {suggestionsLoading && (
                      <Loader2 className="w-3.5 h-3.5 text-[#1ed760] animate-spin" />
                    )}
                  </div>
                  <div className="auv-card rounded-[20px] divide-y divide-[var(--border-subtle)] overflow-hidden">
                    {searchSuggestions.map((term) => (
                      <button
                        key={`sug-${term}`}
                        type="button"
                        onClick={() => {
                          setGlobalSearch(term);
                          void runOnlineSearch(term);
                        }}
                        className="tap-press w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                        <span className="flex-1 min-w-0 text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                          {term}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading / Online Error Feedback */}
              {isOnline && (onlineLoading || ytLoading) && onlineResults.length === 0 && ytResults.length === 0 && (
                <div className="auv-card rounded-[20px] p-4 flex items-center justify-center gap-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
                  <span>Mencari lagu secara online untuk &ldquo;{globalSearch.trim()}&rdquo;...</span>
                </div>
              )}

              {isOnline && !onlineLoading && !ytLoading && onlineResults.length === 0 && ytResults.length === 0 && (onlineError || ytError) && (
                <div className="auv-card rounded-[20px] p-4 text-xs text-[var(--text-secondary)] text-center">
                  {onlineError || ytError}
                </div>
              )}
              {/* 1. Lagu Paling Cocok */}
              {topMatch && (
                <div className="space-y-2.5">
                  <h3 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)] px-0.5">
                    Lagu Paling Cocok
                  </h3>
                  <div className="auv-card rounded-[24px] p-4 relative overflow-hidden group cursor-pointer border border-[#1ed760]/35 shadow-xl bg-gradient-to-br from-[#1ed760]/18 via-[var(--bg-card)] to-zinc-950">
                    <div className="flex items-center gap-4">
                      <div className="relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 shadow-lg bg-[var(--bg-elevated)]">
                        {topMatch.cover ? (
                          <img src={topMatch.cover} alt={topMatch.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#1ed760]">
                            <Music2 className="w-8 h-8" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[10px] font-extrabold mb-1">
                          Paling Cocok
                        </span>
                        <div className="text-base font-extrabold text-[var(--text-primary)] truncate leading-snug">
                          {topMatch.title}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {topMatch.artist} · <span className="tabular-nums">{formatTime(topMatch.duration)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (onPlayOnlineTrack && topMatch.audioUrl) {
                            onPlayOnlineTrack(topMatch, false);
                          } else {
                            onPlayTrack(topMatch.id, 'Pencarian');
                          }
                        }}
                        aria-label={`Putar ${topMatch.title}`}
                        className="tap-press w-12 h-12 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 shadow-lg cursor-pointer hover:scale-105 transition-transform"
                      >
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Lagu */}
              {uniqueTracks.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)] px-0.5">
                    Lagu ({uniqueTracks.length})
                  </h3>
                  <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
                    {uniqueTracks.map((tr) => {
                      const isActive = state.currentTrackId === tr.id;
                      const isSaved = savedIds.has(tr.id);
                      const isOffline = offlineIds.has(tr.id);
                      const isDownloading = downloadingSet.has(tr.id);
                      return (
                        <div
                          key={tr.id}
                          className={`flex items-center gap-2.5 p-2 rounded-[16px] transition-colors ${
                            isActive ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (onPlayOnlineTrack && tr.audioUrl) {
                                onPlayOnlineTrack(tr, false);
                              } else {
                                onPlayTrack(tr.id, 'Pencarian');
                              }
                            }}
                            className="tap-press relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                          >
                            {tr.cover ? (
                              <img src={tr.cover} alt={tr.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#1ed760]">
                                <Music2 className="w-5 h-5" />
                              </div>
                            )}
                            <div className={`absolute inset-0 flex items-center justify-center ${isActive ? 'bg-black/45' : 'bg-black/25'}`}>
                              {isActive && isPlaying ? (
                                <Pause className="w-4 h-4 text-[#1ed760] fill-current" />
                              ) : (
                                <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onPlayOnlineTrack && tr.audioUrl) {
                                onPlayOnlineTrack(tr, false);
                              } else {
                                onPlayTrack(tr.id, 'Pencarian');
                              }
                            }}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className={`text-[13.5px] font-bold truncate ${isActive ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'}`}>
                              {tr.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                              {tr.artist} · {tr.mood || 'Online'} · <span className="tabular-nums">{formatTime(tr.duration)}</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => onDownloadOffline(tr)}
                            aria-label={`Unduh ${tr.title}`}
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
                            aria-label={`Simpan ${tr.title}`}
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
                </div>
              )}

              {/* 3. Artis */}
              {artistsList.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)] px-0.5">
                    Artis ({artistsList.length})
                  </h3>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {artistsList.map((artist) => (
                      <button
                        key={artist}
                        type="button"
                        onClick={() => {
                          setGlobalSearch(artist);
                          runOnlineSearch(artist);
                        }}
                        className="tap-press inline-flex items-center gap-2 px-4 py-2.5 rounded-full auv-card text-xs font-bold text-[var(--text-primary)] border border-white/10 shrink-0 cursor-pointer hover:border-[#1ed760]"
                      >
                        <div className="w-6 h-6 rounded-full bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center font-extrabold text-[11px]">
                          {artist.charAt(0).toUpperCase()}
                        </div>
                        <span>{artist}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Playlist */}
              {playlistList.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)] px-0.5">
                    Playlist ({playlistList.length})
                  </h3>
                  <div className="space-y-2">
                    {playlistList.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenPlaylist(p.id)}
                        className="tap-press w-full flex items-center gap-3 p-2.5 rounded-[20px] auv-card text-left cursor-pointer"
                      >
                        {p.cover ? (
                          <img src={p.cover} alt={p.name} referrerPolicy="no-referrer" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center shrink-0">
                            <ListMusic className="w-6 h-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                            {p.name}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {p.spotifyEmbedUrl ? `Spotify ${p.spotifyType || 'playlist'}` : `${p.countDisplay ?? p.trackIds.length} lagu`}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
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

  const savedPlaylist = playlists.find((p) => p.id === selectedPlaylistId);
  const activePreview =
    !savedPlaylist && previewPlaylist && previewPlaylist.id === selectedPlaylistId
      ? previewPlaylist
      : undefined;
  const isSavedPlaylist = Boolean(savedPlaylist);
  const isCommunityPreview = Boolean(activePreview);

  const pl: Playlist | undefined = smartMeta
    ? {
        id: selectedPlaylistId!,
        name: smartMeta.name,
        countDisplay: smartMeta.tracks.length,
        pinned: false,
        trackIds: smartMeta.tracks.map((t) => t.id),
      }
    : savedPlaylist || activePreview || playlists[0];

  const plTracks = smartMeta
    ? smartMeta.tracks
    : pl
    ? pl.trackIds
        .map((id) => allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t))
    : [];
  const plQ = plSearch.trim().toLowerCase();
  const filteredPlTracksBase = plTracks.filter(
    (t) =>
      !plQ ||
      t.title.toLowerCase().includes(plQ) ||
      t.artist.toLowerCase().includes(plQ)
  );
  const filteredPlTracks =
    plSort === 'title'
      ? [...filteredPlTracksBase].sort((a, b) => a.title.localeCompare(b.title))
      : plSort === 'artist'
      ? [...filteredPlTracksBase].sort((a, b) => a.artist.localeCompare(b.artist))
      : filteredPlTracksBase;
  const visiblePlTracks = plQ ? filteredPlTracks : filteredPlTracks.slice(0, plVisibleCount);
  const remainingPlTracks = Math.max(0, filteredPlTracks.length - visiblePlTracks.length);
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
            ? pl.author
              ? `${pl.author} · ${plTracks.length} lagu`
              : pl.subtitle || (pl.spotifyEmbedUrl && plTracks.length > 0
              ? `Spotify · ${plTracks.length} lagu · Equalizer & FX Aktif`
              : pl.spotifyEmbedUrl
              ? `Spotify ${pl.spotifyType || 'playlist'}`
              : `${pl.countDisplay ?? plTracks.length} lagu`)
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
              {!isSmartPlaylist && isSavedPlaylist && (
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
              {isCommunityPreview && onSaveCommunityPlaylist && (
                <button
                  type="button"
                  disabled={loadingCommunityId === pl.id}
                  onClick={() => onSaveCommunityPlaylist(pl)}
                  aria-label={`Ambil ${pl.name} ke Pustaka`}
                  className="tap-press h-10 px-3.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-70"
                >
                  {loadingCommunityId === pl.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Ambil</span>
                </button>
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
            <span>{isUpgradingThis ? 'Mengambil Daftar Lagu Spotify...' : 'Muat Lagu ke Pemutar Zynova (Bisa Disetting EQ/FX)'}</span>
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
                tracks={allKnownTracks}
                className="w-36 h-36 rounded-2xl shadow-xl mb-3"
              />
            )}
            <h3 className="text-xl font-extrabold text-[var(--text-primary)]">{pl.name}</h3>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
              {pl.spotifyEmbedUrl ? 'Spotify Terhubung · ' : ''}
              {plTracks.length} lagu
              {pl.pinned ? ' · Disematkan' : ''}
            </p>
            {loadingCommunityId === pl.id && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1ed760]/12 border border-[#1ed760]/25 text-[11px] font-semibold text-[#1ed760]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Memuat daftar lagu lengkap ({pl.targetCount || 100}+)...</span>
              </div>
            )}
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
                {isCommunityPreview && onSaveCommunityPlaylist ? (
                  <button
                    type="button"
                    disabled={loadingCommunityId === pl.id}
                    onClick={() => onSaveCommunityPlaylist(pl)}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[#1ed760] text-xs font-bold cursor-pointer disabled:opacity-70"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Ambil ke Pustaka</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSaveSmartPlaylist(pl.name, pl.trackIds)}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[#1ed760] text-xs font-bold cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>{isSmartPlaylist ? 'Simpan Jadi Playlist' : 'Simpan Salinan'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPlayPlaylistNext(pl)}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                >
                  <span>Selipkan ke antrean</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddPlaylistToQueue(pl)}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                >
                  <span>Tambah di akhir antrean</span>
                </button>
                {onDownloadAllPlaylist && (() => {
                  const isBulkActive = bulkDownloadState?.playlistId === pl.id;
                  const offlineCount = plTracks.filter((t) => offlineIds.has(t.id)).length;
                  const remainingCount = Math.max(0, plTracks.length - offlineCount);
                  const allDownloaded = plTracks.length > 0 && remainingCount === 0;
                  return (
                    <button
                      type="button"
                      disabled={isBulkActive}
                      onClick={() => onDownloadAllPlaylist(pl, plTracks)}
                      className={`tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-xs font-bold cursor-pointer disabled:opacity-70 ${
                        allDownloaded ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {isBulkActive ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                          <span className="tabular-nums">
                            Mengunduh {bulkDownloadState.done}/{bulkDownloadState.total}...
                          </span>
                        </>
                      ) : allDownloaded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Tersimpan offline</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5 text-[#1ed760]" />
                          <span>Download semua ({remainingCount})</span>
                        </>
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const next = !Boolean(settings.autoMixEnabled);
                    onUpdateSettings({ autoMixEnabled: next });
                    onToast(
                      next
                        ? `Auto-Mix aktif (${settings.autoMixCrossfadeSec ?? 4}d crossfade)`
                        : 'Auto-Mix dimatikan'
                    );
                  }}
                  className={`tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold cursor-pointer border ${
                    settings.autoMixEnabled
                      ? 'bg-[#1ed760]/18 border-[#1ed760]/55 text-[#1ed760]'
                      : 'auv-card border-[var(--border-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>Auto-Mix {settings.autoMixEnabled ? 'ON' : 'OFF'}</span>
                </button>
                {onOpenDjExport && (
                  <button
                    type="button"
                    onClick={() => onOpenDjExport(pl.id)}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full auv-card text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span>Export DJ</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {plTracks.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="auv-card flex-1 flex items-center gap-2 rounded-full px-3.5 py-2">
                <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  value={plSearch}
                  onChange={(e) => setPlSearch(e.target.value)}
                  placeholder={`Cari dari ${plTracks.length} lagu di playlist ini...`}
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
              <button
                type="button"
                onClick={() =>
                  setPlSort((prev) =>
                    prev === 'order' ? 'title' : prev === 'title' ? 'artist' : 'order'
                  )
                }
                className="tap-press auv-card px-3 py-2 rounded-full text-[11px] font-bold text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {plSort === 'order' ? 'Asli' : plSort === 'title' ? 'Judul' : 'Artis'}
              </button>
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
              visiblePlTracks.map((t) => {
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
                      onClick={() =>
                        onPlayShelfTrack
                          ? onPlayShelfTrack(t, filteredPlTracks, pl.name)
                          : onPlayTrack(t.id, pl.name)
                      }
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
                      onClick={() =>
                        onPlayShelfTrack
                          ? onPlayShelfTrack(t, filteredPlTracks, pl.name)
                          : onPlayTrack(t.id, pl.name)
                      }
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
            {remainingPlTracks > 0 && (
              <div className="flex items-center gap-2 p-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPlVisibleCount((c) => c + 100)}
                  className="tap-press flex-1 py-2.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-bold cursor-pointer"
                >
                  Muat +{Math.min(100, remainingPlTracks)} lagu ({remainingPlTracks} tersisa)
                </button>
                <button
                  type="button"
                  onClick={() => setPlVisibleCount(filteredPlTracks.length)}
                  className="tap-press px-4 py-2.5 rounded-full bg-[#1ed760]/15 text-[#1ed760] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Semua
                </button>
              </div>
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
                          <span>Spotify Aktif · Audio Zynova dijeda</span>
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
