import { useMemo, useRef, useState } from 'react';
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
  Sparkles,
  ChevronRight,
  ListMusic,
  X,
  Bot,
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
  onOpenAi?: () => void;
  onOpenAiPlaylist?: () => void;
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

type LibFilter = 'playlists' | 'standalone' | 'offline';

function getPlaylistSourceBadge(p: Playlist): string | null {
  const url = (p.spotifyUrl || '').toLowerCase();
  if (url.includes('youtube.com') || url.includes('youtu.be') || p.id.startsWith('youtube-')) {
    return 'YouTube Music';
  }
  if (url.includes('spotify.com') || url.startsWith('spotify:') || p.id.startsWith('spotify-')) {
    return 'Spotify';
  }
  if (url.includes('soundcloud.com')) return 'SoundCloud';
  if (url.includes('music.apple.com')) return 'Apple Music';
  if (p.author) return p.author;
  return null;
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
  onOpenAi,
  onOpenAiPlaylist,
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
  const [filter, setFilter] = useState<LibFilter>('playlists');
  const lpTimerRef = useRef<number | null>(null);
  const lpFiredRef = useRef(false);

  const offlineSet = useMemo(() => new Set(offlineIds), [offlineIds]);
  const downloadingSet = useMemo(() => new Set(downloadingIds), [downloadingIds]);

  // Map each trackId -> playlist names so playlist songs stay cleanly inside their own playlist
  const trackToPlaylistsMap = useMemo(() => {
    const map = new Map<string, Playlist[]>();
    for (const pl of playlists) {
      for (const tid of pl.trackIds) {
        const list = map.get(tid);
        if (list) {
          list.push(pl);
        } else {
          map.set(tid, [pl]);
        }
      }
    }
    return map;
  }, [playlists]);

  // Standalone songs NOT belonging to any playlist (keeps Library clean like Spotify/Auvalys)
  const standaloneTracks = useMemo(
    () => tracks.filter((t) => !trackToPlaylistsMap.has(t.id)),
    [tracks, trackToPlaylistsMap]
  );

  const offlineTracks = useMemo(
    () => allKnownTracks.filter((t) => offlineSet.has(t.id)),
    [allKnownTracks, offlineSet]
  );

  const q = query.trim().toLowerCase();

  let filteredPlaylists = playlists.filter((p) => {
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.author || '').toLowerCase().includes(q)
    );
  });

  if (state.libSort === 'Nama') {
    filteredPlaylists = [...filteredPlaylists].sort((a, b) => a.name.localeCompare(b.name));
  } else if (state.libSort === 'Jumlah') {
    filteredPlaylists = [...filteredPlaylists].sort(
      (a, b) =>
        Math.max(b.trackIds.length, b.countDisplay ?? 0) -
        Math.max(a.trackIds.length, a.countDisplay ?? 0)
    );
  }

  // When searching globally, search tracks across ALL playlists & standalone tracks
  const searchMatchedTracks = useMemo(() => {
    if (!q) return [];
    const seen = new Set<string>();
    const results: { track: Track; playlistRef?: Playlist }[] = [];
    for (const t of allKnownTracks) {
      if (seen.has(t.id)) continue;
      if (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q)
      ) {
        seen.add(t.id);
        const ownerPl = trackToPlaylistsMap.get(t.id)?.[0];
        results.push({ track: t, playlistRef: ownerPl });
      }
    }
    return results.slice(0, 60);
  }, [q, allKnownTracks, trackToPlaylistsMap]);

  const displayedStandaloneTracks = useMemo(() => {
    if (filter === 'offline') {
      return offlineTracks.filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q)
      );
    }
    return standaloneTracks.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q)
    );
  }, [filter, offlineTracks, standaloneTracks, q]);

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
        <div>
          <h1 className="text-[31px] font-extrabold tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            Pustaka
          </h1>
          <p className="text-[11.5px] text-[var(--text-secondary)] mt-1 tabular-nums">
            {playlists.length} playlist tersimpan · tiap playlist terpisah rapi
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onOpenAi && (
            <button
              type="button"
              onClick={onOpenAi}
              aria-label="Buka Zynova AI"
              className="tap-press auv-card inline-flex items-center gap-1 px-3 h-10 rounded-full text-[#1ed760] text-xs font-extrabold cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>AI</span>
            </button>
          )}
          {hasAny && (
            <button
              type="button"
              onClick={onClearAllPrompt}
              aria-label="Hapus Semua"
              title="Hapus Semua"
              className="tap-press auv-card w-10 h-10 rounded-full text-red-400 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPlusMenu}
            aria-label="Buat atau impor playlist"
            className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_6px_18px_rgba(30,215,96,0.28)]"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* Rounded Glass Search Bar — searches playlists AND songs inside every playlist */}
      <div className="auv-card flex items-center gap-2.5 rounded-full px-4 py-2.5">
        <Search className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari playlist atau lagu di semua playlist..."
          className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Bersihkan pencarian"
            className="w-6 h-6 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Clean Spotify/Auvalys-style Filter Chips */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setFilter('playlists')}
            className={`tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border whitespace-nowrap ${
              filter === 'playlists'
                ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                : 'auv-card text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Playlist ({playlists.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('standalone')}
            className={`tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border whitespace-nowrap ${
              filter === 'standalone'
                ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                : 'auv-card text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>Lagu Lepas ({standaloneTracks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('offline')}
            className={`tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border whitespace-nowrap ${
              filter === 'offline'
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
          aria-label="Kelola Offline"
          className="tap-press auv-card w-8 h-8 rounded-full text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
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
              Impor playlist dari link (YouTube Music, Spotify, SoundCloud, Apple Music) tanpa batas jumlah lagu, atau pilih file audio dari perangkatmu.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenSpotifyImport}
              className="tap-press inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Impor Link</span>
            </button>
            <button
              type="button"
              onClick={onOpenAudioFileImport}
              className="tap-press auv-card inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor File</span>
            </button>
          </div>
        </div>
      )}

      {/* PLAYLISTS VIEW (Spotify & Auvalys style — every playlist has its own separate space!) */}
      {filter === 'playlists' && (
        <>
          {/* Smart Playlists */}
          {!q && (() => {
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
                id: 'smart:likes',
                title: 'Lagu Favoritku',
                sub: likesCount > 0 ? `${likesCount} lagu tersimpan` : 'Ketuk hati lagu',
                cardStyle:
                  'from-rose-500/[0.24] via-fuchsia-600/[0.14] to-purple-950/[0.32] border-rose-300/30 shadow-[0_10px_28px_-8px_rgba(244,63,94,0.34)]',
                glowCls: 'bg-rose-400/35',
                iconCls:
                  'bg-gradient-to-br from-rose-400 to-pink-600 text-white shadow-[0_6px_16px_-2px_rgba(244,63,94,0.55)]',
                subCls: 'text-rose-100/80',
                Icon: Heart,
              },
              {
                id: 'smart:top',
                title: 'Sering Diputar',
                sub: totalPlays > 0 ? `${topCount} lagu · ${totalPlays}×` : `${topCount} rekomendasi`,
                cardStyle:
                  'from-emerald-400/[0.22] via-teal-500/[0.14] to-cyan-950/[0.30] border-emerald-300/30 shadow-[0_10px_28px_-8px_rgba(16,185,129,0.32)]',
                glowCls: 'bg-emerald-300/35',
                iconCls:
                  'bg-gradient-to-br from-emerald-300 to-teal-500 text-[#032116] shadow-[0_6px_16px_-2px_rgba(16,185,129,0.5)]',
                subCls: 'text-emerald-100/80',
                Icon: TrendingUp,
              },
              {
                id: 'smart:recent',
                title: 'Baru Diputar',
                sub: recentCount > 0 ? `${recentCount} lagu terakhir` : 'Belum ada riwayat',
                cardStyle:
                  'from-sky-400/[0.24] via-blue-500/[0.14] to-indigo-950/[0.32] border-sky-300/30 shadow-[0_10px_28px_-8px_rgba(56,189,248,0.32)]',
                glowCls: 'bg-sky-400/35',
                iconCls:
                  'bg-gradient-to-br from-sky-300 to-blue-600 text-white shadow-[0_6px_16px_-2px_rgba(56,189,248,0.5)]',
                subCls: 'text-sky-100/80',
                Icon: Clock,
              },
              {
                id: 'smart:ai',
                title: 'Karya Lagu AI',
                sub: aiCount > 0 ? `${aiCount} lagu buatanmu` : 'Ciptakan di Studio',
                cardStyle:
                  'from-violet-400/[0.26] via-purple-500/[0.15] to-fuchsia-950/[0.34] border-violet-300/30 shadow-[0_10px_28px_-8px_rgba(167,139,250,0.36)]',
                glowCls: 'bg-violet-400/35',
                iconCls:
                  'bg-gradient-to-br from-violet-300 via-purple-500 to-fuchsia-600 text-white shadow-[0_6px_16px_-2px_rgba(167,139,250,0.55)]',
                subCls: 'text-violet-100/80',
                Icon: Wand2,
              },
            ];

            return (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-4 rounded-full bg-gradient-to-b from-[#1ed760] to-teal-400" />
                    <h2 className="text-[12.5px] font-extrabold tracking-[0.06em] uppercase text-[var(--text-primary)]/90">
                      Koleksi Pintar
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenAiPlaylist && (
                      <button
                        type="button"
                        onClick={onOpenAiPlaylist}
                        className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-gradient-to-r from-[#38bdf8]/20 to-[#1ed760]/15 border border-[#38bdf8]/40 text-[11px] font-bold text-[#7dd3fc] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Playlist AI</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenSongStudio}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-gradient-to-r from-[#1ed760]/20 to-teal-400/15 border border-[#1ed760]/40 text-[11px] font-bold text-[#1ed760] shadow-[0_4px_14px_rgba(30,215,96,0.18)] cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Lagu AI</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {smartCards.map(({ id, title, sub, cardStyle, glowCls, iconCls, subCls, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onOpenPlaylist(id)}
                      className={`tap-press group relative overflow-hidden rounded-[22px] p-3.5 text-left bg-[#121218] bg-gradient-to-br ${cardStyle} border backdrop-blur-xl cursor-pointer flex flex-col justify-between gap-3 transition-transform duration-200 active:scale-[0.98]`}
                    >
                      {/* Ambient corner spotlight */}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute -top-7 -right-7 w-24 h-24 rounded-full ${glowCls} blur-2xl opacity-75 group-hover:opacity-100 transition-opacity`}
                      />
                      {/* Subtle top glass sheen */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
                      />
                      <div className="relative z-10 flex items-center justify-between w-full">
                        <span
                          className={`w-10 h-10 rounded-[14px] ${iconCls} flex items-center justify-center shrink-0 ring-1 ring-white/25`}
                        >
                          <Icon className="w-[18px] h-[18px]" />
                        </span>
                        <ChevronRight className="w-4 h-4 text-white/45 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <div className="relative z-10 min-w-0">
                        <div className="text-[14px] font-extrabold tracking-[-0.015em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)] truncate">
                          {title}
                        </div>
                        <div className={`text-[11px] font-medium ${subCls} tabular-nums truncate mt-0.5`}>
                          {sub}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Playlists Header & Cards */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between pt-1">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Semua Playlist ({filteredPlaylists.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {filteredPlaylists.length > 0 && (
                  <>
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
                  </>
                )}
              </div>
            </div>

            {filteredPlaylists.length === 0 ? (
              <button
                type="button"
                onClick={onOpenPlusMenu}
                className="tap-press auv-card w-full rounded-[20px] p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div>
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    {q ? 'Playlist tidak ditemukan' : 'Belum ada playlist tersimpan'}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {q
                      ? 'Coba kata kunci lain atau lihat hasil lagu di bawah'
                      : 'Buat playlist baru atau impor dari YouTube Music / Spotify'}
                  </div>
                </div>
                <Plus className="w-5 h-5 text-[#1ed760] shrink-0" />
              </button>
            ) : (
              <div className={state.libGrid ? 'grid grid-cols-2 gap-2.5' : 'space-y-2'}>
                {filteredPlaylists.map((p) => {
                  const songCount = p.trackIds.length > 0 ? p.trackIds.length : (p.countDisplay ?? 0);
                  const badge = getPlaylistSourceBadge(p);
                  return (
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
                      className={`tap-press auv-card relative rounded-[20px] p-2.5 cursor-pointer group ${
                        state.libGrid ? 'flex flex-col gap-2' : 'flex items-center gap-3'
                      }`}
                    >
                      {p.cover ? (
                        <img
                          src={p.cover}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className={`object-cover rounded-xl shrink-0 border border-white/10 ${
                            state.libGrid ? 'w-full h-[116px]' : 'w-14 h-14'
                          }`}
                        />
                      ) : p.spotifyEmbedUrl ? (
                        <div
                          className={`bg-[#1ed760]/18 text-[#1ed760] rounded-xl flex items-center justify-center shrink-0 ${
                            state.libGrid ? 'w-full h-[116px]' : 'w-14 h-14'
                          }`}
                        >
                          <Music2 className="w-6 h-6" />
                        </div>
                      ) : (
                        <CoverCollage
                          trackIds={p.trackIds}
                          tracks={allKnownTracks}
                          className={state.libGrid ? 'w-full h-[116px] rounded-xl' : 'w-14 h-14 rounded-xl'}
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-bold text-[var(--text-primary)] truncate">
                          {p.name}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums mt-0.5 truncate">
                          {badge ? `${badge} · ` : ''}
                          {songCount > 0 ? `${songCount} lagu` : 'Kosong'}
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
                              : 'text-red-400/75 hover:text-red-400'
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
                  );
                })}
              </div>
            )}
          </div>

          {/* Search results across ALL playlists (only shown when actively searching) */}
          {q && searchMatchedTracks.length > 0 && (
            <div className="auv-card rounded-[22px] p-3.5 space-y-2.5">
              <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                Lagu yang cocok ({searchMatchedTracks.length})
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {searchMatchedTracks.map(({ track: t, playlistRef }) => (
                  <div
                    key={t.id}
                    onClick={() => onPlayTrack(t.id, playlistRef?.name || 'Pustaka')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        onPlayTrack(t.id, playlistRef?.name || 'Pustaka');
                      }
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
                        {playlistRef ? (
                          <span className="text-[#1ed760] font-semibold"> · {playlistRef.name}</span>
                        ) : null}
                      </div>
                    </div>
                    {playlistRef && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPlaylist(playlistRef.id);
                        }}
                        aria-label={`Buka playlist ${playlistRef.name}`}
                        title={`Buka playlist ${playlistRef.name}`}
                        className="tap-press w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[#1ed760] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Subtle hint linking standalone songs without cluttering the playlist screen */}
          {!q && standaloneTracks.length > 0 && (
            <button
              type="button"
              onClick={() => setFilter('standalone')}
              className="tap-press auv-card w-full rounded-[18px] px-4 py-3 flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Music2 className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    Lagu Lepas (di luar playlist)
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {standaloneTracks.length} lagu satuan / file perangkat
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          )}
        </>
      )}

      {/* STANDALONE / OFFLINE TRACKS VIEW */}
      {(filter === 'standalone' || filter === 'offline') && (
        <div className="auv-card rounded-[22px] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[15px] font-bold text-[var(--text-primary)]">
                {filter === 'offline' ? 'Tersimpan Offline' : 'Lagu Lepas'}
              </div>
              <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                {displayedStandaloneTracks.length} lagu
                {filter === 'standalone' ? ' di luar playlist' : ''}
              </div>
            </div>
            {displayedStandaloneTracks.length > 0 && filter === 'standalone' && (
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
            )}
          </div>

          {displayedStandaloneTracks.length === 0 ? (
            <div className="py-7 text-center space-y-2">
              <p className="text-xs text-[var(--text-secondary)] max-w-[260px] mx-auto leading-relaxed">
                {filter === 'offline'
                  ? 'Belum ada lagu tersimpan offline. Ketuk ikon unduh pada lagu untuk memutar tanpa kuota.'
                  : 'Semua lagumu tersimpan rapi di dalam masing-masing playlist.'}
              </p>
              {filter === 'standalone' && (
                <button
                  type="button"
                  onClick={onOpenAudioFileImport}
                  className="tap-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Impor File Audio</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {displayedStandaloneTracks.map((t) => (
                <div
                  key={t.id}
                  onClick={() => onPlayTrack(t.id, filter === 'offline' ? 'Offline' : 'Lagu Lepas')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      onPlayTrack(t.id, filter === 'offline' ? 'Offline' : 'Lagu Lepas');
                    }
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
          )}
        </div>
      )}
    </div>
  );
}
