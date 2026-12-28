import { LyricLine, Track } from '../types';

interface ITunesResult {
  trackId: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

const ACCENT_PALETTE: [string, string][] = [
  ['#1ed760', '#062614'],
  ['#3b82f6', '#0c1c3d'],
  ['#ff6b35', '#361509'],
  ['#8b5cf6', '#1e113d'],
  ['#ec4899', '#340b24'],
  ['#06b6d4', '#082c36'],
];

const searchCache = new Map<string, Track[]>();

export interface HomeCategory {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  query: string;
  icon: 'gamepad' | 'coffee' | 'flame' | 'sparkles' | 'zap' | 'moon';
  accent: string;
  badgeBg: string;
  grad: string;
}

export const HOME_CATEGORIES: HomeCategory[] = [
  {
    id: 'gaming',
    label: 'Main Game',
    shortLabel: 'Game',
    subtitle: 'Phonk, bass & beat pemacu adrenalin',
    query: 'phonk',
    icon: 'gamepad',
    accent: '#fb923c',
    badgeBg: 'bg-gradient-to-br from-orange-500 to-red-600',
    grad: 'from-orange-500/80 via-red-600/70 to-zinc-950',
  },
  {
    id: 'santai',
    label: 'Santai',
    shortLabel: 'Santai',
    subtitle: 'Lo-fi & musik adem buat rehat',
    query: 'lofi chill',
    icon: 'coffee',
    accent: '#22d3ee',
    badgeBg: 'bg-gradient-to-br from-cyan-400 to-teal-600',
    grad: 'from-cyan-500/75 via-teal-700/70 to-zinc-950',
  },
  {
    id: 'populer',
    label: 'Populer Indonesia',
    shortLabel: 'Populer ID',
    subtitle: 'Hits Indonesia yang lagi ramai diputar',
    query: 'pop indonesia',
    icon: 'flame',
    accent: '#1ed760',
    badgeBg: 'bg-gradient-to-br from-[#1ed760] to-emerald-700',
    grad: 'from-emerald-500/80 via-green-700/65 to-zinc-950',
  },
  {
    id: 'fokus',
    label: 'Fokus & Belajar',
    shortLabel: 'Fokus',
    subtitle: 'Piano & instrumental biar konsentrasi',
    query: 'piano study',
    icon: 'sparkles',
    accent: '#a78bfa',
    badgeBg: 'bg-gradient-to-br from-violet-500 to-indigo-700',
    grad: 'from-violet-500/80 via-indigo-800/70 to-zinc-950',
  },
  {
    id: 'olahraga',
    label: 'Olahraga & Energi',
    shortLabel: 'Olahraga',
    subtitle: 'Beat kencang buat gym & lari',
    query: 'workout edm',
    icon: 'zap',
    accent: '#fb7185',
    badgeBg: 'bg-gradient-to-br from-rose-500 to-red-700',
    grad: 'from-rose-500/80 via-red-800/70 to-zinc-950',
  },
  {
    id: 'malam',
    label: 'Malam & Galau',
    shortLabel: 'Galau',
    subtitle: 'Lagu galau & indie teman malam',
    query: 'galau indonesia',
    icon: 'moon',
    accent: '#f472b6',
    badgeBg: 'bg-gradient-to-br from-pink-500 to-purple-700',
    grad: 'from-pink-500/75 via-purple-800/70 to-zinc-950',
  },
];

export async function searchOnlineSongs(query: string, limit = 20): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const cacheKey = `${q.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.length > 0) return cached;

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    q
  )}&media=music&entity=song&limit=${limit}&country=ID`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Gagal terhubung ke pencarian lagu');
  }
  const data = (await res.json()) as { results?: ITunesResult[] };
  const items = Array.isArray(data.results) ? data.results : [];

  const seenIds = new Set<number>();
  const tracks: Track[] = items
    .filter((item) => {
      if (!item.trackName || !item.previewUrl || seenIds.has(item.trackId)) return false;
      seenIds.add(item.trackId);
      return true;
    })
    .map((item, idx) => {
      const [c1, c2] = ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
      const cover = item.artworkUrl100
        ? item.artworkUrl100.replace('100x100bb', '600x600bb')
        : '';
      const realDuration = item.trackTimeMillis
        ? Math.max(30, Math.round(item.trackTimeMillis / 1000))
        : 180;
      const title = item.trackName || 'Tanpa Judul';
      const artist = item.artistName || 'Artis';
      return {
        id: `it-${item.trackId}`,
        title,
        artist,
        mood: item.primaryGenreName || 'Musik',
        duration: realDuration,
        c1,
        c2,
        shape: idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect',
        cover,
        tag: 'baru' as const,
        audioUrl: item.previewUrl,
        previewUrl: item.previewUrl,
        isPreviewOnly: true,
        fullResolved: false,
        isCustom: true,
        synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
        lyrics: [
          { t: 0, text: `${title} — ${artist}` },
          { t: Math.round(realDuration * 0.25), text: item.collectionName ? `Album: ${item.collectionName}` : 'Memuat lirik & versi penuh...' },
          { t: Math.round(realDuration * 0.6), text: 'Ketuk ikon Lirik / Edit untuk tempel lirik .LRC tersinkron' },
        ],
      };
    });

  if (tracks.length > 0) {
    searchCache.set(cacheKey, tracks);
  }
  return tracks;
}

export interface FullTrackResolution {
  streamUrl: string;
  duration: number;
  source: string;
  isHls?: boolean;
  cover?: string;
}

const fullAudioCache = new Map<string, FullTrackResolution | null>();
const inflightFullAudio = new Map<string, Promise<FullTrackResolution | null>>();
const API_BASE = 'https://auvalys-studio.ai.studio';

export async function resolveFullTrackAudio(track: Track): Promise<FullTrackResolution | null> {
  if (!track.title) return null;
  // Already full audio (local MP3, resolved stream, or Audius full track)
  if (
    track.fullResolved &&
    track.audioUrl &&
    (track.audioUrl.startsWith('/api/full-audio/') || track.audioUrl.startsWith('blob:'))
  ) {
    return {
      streamUrl: track.audioUrl,
      duration: track.duration,
      source: 'cached',
      isHls: track.audioUrl.includes('.m3u8'),
      cover: track.cover,
    };
  }

  const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
  if (fullAudioCache.has(key)) {
    return fullAudioCache.get(key) || null;
  }
  const existing = inflightFullAudio.get(key);
  if (existing) return existing;

  const job = (async (): Promise<FullTrackResolution | null> => {
    try {
      const qs = new URLSearchParams({
        title: track.title,
        artist: track.artist,
        duration: String(track.duration || 0),
      });
      const res = await fetch(`${API_BASE}/api/full-audio/resolve?${qs.toString()}`);

      if (!res.ok) {
        fullAudioCache.set(key, null);
        return null;
      }
      const data = (await res.json()) as {
        found?: boolean;
        streamUrl?: string;
        duration?: number;
        source?: string;
        isHls?: boolean;
        cover?: string;
      };
      if (data.found && data.streamUrl) {
        const result: FullTrackResolution = {
          streamUrl: data.streamUrl.startsWith('/api/') ? `${API_BASE}${data.streamUrl}` : data.streamUrl,

          duration: data.duration || track.duration || 180,
          source: data.source || 'full',
          isHls: Boolean(data.isHls),
          cover: data.cover,
        };
        fullAudioCache.set(key, result);
        return result;
      }
      fullAudioCache.set(key, null);
      return null;
    } catch {
      return null;
    } finally {
      inflightFullAudio.delete(key);
    }
  })();

  inflightFullAudio.set(key, job);
  return job;
}

export interface ExtractedSpotifyPlaylist {
  name: string;
  type: 'playlist' | 'album' | 'track' | 'artist';
  url: string;
  embedUrl: string;
  cover: string;
  tracks: Track[];
}

export async function extractSpotifyPlaylist(url: string): Promise<ExtractedSpotifyPlaylist | null> {
  try {
    const res = await fetch(`/api/spotify/extract?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      type?: 'playlist' | 'album' | 'track' | 'artist';
      url?: string;
      embedUrl?: string;
      cover?: string;
      tracks?: Array<{
        id: string;
        title: string;
        artist: string;
        duration: number;
        previewUrl?: string;
        cover?: string;
      }>;
    };
    if (!data.url || !data.embedUrl) return null;

    const mappedTracks: Track[] = (data.tracks || []).map((item, idx) => {
      const [c1, c2] = ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
      const dur = Math.max(30, item.duration || 180);
      return {
        id: item.id || `sp-tr-${Date.now()}-${idx}`,
        title: item.title || `Lagu Spotify ${idx + 1}`,
        artist: item.artist || 'Spotify Artist',
        mood: 'Spotify',
        duration: dur,
        c1,
        c2,
        shape: idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect',
        cover: item.cover || data.cover || '',
        tag: 'baru',
        audioUrl: item.previewUrl || undefined,
        previewUrl: item.previewUrl || undefined,
        isPreviewOnly: true,
        fullResolved: false,
        isCustom: true,
        synth: { bpm: 114, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
        lyrics: [
          { t: 0, text: `${item.title} — ${item.artist}` },
          { t: Math.round(dur * 0.25), text: 'Lagu dari Playlist Spotify — sedang memuat lirik otomatis...' },
          { t: Math.round(dur * 0.6), text: 'Atur EQ, Keliling 8D, Kecepatan & Kunci Gitar di Audio FX' },
        ],
      };
    });

    return {
      name: data.name || 'Playlist Spotify',
      type: data.type || 'playlist',
      url: data.url,
      embedUrl: data.embedUrl,
      cover: data.cover || '',
      tracks: mappedTracks,
    };
  } catch {
    return null;
  }
}

export function parseLrcText(raw: string, fallbackDuration = 30): LyricLine[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const parsed: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    let match: RegExpExecArray | null;
    const timestamps: number[] = [];
    while ((match = timeRegex.exec(line)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const frac = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) / 1000 : 0;
      timestamps.push(min * 60 + sec + frac);
    }
    const text = line.replace(timeRegex, '').trim();
    if (!text) continue;
    if (timestamps.length > 0) {
      timestamps.forEach((t) => parsed.push({ t, text }));
    } else {
      parsed.push({ t: -1, text });
    }
  }

  // If plain text without timestamps, evenly distribute across duration
  const hasAnyTimestamp = parsed.some((p) => p.t >= 0);
  if (!hasAnyTimestamp) {
    const step = Math.max(2, fallbackDuration / Math.max(1, parsed.length));
    return parsed.map((p, i) => ({ t: Math.round(i * step * 10) / 10, text: p.text }));
  }

  return parsed
    .filter((p) => p.t >= 0)
    .sort((a, b) => a.t - b.t);
}

export const DISCOVERY_GENRES = [
  { id: 'pop-indo', label: 'Pop Indo', query: 'pop indonesia hits', grad: 'from-emerald-500/80 to-teal-900' },
  { id: 'lofi', label: 'Chill Lo-Fi', query: 'lofi chill beats', grad: 'from-blue-500/80 to-indigo-950' },
  { id: 'dj-remix', label: 'DJ & Remix', query: 'dj remix indonesia', grad: 'from-orange-500/80 to-rose-950' },
  { id: 'rnb', label: 'R&B Soul', query: 'rnb soul chill', grad: 'from-violet-500/80 to-purple-950' },
  { id: 'jpop', label: 'J-Pop', query: 'jpop anime opening', grad: 'from-pink-500/80 to-fuchsia-950' },
  { id: 'rock', label: 'Indo Rock', query: 'band rock indonesia', grad: 'from-red-500/80 to-stone-950' },
];

export interface FetchedLyricsResult {
  lines: LyricLine[];
  isSynced: boolean;
  found: boolean;
}

const lyricsCache = new Map<string, FetchedLyricsResult>();

function cleanLookupTitle(raw: string): string {
  return raw
    .replace(/\s*\((?:feat\.?|ft\.?|with|prod\.?|remix|version|ver\.?|remaster(?:ed)?|live|acoustic|sped up|slowed)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*-\s*(?:single|remaster(?:ed)?|radio edit|live|acoustic|remix).*$/i, '')
    .trim();
}

function cleanLookupArtist(raw: string): string {
  return raw.split(/[,&]| feat\.? | ft\.? /i)[0].trim();
}

interface LrcLibRecord {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export async function fetchRealLyrics(
  title: string,
  artist: string,
  fallbackDuration = 180
): Promise<FetchedLyricsResult> {
  const cleanTitle = cleanLookupTitle(title) || title.trim();
  const cleanArtist = cleanLookupArtist(artist) || artist.trim();
  const key = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;
  const cached = lyricsCache.get(key);
  if (cached) return cached;

  const parseRecord = (rec: LrcLibRecord | null | undefined): FetchedLyricsResult | null => {
    if (!rec) return null;
    if (rec.syncedLyrics && rec.syncedLyrics.trim()) {
      const parsed = parseLrcText(rec.syncedLyrics, fallbackDuration);
      if (parsed.length >= 2) {
        return { lines: parsed, isSynced: true, found: true };
      }
    }
    if (rec.plainLyrics && rec.plainLyrics.trim()) {
      const parsed = parseLrcText(rec.plainLyrics, Math.max(30, fallbackDuration));
      if (parsed.length >= 2) {
        return { lines: parsed, isSynced: false, found: true };
      }
    }
    return null;
  };

  try {
    // 1. Exact lookup first
    const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
      cleanArtist
    )}&track_name=${encodeURIComponent(cleanTitle)}`;
    const r1 = await fetch(getUrl);
    if (r1.ok) {
      const rec = (await r1.json()) as LrcLibRecord;
      const hit = parseRecord(rec);
      if (hit) {
        lyricsCache.set(key, hit);
        return hit;
      }
    }

    // 2. Fuzzy search fallback (prefer synced lyrics)
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
      `${cleanTitle} ${cleanArtist}`
    )}`;
    const r2 = await fetch(searchUrl);
    if (r2.ok) {
      const list = (await r2.json()) as LrcLibRecord[];
      if (Array.isArray(list) && list.length > 0) {
        const syncedFirst = list.find((item) => item.syncedLyrics && item.syncedLyrics.trim());
        const hit = parseRecord(syncedFirst || list[0]);
        if (hit) {
          lyricsCache.set(key, hit);
          return hit;
        }
      }
    }
  } catch {
    // Network error — return not found gracefully
  }

  const miss: FetchedLyricsResult = { lines: [], isSynced: false, found: false };
  lyricsCache.set(key, miss);
  return miss;
}
