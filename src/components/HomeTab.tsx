import { useCallback, useEffect, useState } from 'react';
import {
  Shuffle,
  Play,
  Pause,
  X,
  ChevronRight,
  MoreVertical,
  Search,
  Settings,
  Trash2,
  Upload,
  Link2,
  Music2,
  Gamepad2,
  Coffee,
  Flame,
  Sparkles,
  Zap,
  Moon,
  Plus,
  Check,
  RotateCw,
  Bot,
  Download,
  Loader2,
  WifiOff,
  Wand2,
  Clock,
  Heart,
  TrendingUp,
  Video,
  ListMusic,
  Radio,
} from 'lucide-react';
import { formatIndonesianDate, formatTime } from '../data';
import {
  HOME_CATEGORIES,
  HomeCategory,
  YtRecItem,
  fetchSoundFreelyLofiTracks,
  searchOnlineSongs,
  getYouTubeMusicRecommendations,
  getDailySeedKey,
  seededShuffle,
  pickDailyQuery,
} from '../services/musicSearch';
import { POPULAR_COMMUNITY_PLAYLISTS, POPULAR_TRACKS } from '../services/popularPlaylists';
import { PlayerState, Playlist, StudioSettings, Track } from '../types';
import { WaveformDots } from './SharedUI';

interface HomeTabProps {
  tracks: Track[];
  allKnownTracks: Track[];
  playlists: Playlist[];
  state: PlayerState;
  settings: StudioSettings;
  isPlaying: boolean;
  activeSpotifyId: string | null;
  offlineIds: string[];
  downloadingIds: string[];
  onActivateSpotify: (playlistId: string) => void;
  onStopSpotify: () => void;
  onShufflePlay: () => void;
  onPlayTrack: (trackId: string, source?: string) => void;
  onPlayShelfTrack: (track: Track, shelfTracks: Track[], categoryLabel: string) => void;
  onSaveOnlineTrack: (track: Track) => void;
  onDownloadOffline: (track: Track) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenTrackMenu: (trackId: string) => void;
  onOpenPlaylist: (playlistId: string) => void;
  loadingCommunityId?: string | null;
  onOpenCommunityPlaylist?: (playlist: Playlist) => void;
  onPlayPlaylist?: (playlist: Playlist, shuffle: boolean) => void;
  onSaveCommunityPlaylist?: (playlist: Playlist) => void;
  onOpenSpotifyImport: () => void;
  onOpenAudioFileImport: () => void;
  onOpenSongStudio: () => void;
  onOpenStandby: () => void;
  onOpenSettings: () => void;
  onOpenAi: () => void;
  onOpenOffline: () => void;
  onOpenOnlineSearch: (query?: string) => void;
  onOpenRecap2026?: () => void;
  onClearAllPrompt: () => void;
}

// Otomatis terhapus pada 10 Januari 2027 pukul 23:59 (11:59 malam) waktu lokal
export const NEW_YEAR_2027_EXPIRY_MS = new Date(2027, 0, 10, 23, 59, 0, 0).getTime();

function getGreeting(): string {
  const h = new Date().getHours();
  if (h >= 4 && h < 11) return 'Selamat Pagi';
  if (h >= 11 && h < 15) return 'Selamat Siang';
  if (h >= 15 && h < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function CategoryIcon({ icon, className }: { icon: HomeCategory['icon']; className?: string }) {
  switch (icon) {
    case 'gamepad':
      return <Gamepad2 className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'moon':
      return <Moon className={className} />;
  }
}

export function HomeTab({
  tracks,
  allKnownTracks,
  playlists,
  state,
  isPlaying,
  activeSpotifyId,
  offlineIds,
  downloadingIds,
  onActivateSpotify,
  onStopSpotify,
  onShufflePlay,
  onPlayTrack,
  onPlayShelfTrack,
  onSaveOnlineTrack,
  onDownloadOffline,
  onDeleteTrack,
  onOpenTrackMenu,
  onOpenPlaylist,
  loadingCommunityId,
  onOpenCommunityPlaylist,
  onPlayPlaylist,
  onSaveCommunityPlaylist,
  onOpenSpotifyImport,
  onOpenAudioFileImport,
  onOpenSongStudio,
  onOpenStandby,
  onOpenSettings,
  onOpenAi,
  onOpenOffline,
  onOpenOnlineSearch,
  onOpenRecap2026,
  onClearAllPrompt,
}: HomeTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [shelfData, setShelfData] = useState<Record<string, Track[]>>({});
  const [shelfLoading, setShelfLoading] = useState<Record<string, boolean>>({});
  const [shelfError, setShelfError] = useState<Record<string, boolean>>({});
  const [dailyKey] = useState<string>(() => getDailySeedKey());
  const [refreshRound, setRefreshRound] = useState<number>(0);
  const [ytLoading, setYtLoading] = useState<boolean>(false);
  const [ytRecs, setYtRecs] = useState<YtRecItem[]>([]);
  const [nyBannerDismissed, setNyBannerDismissed] = useState(false);
  const [newYearVisible, setNewYearVisible] = useState<boolean>(
    () => Date.now() < NEW_YEAR_2027_EXPIRY_MS
  );

  useEffect(() => {
    const checkExpiry = () => {
      if (Date.now() >= NEW_YEAR_2027_EXPIRY_MS) {
        setNewYearVisible(false);
        return true;
      }
      return false;
    };
    if (checkExpiry()) return;
    const msLeft = NEW_YEAR_2027_EXPIRY_MS - Date.now();
    const exactTimer =
      msLeft <= 2_147_483_647
        ? window.setTimeout(() => setNewYearVisible(false), Math.max(0, msLeft))
        : null;
    const pollTimer = window.setInterval(() => {
      checkExpiry();
    }, 30000);
    return () => {
      if (exactTimer !== null) window.clearTimeout(exactTimer);
      window.clearInterval(pollTimer);
    };
  }, []);

  const loadYtDaily = useCallback(async (offset: number) => {
    setYtLoading(true);
    try {
      const list = await getYouTubeMusicRecommendations(offset);
      setYtRecs(list);
    } catch {
      // ignore
    } finally {
      setYtLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadYtDaily(refreshRound);
  }, [loadYtDaily, refreshRound]);

  const [sfOpen, setSfOpen] = useState(false);
  const [sfTracks, setSfTracks] = useState<Track[]>([]);
  const [sfLoading, setSfLoading] = useState(false);
  const [sfError, setSfError] = useState(false);

  const handleToggleSoundFreely = useCallback(async () => {
    const next = !sfOpen;
    setSfOpen(next);
    if (next && sfTracks.length === 0) {
      setSfLoading(true);
      setSfError(false);
      try {
        const list = await fetchSoundFreelyLofiTracks('lofi', 5);
        setSfTracks(list);
        if (list.length === 0) setSfError(true);
      } catch {
        setSfError(true);
      } finally {
        setSfLoading(false);
      }
    }
  }, [sfOpen, sfTracks.length]);

  const todayStr = formatIndonesianDate();
  const greeting = getGreeting();
  const q = searchQuery.trim().toLowerCase();
  const savedIds = new Set(tracks.map((t) => t.id));
  const offlineSet = new Set(offlineIds);
  const downloadingSet = new Set(downloadingIds);

  const loadCategory = useCallback(async (cat: HomeCategory, offset = 0) => {
    setShelfLoading((prev) => ({ ...prev, [cat.id]: true }));
    setShelfError((prev) => ({ ...prev, [cat.id]: false }));
    try {
      const qTerm = pickDailyQuery(cat.dailyQueries, cat.id, offset) || cat.query;
      const results = await searchOnlineSongs(qTerm, 12);
      const shuffled = seededShuffle(results, `${dailyKey}::${cat.id}::${offset}`);
      setShelfData((prev) => ({ ...prev, [cat.id]: shuffled.slice(0, 10) }));
      if (results.length === 0) {
        setShelfError((prev) => ({ ...prev, [cat.id]: true }));
      }
    } catch {
      setShelfError((prev) => ({ ...prev, [cat.id]: true }));
    } finally {
      setShelfLoading((prev) => ({ ...prev, [cat.id]: false }));
    }
  }, [dailyKey]);

  // Load separated category shelves cleanly on mount & on daily refresh
  useEffect(() => {
    let cancelled = false;
    HOME_CATEGORIES.forEach((cat, idx) => {
      window.setTimeout(() => {
        if (!cancelled) void loadCategory(cat, refreshRound);
      }, idx * 80);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCategory, refreshRound]);

  // Rotate community playlists daily so Home never feels static
  const dailyCommunityPlaylists = seededShuffle(
    POPULAR_COMMUNITY_PLAYLISTS,
    `${dailyKey}::community::${refreshRound}`
  );

  // Merge live trending songs (from Populer Indonesia + YouTube Music) with daily-shuffled fallback
  const mapYtRecToTrack = useCallback((r: YtRecItem): Track => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    mood: r.mood,
    duration: r.duration,
    c1: '#ff0000',
    c2: '#161821',
    shape: 'wave',
    cover: r.cover,
    tag: 'baru',
    audioUrl: r.audioUrl,
    previewUrl: r.previewUrl,
    videoUrl: r.videoUrl,
    embedUrl: r.embedUrl,
    mediaViewMode: 'video',
    isYouTubeMusic: true,
    isPreviewOnly: true,
    fullResolved: false,
    isCustom: false,
    synth: { bpm: 110, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
    lyrics: [
      { t: 0, text: `${r.title} — ${r.artist}` },
      { t: 25, text: 'Ketuk tombol Gambar/Video di pemutar untuk beralih tampilan' },
    ],
  }), []);

  const dailyPopularTracks: Track[] = (() => {
    const livePopuler = shelfData['populer'] || [];
    const liveYtTracks = ytRecs.slice(0, 4).map(mapYtRecToTrack);
    const merged: Track[] = [];
    const seen = new Set<string>();
    const addUnique = (tr: Track) => {
      const k = `${tr.title.toLowerCase().slice(0, 24)}::${tr.artist.toLowerCase().slice(0, 14)}`;
      if (seen.has(k) || !tr.cover) return;
      seen.add(k);
      merged.push(tr);
    };
    const fallbackShuffled = seededShuffle(POPULAR_TRACKS, `${dailyKey}::pop-fb::${refreshRound}`);
    // Prioritize newest live popular & YouTube Music trending songs first
    for (let i = 0; i < Math.max(livePopuler.length, liveYtTracks.length); i++) {
      if (livePopuler[i]) addUnique(livePopuler[i]);
      if (liveYtTracks[i]) addUnique(liveYtTracks[i]);
    }
    fallbackShuffled.forEach(addUnique);
    return merged.slice(0, 12);
  })();

  const spotifyPlaylists = playlists.filter((p) => Boolean(p.spotifyEmbedUrl));
  const filteredTracks = tracks.filter(
    (t) =>
      !q ||
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.mood.toLowerCase().includes(q)
  );
  const filteredPlaylists = playlists.filter(
    (p) => !q || p.name.toLowerCase().includes(q)
  );
  const hasAnyContent = tracks.length > 0 || playlists.length > 0;
  const selectedCategory =
    activeCatId !== 'all' ? HOME_CATEGORIES.find((c) => c.id === activeCatId) || null : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="pt-0.5 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-0.5">
              {greeting} · {todayStr}
            </p>
            <h1 className="text-[31px] font-extrabold tracking-[-0.03em] leading-none text-[var(--text-primary)]">
              Zynova
            </h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAi}
              aria-label="Buka Zynova AI"
              className="tap-press auv-card inline-flex items-center gap-1 px-3 h-10 rounded-full text-[#1ed760] text-xs font-extrabold cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>AI</span>
            </button>
            <button
              type="button"
              onClick={onOpenOffline}
              aria-label="Musik Offline"
              title={`Musik Offline (${offlineIds.length})`}
              className="tap-press auv-card w-10 h-10 rounded-full text-[var(--text-primary)] flex items-center justify-center cursor-pointer relative"
            >
              <WifiOff className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Buka Pengaturan"
              className="tap-press auv-card w-10 h-10 rounded-full text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
            {tracks.length > 0 && (
              <button
                type="button"
                onClick={onShufflePlay}
                className="tap-press auv-card inline-flex items-center gap-1 px-3 h-10 rounded-full text-[var(--text-primary)] text-[12px] font-semibold whitespace-nowrap cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#1ed760]" />
                <span>Acak</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Search Bar with Online Search Action */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onOpenOnlineSearch(searchQuery.trim());
          }}
          className="auv-card flex items-center gap-2 rounded-full pl-4 pr-2 py-1.5"
        >
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari lagu asli, artis, atau playlist..."
            aria-label="Cari lagu atau playlist"
            className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] py-1"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="submit"
            className="tap-press px-3 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {q ? 'Cari Online' : 'Jelajah'}
          </button>
        </form>

        {/* Separated Category Filter Tabs */}
        {!q && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-0.5">
            <button
              type="button"
              onClick={() => setActiveCatId('all')}
              className={`tap-press px-3.5 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                activeCatId === 'all'
                  ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent shadow-sm'
                  : 'auv-card text-[var(--text-primary)] border-[var(--border-subtle)]'
              }`}
            >
              Semua
            </button>
            {HOME_CATEGORIES.map((cat) => {
              const active = activeCatId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCatId(cat.id)}
                  className={`tap-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                    active
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760] shadow-[0_6px_16px_rgba(30,215,96,0.28)]'
                      : 'auv-card text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5" />
                  <span>{cat.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Kartu Perayaan Tahun Baru 2027 (otomatis terhapus 10 Jan 2027 jam 23:59) */}
      {!q && activeCatId === 'all' && newYearVisible && !nyBannerDismissed && (
        <div className="relative overflow-hidden rounded-[24px] p-5 border border-amber-200/20 bg-gradient-to-br from-[#0d1518] via-[#11111d] to-[#1d150c] text-white shadow-[0_20px_48px_-20px_rgba(0,0,0,0.65)]">
          {/* Atmospheric gold & emerald ambient glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 w-48 h-48 rounded-full bg-amber-400/22 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-10 w-44 h-44 rounded-full bg-[#1ed760]/16 blur-3xl"
          />

          {/* Orbital Sparkle SVG Art */}
          <svg
            aria-hidden="true"
            viewBox="0 0 180 180"
            className="pointer-events-none absolute -right-4 -top-3 w-36 h-36 opacity-80"
          >
            <defs>
              <linearGradient id="ny27ArcGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fde68a" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#1ed760" stopOpacity="0.12" />
              </linearGradient>
            </defs>
            <circle cx="96" cy="84" r="64" fill="none" stroke="url(#ny27ArcGrad)" strokeWidth="1" strokeDasharray="3 5" />
            <circle cx="96" cy="84" r="42" fill="none" stroke="url(#ny27ArcGrad)" strokeWidth="1" opacity="0.7" />
            <path
              d="M126 30 L128.5 39.5 L138 42 L128.5 44.5 L126 54 L123.5 44.5 L114 42 L123.5 39.5 Z"
              fill="#fde68a"
              className="ny-star-twinkle"
            />
            <path
              d="M72 48 L73.8 54.2 L80 56 L73.8 57.8 L72 64 L70.2 57.8 L64 56 L70.2 54.2 Z"
              fill="#1ed760"
              className="ny-star-twinkle"
              style={{ animationDelay: '0.9s' }}
            />
            <path
              d="M142 96 L143.5 101.5 L149 103 L143.5 104.5 L142 110 L140.5 104.5 L135 103 L140.5 101.5 Z"
              fill="#facc15"
              className="ny-star-twinkle"
              style={{ animationDelay: '1.7s' }}
            />
          </svg>

          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11.5px] font-semibold text-white/65 tabular-nums">
                <span className="line-through decoration-white/35">2026</span>
                <span aria-hidden="true" className="text-amber-300/80">→</span>
                <span className="text-amber-300 font-bold">2027</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="text-white/75">Selamat Tinggal 2026</span>
              </div>
              <button
                type="button"
                onClick={() => setNyBannerDismissed(true)}
                aria-label="Tutup kartu Tahun Baru 2027"
                className="tap-press w-7 h-7 -mr-1 -mt-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/65 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <h2
              className="text-[22px] font-extrabold tracking-[-0.025em] leading-[1.15] text-white mt-2"
              style={{ textWrap: 'balance' }}
            >
              Selamat Tahun Baru{' '}
              <span className="bg-gradient-to-r from-[#fde68a] via-[#facc15] to-[#1ed760] bg-clip-text text-transparent">
                2027
              </span>
            </h2>

            <p className="text-[12.5px] font-medium text-white/75 leading-relaxed mt-1.5 max-w-[34ch]">
              Selamat tinggal 2026 — terima kasih atas setiap lagu, kenangan, dan nada hangat yang menemani sepanjang tahun.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (dailyPopularTracks.length > 0) {
                    onPlayShelfTrack(dailyPopularTracks[0], dailyPopularTracks, 'Mix Tahun Baru 2027');
                  } else {
                    onShufflePlay();
                  }
                }}
                className="tap-press min-h-[40px] px-4 py-2 rounded-full bg-gradient-to-r from-[#fde68a] via-[#facc15] to-[#f59e0b] text-[#1a1203] text-[12px] font-extrabold inline-flex items-center gap-1.5 shadow-[0_10px_24px_rgba(245,158,11,0.28)] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Mix 2027</span>
              </button>
              {onOpenRecap2026 && (
                <button
                  type="button"
                  onClick={onOpenRecap2026}
                  className="tap-press min-h-[40px] px-3.5 py-2 rounded-full bg-white/[0.09] hover:bg-white/[0.15] border border-white/15 text-[12px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Kilas 2026</span>
                </button>
              )}
            </div>

            <div className="mt-3.5 pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2 text-[11px] text-white/50 tabular-nums">
              <span>Edisi Tahun Baru Zynova</span>
              <span>Otomatis berakhir 10 Jan · 23:59</span>
            </div>
          </div>
        </div>
      )}

      {/* YouTube Music & Paling Populer Hub */}
      {!q && activeCatId === 'all' && (() => {
        return (
          <div className="space-y-4">
            {/* Rekomendasi YouTube Music & Video Klip */}
            {ytRecs.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-[17px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] flex items-center gap-2">
                      <Video className="w-[17px] h-[17px] text-red-400 shrink-0" />
                      <span>YouTube Music</span>
                    </h2>
                    <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                      Rekomendasi pilihan dengan mode video klip &amp; gambar
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRefreshRound((r) => r + 1)}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10.5px] font-bold text-[var(--text-secondary)] hover:text-[#1ed760] cursor-pointer"
                      title="Ganti pilihan lagu populer hari ini"
                    >
                      <RotateCw className={`w-3 h-3 ${ytLoading ? 'animate-spin text-[#1ed760]' : ''}`} />
                      <span>Segarkan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenOnlineSearch('lagu viral indonesia terbaru')}
                      className="tap-press text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[#1ed760] shrink-0 cursor-pointer"
                    >
                      Cari
                    </button>
                  </div>
                </div>
                <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                  {ytRecs.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        const tr = mapYtRecToTrack(rec);
                        onPlayShelfTrack(
                          tr,
                          ytRecs.map(mapYtRecToTrack),
                          'YouTube Music'
                        );
                      }}
                      className="tap-press w-[166px] shrink-0 text-left cursor-pointer group space-y-2"
                    >
                      <div className="relative w-full aspect-video rounded-[14px] overflow-hidden bg-[var(--bg-elevated)] shadow-[0_10px_28px_rgba(0,0,0,0.32)]">
                        <img
                          src={rec.cover}
                          alt={rec.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                      </div>
                      <div className="px-0.5">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] truncate leading-snug">
                          {rec.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {rec.artist} · Video klip
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Playlist Populer Orang-Orang (Komunitas) — tidak masuk Pustaka kecuali dipilih pengguna */}
            <div className="space-y-3 border-t border-white/[0.06] pt-6">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <h2 className="text-[17px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] flex items-center gap-2">
                    <TrendingUp className="w-[17px] h-[17px] text-[#1ed760] shrink-0" />
                    <span>Playlist Populer</span>
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                    Ketuk sampul untuk melihat isi lagu, tombol putar untuk langsung dengar
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                {dailyCommunityPlaylists.map((pl) => {
                  const isSaved = playlists.some(
                    (p) => p.id === pl.id || p.name.toLowerCase() === pl.name.toLowerCase()
                  );
                  const isLoadingPl = loadingCommunityId === pl.id;
                  const savedMatch = playlists.find(
                    (p) => p.id === pl.id || p.name.toLowerCase() === pl.name.toLowerCase()
                  );
                  const displayCount =
                    savedMatch && savedMatch.trackIds.length >= 50
                      ? savedMatch.trackIds.length
                      : pl.countDisplay || pl.targetCount || 100;
                  return (
                    <div
                      key={pl.id}
                      onClick={() => {
                        if (onOpenCommunityPlaylist) {
                          onOpenCommunityPlaylist(pl);
                        } else if (onPlayPlaylist) {
                          onPlayPlaylist(pl, false);
                        } else if (onSaveCommunityPlaylist) {
                          onSaveCommunityPlaylist(pl);
                        }
                      }}
                      className="tap-press w-[156px] shrink-0 text-left cursor-pointer group flex flex-col"
                    >
                      <div className="relative w-full aspect-square rounded-[16px] overflow-hidden mb-2 bg-[var(--bg-elevated)] shadow-[0_12px_28px_rgba(0,0,0,0.34)]">
                        {pl.cover ? (
                          <img
                            src={pl.cover}
                            alt={pl.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1ed760]/25 to-emerald-950/60 text-[#1ed760]">
                            <ListMusic className="w-9 h-9" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                        <button
                          type="button"
                          disabled={isLoadingPl}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSaveCommunityPlaylist?.(pl);
                          }}
                          aria-label={isSaved ? `${pl.name} tersimpan` : `Simpan ${pl.name}`}
                          title={isSaved ? 'Sudah tersimpan — buka playlist' : 'Simpan ke Pustaka'}
                          className={`tap-press absolute top-2 right-2 h-7 px-2 rounded-full text-[10.5px] font-bold flex items-center gap-1 backdrop-blur-md border cursor-pointer transition-colors disabled:opacity-80 ${
                            isSaved
                              ? 'bg-[#1ed760]/90 text-[#051b0c] border-[#1ed760]'
                              : 'bg-black/55 text-white border-white/15 hover:bg-black/75'
                          }`}
                        >
                          {isLoadingPl ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isSaved ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Plus className="w-3 h-3" />
                          )}
                          <span>{isLoadingPl ? 'Memuat' : isSaved ? 'Disimpan' : 'Ambil'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isLoadingPl}
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayPlaylist?.(pl, false);
                          }}
                          aria-label={`Putar ${pl.name}`}
                          className="tap-press absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shadow-lg hover:scale-105 transition-transform cursor-pointer disabled:opacity-80"
                        >
                          {isLoadingPl ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                      <div className="px-0.5">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] leading-snug line-clamp-1">
                          {pl.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                          {pl.author || 'Komunitas'} · {displayCount} lagu
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Playlist Pilihan Kamu (kosong sampai pengguna memilih/mengimpor sendiri) */}
            {playlists.length > 0 ? (
              <div className="space-y-3 border-t border-white/[0.06] pt-6">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-[17px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] flex items-center gap-2">
                      <ListMusic className="w-[17px] h-[17px] text-[#1ed760] shrink-0" />
                      <span>Playlist Kamu</span>
                    </h2>
                    <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                      Playlist yang sudah kamu buat atau impor
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                  {playlists.slice(0, 6).map((pl) => {
                    const songCount = pl.trackIds.length > 0 ? pl.trackIds.length : (pl.countDisplay || 0);
                    return (
                      <div
                        key={pl.id}
                        onClick={() => onOpenPlaylist(pl.id)}
                        className="tap-press text-left cursor-pointer group flex flex-col"
                      >
                        <div className="relative w-full aspect-square rounded-[16px] overflow-hidden mb-2.5 bg-[var(--bg-elevated)] shadow-[0_12px_28px_rgba(0,0,0,0.34)]">
                          {pl.cover ? (
                            <img
                              src={pl.cover}
                              alt={pl.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1ed760]/25 to-emerald-950/60 text-[#1ed760]">
                              <ListMusic className="w-9 h-9" />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onPlayPlaylist) {
                                onPlayPlaylist(pl, false);
                              } else {
                                onOpenPlaylist(pl.id);
                              }
                            }}
                            aria-label={`Putar ${pl.name}`}
                            className="tap-press absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shadow-lg hover:scale-105 transition-transform cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </button>
                        </div>
                        <div className="px-0.5">
                          <div className="text-[13px] font-bold text-[var(--text-primary)] leading-snug line-clamp-1">
                            {pl.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                            {pl.author || 'Kamu'} · {songCount} lagu
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Lagu Populer Indonesia (Paling Sering Diputar) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15.5px] font-extrabold tracking-[-0.02em] text-[var(--text-primary)]">
                    Populer &amp; Viral Hari Ini
                  </h2>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    Berubah otomatis setiap hari dari Playlist &amp; YouTube Music
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayShelfTrack(dailyPopularTracks[0], dailyPopularTracks, 'Populer Hari Ini')}
                  className="tap-press text-xs font-bold text-[#1ed760] cursor-pointer"
                >
                  Putar Semua
                </button>
              </div>

              <div className="auv-card rounded-[22px] overflow-hidden divide-y divide-[var(--border-subtle)]">
                {dailyPopularTracks.slice(0, 6).map((track, idx) => (
                  <div
                    key={track.id}
                    onClick={() => onPlayShelfTrack(track, dailyPopularTracks, 'Populer Hari Ini')}
                    className="tap-press flex items-center justify-between p-3 gap-3 hover:bg-white/[0.03] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 text-center font-extrabold text-sm tabular-nums shrink-0 ${
                          idx === 0
                            ? 'text-[#1ed760]'
                            : idx === 1
                            ? 'text-amber-400'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {idx + 1}
                      </div>
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-sm"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                          {track.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate flex items-center gap-1">
                          {track.isYouTubeMusic && <Video className="w-3 h-3 text-red-400 shrink-0" />}
                          <span className="truncate">{track.artist} · {formatTime(track.duration)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayShelfTrack(track, dailyPopularTracks, 'Populer Hari Ini');
                      }}
                      aria-label={`Putar ${track.title}`}
                      className="tap-press w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer border border-[var(--border-subtle)]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Focused Single-Category View (Strictly separated songs for chosen mood) */}
      {!q && selectedCategory && (() => {
        const items = shelfData[selectedCategory.id] || [];
        const loading = shelfLoading[selectedCategory.id];
        const failed = shelfError[selectedCategory.id];
        return (
          <div className="space-y-3.5">
            <div
              className={`relative overflow-hidden rounded-[24px] p-4 bg-gradient-to-br ${selectedCategory.grad} border border-white/15 text-white shadow-[0_18px_40px_rgba(0,0,0,0.4)]`}
            >
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 mb-1">
                    <CategoryIcon icon={selectedCategory.icon} className="w-3.5 h-3.5" />
                    <span>Koleksi Khusus</span>
                  </div>
                  <h2 className="text-[22px] font-extrabold tracking-tight leading-tight">
                    {selectedCategory.label}
                  </h2>
                  <p className="text-[11.5px] text-white/75 mt-0.5">{selectedCategory.subtitle}</p>
                </div>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayShelfTrack(items[0], items, selectedCategory.label)}
                    className="tap-press w-12 h-12 rounded-full bg-white text-[#070709] flex items-center justify-center shrink-0 shadow-xl cursor-pointer"
                    aria-label={`Putar semua ${selectedCategory.label}`}
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                )}
              </div>
              {items.length > 0 && (
                <div className="relative z-10 flex items-center gap-2 mt-3.5">
                  <button
                    type="button"
                    onClick={() => onPlayShelfTrack(items[0], items, selectedCategory.label)}
                    className="tap-press inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/25 text-[11.5px] font-bold text-white cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Putar Semua ({items.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const rnd = items[Math.floor(Math.random() * items.length)];
                      onPlayShelfTrack(rnd, items, selectedCategory.label);
                    }}
                    className="tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/25 backdrop-blur-md border border-white/15 text-[11.5px] font-semibold text-white cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>Acak</span>
                  </button>
                </div>
              )}
              <CategoryIcon
                icon={selectedCategory.icon}
                className="w-24 h-24 text-white/10 absolute -bottom-4 -right-3 rotate-12 pointer-events-none"
              />
            </div>

            {loading && items.length === 0 ? (
              <div className="auv-card rounded-[22px] p-2 space-y-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3 p-2 animate-pulse">
                    <div className="w-12 h-12 rounded-xl bg-white/10 shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-3/4 rounded-full bg-white/10" />
                      <div className="h-2.5 w-1/2 rounded-full bg-white/10" />
                    </div>
                  </div>
                ))}
              </div>
            ) : failed && items.length === 0 ? (
              <div className="auv-card rounded-[22px] p-5 text-center space-y-2.5">
                <p className="text-xs text-[var(--text-secondary)]">
                  Gagal memuat lagu populer {selectedCategory.label}.
                </p>
                <button
                  type="button"
                  onClick={() => loadCategory(selectedCategory)}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            ) : (
              <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
                {items.map((tr, idx) => {
                  const active = state.currentTrackId === tr.id;
                  const saved = savedIds.has(tr.id);
                  return (
                    <div
                      key={tr.id}
                      className={`flex items-center gap-2.5 p-2 rounded-[16px] transition-colors ${
                        active ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="w-4 text-center text-[11px] font-bold text-[var(--text-muted)] tabular-nums shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPlayShelfTrack(tr, items, selectedCategory.label)}
                        className="tap-press relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                      >
                        <img
                          src={tr.cover}
                          alt={tr.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div
                          className={`absolute inset-0 flex items-center justify-center ${
                            active ? 'bg-black/45' : 'bg-black/0 hover:bg-black/35'
                          }`}
                        >
                          {active && isPlaying ? (
                            <WaveformDots active={true} color="#1ed760" />
                          ) : active ? (
                            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                          ) : null}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayShelfTrack(tr, items, selectedCategory.label)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div
                          className={`text-[13.5px] font-bold truncate ${
                            active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {tr.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {tr.artist} · {tr.mood}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingSet.has(tr.id)}
                        onClick={() => onDownloadOffline(tr)}
                        aria-label={offlineSet.has(tr.id) ? 'Tersimpan offline' : `Unduh offline ${tr.title}`}
                        className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border disabled:opacity-60 ${
                          offlineSet.has(tr.id)
                            ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {downloadingSet.has(tr.id) ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                        ) : offlineSet.has(tr.id) ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={saved}
                        onClick={() => onSaveOnlineTrack(tr)}
                        aria-label={saved ? 'Sudah disimpan' : `Simpan ${tr.title}`}
                        className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border ${
                          saved
                            ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30 cursor-default'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {saved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenOnlineSearch(selectedCategory.query)}
              className="tap-press w-full py-2.5 rounded-full auv-card text-xs font-bold text-[#1ed760] cursor-pointer"
            >
              Lihat lebih banyak lagu {selectedCategory.label}
            </button>
          </div>
        );
      })()}

      {/* All Separated Popular Song Shelves (Editorial Rhythmic Layout) */}
      {!q && activeCatId === 'all' && (
        <div className="space-y-8 pt-2">
          {HOME_CATEGORIES.map((cat, catIdx) => {
            const items = shelfData[cat.id] || [];
            const loading = shelfLoading[cat.id];
            const failed = shelfError[cat.id];
            const useListLayout = catIdx % 2 === 0;
            return (
              <section key={cat.id} className="border-t border-white/[0.06] pt-6 space-y-3.5">
                {/* Clean Editorial Header */}
                <div className="flex items-end justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveCatId(cat.id)}
                    className="tap-press min-w-0 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-1.5">
                      <CategoryIcon icon={cat.icon} className="w-4 h-4 shrink-0 opacity-90" />
                      <h2 className="text-[18.5px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] leading-tight truncate group-hover:text-[#1ed760] transition-colors">
                        {cat.label}
                      </h2>
                    </div>
                    <p className="text-[12px] text-[var(--text-secondary)] truncate mt-0.5">
                      {cat.subtitle}
                    </p>
                  </button>

                  <div className="flex items-center gap-3 shrink-0 pb-0.5">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onPlayShelfTrack(items[0], items, cat.label)}
                        aria-label={`Putar ${cat.label}`}
                        className="tap-press inline-flex items-center gap-1 text-[11.5px] font-bold text-[#1ed760] hover:opacity-80 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Putar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveCatId(cat.id)}
                      className="tap-press inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <span>Semua</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Loading / Error States */}
                {loading && items.length === 0 ? (
                  useListLayout ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="flex items-center gap-3 animate-pulse">
                          <div className="w-12 h-12 rounded-[10px] bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-1.5">
                            <div className="h-3.5 w-3/5 rounded-full bg-white/10" />
                            <div className="h-2.5 w-2/5 rounded-full bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="w-[148px] shrink-0 space-y-2 animate-pulse">
                          <div className="w-[148px] h-[148px] rounded-[16px] bg-white/10" />
                          <div className="h-3 w-4/5 rounded-full bg-white/10" />
                          <div className="h-2.5 w-3/5 rounded-full bg-white/10" />
                        </div>
                      ))}
                    </div>
                  )
                ) : failed && items.length === 0 ? (
                  <div className="flex items-center justify-between gap-3 py-3 border-b border-white/[0.06]">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Gagal memuat lagu {cat.label}.
                    </span>
                    <button
                      type="button"
                      onClick={() => loadCategory(cat)}
                      className="tap-press inline-flex items-center gap-1 text-[11.5px] font-bold text-[#1ed760] cursor-pointer shrink-0"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Ulang</span>
                    </button>
                  </div>
                ) : useListLayout ? (
                  /* Alternating Editorial List Layout */
                  <div className="divide-y divide-white/[0.05]">
                    {items.slice(0, 5).map((tr) => {
                      const active = state.currentTrackId === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => onPlayShelfTrack(tr, items, cat.label)}
                          className={`tap-press w-full flex items-center gap-3 py-2.5 px-1 text-left cursor-pointer transition-colors rounded-[12px] ${
                            active ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                          }`}
                        >
                          <div className="relative w-12 h-12 rounded-[10px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] shadow-sm">
                            <img
                              src={tr.cover}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                            {active && (
                              <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                                {isPlaying ? (
                                  <WaveformDots active={true} color="#1ed760" />
                                ) : (
                                  <Play className="w-4 h-4 text-[#1ed760] fill-current ml-0.5" />
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div
                              className={`text-[13.5px] font-bold truncate leading-snug ${
                                active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {tr.title}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-secondary)] truncate mt-0.5">
                              {tr.artist}
                            </div>
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0 pr-1">
                            {formatTime(tr.duration)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  /* Alternating Airy Frameless Carousel */
                  <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                    {items.map((tr) => {
                      const active = state.currentTrackId === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => onPlayShelfTrack(tr, items, cat.label)}
                          className="tap-press w-[148px] shrink-0 text-left cursor-pointer group space-y-2"
                        >
                          <div
                            className={`relative w-[148px] h-[148px] rounded-[16px] overflow-hidden bg-[var(--bg-elevated)] shadow-[0_12px_28px_rgba(0,0,0,0.34)] transition-all ${
                              active ? 'ring-2 ring-[#1ed760]' : ''
                            }`}
                          >
                            <img
                              src={tr.cover}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            {active && (
                              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                {isPlaying ? (
                                  <WaveformDots active={true} color="#1ed760" />
                                ) : (
                                  <Play className="w-6 h-6 text-[#1ed760] fill-current ml-0.5" />
                                )}
                              </div>
                            )}
                          </div>
                          <div className="px-0.5">
                            <div
                              className={`text-[13px] font-bold truncate leading-snug ${
                                active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {tr.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                              {tr.artist}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Quick Action Buttons: Unified Link Import vs Separate File Import */}
      {!q && (
        <div className="space-y-2 pt-1">
          <h2 className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Impor Musik &amp; Playlist
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenSpotifyImport}
              className="tap-press auv-card rounded-[20px] p-3.5 text-left flex flex-col gap-2 cursor-pointer border-[#1ed760]/30"
            >
              <span className="w-9 h-9 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center">
                <Link2 className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] leading-tight">
                  Impor dari Link
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  YouTube Music, Spotify, atau link musik manapun
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenAudioFileImport}
              className="tap-press auv-card rounded-[20px] p-3.5 text-left flex flex-col gap-2 cursor-pointer border-[#3b82f6]/25"
            >
              <span className="w-9 h-9 rounded-full bg-[#3b82f6]/20 text-[#60a5fa] flex items-center justify-center border border-[#3b82f6]/30">
                <Upload className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] leading-tight">
                  Impor dari File
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  File MP3 / WAV / M4A / CSV dari HP
                </div>
              </div>
            </button>
          </div>

          {/* Opsi Sumber Audio Uji Coba (SoundFreely Full MP3 version=full) */}
          <div className="auv-card rounded-[20px] p-3.5 border-[#1ed760]/25 space-y-3">
            <button
              type="button"
              onClick={() => void handleToggleSoundFreely()}
              className="tap-press w-full flex items-center gap-3 text-left cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center border border-[#1ed760]/30 shrink-0">
                <Radio className="w-4 h-4" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] leading-tight truncate">
                  Sumber Uji Coba · SoundFreely (MP3 Penuh)
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                  5 lagu Lo-fi (version=full) untuk uji player &gt;30 detik
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#1ed760]/15 text-[#1ed760] text-[10.5px] font-bold shrink-0">
                {sfOpen ? 'Tutup' : 'Uji MP3'}
              </span>
            </button>

            {sfOpen && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                {sfLoading && sfTracks.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-3 text-xs text-[var(--text-secondary)]">
                    <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
                    <span>Memuat track Lo-fi MP3 penuh...</span>
                  </div>
                ) : sfError && sfTracks.length === 0 ? (
                  <div className="text-center py-2 space-y-2">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Gagal memuat katalog SoundFreely.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSfTracks([]);
                        void handleToggleSoundFreely();
                      }}
                      className="tap-press px-3.5 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-bold cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : (
                  sfTracks.map((tr) => {
                    const active = state.currentTrackId === tr.id;
                    const saved = savedIds.has(tr.id);
                    return (
                      <div
                        key={tr.id}
                        className={`flex items-center gap-2.5 p-2 rounded-[14px] transition-colors ${
                          active ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onPlayShelfTrack(tr, sfTracks, 'SoundFreely Uji (MP3 Penuh)')
                          }
                          className="tap-press relative w-11 h-11 rounded-[10px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10 cursor-pointer"
                        >
                          <img
                            src={tr.cover}
                            alt={tr.title}
                            className="w-full h-full object-cover"
                          />
                          <div
                            className={`absolute inset-0 flex items-center justify-center ${
                              active ? 'bg-black/45' : 'bg-black/20'
                            }`}
                          >
                            {active && isPlaying ? (
                              <WaveformDots active={true} color="#1ed760" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayShelfTrack(tr, sfTracks, 'SoundFreely Uji (MP3 Penuh)')
                          }
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div
                            className={`text-[13px] font-bold truncate ${
                              active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {tr.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                            {tr.artist} · {formatTime(tr.duration)} · MP3 Penuh
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={saved}
                          onClick={() => onSaveOnlineTrack(tr)}
                          aria-label={saved ? 'Sudah disimpan' : `Simpan ${tr.title}`}
                          className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer border ${
                            saved
                              ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30 cursor-default'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {saved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Spotify Playlists Section (Real Embedded Player) */}
      {(q ? filteredPlaylists : spotifyPlaylists).length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              Playlist Spotify
            </h2>
            <button
              type="button"
              onClick={onOpenSpotifyImport}
              className="text-xs font-semibold text-[#1ed760] cursor-pointer"
            >
              + Tambah
            </button>
          </div>

          <div className="space-y-2.5">
            {(q ? filteredPlaylists : spotifyPlaylists).map((pl) => {
              const isSpotifyActive = activeSpotifyId === pl.id;
              return (
                <div
                  key={pl.id}
                  className={`auv-card rounded-[22px] overflow-hidden transition-all ${
                    isSpotifyActive ? 'border-[#1ed760]/45 shadow-[0_12px_32px_rgba(30,215,96,0.16)]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenPlaylist(pl.id)}
                    className="tap-press w-full flex items-center gap-3 p-3 text-left cursor-pointer"
                  >
                    {pl.cover ? (
                      <img
                        src={pl.cover}
                        alt={pl.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-[12px] object-cover shrink-0 border border-white/10"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[12px] bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center shrink-0">
                        <Music2 className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[14.5px] font-bold text-[var(--text-primary)] truncate">
                        {pl.name}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-secondary)] truncate">
                        {isSpotifyActive
                          ? 'Spotify aktif · Audio Zynova otomatis dijeda'
                          : pl.trackIds.length > 0
                          ? `Spotify · ${pl.trackIds.length} lagu · Equalizer & FX siap`
                          : `Spotify ${pl.spotifyType || 'playlist'} · Ketuk untuk muat & atur suara`}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  </button>

                  {pl.trackIds.length > 0 ? (
                    <div className="px-2.5 pb-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenPlaylist(pl.id)}
                        className="tap-press w-full py-2.5 px-4 rounded-[14px] bg-[#1ed760]/15 hover:bg-[#1ed760]/22 border border-[#1ed760]/30 text-[#1ed760] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Buka &amp; Putar di Zynova ({pl.trackIds.length} lagu · EQ/FX)</span>
                      </button>
                    </div>
                  ) : (
                    pl.spotifyEmbedUrl && (
                      <div className="px-2.5 pb-2.5">
                        {isSpotifyActive ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between px-2 py-1 rounded-full bg-[#1ed760]/12 border border-[#1ed760]/25">
                              <span className="text-[10.5px] font-bold text-[#1ed760] inline-flex items-center gap-1.5">
                                <WaveformDots active={true} color="#1ed760" />
                                <span>Pemutar Spotify Aktif</span>
                              </span>
                              <button
                                type="button"
                                onClick={onStopSpotify}
                                className="tap-press px-2.5 py-0.5 rounded-full bg-black/40 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Tutup &amp; Stop
                              </button>
                            </div>
                            <iframe
                              title={pl.name}
                              src={pl.spotifyEmbedUrl}
                              data-spotify-embed="true"
                              data-spotify-id={pl.id}
                              width="100%"
                              height="152"
                              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                              loading="lazy"
                              className="rounded-[14px] border-0 bg-black/40 block"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onActivateSpotify(pl.id)}
                            className="tap-press w-full py-2.5 px-4 rounded-[14px] bg-[#1ed760]/15 hover:bg-[#1ed760]/22 border border-[#1ed760]/30 text-[#1ed760] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Putar di Spotify (jeda lagu Zynova)</span>
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Local / Saved Tracks */}
      {filteredTracks.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              Lagu Tersimpan ({filteredTracks.length})
            </h2>
            {hasAnyContent && (
              <button
                type="button"
                onClick={onClearAllPrompt}
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus semua</span>
              </button>
            )}
          </div>

          <div className="auv-card rounded-[22px] p-1.5 space-y-0.5">
            {filteredTracks.map((track) => {
              const active = track.id === state.currentTrackId;
              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track.id, 'Lagu Tersimpan')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onPlayTrack(track.id, 'Lagu Tersimpan');
                  }}
                  className={`tap-press flex items-center gap-3 px-2.5 py-2 rounded-[16px] cursor-pointer transition-colors ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="relative w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[var(--bg-elevated)] border border-white/10">
                    <img
                      src={track.cover}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover block"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center ${
                        active ? 'bg-black/45' : 'bg-black/0 hover:bg-black/35'
                      }`}
                    >
                      {active && isPlaying ? (
                        <WaveformDots active={true} color="#1ed760" />
                      ) : active ? (
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      ) : null}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-[14.5px] font-semibold truncate ${
                        active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {track.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-secondary)] truncate mt-0.5">
                      {track.artist} · {track.mood} ·{' '}
                      <span className="tabular-nums">{formatTime(track.duration)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingSet.has(track.id)}
                    aria-label={offlineSet.has(track.id) ? 'Tersimpan offline' : `Unduh offline ${track.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDownloadOffline(track);
                    }}
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                      offlineSet.has(track.id) ? 'text-[#1ed760]' : 'text-[var(--text-secondary)] hover:text-white'
                    }`}
                  >
                    {downloadingSet.has(track.id) ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                    ) : offlineSet.has(track.id) ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus ${track.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteTrack(track.id);
                    }}
                    className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-red-400/80 hover:text-red-400 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Opsi untuk ${track.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTrackMenu(track.id);
                    }}
                    className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
                  >
                    <MoreVertical className="w-[18px] h-[18px]" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search empty result with direct online search action */}
      {q && filteredTracks.length === 0 && filteredPlaylists.length === 0 && (
        <div className="auv-card rounded-[20px] p-5 text-center space-y-2.5">
          <div className="text-xs text-[var(--text-secondary)]">
            Tidak ada di pustaka lokal untuk &ldquo;{searchQuery}&rdquo;.
          </div>
          <button
            type="button"
            onClick={() => onOpenOnlineSearch(searchQuery.trim())}
            className="tap-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Cari &ldquo;{searchQuery.trim()}&rdquo; secara online</span>
          </button>
        </div>
      )}
    </div>
  );
}
