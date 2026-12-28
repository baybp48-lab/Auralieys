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
} from 'lucide-react';
import { formatIndonesianDate, formatTime } from '../data';
import { HOME_CATEGORIES, HomeCategory, searchOnlineSongs } from '../services/musicSearch';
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
  onOpenSpotifyImport: () => void;
  onOpenAudioFileImport: () => void;
  onOpenSongStudio: () => void;
  onOpenStandby: () => void;
  onOpenSettings: () => void;
  onOpenAi: () => void;
  onOpenOffline: () => void;
  onOpenOnlineSearch: (query?: string) => void;
  onClearAllPrompt: () => void;
}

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
  onOpenSpotifyImport,
  onOpenAudioFileImport,
  onOpenSongStudio,
  onOpenStandby,
  onOpenSettings,
  onOpenAi,
  onOpenOffline,
  onOpenOnlineSearch,
  onClearAllPrompt,
}: HomeTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [shelfData, setShelfData] = useState<Record<string, Track[]>>({});
  const [shelfLoading, setShelfLoading] = useState<Record<string, boolean>>({});
  const [shelfError, setShelfError] = useState<Record<string, boolean>>({});

  const todayStr = formatIndonesianDate();
  const greeting = getGreeting();
  const q = searchQuery.trim().toLowerCase();
  const savedIds = new Set(tracks.map((t) => t.id));
  const offlineSet = new Set(offlineIds);
  const downloadingSet = new Set(downloadingIds);

  const loadCategory = useCallback(async (cat: HomeCategory) => {
    setShelfLoading((prev) => ({ ...prev, [cat.id]: true }));
    setShelfError((prev) => ({ ...prev, [cat.id]: false }));
    try {
      const results = await searchOnlineSongs(cat.query, 12);
      setShelfData((prev) => ({ ...prev, [cat.id]: results.slice(0, 10) }));
      if (results.length === 0) {
        setShelfError((prev) => ({ ...prev, [cat.id]: true }));
      }
    } catch {
      setShelfError((prev) => ({ ...prev, [cat.id]: true }));
    } finally {
      setShelfLoading((prev) => ({ ...prev, [cat.id]: false }));
    }
  }, []);

  // Load separated category shelves cleanly on mount
  useEffect(() => {
    let cancelled = false;
    HOME_CATEGORIES.forEach((cat, idx) => {
      window.setTimeout(() => {
        if (!cancelled) loadCategory(cat);
      }, idx * 90);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCategory]);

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
              Auvalys
            </h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAi}
              aria-label="Buka Auralieys AI"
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

      {/* Studio Lagu AI + Playlist Cerdas Quick Hub */}
      {!q && activeCatId === 'all' && (() => {
        const playCounts = state.playCounts || {};
        const playedCount = allKnownTracks.filter((t) => (playCounts[t.id] || 0) > 0).length;
        const topTrackCount = playedCount > 0 ? playedCount : Math.min(allKnownTracks.length, 6);
        const aiTrackCount = allKnownTracks.filter((t) => t.isAiGenerated).length;
        const favCount = allKnownTracks.filter((t) => state.likes.includes(t.id)).length;
        const recentCount = state.history.filter((id) => allKnownTracks.some((t) => t.id === id)).length;

        return (
          <div className="space-y-3">
            {/* Highlight Cards: Bikin Lagu AI & Layar Ambien */}
            <div className="grid grid-cols-[1.45fr_1fr] gap-2.5">
              <button
                type="button"
                onClick={onOpenSongStudio}
                className="tap-press relative overflow-hidden rounded-[22px] p-3.5 text-left bg-gradient-to-br from-[#10291c] via-[#0f172a] to-[#221338] border border-[#1ed760]/35 text-white cursor-pointer shadow-[0_12px_28px_rgba(0,0,0,0.35)]"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="w-7 h-7 rounded-xl bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0">
                    <Wand2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#1ed760]">
                    Studio Musik AI
                  </span>
                </div>
                <div className="text-[14px] font-extrabold leading-tight">
                  Bikin Lagu Sendiri
                </div>
                <div className="text-[11px] text-white/70 mt-0.5 truncate">
                  Tulis ide · Lirik &amp; audio .WAV siap putar
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenStandby}
                className="tap-press relative overflow-hidden rounded-[22px] p-3.5 text-left auv-card border-white/15 cursor-pointer flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center">
                    <Clock className="w-3.5 h-3.5" />
                  </span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-400/80" />
                </div>
                <div className="mt-2">
                  <div className="text-[13px] font-extrabold text-[var(--text-primary)] leading-tight">
                    Layar Ambien
                  </div>
                  <div className="text-[10.5px] text-[var(--text-secondary)] mt-0.5 truncate">
                    Jam besar estetik
                  </div>
                </div>
              </button>
            </div>

            {/* Playlist Cerdas Otomatis */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[15.5px] font-extrabold tracking-[-0.02em] text-[var(--text-primary)]">
                  Playlist Cerdas
                </h2>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Otomatis dari aktivitasmu
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPlaylist('smart:top')}
                  className="tap-press rounded-[18px] p-3 text-left bg-gradient-to-br from-emerald-600/25 via-emerald-950/35 to-black/40 border border-emerald-400/25 cursor-pointer flex items-center gap-2.5"
                >
                  <span className="w-9 h-9 rounded-xl bg-emerald-500/25 text-emerald-300 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-extrabold text-[var(--text-primary)] truncate">
                      Sering Diputar
                    </div>
                    <div className="text-[10.5px] text-[var(--text-secondary)] tabular-nums truncate">
                      {topTrackCount} lagu teratas
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenPlaylist('smart:ai')}
                  className="tap-press rounded-[18px] p-3 text-left bg-gradient-to-br from-violet-600/25 via-indigo-950/35 to-black/40 border border-violet-400/25 cursor-pointer flex items-center gap-2.5"
                >
                  <span className="w-9 h-9 rounded-xl bg-violet-500/25 text-violet-300 flex items-center justify-center shrink-0">
                    <Wand2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-extrabold text-[var(--text-primary)] truncate">
                      Karya Lagu AI
                    </div>
                    <div className="text-[10.5px] text-[var(--text-secondary)] tabular-nums truncate">
                      {aiTrackCount > 0 ? `${aiTrackCount} lagu AI` : 'Buat lagu baru'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenPlaylist('smart:likes')}
                  className="tap-press rounded-[18px] p-3 text-left bg-gradient-to-br from-rose-600/25 via-rose-950/35 to-black/40 border border-rose-400/25 cursor-pointer flex items-center gap-2.5"
                >
                  <span className="w-9 h-9 rounded-xl bg-rose-500/25 text-rose-300 flex items-center justify-center shrink-0">
                    <Heart className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-extrabold text-[var(--text-primary)] truncate">
                      Favoritku
                    </div>
                    <div className="text-[10.5px] text-[var(--text-secondary)] tabular-nums truncate">
                      {favCount} lagu disukai
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenPlaylist('smart:recent')}
                  className="tap-press rounded-[18px] p-3 text-left bg-gradient-to-br from-sky-600/25 via-sky-950/35 to-black/40 border border-sky-400/25 cursor-pointer flex items-center gap-2.5"
                >
                  <span className="w-9 h-9 rounded-xl bg-sky-500/25 text-sky-300 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-extrabold text-[var(--text-primary)] truncate">
                      Baru Diputar
                    </div>
                    <div className="text-[10.5px] text-[var(--text-secondary)] tabular-nums truncate">
                      {recentCount} riwayat
                    </div>
                  </div>
                </button>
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

      {/* All Separated Popular Song Shelves (Default "Semua" View) */}
      {!q && activeCatId === 'all' && (
        <div className="space-y-5">
          {HOME_CATEGORIES.map((cat) => {
            const items = shelfData[cat.id] || [];
            const loading = shelfLoading[cat.id];
            const failed = shelfError[cat.id];
            return (
              <section key={cat.id} className="space-y-2.5">
                {/* Distinct Category Header */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveCatId(cat.id)}
                    className="tap-press flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <span
                      className={`w-9 h-9 rounded-[12px] ${cat.badgeBg} text-white flex items-center justify-center shrink-0 shadow-[0_8px_20px_rgba(0,0,0,0.28)] border border-white/20`}
                    >
                      <CategoryIcon icon={cat.icon} className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[16.5px] font-extrabold tracking-[-0.02em] text-[var(--text-primary)] leading-tight truncate">
                        {cat.label}
                      </h2>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                        {cat.subtitle}
                      </p>
                    </div>
                  </button>

                  {items.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onPlayShelfTrack(items[0], items, cat.label)}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full auv-card text-[11px] font-bold text-[var(--text-primary)] shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" style={{ color: cat.accent }} />
                      <span>Putar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveCatId(cat.id)}
                      className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0 cursor-pointer"
                    >
                      Buka
                    </button>
                  )}
                </div>

                {/* Horizontal Shelf of Dedicated Real Songs */}
                {loading && items.length === 0 ? (
                  <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="w-[132px] shrink-0 space-y-2 animate-pulse">
                        <div className="w-[132px] h-[132px] rounded-[18px] bg-white/10" />
                        <div className="h-3 w-4/5 rounded-full bg-white/10" />
                        <div className="h-2.5 w-3/5 rounded-full bg-white/10" />
                      </div>
                    ))}
                  </div>
                ) : failed && items.length === 0 ? (
                  <div className="auv-card rounded-[18px] p-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Gagal memuat lagu {cat.label}.
                    </span>
                    <button
                      type="button"
                      onClick={() => loadCategory(cat)}
                      className="tap-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Ulang</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                    {items.map((tr) => {
                      const active = state.currentTrackId === tr.id;
                      const saved = savedIds.has(tr.id);
                      return (
                        <div key={tr.id} className="w-[132px] shrink-0 space-y-1.5">
                          <div className="relative w-[132px] h-[132px] rounded-[18px] overflow-hidden bg-[var(--bg-elevated)] border border-white/12 shadow-[0_10px_24px_rgba(0,0,0,0.35)]">
                            <button
                              type="button"
                              onClick={() => onPlayShelfTrack(tr, items, cat.label)}
                              className="tap-press w-full h-full block cursor-pointer"
                              aria-label={`Putar ${tr.title}`}
                            >
                              <img
                                src={tr.cover}
                                alt={tr.title}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                              <div
                                className={`absolute inset-0 transition-opacity ${
                                  active
                                    ? 'bg-black/40 opacity-100'
                                    : 'bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-100'
                                }`}
                              />
                              <span
                                className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg border border-white/25 backdrop-blur-md ${
                                  active
                                    ? 'bg-[#1ed760] text-[#051b0c]'
                                    : 'bg-black/60 text-white'
                                }`}
                              >
                                {active && isPlaying ? (
                                  <Pause className="w-3.5 h-3.5 fill-current" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                )}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={downloadingSet.has(tr.id)}
                              onClick={() => onDownloadOffline(tr)}
                              aria-label={offlineSet.has(tr.id) ? 'Tersimpan offline' : `Unduh offline ${tr.title}`}
                              className={`tap-press absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-md border cursor-pointer disabled:opacity-60 ${
                                offlineSet.has(tr.id)
                                  ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                                  : 'bg-black/55 text-white border-white/25'
                              }`}
                            >
                              {downloadingSet.has(tr.id) ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : offlineSet.has(tr.id) ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={saved}
                              onClick={() => onSaveOnlineTrack(tr)}
                              aria-label={saved ? 'Sudah disimpan' : `Simpan ${tr.title}`}
                              className={`tap-press absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-md border cursor-pointer ${
                                saved
                                  ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                                  : 'bg-black/55 text-white border-white/25'
                              }`}
                            >
                              {saved ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onPlayShelfTrack(tr, items, cat.label)}
                            className="w-full text-left cursor-pointer px-0.5"
                          >
                            <div
                              className={`text-[12.5px] font-bold truncate leading-tight ${
                                active ? 'text-[#1ed760]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {tr.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                              {tr.artist}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Quick Action Buttons: Spotify Import & Local MP3 */}
      {!q && (
        <div className="space-y-2 pt-1">
          <h2 className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Tambah Musik Sendiri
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
                  Impor Spotify
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Tempel link playlist / lagu
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenAudioFileImport}
              className="tap-press auv-card rounded-[20px] p-3.5 text-left flex flex-col gap-2 cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-[#3b82f6]/20 text-[#60a5fa] flex items-center justify-center border border-[#3b82f6]/30">
                <Upload className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] leading-tight">
                  Audio dari HP
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Putar file MP3 / WAV / M4A
                </div>
              </div>
            </button>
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
                          ? 'Spotify aktif · Audio Auvalys otomatis dijeda'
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
                        <span>Buka &amp; Putar di Auvalys ({pl.trackIds.length} lagu · EQ/FX)</span>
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
                            <span>Putar di Spotify (jeda lagu Auvalys)</span>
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
