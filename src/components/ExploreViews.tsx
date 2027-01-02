import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Clock,
  Compass,
  Loader2,
  MoreVertical,
  Music2,
  Play,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatTime } from '../data';
import { searchOnlineSongs, searchYouTubeMusic } from '../services/musicSearch';
import {
  formatTotalDurationId,
  groupPlayHistoryByDay,
  historyEntryToTrack,
  loadPlayHistory,
  PlayHistoryEntry,
  removePlayHistoryEntries,
} from '../services/playHistory';
import { PlayerState, Track } from '../types';

export type ExploreViewId = 'moods' | 'charts' | 'new' | 'history';

const EXPLORE_CARDS: Array<{
  id: ExploreViewId;
  title: string;
  subtitle: string;
  grad: string;
  icon: typeof Compass;
}> = [
  {
    id: 'moods',
    title: 'Suasana dan gaya musik',
    subtitle: 'Mood & genre pilihan',
    grad: 'from-teal-500 via-teal-600 to-emerald-800',
    icon: Compass,
  },
  {
    id: 'charts',
    title: 'Tangga lagu',
    subtitle: 'Top Indonesia & dunia',
    grad: 'from-red-500 via-rose-600 to-red-900',
    icon: TrendingUp,
  },
  {
    id: 'new',
    title: 'Rilis baru',
    subtitle: 'Lagu & album terbaru',
    grad: 'from-purple-500 via-violet-600 to-indigo-900',
    icon: Sparkles,
  },
  {
    id: 'history',
    title: 'Yang sudah kamu dengar',
    subtitle: 'Riwayat putar harian',
    grad: 'from-blue-500 via-blue-600 to-indigo-800',
    icon: Clock,
  },
];

const MOOD_MOMENTS: Array<{ label: string; query: string; grad: string }> = [
  { label: 'Bepergian', query: 'lagu perjalanan santai roadtrip', grad: 'from-sky-500 to-blue-700' },
  { label: 'Fokus', query: 'musik fokus kerja belajar instrumental', grad: 'from-emerald-500 to-teal-700' },
  { label: 'Gaming', query: 'gaming music electronic phonk', grad: 'from-violet-500 to-purple-800' },
  { label: 'Merasa senang', query: 'lagu ceria semangat feel good', grad: 'from-amber-400 to-orange-600' },
  { label: 'Olah Raga', query: 'workout gym upbeat music', grad: 'from-red-500 to-rose-700' },
  { label: 'Pesta', query: 'party dance remix hits', grad: 'from-fuchsia-500 to-pink-700' },
  { label: 'Romantis', query: 'lagu romantis cinta indonesia', grad: 'from-rose-400 to-pink-700' },
  { label: 'Santai', query: 'lofi chill santai sore', grad: 'from-teal-500 to-cyan-700' },
  { label: 'Sedih', query: 'lagu galau sedih indonesia', grad: 'from-slate-500 to-zinc-800' },
  { label: 'Tidur', query: 'sleep piano ambient tenang', grad: 'from-indigo-500 to-slate-800' },
];

const GENRE_CARDS: Array<{ label: string; query: string; grad: string }> = [
  { label: 'Afrika', query: 'afrobeats africa hits', grad: 'from-amber-600 to-orange-900' },
  { label: 'Arab', query: 'arabic pop music hits', grad: 'from-emerald-600 to-teal-900' },
  { label: 'Dangdut', query: 'dangdut koplo indonesia terbaru', grad: 'from-pink-600 to-rose-900' },
  { label: 'Dekade', query: 'lagu nostalgia 90an 2000an', grad: 'from-yellow-600 to-amber-900' },
  { label: 'Folk & akustik', query: 'folk akustik indonesia santai', grad: 'from-lime-600 to-green-900' },
  { label: 'Indie & alternatif', query: 'indie alternatif indonesia', grad: 'from-cyan-600 to-blue-900' },
  { label: 'Indonesian Pop', query: 'pop indonesia terbaru populer', grad: 'from-emerald-500 to-green-800' },
  { label: 'J-Pop', query: 'j-pop japanese music hits', grad: 'from-red-500 to-pink-800' },
  { label: 'Jazz', query: 'jazz smooth cafe music', grad: 'from-indigo-500 to-purple-900' },
  { label: 'K-Pop', query: 'k-pop hits terbaru', grad: 'from-fuchsia-500 to-violet-900' },
  { label: 'Keluarga', query: 'lagu keluarga ceria anak', grad: 'from-sky-400 to-blue-700' },
  { label: 'Latin', query: 'latin reggaeton hits', grad: 'from-orange-500 to-red-800' },
  { label: 'Metal', query: 'rock metal classic hits', grad: 'from-zinc-600 to-neutral-900' },
  { label: 'Musik rock Indonesia', query: 'rock indonesia klasik band', grad: 'from-red-600 to-zinc-900' },
  { label: 'Pop', query: 'pop hits global terbaru', grad: 'from-blue-500 to-indigo-800' },
  { label: 'Reggae & karibia', query: 'reggae santai karibia hits', grad: 'from-green-600 to-yellow-800' },
  { label: 'Rock', query: 'rock anthem classic hits', grad: 'from-slate-600 to-red-900' },
  { label: 'Thai', query: 'thai pop t-pop hits', grad: 'from-teal-500 to-indigo-800' },
];

const CHART_LISTS: Array<{
  id: string;
  title: string;
  subtitle: string;
  query: string;
  grad: string;
}> = [
  {
    id: 'trending-id',
    title: 'Trending 20 Indonesia',
    subtitle: 'Paling banyak diputar hari ini',
    query: 'lagu viral trending indonesia 2026',
    grad: 'from-red-500 via-rose-600 to-orange-700',
  },
  {
    id: 'daily-100',
    title: 'Daily Top 100',
    subtitle: 'Tangga lagu harian teratas',
    query: 'top hits global daily 2026',
    grad: 'from-emerald-500 via-teal-600 to-cyan-800',
  },
  {
    id: 'weekly-100',
    title: 'Weekly Top 100',
    subtitle: 'Terpopuler sepanjang minggu',
    query: 'pop indonesia terpopuler minggu ini',
    grad: 'from-violet-500 via-purple-600 to-fuchsia-800',
  },
];

export function ExploreGrid2x2({
  onOpenView,
}: {
  onOpenView: (view: ExploreViewId) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-[15px] font-extrabold text-[var(--text-primary)] tracking-tight">
          Jelajahi
        </h3>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {EXPLORE_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onOpenView(card.id)}
              className={`tap-press relative overflow-hidden rounded-[20px] p-3.5 min-h-[96px] text-left bg-gradient-to-br ${card.grad} border border-white/15 text-white shadow-[0_10px_24px_rgba(0,0,0,0.35)] cursor-pointer flex flex-col justify-between`}
            >
              <div className="w-8 h-8 rounded-xl bg-white/18 flex items-center justify-center">
                <Icon className="w-4 h-4 text-white" />
              </div>
              <div className="pr-2 mt-2">
                <div className="text-[13.5px] font-extrabold leading-tight tracking-tight">
                  {card.title}
                </div>
                <div className="text-[10.5px] text-white/75 mt-0.5 truncate">
                  {card.subtitle}
                </div>
              </div>
              <Icon className="w-12 h-12 text-white/14 absolute -bottom-2 -right-2 rotate-12 pointer-events-none" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ExploreHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  return (
    <header className="relative z-10 flex items-center gap-3 px-4 py-3 border-b border-[var(--border-glass)] auv-glass-bar shrink-0">
      <button
        type="button"
        onClick={onBack}
        aria-label="Kembali ke Cari"
        className="w-10 h-10 rounded-full auv-glass-pill text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform duration-75"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <div className="flex-1 min-w-0">
        <h2 className="text-[18px] font-extrabold tracking-tight text-[var(--text-primary)] truncate leading-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[11.5px] text-[var(--text-secondary)] truncate mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
      {right}
    </header>
  );
}

export function ExploreMoodsGenresView({
  onBack,
  onSelectQuery,
}: {
  onBack: () => void;
  onSelectQuery: (query: string) => void;
}) {
  return (
    <section className="absolute inset-0 z-[26] flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <ExploreHeader
        title="Suasana dan aliran"
        subtitle="Pilih mood atau genre favoritmu"
        onBack={onBack}
      />
      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40 space-y-6">
        <div className="space-y-2.5">
          <h3 className="text-[14px] font-extrabold text-[var(--text-primary)] px-0.5">
            Mood &amp; momen
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {MOOD_MOMENTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelectQuery(item.query)}
                className={`tap-press relative overflow-hidden rounded-[18px] px-3.5 py-4 min-h-[72px] text-left bg-gradient-to-br ${item.grad} border border-white/15 text-white cursor-pointer shadow-md flex items-end`}
              >
                <span className="text-[13.5px] font-extrabold leading-tight drop-shadow">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-[14px] font-extrabold text-[var(--text-primary)] px-0.5">
            Genre
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {GENRE_CARDS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelectQuery(item.query)}
                className={`tap-press relative overflow-hidden rounded-[18px] px-3.5 py-4 min-h-[72px] text-left bg-gradient-to-br ${item.grad} border border-white/15 text-white cursor-pointer shadow-md flex items-end`}
              >
                <span className="text-[13.5px] font-extrabold leading-tight drop-shadow">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ExploreChartsView({
  onBack,
  allKnownTracks,
  onPlayTrackList,
  onSearchArtist,
}: {
  onBack: () => void;
  allKnownTracks: Track[];
  onPlayTrackList: (track: Track, list: Track[], sourceLabel: string) => void;
  onSearchArtist: (artist: string) => void;
}) {
  const [activeChartId, setActiveChartId] = useState(CHART_LISTS[0].id);
  const [chartTracks, setChartTracks] = useState<Record<string, Track[]>>({});
  const [loading, setLoading] = useState(false);

  const activeChart = CHART_LISTS.find((c) => c.id === activeChartId) || CHART_LISTS[0];

  useEffect(() => {
    if (chartTracks[activeChart.id]?.length) return;
    let active = true;
    setLoading(true);
    const load = async () => {
      try {
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
        if (!isOnline) {
          if (active) {
            setChartTracks((prev) => ({
              ...prev,
              [activeChart.id]: allKnownTracks.slice(0, 15),
            }));
          }
          return;
        }
        const [online, yt] = await Promise.all([
          searchOnlineSongs(activeChart.query, 16).catch(() => []),
          searchYouTubeMusic(activeChart.query, 8).catch(() => []),
        ]);
        const seen = new Set<string>();
        const merged: Track[] = [];
        [...yt, ...online].forEach((t) => {
          const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
          if (seen.has(key)) return;
          seen.add(key);
          merged.push(t);
        });
        const finalTracks = merged.length > 0 ? merged : allKnownTracks.slice(0, 15);
        if (active) {
          setChartTracks((prev) => ({ ...prev, [activeChart.id]: finalTracks }));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeChart.id, activeChart.query, allKnownTracks, chartTracks]);

  const currentList = chartTracks[activeChart.id] || [];

  const topArtists = useMemo(() => {
    const map = new Map<string, { name: string; cover: string }>();
    const source = currentList.length > 0 ? currentList : allKnownTracks;
    source.forEach((tr) => {
      const name = tr.artist?.trim();
      if (!name || /youtube|official|topic|vevo/i.test(name)) return;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name, cover: tr.cover || '' });
      }
    });
    return Array.from(map.values()).slice(0, 12);
  }, [currentList, allKnownTracks]);

  return (
    <section className="absolute inset-0 z-[26] flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <ExploreHeader
        title="Tangga lagu"
        subtitle="Lagu & artis paling populer"
        onBack={onBack}
      />
      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40 space-y-6">
        {/* Tangga lagu video / Top Charts horizontal scroll */}
        <div className="space-y-2.5">
          <h3 className="text-[14px] font-extrabold text-[var(--text-primary)] px-0.5">
            Tangga lagu video
          </h3>
          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {CHART_LISTS.map((chart) => {
              const selected = chart.id === activeChartId;
              return (
                <button
                  key={chart.id}
                  type="button"
                  onClick={() => setActiveChartId(chart.id)}
                  className={`tap-press relative overflow-hidden rounded-[20px] p-4 w-[190px] min-h-[118px] shrink-0 text-left bg-gradient-to-br ${chart.grad} text-white cursor-pointer flex flex-col justify-between transition-transform ${
                    selected
                      ? 'ring-2 ring-white/80 shadow-[0_12px_28px_rgba(0,0,0,0.45)]'
                      : 'opacity-85 border border-white/15'
                  }`}
                >
                  <TrendingUp className="w-6 h-6 text-white/90" />
                  <div>
                    <div className="text-[14.5px] font-extrabold leading-tight">
                      {chart.title}
                    </div>
                    <div className="text-[10.5px] text-white/80 mt-0.5 truncate">
                      {chart.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Artis teratas horizontal scroll */}
        {topArtists.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-[14px] font-extrabold text-[var(--text-primary)] px-0.5">
              Artis teratas
            </h3>
            <div className="flex items-start gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
              {topArtists.map((artist) => (
                <button
                  key={artist.name}
                  type="button"
                  onClick={() => onSearchArtist(artist.name)}
                  className="tap-press w-[84px] shrink-0 flex flex-col items-center gap-1.5 text-center cursor-pointer"
                >
                  {artist.cover ? (
                    <img
                      src={artist.cover}
                      alt={artist.name}
                      referrerPolicy="no-referrer"
                      className="w-[72px] h-[72px] rounded-full object-cover border border-white/15 shadow-md"
                    />
                  ) : (
                    <div className="w-[72px] h-[72px] rounded-full bg-gradient-to-br from-[#1ed760]/30 to-sky-500/30 border border-white/15 flex items-center justify-center text-lg font-extrabold text-white">
                      {artist.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="text-[11.5px] font-semibold text-[var(--text-primary)] line-clamp-2 leading-tight w-full">
                    {artist.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active chart track list */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-[14px] font-extrabold text-[var(--text-primary)]">
              {activeChart.title}
            </h3>
            {loading && <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />}
          </div>
          {loading && currentList.length === 0 ? (
            <div className="auv-card rounded-[20px] p-6 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 text-[#1ed760] animate-spin" />
              <span>Memuat tangga lagu...</span>
            </div>
          ) : (
            <div className="auv-card rounded-[20px] p-1.5 space-y-0.5">
              {currentList.slice(0, 20).map((tr, idx) => (
                <button
                  key={`${activeChart.id}-${tr.id}`}
                  type="button"
                  onClick={() => onPlayTrackList(tr, currentList, activeChart.title)}
                  className="tap-press w-full flex items-center gap-2.5 p-2 rounded-[14px] hover:bg-white/[0.05] text-left cursor-pointer"
                >
                  <span className="w-5 text-center text-xs font-extrabold text-[var(--text-secondary)] tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  {tr.cover ? (
                    <img
                      src={tr.cover}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-[10px] bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                      <Music2 className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                      {tr.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {tr.artist} · {formatTime(tr.duration)}
                    </div>
                  </div>
                  <Play className="w-4 h-4 text-[#1ed760] fill-current shrink-0 mr-1" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function ExploreNewReleasesView({
  onBack,
  allKnownTracks,
  onPlayTrackList,
}: {
  onBack: () => void;
  allKnownTracks: Track[];
  onPlayTrackList: (track: Track, list: Track[], sourceLabel: string) => void;
}) {
  const [releases, setReleases] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
        if (!isOnline) {
          if (active) setReleases(allKnownTracks.slice(0, 36));
          return;
        }
        const [indoRes, globalRes, viralRes, ytRes] = await Promise.allSettled([
          searchOnlineSongs('lagu baru indonesia 2026', 20),
          searchOnlineSongs('new music friday 2026', 20),
          searchOnlineSongs('lagu viral terbaru 2026 2027', 20),
          searchYouTubeMusic('lagu rilis baru indonesia terbaru', 16),
        ]);

        const seen = new Set<string>();
        const merged: Track[] = [];
        const addUnique = (list: Track[]) => {
          for (const tr of list) {
            const key = `${(tr.title || '').trim().toLowerCase()}::${(tr.artist || '').trim().toLowerCase()}`;
            if (!tr.title || seen.has(key)) continue;
            seen.add(key);
            merged.push(tr);
          }
        };

        if (indoRes.status === 'fulfilled') addUnique(indoRes.value);
        if (viralRes.status === 'fulfilled') addUnique(viralRes.value);
        if (globalRes.status === 'fulfilled') addUnique(globalRes.value);
        if (ytRes.status === 'fulfilled') addUnique(ytRes.value);

        if (merged.length < 30) {
          try {
            const extra = await searchOnlineSongs('top new pop hits', 24);
            addUnique(extra);
          } catch {
            // keep collected tracks
          }
        }

        if (active) {
          setReleases(merged.length > 0 ? merged.slice(0, 42) : allKnownTracks.slice(0, 36));
        }
      } catch {
        if (active) setReleases(allKnownTracks.slice(0, 36));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [allKnownTracks]);

  return (
    <section className="absolute inset-0 z-[26] flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <ExploreHeader
        title="Rilis baru"
        subtitle={
          releases.length > 0
            ? `${releases.length} lagu & rilis terbaru siap diputar`
            : 'Lagu & album terbaru siap diputar'
        }
        onBack={onBack}
      />
      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-40">
        {loading && releases.length === 0 ? (
          <div className="auv-card rounded-[20px] p-8 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />
            <span>Memuat rilis terbaru...</span>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {releases.map((tr) => (
              <button
                key={`rel-${tr.id}`}
                type="button"
                onClick={() => onPlayTrackList(tr, releases, 'Rilis baru')}
                className="tap-press text-left flex flex-col gap-1.5 cursor-pointer group"
              >
                <div className="relative aspect-square w-full rounded-[14px] overflow-hidden bg-[var(--bg-elevated)] border border-white/10 shadow-md">
                  {tr.cover ? (
                    <img
                      src={tr.cover}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-purple-400">
                      <Music2 className="w-7 h-7" />
                    </div>
                  )}
                  <span className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shadow-lg">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>
                </div>
                <div className="min-w-0 px-0.5">
                  <div className="text-[12px] font-bold text-[var(--text-primary)] line-clamp-1 leading-tight">
                    {tr.title}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                    {tr.artist}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function ExploreHistoryView({
  onBack,
  state,
  allKnownTracks,
  onPlayHistoryTrack,
  onOpenTrackMenu,
  onToast,
}: {
  onBack: () => void;
  state: PlayerState;
  allKnownTracks: Track[];
  onPlayHistoryTrack: (track: Track) => void;
  onOpenTrackMenu: (trackId: string) => void;
  onToast: (msg: string) => void;
}) {
  const [entries, setEntries] = useState<PlayHistoryEntry[]>(() => {
    const stored = loadPlayHistory();
    if (stored.length > 0) return stored;
    // Seed display from existing state.history if timestamped store has no entries yet
    const now = Date.now();
    return state.history
      .map((id, idx) => {
        const tr = allKnownTracks.find((t) => t.id === id);
        if (!tr) return null;
        return {
          entryId: `seed_${id}_${idx}`,
          trackId: tr.id,
          title: tr.title,
          artist: tr.artist,
          cover: tr.cover || '',
          duration: tr.duration || 180,
          playedAt: now - idx * 3600 * 1000,
          mood: tr.mood,
          audioUrl: tr.audioUrl && !tr.audioUrl.startsWith('blob:') ? tr.audioUrl : undefined,
          isYouTubeMusic: tr.isYouTubeMusic,
        } as PlayHistoryEntry;
      })
      .filter((x): x is PlayHistoryEntry => Boolean(x));
  });
  const [query, setQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.title.toLowerCase().includes(q) || e.artist.toLowerCase().includes(q)
    );
  }, [entries, query]);

  const groups = useMemo(() => groupPlayHistoryByDay(filtered), [filtered]);

  const toggleSelect = (entryId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    const idsArr = Array.from(selectedIds);
    const remainingStored = removePlayHistoryEntries(idsArr);
    const remainingLocal =
      remainingStored.length > 0
        ? remainingStored
        : entries.filter((e) => !selectedIds.has(e.entryId));
    setEntries(remainingLocal);
    onToast(`${idsArr.length} riwayat dihapus`);
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  return (
    <section className="absolute inset-0 z-[26] flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <ExploreHeader
        title="Riwayat"
        subtitle="Yang sudah kamu dengar"
        onBack={onBack}
        right={
          entries.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedIds(new Set());
              }}
              className="tap-press px-3.5 py-1.5 rounded-full auv-card text-xs font-bold text-[#1ed760] cursor-pointer shrink-0"
            >
              {selectMode ? 'Batal' : 'Pilih'}
            </button>
          ) : undefined
        }
      />

      {/* Internal search input */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <div className="auv-card flex items-center gap-2 rounded-full px-3.5 py-2">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari lagu yang pernah diputar"
            className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian riwayat"
              className="text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Multi-select delete bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="px-4 pb-2 shrink-0">
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="tap-press w-full py-2.5 rounded-full bg-red-500/90 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus {selectedIds.size} item terpilih</span>
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-1 pb-40 space-y-5">
        {groups.length === 0 ? (
          <div className="auv-card rounded-[22px] p-8 text-center space-y-2 mt-4">
            <Clock className="w-8 h-8 text-blue-400 mx-auto" />
            <p className="text-sm font-bold text-[var(--text-primary)]">
              {query ? 'Riwayat tidak ditemukan' : 'Belum ada riwayat putar'}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {query
                ? `Tidak ada lagu cocok untuk "${query}".`
                : 'Putar lagu apa saja dan riwayatnya akan tersusun rapi per hari di sini.'}
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.dayKey} className="space-y-2">
              <div className="flex items-baseline justify-between px-0.5">
                <h3 className="text-[14px] font-extrabold text-[var(--text-primary)]">
                  {group.label}
                </h3>
                <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                  {formatTotalDurationId(group.totalSec)}
                </span>
              </div>
              <div className="auv-card rounded-[20px] p-1.5 space-y-0.5">
                {group.items.map((item) => {
                  const selected = selectedIds.has(item.entryId);
                  return (
                    <div
                      key={item.entryId}
                      className={`flex items-center gap-2.5 p-2 rounded-[14px] transition-colors ${
                        selected ? 'bg-[#1ed760]/12' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      {selectMode && (
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.entryId)}
                          aria-label={`Pilih ${item.title}`}
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                            selected
                              ? 'bg-[#1ed760] border-[#1ed760] text-[#051b0c]'
                              : 'border-white/30 bg-transparent'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (selectMode) {
                            toggleSelect(item.entryId);
                          } else {
                            const existing = allKnownTracks.find((t) => t.id === item.trackId);
                            onPlayHistoryTrack(existing || historyEntryToTrack(item));
                          }
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        {item.cover ? (
                          <img
                            src={item.cover}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-[10px] object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-[10px] bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                            <Music2 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                            {item.artist} · {formatTime(item.duration)}
                          </div>
                        </div>
                      </button>
                      {!selectMode && (
                        <button
                          type="button"
                          onClick={() => onOpenTrackMenu(item.trackId)}
                          aria-label={`Opsi untuk ${item.title}`}
                          className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
