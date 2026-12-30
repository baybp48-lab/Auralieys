import { LyricLine, Track } from '../types';
import { apiUrl, isFullAudioUrl, isPreviewAudioUrl, resolveStreamUrl } from './apiConfig';

function getFetchCredentials(url: string): RequestCredentials {
  if (!/^https?:\/\//i.test(url) || typeof window === 'undefined') return 'same-origin';
  try {
    return new URL(url, window.location.href).origin === window.location.origin
      ? 'same-origin'
      : 'include';
  } catch {
    return 'same-origin';
  }
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      credentials: getFetchCredentials(url),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

const FULL_AUDIO_BLOB_CACHE_MAX = 10;
const fullAudioBlobCache = new Map<string, string>();
const inflightFullAudioBlob = new Map<string, Promise<string | null>>();

export function getCachedFullAudioBlobUrl(streamUrl?: string): string | null {
  if (!streamUrl) return null;
  const resolved = resolveStreamUrl(streamUrl);
  if (resolved.startsWith('blob:')) return resolved;
  return fullAudioBlobCache.get(resolved) || null;
}

export async function fetchFullAudioBlobUrl(
  streamUrl: string,
  options?: { skipCache?: boolean }
): Promise<string | null> {
  if (!streamUrl) return null;
  const resolved = resolveStreamUrl(streamUrl);
  if (resolved.startsWith('blob:')) return resolved;
  if (!isFullAudioUrl(resolved)) return null;

  if (!options?.skipCache) {
    const cached = fullAudioBlobCache.get(resolved);
    if (cached) return cached;
    const inflight = inflightFullAudioBlob.get(resolved);
    if (inflight) return inflight;
  }

  const job = (async (): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(resolved, 35000);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.includes('text/html') || ct.includes('text/plain') || ct.includes('application/json')) {
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, res.status === 429 ? 1100 : 450));
            continue;
          }
          return null;
        }
        const blob = await res.blob();
        if (blob.size < 16384) {
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 450));
            continue;
          }
          return null;
        }
        const mime = ct.includes('mpeg') ? 'audio/mpeg' : blob.type && blob.type.startsWith('audio/') ? blob.type : 'audio/mp4';
        const typedBlob = blob.type === mime ? blob : new Blob([blob], { type: mime });
        const blobUrl = URL.createObjectURL(typedBlob);
        if (fullAudioBlobCache.size >= FULL_AUDIO_BLOB_CACHE_MAX) {
          const oldestKey = fullAudioBlobCache.keys().next().value;
          if (oldestKey) {
            const oldUrl = fullAudioBlobCache.get(oldestKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            fullAudioBlobCache.delete(oldestKey);
          }
        }
        fullAudioBlobCache.set(resolved, blobUrl);
        return blobUrl;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 350));
          continue;
        }
        return null;
      }
    }
    return null;
  })().finally(() => {
    inflightFullAudioBlob.delete(resolved);
  });

  inflightFullAudioBlob.set(resolved, job);
  return job;
}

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

const communityPlaylistCache = new Map<string, Track[]>();

export async function loadCommunityPlaylistTracks(
  playlistId: string,
  seedQueries: string[],
  baseTracks: Track[],
  targetCount = 100
): Promise<Track[]> {
  const cached = communityPlaylistCache.get(playlistId);
  if (cached && cached.length >= Math.min(50, targetCount)) {
    return cached;
  }
  const desired = Math.max(60, Math.min(130, targetCount));
  const queries = seedQueries.filter((q) => q.trim().length > 0);
  const perQuery = queries.length <= 1 ? Math.min(125, desired) : Math.min(100, Math.ceil(desired * 0.85));

  const results = await Promise.all(
    queries.map((q) => searchOnlineSongs(q, perQuery).catch(() => [] as Track[]))
  );

  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: Track[] = [];
  const pushUnique = (t: Track) => {
    const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
    if (seenIds.has(t.id) || seenKeys.has(key)) return;
    seenIds.add(t.id);
    seenKeys.add(key);
    merged.push(t);
  };

  baseTracks.forEach(pushUnique);
  // Interleave results from each query for rich variety
  const maxLen = Math.max(0, ...results.map((r) => r.length));
  for (let i = 0; i < maxLen && merged.length < desired; i++) {
    for (const batch of results) {
      if (batch[i] && merged.length < desired) {
        pushUnique(batch[i]);
      }
    }
  }

  if (merged.length > 0) {
    communityPlaylistCache.set(playlistId, merged);
  }
  return merged;
}

export interface FullTrackResolution {
  streamUrl: string;
  duration: number;
  source: string;
  isHls?: boolean;
  cover?: string;
}

interface FullAudioCacheEntry {
  result: FullTrackResolution | null;
  at: number;
}

const FULL_AUDIO_HIT_TTL_MS = 30 * 60 * 1000;
const FULL_AUDIO_MISS_TTL_MS = 4 * 1000;
const fullAudioCache = new Map<string, FullAudioCacheEntry>();
const inflightFullAudio = new Map<string, Promise<FullTrackResolution | null>>();

export interface ResolveFullAudioOptions {
  skipCache?: boolean;
  excludeIds?: string[];
}

export function extractFullAudioSourceId(url?: string): string | null {
  if (!url) return null;
  const direct = url.match(/\/api\/full-audio\/stream\/([0-9]+)/);
  if (direct?.[1]) return direct[1];
  const hls = url.match(/\/api\/full-audio\/hls\/([0-9]+)\//);
  if (hls?.[1]) return hls[1];
  const prog = url.match(/\/api\/full-audio\/prog\/([0-9]+)/);
  if (prog?.[1]) return prog[1];
  const aud = url.match(/\/api\/full-audio\/audius\/([a-zA-Z0-9_-]+)/);
  if (aud?.[1]) return aud[1];
  const sf = url.match(/\/api\/full-audio\/soundfreely\/([a-zA-Z0-9-]+)/);
  if (sf?.[1]) return sf[1];
  return null;
}

export async function resolveFullTrackAudio(
  track: Track,
  options?: ResolveFullAudioOptions
): Promise<FullTrackResolution | null> {
  if (!track.title) return null;
  const skipCache = Boolean(options?.skipCache);
  const excludeIds = (options?.excludeIds || []).filter(Boolean);

  // Already full audio (local MP3, resolved stream, or Audius full track) unless retrying
  if (
    !skipCache &&
    excludeIds.length === 0 &&
    track.fullResolved &&
    !isPreviewAudioUrl(track.audioUrl) &&
    isFullAudioUrl(track.audioUrl) &&
    track.audioUrl
  ) {
    return {
      streamUrl: resolveStreamUrl(track.audioUrl),
      duration: track.duration,
      source: 'cached',
      isHls: track.audioUrl.includes('.m3u8'),
      cover: track.cover,
    };
  }

  const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
  if (!skipCache && excludeIds.length === 0) {
    const cached = fullAudioCache.get(key);
    if (cached) {
      const ttl = cached.result ? FULL_AUDIO_HIT_TTL_MS : FULL_AUDIO_MISS_TTL_MS;
      if (Date.now() - cached.at < ttl) {
        return cached.result;
      }
      fullAudioCache.delete(key);
    }
    const existing = inflightFullAudio.get(key);
    if (existing) return existing;
  }

  const job = (async (): Promise<FullTrackResolution | null> => {
    const qs = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      duration: String(track.duration > 40 ? track.duration : 0),
    });
    if (skipCache) qs.set('skipCache', '1');
    if (excludeIds.length > 0) qs.set('exclude', excludeIds.join(','));
    const relPath = `/api/full-audio/resolve?${qs.toString()}`;
    const primaryUrl = apiUrl(relPath);
    const urlsToTry = primaryUrl === relPath ? [primaryUrl, primaryUrl] : [primaryUrl, relPath, relPath];

    for (let attempt = 0; attempt < urlsToTry.length; attempt++) {
      try {
        const res = await fetchWithTimeout(urlsToTry[attempt], 22000);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.includes('text/html') || ct.includes('text/plain')) {
          if (attempt < urlsToTry.length - 1) {
            await new Promise((r) => window.setTimeout(r, res.status === 429 ? 1000 : 450));
            continue;
          }
          if (excludeIds.length === 0) fullAudioCache.set(key, { result: null, at: Date.now() });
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
        if (data.found && data.streamUrl && !isPreviewAudioUrl(data.streamUrl)) {
          const result: FullTrackResolution = {
            streamUrl: resolveStreamUrl(data.streamUrl),
            duration: data.duration || track.duration || 180,
            source: data.source || 'full',
            isHls: Boolean(data.isHls),
            cover: data.cover,
          };
          if (excludeIds.length === 0) fullAudioCache.set(key, { result, at: Date.now() });
          return result;
        }
        if (excludeIds.length === 0) fullAudioCache.set(key, { result: null, at: Date.now() });
        return null;
      } catch {
        if (attempt < urlsToTry.length - 1) {
          await new Promise((r) => window.setTimeout(r, 350));
          continue;
        }
        return null;
      }
    }
    return null;
  })().finally(() => {
    if (!skipCache && excludeIds.length === 0) {
      inflightFullAudio.delete(key);
    }
  });

  if (!skipCache && excludeIds.length === 0) {
    inflightFullAudio.set(key, job);
  }
  return job;
}

export interface SpotifyCoverLookupItem {
  id: string;
  spotifyTrackId?: string;
  title: string;
  artist: string;
}

export async function fetchSpotifyTrackCovers(
  items: SpotifyCoverLookupItem[],
  onBatch: (covers: Record<string, string>) => void
): Promise<void> {
  if (!items.length) return;
  const CHUNK_SIZE = 12;
  const chunks: SpotifyCoverLookupItem[][] = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    chunks.push(items.slice(i, i + CHUNK_SIZE));
  }

  let cursor = 0;
  const runners = Array.from({ length: Math.min(2, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor++];
      try {
        const res = await fetch(apiUrl('/api/spotify/covers'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk }),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { covers?: Record<string, string> };
        if (json.covers && Object.keys(json.covers).length > 0) {
          onBatch(json.covers);
        }
      } catch {
        // continue with remaining chunks
      }
    }
  });
  await Promise.allSettled(runners);
}

export interface ExtractedYouTubePlaylist {
  name: string;
  type: 'playlist' | 'album' | 'track' | 'video';
  url: string;
  embedUrl: string;
  cover: string;
  totalTracks?: number;
  pendingCoverItems?: SpotifyCoverLookupItem[];
  tracks: Track[];
}

export function parseYouTubeMusicInput(input: string): {
  type: 'playlist' | 'video' | 'album';
  id: string;
  embedUrl: string;
} | null {
  const raw = input.trim();
  if (!raw) return null;

  const listMatch = raw.match(/(?:(?:music|m|www)\.)?(?:youtube\.com|youtu\.be)\/.*[?&]list=([a-zA-Z0-9_-]+)/i);
  if (listMatch && listMatch[1].length >= 6) {
    const id = listMatch[1].replace(/^VL(?=PL|OLAK|RD|UU|FL|LL)/i, '');
    return {
      type: 'playlist',
      id,
      embedUrl: `https://www.youtube.com/embed/videoseries?list=${id}&autoplay=1&mute=1&playsinline=1`,
    };
  }

  const watchMatch = raw.match(/(?:(?:music|m|www)\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)([a-zA-Z0-9_-]{10,14})|youtu\.be\/([a-zA-Z0-9_-]{10,14})/i);
  if (watchMatch) {
    const id = watchMatch[1] || watchMatch[2];
    return {
      type: 'video',
      id,
      embedUrl: `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
    };
  }

  if (/^[a-zA-Z0-9_-]{10,14}$/.test(raw)) {
    return {
      type: 'video',
      id: raw,
      embedUrl: `https://www.youtube.com/embed/${raw}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
    };
  }

  return null;
}

export async function getYouTubeMusicRecommendations(): Promise<Array<{
  id: string;
  title: string;
  artist: string;
  duration: number;
  cover: string;
  audioUrl: string;
  previewUrl: string;
  videoUrl: string;
  embedUrl: string;
  mood: string;
  isYouTubeMusic: boolean;
}>> {
  return [
    {
      id: 'yt-rec-komang',
      title: 'Komang (Official Music Video)',
      artist: 'Raim Laode',
      duration: 223,
      cover: 'https://i.ytimg.com/vi/vl_3mZx88zw/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/49/a4/63/49a4632e-ed7d-a68f-811b-aaad7b6f8249/mzaf_14945182221016939725.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/49/a4/63/49a4632e-ed7d-a68f-811b-aaad7b6f8249/mzaf_14945182221016939725.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=vl_3mZx88zw',
      embedUrl: 'https://www.youtube.com/embed/vl_3mZx88zw?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Pop Indonesia · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-tulus',
      title: 'Hati-Hati di Jalan (Official Music Video)',
      artist: 'Tulus',
      duration: 242,
      cover: 'https://i.ytimg.com/vi/9II3OGZETo4/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/bb/50/cd/bb50cd11-dbbc-f84e-1244-f1b786af7ab4/mzaf_15441108959417505948.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/bb/50/cd/bb50cd11-dbbc-f84e-1244-f1b786af7ab4/mzaf_15441108959417505948.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=9II3OGZETo4',
      embedUrl: 'https://www.youtube.com/embed/9II3OGZETo4?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Pop Indonesia · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-gala',
      title: 'Gala Bunga Matahari (Official Video)',
      artist: 'Sal Priadi',
      duration: 210,
      cover: 'https://i.ytimg.com/vi/AQpEIZ8dNcU/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/f2/7c/a1/f27ca1f0-12a3-a7c4-4158-97491a2f1efd/mzaf_7079244332144273794.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/f2/7c/a1/f27ca1f0-12a3-a7c4-4158-97491a2f1efd/mzaf_7079244332144273794.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=AQpEIZ8dNcU',
      embedUrl: 'https://www.youtube.com/embed/AQpEIZ8dNcU?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Indie Pop · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-sial',
      title: 'Sial (Official Music Video)',
      artist: 'Mahalini',
      duration: 244,
      cover: 'https://i.ytimg.com/vi/QSWYyoF79oE/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/91/80/9d/91809d97-35d2-8531-cf14-fad1b9350d83/mzaf_13487711256406210167.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/91/80/9d/91809d97-35d2-8531-cf14-fad1b9350d83/mzaf_13487711256406210167.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=QSWYyoF79oE',
      embedUrl: 'https://www.youtube.com/embed/QSWYyoF79oE?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Galau Pop · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-kupu',
      title: 'Kupu - Kupu (Official Music Video)',
      artist: 'Tiara Andini',
      duration: 242,
      cover: 'https://i.ytimg.com/vi/SxQEiq4NZqk/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/aa/9c/8b/aa9c8bde-3124-8d3f-94ef-0b6212b399f2/mzaf_5375182623788692896.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/aa/9c/8b/aa9c8bde-3124-8d3f-94ef-0b6212b399f2/mzaf_5375182623788692896.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=SxQEiq4NZqk',
      embedUrl: 'https://www.youtube.com/embed/SxQEiq4NZqk?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Pop Ceria · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-synth',
      title: 'Neon Synthwave Night Drive (Live Radio)',
      artist: 'Lofi Girl Synthwave',
      duration: 215,
      cover: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/bd/b8/28/bdb828dd-850d-cc23-d505-eb732924a31d/mzaf_11930869156490308194.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/bd/b8/28/bdb828dd-850d-cc23-d505-eb732924a31d/mzaf_11930869156490308194.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=4xDzrJKXOOY',
      embedUrl: 'https://www.youtube.com/embed/4xDzrJKXOOY?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Gaming & Synth · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-lofi',
      title: 'Chill Lo-Fi Beats to Relax & Study',
      artist: 'Lofi Girl',
      duration: 237,
      cover: 'https://i.ytimg.com/vi/rFZHOHl-L8A/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview112/v4/32/31/d6/3231d60c-cfc9-4822-fdfb-d7e6b67cbdcc/mzaf_411373683133964819.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview112/v4/32/31/d6/3231d60c-cfc9-4822-fdfb-d7e6b67cbdcc/mzaf_411373683133964819.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=rFZHOHl-L8A',
      embedUrl: 'https://www.youtube.com/embed/rFZHOHl-L8A?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Fokus Belajar · YouTube Music',
      isYouTubeMusic: true,
    },
    {
      id: 'yt-rec-ed',
      title: 'Shape of You (Official Music Video)',
      artist: 'Ed Sheeran',
      duration: 233,
      cover: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
      audioUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/dd/c3/ae/ddc3aeb1-33dc-73a6-042b-c7d9cd901133/mzaf_2813691836424404100.plus.aac.p.m4a',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/dd/c3/ae/ddc3aeb1-33dc-73a6-042b-c7d9cd901133/mzaf_2813691836424404100.plus.aac.p.m4a',
      videoUrl: 'https://www.youtube.com/watch?v=JGwWNGJdvx8',
      embedUrl: 'https://www.youtube.com/embed/JGwWNGJdvx8?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1',
      mood: 'Global Pop · YouTube Music',
      isYouTubeMusic: true,
    },
  ];
}

const ytSearchCache = new Map<string, Track[]>();

export async function searchYouTubeMusic(query: string, limit = 12): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const cacheKey = `${q.toLowerCase()}::${limit}`;
  const cached = ytSearchCache.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      apiUrl(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=${limit}`)
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      tracks?: Array<{
        id: string;
        title: string;
        artist: string;
        duration?: number;
        cover?: string;
        audioUrl?: string;
        previewUrl?: string;
        videoUrl?: string;
        embedUrl?: string;
        isYouTubeMusic?: boolean;
      }>;
    };
    const mapped = (json.tracks || []).map((tr, i) =>
      mapRawExtractedTrack(
        {
          ...tr,
          isYouTubeMusic: true,
          fullResolved: false,
        },
        i,
        'YouTube Music'
      )
    );
    if (mapped.length > 0) {
      ytSearchCache.set(cacheKey, mapped);
    }
    return mapped;
  } catch {
    return [];
  }
}

function mapRawExtractedTrack(raw: {
  id: string;
  title: string;
  artist: string;
  duration?: number;
  cover?: string;
  audioUrl?: string;
  previewUrl?: string;
  videoUrl?: string;
  embedUrl?: string;
  isYouTubeMusic?: boolean;
  fullResolved?: boolean;
}, idx: number, moodLabel: string): Track {
  const [c1, c2] = ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
  const dur = Math.max(30, Number(raw.duration) || 195);
  return {
    id: raw.id,
    title: raw.title,
    artist: raw.artist,
    mood: moodLabel,
    duration: dur,
    c1,
    c2,
    shape: idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect',
    cover: raw.cover || '',
    tag: 'baru',
    audioUrl: raw.audioUrl || raw.previewUrl || undefined,
    previewUrl: raw.previewUrl || raw.audioUrl || undefined,
    videoUrl: raw.videoUrl,
    embedUrl: raw.embedUrl,
    mediaViewMode: raw.isYouTubeMusic ? 'video' : undefined,
    isYouTubeMusic: Boolean(raw.isYouTubeMusic),
    isPreviewOnly: !raw.fullResolved,
    fullResolved: Boolean(raw.fullResolved),
    isCustom: true,
    synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
    lyrics: [
      { t: 0, text: `${raw.title} — ${raw.artist}` },
      { t: Math.round(dur * 0.25), text: raw.isYouTubeMusic ? 'Ketuk tombol Gambar/Video untuk beralih tampilan' : 'Siap diputar dengan Equalizer & Efek Zynova' },
    ],
  };
}

export async function extractYouTubeMusicPlaylist(inputUrl: string): Promise<ExtractedYouTubePlaylist | null> {
  const parsed = parseYouTubeMusicInput(inputUrl);
  if (!parsed) return null;

  try {
    const res = await fetch(apiUrl(`/api/youtube/extract?url=${encodeURIComponent(inputUrl.trim())}`));
    if (res.ok) {
      const json = (await res.json()) as {
        name?: string;
        type?: 'playlist' | 'video';
        url?: string;
        embedUrl?: string;
        cover?: string;
        tracks?: Array<{
          id: string;
          title: string;
          artist: string;
          duration?: number;
          cover?: string;
          audioUrl?: string;
          previewUrl?: string;
          videoUrl?: string;
          embedUrl?: string;
          isYouTubeMusic?: boolean;
          fullResolved?: boolean;
        }>;
      };
      const mapped = (json.tracks || []).map((tr, i) =>
        mapRawExtractedTrack(
          {
            ...tr,
            isYouTubeMusic: true,
            fullResolved: Boolean(tr.fullResolved || (tr.audioUrl && tr.audioUrl.includes('/api/full-audio/'))),
          },
          i,
          'YouTube Music'
        )
      );
      if (mapped.length > 0) {
        const resolvedType: 'playlist' | 'video' =
          json.type === 'playlist' || mapped.length > 1
            ? 'playlist'
            : json.type === 'video' || parsed.type === 'video'
            ? 'video'
            : 'playlist';
        return {
          name: json.name || 'YouTube Music',
          type: resolvedType,
          url: json.url || inputUrl.trim(),
          embedUrl: json.embedUrl || parsed.embedUrl,
          cover: json.cover || mapped[0]?.cover || '',
          totalTracks: mapped.length,
          tracks: mapped,
        };
      }
    }
  } catch {
    // fallback below
  }

  if (parsed.type === 'video') {
    const fallbackVid: Track = mapRawExtractedTrack(
      {
        id: `yt-vid-${parsed.id}`,
        title: `YouTube Video (${parsed.id})`,
        artist: 'YouTube Music',
        duration: 210,
        cover: `https://i.ytimg.com/vi/${parsed.id}/hqdefault.jpg`,
        videoUrl: `https://www.youtube.com/watch?v=${parsed.id}`,
        embedUrl: parsed.embedUrl,
        isYouTubeMusic: true,
      },
      0,
      'YouTube Music · Video'
    );
    return {
      name: `YouTube Video (${parsed.id})`,
      type: 'video',
      url: `https://www.youtube.com/watch?v=${parsed.id}`,
      embedUrl: parsed.embedUrl,
      cover: fallbackVid.cover,
      tracks: [fallbackVid],
    };
  }

  // Fallback for synthetic mixes / offline playlist extraction: pull real playable songs + YT recs
  const recs = await getYouTubeMusicRecommendations();
  let extraOnline: Track[] = [];
  try {
    extraOnline = await searchOnlineSongs('pop indonesia hits', 35);
  } catch {
    extraOnline = [];
  }
  const ytTracks: Track[] = recs.map((rec, idx) =>
    mapRawExtractedTrack(rec, idx, rec.mood)
  );
  const combined = [...ytTracks, ...extraOnline.filter((t) => !ytTracks.some((y) => y.id === t.id))];

  return {
    name: `YouTube Music Mix (${parsed.id.slice(0, 10)})`,
    type: 'playlist',
    url: `https://music.youtube.com/playlist?list=${parsed.id}`,
    embedUrl: parsed.embedUrl,
    cover: combined[0]?.cover || '',
    tracks: combined,
  };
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

export async function extractSpotifyPlaylist(inputUrl: string): Promise<ExtractedYouTubePlaylist | null> {
  try {
    const res = await fetch(apiUrl(`/api/spotify/extract?url=${encodeURIComponent(inputUrl.trim())}`));
    if (!res.ok) return null;
    const json = (await res.json()) as {
      name?: string;
      type?: 'playlist' | 'album' | 'track' | 'artist';
      url?: string;
      embedUrl?: string;
      cover?: string;
      totalTracks?: number;
      tracks?: Array<{
        id: string;
        spotifyTrackId?: string;
        title: string;
        artist: string;
        duration?: number;
        previewUrl?: string;
        cover?: string;
        hasOwnCover?: boolean;
      }>;
    };
    const rawTracks = json.tracks || [];
    const pendingCoverItems: SpotifyCoverLookupItem[] = [];
    const tracks = rawTracks.map((tr, i) => {
      if (!tr.hasOwnCover) {
        pendingCoverItems.push({
          id: tr.id,
          spotifyTrackId: tr.spotifyTrackId,
          title: tr.title,
          artist: tr.artist,
        });
      }
      return mapRawExtractedTrack(
        {
          ...tr,
          cover: tr.cover || '',
          audioUrl: tr.previewUrl || undefined,
          isYouTubeMusic: false,
          fullResolved: false,
        },
        i,
        'Spotify'
      );
    });
    return {
      name: json.name || 'Spotify Playlist',
      type: json.type === 'album' ? 'album' : json.type === 'track' ? 'track' : 'playlist',
      url: json.url || inputUrl.trim(),
      embedUrl: json.embedUrl || '',
      cover: json.cover || tracks.find((t) => t.cover)?.cover || '',
      totalTracks: json.totalTracks || tracks.length,
      pendingCoverItems,
      tracks,
    };
  } catch {
    return null;
  }
}

export async function extractUniversalMusicLink(inputUrl: string): Promise<{
  name: string;
  type: 'playlist' | 'album' | 'track' | 'video';
  url: string;
  embedUrl: string;
  cover: string;
  totalTracks?: number;
  pendingCoverItems?: SpotifyCoverLookupItem[];
  tracks: Track[];
  sourceKind: 'youtube' | 'spotify' | 'link';
} | null> {
  const raw = inputUrl.trim();
  if (!raw) return null;

  // 1. Detect YouTube / YouTube Music
  if (/(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(raw) || /^[a-zA-Z0-9_-]{10,14}$/.test(raw)) {
    const yt = await extractYouTubeMusicPlaylist(raw);
    if (yt) return { ...yt, sourceKind: 'youtube' };
  }

  // 2. Detect Spotify URL or URI
  if (/open\.spotify\.com|^spotify:/i.test(raw)) {
    const sp = await extractSpotifyPlaylist(raw);
    if (sp) return { ...sp, sourceKind: 'spotify' };
  }

  // 3. Any other music link (spotify.link, spoti.fi, SoundCloud sets/tracks, Apple Music, MP3/M4A/WAV, webpage)
  try {
    const res = await fetch(apiUrl(`/api/link/inspect?url=${encodeURIComponent(raw)}`));
    if (res.ok) {
      const json = (await res.json()) as {
        name?: string;
        type?: 'playlist' | 'album' | 'track' | 'video';
        url?: string;
        embedUrl?: string;
        cover?: string;
        totalTracks?: number;
        sourceKind?: 'youtube' | 'spotify' | 'link';
        tracks?: Array<{
          id: string;
          spotifyTrackId?: string;
          title: string;
          artist: string;
          duration?: number;
          cover?: string;
          hasOwnCover?: boolean;
          audioUrl?: string;
          previewUrl?: string;
          videoUrl?: string;
          embedUrl?: string;
          isYouTubeMusic?: boolean;
          fullResolved?: boolean;
        }>;
      };
      const sourceKind: 'youtube' | 'spotify' | 'link' =
        json.sourceKind === 'youtube' || json.sourceKind === 'spotify'
          ? json.sourceKind
          : 'link';
      const pendingCoverItems: SpotifyCoverLookupItem[] = [];
      const tracks = (json.tracks || []).map((tr, i) => {
        if (sourceKind === 'spotify' && !tr.hasOwnCover) {
          pendingCoverItems.push({
            id: tr.id,
            spotifyTrackId: tr.spotifyTrackId,
            title: tr.title,
            artist: tr.artist,
          });
        }
        return mapRawExtractedTrack(
          {
            ...tr,
            audioUrl: tr.audioUrl || tr.previewUrl || undefined,
            isYouTubeMusic: Boolean(tr.isYouTubeMusic || sourceKind === 'youtube'),
            fullResolved: Boolean(
              tr.fullResolved || (tr.audioUrl && tr.audioUrl.includes('/api/full-audio/'))
            ),
          },
          i,
          sourceKind === 'youtube'
            ? 'YouTube Music'
            : sourceKind === 'spotify'
            ? 'Spotify'
            : 'Tautan Musik'
        );
      });
      if (tracks.length > 0) {
        const resolvedType: 'playlist' | 'album' | 'track' | 'video' =
          json.type === 'playlist' || json.type === 'album' || tracks.length > 1
            ? json.type === 'album'
              ? 'album'
              : 'playlist'
            : json.type === 'video'
            ? 'video'
            : 'track';
        return {
          name: json.name || tracks[0].title,
          type: resolvedType,
          url: json.url || raw,
          embedUrl: json.embedUrl || '',
          cover: json.cover || tracks.find((t) => t.cover)?.cover || '',
          totalTracks: json.totalTracks || tracks.length,
          pendingCoverItems: pendingCoverItems.length > 0 ? pendingCoverItems : undefined,
          tracks,
          sourceKind,
        };
      }
    }
  } catch {
    // fallback if direct audio URL offline/unproxied
  }

  if (/^https?:\/\/.+\.(mp3|m4a|wav|ogg|aac|flac|m3u8)(\?.*)?$/i.test(raw)) {
    const fileTitle = decodeURIComponent(raw.split('?')[0].split('/').pop() || 'Audio Tautan').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const tr = mapRawExtractedTrack(
      {
        id: `lnk-${Date.now()}`,
        title: fileTitle || 'Audio Tautan',
        artist: 'Tautan Langsung',
        duration: 210,
        audioUrl: raw,
        fullResolved: true,
        isYouTubeMusic: false,
      },
      0,
      'Tautan Audio'
    );
    return {
      name: tr.title,
      type: 'track',
      url: raw,
      embedUrl: '',
      cover: '',
      tracks: [tr],
      sourceKind: 'link',
    };
  }

  return null;
}

const SF_SLEEVE_PALETTES: Record<string, [string, string]> = {
  'sleeve/lilac': ['#a78bfa', '#1e113d'],
  'sleeve/clay': ['#f59e0b', '#3a1a0d'],
  'sleeve/sky': ['#38bdf8', '#082c3d'],
  'sleeve/pink': ['#f472b6', '#3b0d28'],
  'sleeve/night': ['#1ed760', '#071d14'],
};

function escapeSvgText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSoundFreelyCover(title: string, coverColor: string): string {
  const [c1, c2] = SF_SLEEVE_PALETTES[coverColor] || ['#1ed760', '#091f17'];
  const safeTitle = escapeSvgText(title.slice(0, 22));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="512" height="512" rx="48" fill="url(#g)"/><circle cx="256" cy="224" r="118" fill="rgba(8,10,16,0.45)" stroke="rgba(255,255,255,0.28)" stroke-width="4"/><circle cx="256" cy="224" r="40" fill="rgba(255,255,255,0.22)"/><circle cx="256" cy="224" r="14" fill="#ffffff"/><text x="256" y="402" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="800" fill="#ffffff">${safeTitle}</text><text x="256" y="438" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="16" font-weight="600" fill="rgba(255,255,255,0.78)">SOUNDFREELY · FULL MP3</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const soundFreelyCache = new Map<string, Track[]>();

export async function fetchSoundFreelyLofiTracks(q = 'lofi', limit = 5): Promise<Track[]> {
  const cleanQ = q.trim() || 'lofi';
  const cleanLimit = Math.max(1, Math.min(20, Math.round(limit)));
  const cacheKey = `${cleanQ.toLowerCase()}::${cleanLimit}`;
  const cached = soundFreelyCache.get(cacheKey);
  if (cached && cached.length > 0) return cached;

  const res = await fetchWithTimeout(
    apiUrl(`/api/full-audio/soundfreely/tracks?q=${encodeURIComponent(cleanQ)}&limit=${cleanLimit}`),
    12000
  );
  if (!res.ok) {
    throw new Error('Gagal memuat sumber audio uji coba SoundFreely');
  }
  const json = (await res.json()) as {
    tracks?: Array<{
      id: string;
      slug: string;
      title: string;
      artist: string;
      duration: number;
      coverColor?: string;
      mood?: string;
      credit?: string;
      audioUrl: string;
    }>;
  };
  const items = Array.isArray(json.tracks) ? json.tracks : [];
  const mapped: Track[] = items.map((tr, idx) => {
    const [c1, c2] = SF_SLEEVE_PALETTES[tr.coverColor || ''] || ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
    const dur = Math.max(30, Number(tr.duration) || 120);
    const streamPath = tr.audioUrl || `/api/full-audio/soundfreely/${encodeURIComponent(tr.slug)}`;
    return {
      id: tr.id || `sf-${tr.slug}`,
      title: tr.title || tr.slug,
      artist: tr.artist || 'SoundFreely',
      mood: `${tr.mood || 'Lo-fi & Chill'} · MP3 Penuh`,
      duration: dur,
      c1,
      c2,
      shape: idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect',
      cover: buildSoundFreelyCover(tr.title || tr.slug, tr.coverColor || ''),
      tag: 'baru' as const,
      audioUrl: streamPath,
      previewUrl: undefined,
      isPreviewOnly: false,
      fullResolved: true,
      isCustom: true,
      isYouTubeMusic: false,
      synth: { bpm: 84, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
      lyrics: [
        { t: 0, text: `${tr.title} — ${tr.artist || 'SoundFreely'}` },
        { t: 15, text: tr.credit || 'Sumber audio uji coba SoundFreely (version=full)' },
        { t: 32, text: 'Melewati batas 30 detik — memutar MP3 penuh sampai akhir' },
        { t: Math.max(45, Math.round(dur * 0.7)), text: 'Auvalys Studio · Verifikasi pemutaran penuh aktif' },
      ],
    };
  });

  if (mapped.length > 0) {
    soundFreelyCache.set(cacheKey, mapped);
  }
  return mapped;
}



