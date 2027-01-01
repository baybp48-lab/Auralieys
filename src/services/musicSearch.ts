import { LyricLine, Track } from '../types';
import {
  apiUrl,
  FALLBACK_NATIVE_API_BASE,
  isFullAudioUrl,
  isNativeCapacitorRuntime,
  isPreviewAudioUrl,
  resolveStreamUrl,
} from './apiConfig';
import { logAudioDiagnostic } from './audioDiagnostics';

function getFetchCredentials(url: string): RequestCredentials {
  if (!/^https?:\/\//i.test(url) || typeof window === 'undefined') return 'same-origin';
  try {
    return new URL(url, window.location.href).origin === window.location.origin
      ? 'same-origin'
      : 'omit';
  } catch {
    return 'omit';
  }
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  init?: RequestInit
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      credentials: getFetchCredentials(url),
      redirect: 'follow',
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
  options?: { skipCache?: boolean; trackTitle?: string }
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

  const label = options?.trackTitle || 'Audio Stream';
  const job = (async (): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(resolved, 35000);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const isCookieGate =
          ct.includes('text/html') || (res.redirected && res.url.includes('__cookie_check'));
        if (!res.ok || isCookieGate || ct.includes('text/plain') || ct.includes('application/json')) {
          if (attempt === 1) {
            logAudioDiagnostic({
              trackTitle: label,
              stage: 'stream',
              status: res.status,
              contentType: ct || 'unknown',
              url: resolved,
              detail: isCookieGate
                ? 'Stream dialihkan ke halaman autentikasi/cookie backend'
                : `Gagal mengambil stream penuh (HTTP ${res.status})`,
            });
          }
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, res.status === 429 ? 1100 : 450));
            continue;
          }
          return null;
        }
        const blob = await res.blob();
        if (blob.size < 16384) {
          if (attempt === 1) {
            logAudioDiagnostic({
              trackTitle: label,
              stage: 'stream',
              status: res.status,
              contentType: ct || blob.type,
              url: resolved,
              detail: `Ukuran file stream terlalu kecil (${blob.size} byte)`,
            });
          }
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
      } catch (err) {
        if (attempt === 1) {
          logAudioDiagnostic({
            trackTitle: label,
            stage: 'stream',
            url: resolved,
            detail:
              err instanceof Error && err.name === 'AbortError'
                ? 'Timeout memuat stream audio penuh (35 detik)'
                : `Error jaringan/CORS saat mengambil stream penuh: ${err instanceof Error ? err.message : 'unknown'}`,
          });
        }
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

export function getDailySeedKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashSeedString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const out = [...items];
  let seed = hashSeedString(seedStr);
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickDailyQuery(queries: string[], salt = '', extraOffset = 0): string {
  if (queries.length === 0) return '';
  const idx = (hashSeedString(`${getDailySeedKey()}::${salt}`) + extraOffset) % queries.length;
  return queries[idx];
}

export interface HomeCategory {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  query: string;
  dailyQueries: string[];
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
    dailyQueries: ['phonk terbaru', 'brazilian phonk viral', 'gaming bass boosted', 'drift phonk hits'],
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
    dailyQueries: ['lofi chill beats', 'indie akustik indonesia', 'pop chill indonesia', 'cafe akustik santai'],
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
    dailyQueries: [
      'lagu viral indonesia terbaru',
      'top hits indonesia 2026',
      'pop indonesia populer',
      'hits tiktok indonesia terbaru',
      'lagu indonesia paling dicari',
    ],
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
    dailyQueries: ['piano study focus', 'instrumental chill belajar', 'jazz cafe study', 'ambient focus music'],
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
    dailyQueries: ['workout edm hits', 'gym hype music', 'running pop energy', 'electro house trending'],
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
    dailyQueries: ['galau indonesia terbaru', 'lagu sedih indonesia populer', 'indie senja indonesia', 'akustik malam indonesia'],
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

  const [itunesTracks, ytTracks] = await Promise.all([
    (async () => {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        q
      )}&media=music&entity=song&limit=${Math.max(6, Math.floor(limit * 0.6))}&country=ID`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: ITunesResult[] };
      const items = Array.isArray(data.results) ? data.results : [];
      const seenIds = new Set<number>();
      return items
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
            shape: (idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect') as 'wave' | 'circle' | 'rect',
            cover,
            tag: 'baru' as const,
            audioUrl: item.previewUrl,
            previewUrl: item.previewUrl,
            isPreviewOnly: true,
            fullResolved: false,
            isCustom: true,
            synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' as const },
            lyrics: [
              { t: 0, text: `${title} — ${artist}` },
              { t: Math.round(realDuration * 0.25), text: item.collectionName ? `Album: ${item.collectionName}` : 'Memuat lirik & versi penuh...' },
              { t: Math.round(realDuration * 0.6), text: 'Ketuk ikon Lirik / Edit untuk tempel lirik .LRC tersinkron' },
            ],
          };
        });
    })().catch(() => []),
    searchYouTubeMusic(q, Math.max(6, Math.floor(limit * 0.6))).catch(() => []),
  ]);

  const seenKeys = new Set<string>();
  const merged: Track[] = [];
  const pushUnique = (t: Track) => {
    const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    merged.push(t);
  };

  ytTracks.forEach(pushUnique);
  itunesTracks.forEach(pushUnique);

  const finalTracks = merged.slice(0, limit);
  if (finalTracks.length > 0) {
    searchCache.set(cacheKey, finalTracks);
  }
  return finalTracks;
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

interface AudiusDirectTrack {
  id: string;
  title?: string;
  duration?: number;
  is_streamable?: boolean;
  user?: { name?: string };
  artwork?: { '480x480'?: string; '150x150'?: string };
}

const AUDIUS_DIRECT_HOSTS = [
  'https://api.audius.co',
  'https://discoveryprovider.audius.co',
];

async function resolveFromAudiusDirect(
  title: string,
  artist: string,
  expectedDurSec: number,
  excludeIds: string[]
): Promise<FullTrackResolution | null> {
  const cleanTitle = cleanLookupTitle(title) || title.trim();
  const cleanArtist = cleanLookupArtist(artist);
  const query = [cleanTitle, cleanArtist].filter(Boolean).join(' ').trim();
  if (!query) return null;
  const exSet = new Set(excludeIds);

  for (const host of AUDIUS_DIRECT_HOSTS) {
    try {
      const searchUrl = `${host}/v1/tracks/search?query=${encodeURIComponent(
        query
      )}&app_name=Zynova&limit=10`;
      const res = await fetchWithTimeout(searchUrl, 8000);
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: AudiusDirectTrack[] };
      const list = Array.isArray(json.data) ? json.data : [];

      let best: { score: number; tr: AudiusDirectTrack } | null = null;
      for (const tr of list) {
        if (!tr?.id || exSet.has(tr.id) || tr.is_streamable === false) continue;
        const dur = Number(tr.duration) || 0;
        if (dur < 45) continue; // skip snippets

        const titleScore = tokenOverlapScore(cleanTitle, tr.title || '');
        const artistScore = cleanArtist
          ? tokenOverlapScore(cleanArtist, tr.user?.name || '')
          : 0.4;
        if (titleScore < 0.35) continue;

        let score = titleScore * 60 + artistScore * 30;
        if (expectedDurSec > 45 && dur > 45) {
          const diff = Math.abs(dur - expectedDurSec);
          if (diff <= 8) score += 20;
          else if (diff > 60) score -= 22;
        }
        if (!best || score > best.score) {
          best = { score, tr };
        }
      }

      if (best && best.score >= 38) {
        const streamUrl = `${host}/v1/tracks/${encodeURIComponent(
          best.tr.id
        )}/stream?app_name=Zynova`;
        logAudioDiagnostic({
          trackTitle: title,
          stage: 'audius-direct',
          url: streamUrl,
          detail: `Fallback penuh berhasil lewat Audius Direct (${Math.round(
            best.tr.duration || 180
          )} dtk)`,
        });
        return {
          streamUrl,
          duration: Math.round(best.tr.duration || expectedDurSec || 180),
          source: 'audius-direct',
          isHls: false,
          cover: best.tr.artwork?.['480x480'] || best.tr.artwork?.['150x150'],
        };
      }
    } catch {
      // try next discovery host
    }
  }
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
    const nativeCap = isNativeCapacitorRuntime();

    // Inside Capacitor APK (https://localhost), NEVER call relPath because it hits local WebView static files!
    const urlsToTry: string[] = [primaryUrl, primaryUrl];
    if (
      nativeCap &&
      FALLBACK_NATIVE_API_BASE &&
      !primaryUrl.startsWith(FALLBACK_NATIVE_API_BASE)
    ) {
      urlsToTry.push(`${FALLBACK_NATIVE_API_BASE}${relPath}`);
    }

    let lastFailureReason = '';

    for (let attempt = 0; attempt < urlsToTry.length; attempt++) {
      const targetUrl = urlsToTry[attempt];
      try {
        const res = await fetchWithTimeout(targetUrl, 25000);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const isCookieGate =
          ct.includes('text/html') || (res.redirected && res.url.includes('__cookie_check'));

        if (!res.ok || isCookieGate || ct.includes('text/plain')) {
          lastFailureReason = isCookieGate
            ? `Redirect ke __cookie_check / text/html (HTTP ${res.status})`
            : `HTTP ${res.status} (${ct || 'no content-type'})`;
          logAudioDiagnostic({
            trackTitle: track.title,
            stage: 'resolve',
            status: res.status,
            contentType: ct,
            url: targetUrl,
            detail: `Percobaan ${attempt + 1}/${urlsToTry.length}: ${lastFailureReason}`,
          });
          if (attempt < urlsToTry.length - 1) {
            await new Promise((r) => window.setTimeout(r, res.status === 429 ? 950 : 350));
            continue;
          }
          break;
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
          // Ensure streamUrl points to the exact backend origin that actually succeeded
          let resolvedStream = data.streamUrl;
          if (resolvedStream.startsWith('/api/') && /^https?:\/\//i.test(targetUrl)) {
            resolvedStream = `${new URL(targetUrl).origin}${resolvedStream}`;
          } else {
            resolvedStream = resolveStreamUrl(resolvedStream);
          }

          const result: FullTrackResolution = {
            streamUrl: resolvedStream,
            duration: data.duration || track.duration || 180,
            source: data.source || 'full',
            isHls: Boolean(data.isHls),
            cover: data.cover,
          };
          if (excludeIds.length === 0) fullAudioCache.set(key, { result, at: Date.now() });
          return result;
        }

        lastFailureReason = 'Backend mengembalikan found=false';
        logAudioDiagnostic({
          trackTitle: track.title,
          stage: 'resolve',
          status: res.status,
          contentType: ct,
          url: targetUrl,
          detail: lastFailureReason,
        });
        break;
      } catch (err) {
        lastFailureReason =
          err instanceof Error && err.name === 'AbortError'
            ? 'Timeout (25 detik)'
            : err instanceof Error
            ? err.message
            : 'Network / CORS error';
        logAudioDiagnostic({
          trackTitle: track.title,
          stage: 'resolve',
          url: targetUrl,
          detail: `Percobaan ${attempt + 1}/${urlsToTry.length}: ${lastFailureReason}`,
        });
        if (attempt < urlsToTry.length - 1) {
          await new Promise((r) => window.setTimeout(r, 350));
          continue;
        }
      }
    }

    // Fallback: direct CORS-friendly Audius API before dropping to 30-second preview
    const directAudius = await resolveFromAudiusDirect(
      track.title,
      track.artist,
      track.duration > 40 ? track.duration : 0,
      excludeIds
    );
    if (directAudius) {
      if (excludeIds.length === 0) fullAudioCache.set(key, { result: directAudius, at: Date.now() });
      return directAudius;
    }

    if (lastFailureReason) {
      logAudioDiagnostic({
        trackTitle: track.title,
        stage: 'fallback-preview',
        url: primaryUrl,
        detail: `Semua sumber full gagal (${lastFailureReason}) — berisiko jatuh ke preview 30 detik`,
      });
    }
    if (excludeIds.length === 0) fullAudioCache.set(key, { result: null, at: Date.now() });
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
        const target = apiUrl('/api/spotify/covers');
        const res = await fetchWithTimeout(target, 12000, {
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

const YT_DAILY_CACHE_KEY = 'zynova_daily_yt_recs_v1';
const YT_DAILY_TRENDING_QUERIES = [
  'lagu viral indonesia terbaru official music video',
  'top hits indonesia 2026 official video',
  'musik populer youtube music indonesia terbaru',
  'lagu global viral terbaru official music video',
  'hits tiktok indonesia terbaru official video',
  'pop indonesia terpopuler minggu ini',
  'lagu barat hits terbaru official music video',
];

export type YtRecItem = {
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
};

const FALLBACK_YT_RECS: YtRecItem[] = [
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

export async function getYouTubeMusicRecommendations(rotationOffset = 0): Promise<YtRecItem[]> {
  const today = getDailySeedKey();
  const useCache = rotationOffset === 0;

  if (useCache && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(YT_DAILY_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { date?: string; items?: YtRecItem[] };
        if (parsed.date === today && Array.isArray(parsed.items) && parsed.items.length >= 4) {
          return parsed.items;
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  try {
    const q1 = pickDailyQuery(YT_DAILY_TRENDING_QUERIES, 'yt-a', rotationOffset);
    const q2 = pickDailyQuery(YT_DAILY_TRENDING_QUERIES, 'yt-b', rotationOffset + 2);
    const [res1, res2] = await Promise.all([
      searchYouTubeMusic(q1, 8),
      q2 !== q1 ? searchYouTubeMusic(q2, 6) : Promise.resolve([]),
    ]);
    const seen = new Set<string>();
    const combined: YtRecItem[] = [];
    for (const tr of [...res1, ...res2]) {
      const key = `${tr.title.toLowerCase().slice(0, 26)}::${tr.artist.toLowerCase().slice(0, 16)}`;
      if (seen.has(key) || !tr.cover) continue;
      seen.add(key);
      combined.push({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        duration: tr.duration || 210,
        cover: tr.cover,
        audioUrl: tr.audioUrl || '',
        previewUrl: tr.previewUrl || tr.audioUrl || '',
        videoUrl: tr.videoUrl || '',
        embedUrl: tr.embedUrl || '',
        mood: tr.mood || 'Trending · YouTube Music',
        isYouTubeMusic: true,
      });
      if (combined.length >= 10) break;
    }

    if (combined.length >= 4) {
      const finalItems = seededShuffle(combined, `${today}::yt::${rotationOffset}`);
      if (useCache && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(YT_DAILY_CACHE_KEY, JSON.stringify({ date: today, items: finalItems }));
        } catch {
          // storage quota full
        }
      }
      return finalItems;
    }
  } catch {
    // fall through to daily-shuffled curated list
  }

  return seededShuffle(FALLBACK_YT_RECS, `${today}::yt-fallback::${rotationOffset}`);
}

const ytSearchCache = new Map<string, Track[]>();

export async function searchYouTubeMusic(query: string, limit = 12): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const cacheKey = `${q.toLowerCase()}::${limit}`;
  const cached = ytSearchCache.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetchWithTimeout(
      apiUrl(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=${limit}`),
      15000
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
    const res = await fetchWithTimeout(
      apiUrl(`/api/youtube/extract?url=${encodeURIComponent(inputUrl.trim())}`),
      18000
    );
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

export function parseLrcText(raw: string, fallbackDuration = 180): LyricLine[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const parsed: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const metaRegex = /^\[(ar|ti|al|au|by|length|re|ve|tool|version|id):.*\]$/i;
  const offsetRegex = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
  let lrcOffsetSec = 0;

  for (const line of lines) {
    const offsetMatch = line.match(offsetRegex);
    if (offsetMatch) {
      const ms = parseInt(offsetMatch[1], 10);
      if (Number.isFinite(ms)) lrcOffsetSec = ms / 1000;
      continue;
    }
    if (metaRegex.test(line)) continue;

    timeRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    const timestamps: number[] = [];
    while ((match = timeRegex.exec(line)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const frac = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) / 1000 : 0;
      timestamps.push(min * 60 + sec + frac);
    }
    const inlineWordTagRegex = /<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g;
    const text = line
      .replace(timeRegex, '')
      .replace(inlineWordTagRegex, '')
      .replace(/^\[[^\]]*\]\s*/, '')
      .trim();
    if (!text) continue;
    if (timestamps.length > 0) {
      timestamps.forEach((t) => parsed.push({ t, text }));
    } else {
      parsed.push({ t: -1, text });
    }
  }

  // If plain text without timestamps, distribute cleanly across full song length weighted by vocal phrase length
  const hasAnyTimestamp = parsed.some((p) => p.t >= 0);
  if (!hasAnyTimestamp) {
    const safeDur = Math.max(45, fallbackDuration);
    const introPad = safeDur >= 90 ? Math.min(10, Math.round(safeDur * 0.055)) : 2;
    const usableSpan = Math.max(20, safeDur * 0.9 - introPad);
    const weights = parsed.map((p) => {
      const words = p.text.split(/\s+/).filter(Boolean).length;
      const chars = p.text.replace(/[^\p{L}\p{N}]/gu, '').length;
      return Math.max(1.2, words * 0.48 + chars * 0.04 + 0.5);
    });
    const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
    let cursor = 0;
    return parsed.map((p, i) => {
      const t = Math.round((introPad + (cursor / totalWeight) * usableSpan) * 10) / 10;
      cursor += weights[i];
      return { t, text: p.text };
    });
  }

  return parsed
    .filter((p) => p.t >= 0)
    .map((p) => ({ t: Math.max(0, Math.round((p.t - lrcOffsetSec) * 100) / 100), text: p.text }))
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
  sourceDuration?: number;
}

const lyricsCache = new Map<string, FetchedLyricsResult>();

function cleanLookupTitle(raw: string): string {
  return raw
    .replace(
      /\s*\((?:feat\.?|ft\.?|with|prod\.?|official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?(?:\s*video)?|visualizer|mv)|lyric(?:s)?(?:\s*video)?|lirik|audio|video|mv|version|ver\.?|remaster(?:ed)?|live(?:\s*session|\s*performance)?|acoustic|sped up|slowed|hd|4k|full)[^)]*\)/gi,
      ''
    )
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(
      /\s*[-–|]\s*(?:single|remaster(?:ed)?|radio edit|live|acoustic|official\s*(?:video|audio|mv|lyric(?:s)?)|lyric(?:s)?\s*video|lirik|mv|full\s*version|hd|4k).*$/i,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanLookupArtist(raw: string): string {
  return raw
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*official$/i, '')
    .split(/[,&×x]| feat\.? | ft\.? /i)[0]
    .trim();
}

function normalizeCmp(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapScore(query: string, candidate: string): number {
  const qNorm = normalizeCmp(query);
  const cNorm = normalizeCmp(candidate);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1;
  if (cNorm.includes(qNorm) || qNorm.includes(cNorm)) return 0.78;
  const qTokens = new Set(qNorm.split(' ').filter((w) => w.length >= 2));
  const cTokens = new Set(cNorm.split(' ').filter((w) => w.length >= 2));
  if (!qTokens.size || !cTokens.size) return 0;
  let shared = 0;
  qTokens.forEach((tok) => {
    if (cTokens.has(tok)) shared += 1;
  });
  return shared / Math.max(qTokens.size, cTokens.size);
}

interface LrcLibRecord {
  trackName?: string | null;
  artistName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export async function fetchRealLyrics(
  title: string,
  artist: string,
  fallbackDuration = 180,
  forceRefresh = false
): Promise<FetchedLyricsResult> {
  const rawCleanTitle = cleanLookupTitle(title) || title.trim();
  // Strip "Artist - Title" prefix if present in YouTube titles
  const dashSplit = rawCleanTitle.includes(' - ') ? rawCleanTitle.split(' - ') : null;
  const cleanTitle = dashSplit && dashSplit[1]?.trim() ? dashSplit.slice(1).join(' - ').trim() : rawCleanTitle;
  const dashArtist = dashSplit?.[0]?.trim() ? cleanLookupArtist(dashSplit[0].trim()) : '';
  const channelArtist = cleanLookupArtist(artist);
  const cleanArtist =
    channelArtist && (!dashArtist || tokenOverlapScore(channelArtist, dashArtist) >= 0.4)
      ? channelArtist
      : dashArtist || channelArtist || artist.trim();
  const isTempoVariant = /\b(sped up|speed up|slowed|reverb|nightcore)\b/i.test(title);

  const targetDur = fallbackDuration > 45 ? fallbackDuration : 0;
  const durBucket = targetDur > 0 ? Math.round(targetDur / 15) * 15 : 0;
  const key = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}::${durBucket}`;
  if (!forceRefresh) {
    const cached = lyricsCache.get(key);
    if (cached) return cached;
  }

  const effectiveFallbackDur = targetDur > 0 ? targetDur : 180;

  const parseRecord = (rec: LrcLibRecord | null | undefined): FetchedLyricsResult | null => {
    if (!rec || rec.instrumental) return null;
    const recDur = typeof rec.duration === 'number' && rec.duration > 20 ? rec.duration : undefined;
    const distDur = targetDur > 0 ? targetDur : recDur || effectiveFallbackDur;
    if (rec.syncedLyrics && rec.syncedLyrics.trim()) {
      const parsed = parseLrcText(rec.syncedLyrics, distDur);
      if (parsed.length >= 2) {
        return { lines: parsed, isSynced: true, found: true, sourceDuration: recDur };
      }
    }
    if (rec.plainLyrics && rec.plainLyrics.trim()) {
      const parsed = parseLrcText(rec.plainLyrics, distDur);
      if (parsed.length >= 2) {
        return { lines: parsed, isSynced: false, found: true, sourceDuration: recDur };
      }
    }
    return null;
  };

  const scoreCandidate = (rec: LrcLibRecord): { score: number; parsed: FetchedLyricsResult } | null => {
    const parsed = parseRecord(rec);
    if (!parsed) return null;
    const lastT = parsed.lines[parsed.lines.length - 1]?.t || 0;
    const titleScore = tokenOverlapScore(cleanTitle, rec.trackName || '');
    const artistScore = cleanArtist
      ? Math.max(
          tokenOverlapScore(cleanArtist, rec.artistName || ''),
          channelArtist && channelArtist !== cleanArtist
            ? tokenOverlapScore(channelArtist, rec.artistName || '')
            : 0
        )
      : 0.4;

    let score = titleScore * 55 + artistScore * 25;
    if (parsed.isSynced) score += 42;
    // Reward complete songs with more lyric lines
    score += Math.min(20, parsed.lines.length * 0.45);

    const refDur = targetDur > 0 ? targetDur : parsed.sourceDuration || 0;
    if (targetDur > 0 && parsed.sourceDuration) {
      const diff = Math.abs(parsed.sourceDuration - targetDur);
      const ratio = parsed.sourceDuration / targetDur;
      if (diff <= 3) score += 44;
      else if (diff <= 7) score += 32;
      else if (diff <= 14) score += 16;
      else if (!isTempoVariant && (ratio < 0.72 || ratio > 1.38)) score -= 58; // heavily penalize short radio/TikTok edits!
      else score -= Math.min(35, diff * 0.6);
    }

    // Coverage check: penalize truncated LRCs that stop halfway through the song
    if (parsed.isSynced && refDur > 60) {
      const coverage = lastT / refDur;
      if (coverage >= 0.72) score += 28;
      else if (coverage >= 0.56) score += 12;
      else if (coverage < 0.48) score -= 65; // half-song truncated lyrics!
    }

    return { score, parsed };
  };

  try {
    const candidates: LrcLibRecord[] = [];
    const pickCurrentBest = () => {
      let curBest: { score: number; parsed: FetchedLyricsResult } | null = null;
      for (const c of candidates) {
        const s = scoreCandidate(c);
        if (s && (!curBest || s.score > curBest.score)) curBest = s;
      }
      return curBest;
    };

    // 1. Exact lookup WITH real duration first (highest accuracy!)
    if (targetDur > 0) {
      try {
        const getDurUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
          cleanArtist
        )}&track_name=${encodeURIComponent(cleanTitle)}&duration=${Math.round(targetDur)}`;
        const rExact = await fetch(getDurUrl);
        if (rExact.ok) {
          const rec = (await rExact.json()) as LrcLibRecord;
          const scored = scoreCandidate(rec);
          // Only fast-return if synced, closely duration-matched, and covers the song thoroughly
          if (
            scored &&
            scored.parsed.isSynced &&
            (!scored.parsed.sourceDuration || Math.abs(scored.parsed.sourceDuration - targetDur) <= 6) &&
            (scored.parsed.lines[scored.parsed.lines.length - 1]?.t || 0) >= targetDur * 0.58
          ) {
            lyricsCache.set(key, scored.parsed);
            return scored.parsed;
          }
          if (rec) candidates.push(rec);
        }
      } catch {
        // continue to fallbacks
      }
    }

    // 2. Structured search by track_name + artist_name
    try {
      const s1 = `https://lrclib.net/api/search?track_name=${encodeURIComponent(
        cleanTitle
      )}&artist_name=${encodeURIComponent(cleanArtist)}`;
      const r1 = await fetch(s1);
      if (r1.ok) {
        const list = (await r1.json()) as LrcLibRecord[];
        if (Array.isArray(list)) candidates.push(...list);
      }
    } catch {
      // continue
    }

    // 3. Free-text search fallback (title + artist) if no strong synced duration-matched hit yet
    const bestSoFar1 = pickCurrentBest();
    const needsBetterMatch =
      !bestSoFar1 ||
      !bestSoFar1.parsed.isSynced ||
      (targetDur > 0 &&
        bestSoFar1.parsed.sourceDuration !== undefined &&
        Math.abs(bestSoFar1.parsed.sourceDuration - targetDur) > 8);
    if (candidates.length < 4 || needsBetterMatch) {
      try {
        const s2 = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`;
        const r2 = await fetch(s2);
        if (r2.ok) {
          const list = (await r2.json()) as LrcLibRecord[];
          if (Array.isArray(list)) candidates.push(...list);
        }
      } catch {
        // continue
      }
    }

    // 4. Title-only fallback (helps when YouTube channel name != official artist name or is a remix/cover)
    const bestSoFar2 = pickCurrentBest();
    if (
      candidates.length === 0 ||
      !bestSoFar2 ||
      !bestSoFar2.parsed.isSynced ||
      bestSoFar2.score < 95
    ) {
      try {
        const s3 = `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`;
        const r3 = await fetch(s3);
        if (r3.ok) {
          const list = (await r3.json()) as LrcLibRecord[];
          if (Array.isArray(list)) candidates.push(...list);
        }
      } catch {
        // continue
      }
    }

    // Pick highest-scoring complete candidate
    const best = pickCurrentBest();

    if (best && best.parsed.lines.length >= 2) {
      // If winning result is unsynced plainLyrics, re-distribute cleanly across the real song duration
      if (!best.parsed.isSynced && targetDur > 45) {
        const rawText = best.parsed.lines.map((l) => l.text).join('\n');
        const stretched = parseLrcText(rawText, targetDur);
        const finalHit: FetchedLyricsResult = { lines: stretched, isSynced: false, found: true, sourceDuration: targetDur };
        lyricsCache.set(key, finalHit);
        return finalHit;
      }
      // If track explicitly indicates sped-up / slowed / nightcore and matched studio master differs >10%, scale timestamps cleanly
      if (
        best.parsed.isSynced &&
        isTempoVariant &&
        targetDur > 45 &&
        best.parsed.sourceDuration &&
        Math.abs(best.parsed.sourceDuration - targetDur) / best.parsed.sourceDuration > 0.1
      ) {
        const tempoRatio = targetDur / best.parsed.sourceDuration;
        const scaled: FetchedLyricsResult = {
          ...best.parsed,
          lines: best.parsed.lines.map((l) => ({
            ...l,
            t: Math.round(l.t * tempoRatio * 100) / 100,
          })),
        };
        lyricsCache.set(key, scaled);
        return scaled;
      }
      lyricsCache.set(key, best.parsed);
      return best.parsed;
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
    const res = await fetchWithTimeout(
      apiUrl(`/api/spotify/extract?url=${encodeURIComponent(inputUrl.trim())}`),
      18000
    );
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
    const res = await fetchWithTimeout(
      apiUrl(`/api/link/inspect?url=${encodeURIComponent(raw)}`),
      18000
    );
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



