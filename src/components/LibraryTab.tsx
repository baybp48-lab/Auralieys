import { useState, useRef } from 'react';
import {
  Plus,
  Search,
  Play,
  Shuffle,
  Trash2,
  LayoutGrid,
  List,
  MoreVertical,
  Music2,
  Link2,
  Upload,
  Download,
  Check,
  Loader2,
  WifiOff,
  TrendingUp,
  Heart,
  Clock,
  Wand2,
} from 'lucide-react';
import { formatTime } from '../data';
import { PlayerState, Playlist, Track } from '../types';
import { CoverCollage } from './SharedUI';

interface LibraryTabProps {
  tracks: Track[];
  allKnownTracks: Track[];
  playlists: Playlist[];
  state: PlayerState;
  offlineIds: string[];
  downloadingIds: string[];
  onDownloadOffline: (track: Track) => void;
  onOpenOffline: () => void;
  onOpenPlusMenu: () => void;
  onOpenSpotifyImport: () => void;
  onOpenAudioFileImport: () => void;
  onOpenSongStudio: () => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenPlaylistMenu: (playlistId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onPlayTrack: (trackId: string, source?: string) => void;
  onPlayAllSongs: (shuffle: boolean) => void;
  onCycleSort: () => void;
  onToggleGrid: () => void;
  onClearAllPrompt: () => void;
}

export function LibraryTab({
  tracks,
  allKnownTracks,
  playlists,
  state,
  offlineIds,
  downloadingIds,
  onDownloadOffline,
  onOpenOffline,
  onOpenPlusMenu,
  onOpenSpotifyImport,
  onOpenAudioFileImport,
  onOpenSongStudio,
  onOpenPlaylist,
  onOpenPlaylistMenu,
  onDeletePlaylist,
  onDeleteTrack,
  onPlayTrack,
  onPlayAllSongs,
  onCycleSort,
  onToggleGrid,
  onClearAllPrompt,
}: LibraryTabProps) {
  const [query, setQuery] = useState('');
  const [onlyOffline, setOnlyOffline] = useState(false);
  const lpTimerRef = useRef<number | null>(null);
  const lpFiredRef = useRef(false);

  const offlineSet = new Set(offlineIds);
  const downloadingSet = new Set(downloadingIds);

  const q = query.trim().toLowerCase();

  let filteredPlaylists = playlists.filter((p) => {
    if (!q) return true;
    return p.name.toLowerCase().includes(q);
  });

  if (state.libSort === 'Nama') {
    filteredPlaylists = [...filteredPlaylists].sort((a, b) => a.name.localeCompare(b.name));
  } else if (state.libSort === 'Jumlah') {
    filteredPlaylists = [...filteredPlaylists].sort(
      (a, b) =>
        (b.countDisplay ?? b.trackIds.length) -
        (a.countDisplay ?? a.trackIds.length)
    );
  }

  const filteredTracks = tracks.filter(
    (t) =>
      (!onlyOffline || offlineSet.has(t.id)) &&
      (!q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q))
  );

  const startLongPress = (id: string) => {
    lpFiredRef.current = false;
    lpTimerRef.current = window.setTimeout(() => {
      lpFiredRef.current = true;
      onOpenPlaylistMenu(id);
    }, 480);
  };

  const cancelLongPress = () => {
    if (lpTimerRef.current !== null) {
      window.clearTimeout(lpTimerRef.current);
      lpTimerRef.current = null;
    }
  };

  const hasAny = tracks.length > 0 || playlists.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-0.5">
        <h1 className="text-[31px] font-extrabold tracking-[-0.03em] leading-none text-[var(--text-primary)]">
          Pustaka
        </h1>
        <div className="flex items-center gap-2">
          {hasAny && (
            <button
              type="button"
              onClick={onClearAllPrompt}
              className="tap-press auv-card inline-flex items-center gap-1 px-3 py-2 rounded-full text-red-400 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Semua</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPlusMenu}
            aria-label="Buat atau impor playlist"
            className="tap-press auv-card w-10 h-10 rounded-full text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Rounded Glass Search Bar */}
      <div className="auv-card flex items-center gap-2.5 rounded-full px-4 py-2.5">
        <Search className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari lagu atau playlist..."
          className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      {/* Offline Manager & Filter Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOnlyOffline(false)}
            className={`tap-press px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border ${
              !onlyOffline
                ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                : 'auv-card text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => setOnlyOffline(true)}
            className={`tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border ${
              onlyOffline
                ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                : 'auv-card text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <WifiOff className="w-3 h-3" />
            <span>Offline ({offlineIds.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenOffline}
          className="tap-press auv-card inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#1ed760] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Kelola Offline</span>
        </button>
      </div>

      {/* Empty Library State */}
      {!hasAny && (
        <div className="auv-card rounded-[24px] p-6 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center mx-auto">
            <Music2 className="w-7 h-7 text-[var(--text-secondary)]" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Pustaka kosong</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Tambahkan playlist Spotify atau file audio MP3/WAV dari perangkatmu.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenSpotifyImport}
              className="tap-press inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Spotify</span>
            </button>
            <button
              type="button"
              onClick={onOpenAudioFileImport}
              className="tap-press auv-card inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>File Audio</span>
            </button>
          </div>
        </div>
      )}

      {/* Playlist Cerdas (Smart Playlists) */}
      {!onlyOffline && !q && (() => {
        const counts = state.playCounts || {};
        const topPlayed = allKnownTracks
          .filter((t) => (counts[t.id] || 0) > 0)
          .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
        const topCount = topPlayed.length > 0 ? topPlayed.length : Math.min(allKnownTracks.length, 6);
        const totalPlays = Object.values(counts).reduce((a, b) => a + b, 0);
        const likesCount = allKnownTracks.filter((t) => state.likes.includes(t.id)).length;
        const aiCount = allKnownTracks.filter((t) => t.isAiGenerated).length;
        const recentCount = state.history.filter((id) => allKnownTracks.some((t) => t.id === id)).length;

        const smartCards = [
          {
            id: 'smart:top',
            title: 'Sering Diputar',
            sub: totalPlays > 0 ? `${topCount} lagu · ${totalPlays}× putar` : `${topCount} rekomendasi putar`,
            grad: 'from-emerald-600/30 via-emerald-900/35 to-black/50 border-emerald-400/30',
            iconCls: 'bg-emerald-500/25 text-emerald-300',
            Icon: TrendingUp,
          },
          {
            id: 'smart:likes',
            title: 'Lagu Favoritku',
            sub: `${likesCount} lagu disukai`,
            grad: 'from-rose-600/30 via-rose-900/35 to-black/50 border-rose-400/30',
            iconCls: 'bg-rose-500/25 text-rose-300',
            Icon: Heart,
          },
          {
            id: 'smart:ai',
            title: 'Karya Lagu AI',
            sub: aiCount > 0 ? `${aiCount} lagu orisinal AI` : 'Bikin lagu AI sendiri',
            grad: 'from-violet-600/30 via-indigo-900/35 to-black/50 border-violet-400/30',
            iconCls: 'bg-violet-500/25 text-violet-300',
            Icon: Wand2,
          },
          {
            id: 'smart:recent',
            title: 'Baru Diputar',
            sub: `${recentCount} riwayat terakhir`,
            grad: 'from-sky-600/30 via-sky-900/35 to-black/50 border-sky-400/30',
            iconCls: 'bg-sky-500/25 text-sky-300',
            Icon: Clock,
          },
        ];

        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between pt-1">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Playlist Cerdas
              </h2>
              <button
                type="button"
                onClick={onOpenSongStudio}
                className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1ed760]/15 border border-[#1ed760]/30 text-[11px] font-bold text-[#1ed760] cursor-pointer"
              >
                <Wand2 className="w-3 h-3" />
                <span>Bikin Lagu AI</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {smartCards.map(({ id, title, sub, grad, iconCls, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenPlaylist(id)}
                  className={`tap-press rounded-[18px] p-3 text-left bg-gradient-to-br ${grad} border cursor-pointer flex items-center gap-2.5`}
                >
                  <span className={`w-9 h-9 rounded-xl ${iconCls} flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-extrabold text-[var(--text-primary)] truncate">
                      {title}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-secondary)] tabular-nums truncate">
                      {sub}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Playlists Section */}
      {filteredPlaylists.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between pt-1">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Playlist ({filteredPlaylists.length})
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCycleSort}
                className="tap-press auv-card px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
              >
                {state.libSort}
              </button>
              <button
                type="button"
                onClick={onToggleGrid}
                aria-label="Ubah tampilan grid atau daftar"
                className="tap-press auv-card w-8 h-8 rounded-full text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
              >
                {state.libGrid ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className={state.libGrid ? 'grid grid-cols-2 gap-2.5' : 'space-y-2'}>
            {filteredPlaylists.map((p) => (
              <div
                key={p.id}
                onPointerDown={() => startLongPress(p.id)}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onOpenPlaylistMenu(p.id);
                }}
                onClick={() => {
                  if (!lpFiredRef.current) onOpenPlaylist(p.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onOpenPlaylist(p.id);
                }}
                className={`tap-press auv-card relative rounded-[20px] p-2.5 cursor-pointer ${
                  state.libGrid ? 'flex flex-col gap-2' : 'flex items-center gap-3'
                }`}
              >
                {p.cover ? (
                  <img
                    src={p.cover}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className={`object-cover rounded-xl shrink-0 border border-white/10 ${
                      state.libGrid ? 'w-full h-[108px]' : 'w-14 h-14'
                    }`}
                  />
                ) : p.spotifyEmbedUrl ? (
                  <div
                    className={`bg-[#1ed760]/18 text-[#1ed760] rounded-xl flex items-center justify-center shrink-0 ${
                      state.libGrid ? 'w-full h-[108px]' : 'w-14 h-14'
                    }`}
                  >
                    <Music2 className="w-6 h-6" />
                  </div>
                ) : (
                  <CoverCollage
                    trackIds={p.trackIds}
                    tracks={tracks}
                    className={state.libGrid ? 'w-full h-[108px] rounded-xl' : 'w-14 h-14 rounded-xl'}
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {p.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5 truncate">
                    {p.spotifyEmbedUrl
                      ? p.trackIds.length > 0
                        ? `Spotify · ${p.trackIds.length} lagu`
                        : `Spotify ${p.spotifyType || 'playlist'}`
                      : `${p.countDisplay ?? p.trackIds.length} lagu`}
                    {p.pinned ? ' · Disematkan' : ''}
                  </div>
                </div>
                <div className={`flex items-center gap-0.5 ${state.libGrid ? 'absolute top-3 right-3' : 'shrink-0'}`}>
                  <button
                    type="button"
                    aria-label={`Hapus playlist ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePlaylist(p.id);
                    }}
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                      state.libGrid
                        ? 'bg-black/60 text-red-400'
                        : 'text-red-400/80 hover:text-red-400'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Opsi playlist ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPlaylistMenu(p.id);
                    }}
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                      state.libGrid
                        ? 'bg-black/60 text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <MoreVertical className="w-[18px] h-[18px]" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All Tracks Section with individual Delete */}
      {filteredTracks.length > 0 && (
        <div className="auv-card rounded-[22px] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[15px] font-bold text-[var(--text-primary)]">
                Lagu di perangkat
              </div>
              <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                {filteredTracks.length} lagu
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayAllSongs(false)}
                className="tap-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-bold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar</span>
              </button>
              <button
                type="button"
                onClick={() => onPlayAllSongs(true)}
                aria-label="Acak semua lagu"
                className="tap-press w-9 h-9 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredTracks.map((t) => (
              <div
                key={t.id}
                onClick={() => onPlayTrack(t.id, 'Pustaka')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onPlayTrack(t.id, 'Pustaka');
                }}
                className="tap-press flex items-center gap-3 py-2.5 cursor-pointer"
              >
                <img
                  src={t.cover}
                  alt={t.title}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-lg object-cover shrink-0 border border-white/10"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                    {t.title}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {t.artist} · <span className="tabular-nums">{formatTime(t.duration)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingSet.has(t.id)}
                  aria-label={offlineSet.has(t.id) ? 'Tersimpan offline' : `Unduh offline ${t.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDownloadOffline(t);
                  }}
                  className={`tap-press w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                    offlineSet.has(t.id) ? 'text-[#1ed760]' : 'text-[var(--text-secondary)] hover:text-white'
                  }`}
                >
                  {downloadingSet.has(t.id) ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1ed760]" />
                  ) : offlineSet.has(t.id) ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Hapus ${t.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteTrack(t.id);
                  }}
                  className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-red-400/80 hover:text-red-400 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
