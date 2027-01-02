import { GoogleGenAI } from '@google/genai';
import { spawn } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

// Audio TTS requires v1beta (@google/genai >= 3.0.0 defaults to v1 where speech_metadata/speech_config return 404).
let audioAiClient: GoogleGenAI | null = null;
function getGeminiAudioClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!audioAiClient) {
    audioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return audioAiClient;
}

interface ScTranscoding {
  url: string;
  preset?: string;
  duration?: number;
  snipped?: boolean;
  format?: {
    protocol?: string;
    mime_type?: string;
  };
}

interface ScTrack {
  id: number;
  title?: string;
  duration?: number;
  policy?: string;
  artwork_url?: string | null;
  genre?: string | null;
  playback_count?: number;
  user?: {
    username?: string;
  };
  publisher_metadata?: {
    artist?: string;
  };
  media?: {
    transcodings?: ScTranscoding[];
  };
}

interface AudiusTrack {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  is_streamable?: boolean;
  artwork?: {
    '480x480'?: string;
    '150x150'?: string;
  };
  user?: {
    name?: string;
  };
}

interface ResolvedAudio {
  found: boolean;
  streamUrl?: string;
  directStreamUrl?: string;
  duration?: number;
  source?: 'soundcloud' | 'audius';
  isHls?: boolean;
  cover?: string;
}

let cachedScClientId = '';
let cachedScClientIdAt = 0;
const SC_CLIENT_TTL_MS = 6 * 60 * 60 * 1000;

const scTrackMetaCache = new Map<string, { transcodingUrl: string; durationSec: number }>();
const scTrackQueryCache = new Map<string, { title: string; artist: string; durationSec: number }>();
const resolveCache = new Map<string, { data: ResolvedAudio; at: number }>();
const RESOLVE_TTL_MS = 20 * 60 * 1000;

const spotifyTrackCoverCache = new Map<string, string>();
const SPOTIFY_COVER_CACHE_MAX = 2000;

const NOISE_WORDS = [
  'slowed',
  'sped up',
  'speed up',
  '8d',
  'nightcore',
  'karaoke',
  'instrumental',
  'cover',
  'remix',
  'mashup',
  'reverb',
  'bass boosted',
  'tiktok',
  'live',
];

function foldAccents(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'")
    .trim();
}

function cleanQueryPart(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(
      /\s*\((?:feat\.?|ft\.?|with|prod\.?|remaster(?:ed)?|single|version|ver\.?|explicit|official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?(?:\s*video)?|visualizer|mv)|lyric(?:s)?(?:\s*video)?|lirik|audio|video|mv|live\s*(?:radio|session|performance)?|radio\s*edit|hd|4k)[^)]*\)/gi,
      ''
    )
    .replace(
      /\s*\[(?:official|lyric|lirik|audio|video|mv|hd|4k|prod|feat|ft|remaster)[^\]]*\]/gi,
      ''
    )
    .replace(/\s*-\s*(?:single|remaster(?:ed)?|radio edit|official\s*(?:audio|video|music\s*video)).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTokens(str: string): string[] {
  return foldAccents(str)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

let audiusDownUntil = 0;
const AUDIUS_HOSTS = ['https://api.audius.co', 'https://discoveryprovider.audius.co'];

async function getScClientId(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedScClientId && Date.now() - cachedScClientIdAt < SC_CLIENT_TTL_MS) {
    return cachedScClientId;
  }
  try {
    const htmlRes = await fetch('https://soundcloud.com/', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(7000),
    });
    const html = await htmlRes.text();
    const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map((m) => m[0]);
    for (const sUrl of scripts.slice(-6).reverse()) {
      try {
        const js = await fetch(sUrl, { signal: AbortSignal.timeout(5000) }).then((r) => r.text());
        const m = js.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{20,40})["']/);
        if (m?.[1]) {
          cachedScClientId = m[1];
          cachedScClientIdAt = Date.now();
          return cachedScClientId;
        }
      } catch {
        continue;
      }
    }
  } catch {
    // ignore
  }
  return cachedScClientId;
}

function pickBestScTranscoding(t: ScTrack): ScTranscoding | null {
  const list = t.media?.transcodings || [];
  const fullTrackDurMs = typeof t.duration === 'number' ? t.duration : 0;
  // Strictly exclude snipped previews, explicit 30s transcodings on longer tracks, DRM streams, and mpegurl wrapper duplicates
  const playable = list.filter((tr) => {
    if (tr.snipped) return false;
    if (typeof tr.duration === 'number' && tr.duration > 0 && tr.duration < 50000 && fullTrackDurMs >= 55000) {
      return false;
    }
    const proto = (tr.format?.protocol || '').toLowerCase();
    const mime = (tr.format?.mime_type || '').toLowerCase();
    if (proto !== 'hls' && proto !== 'progressive') return false;
    if (proto === 'hls' && mime.includes('mpegurl') && list.some((o) => !o.snipped && (o.format?.mime_type || '').includes('mp4'))) {
      return false;
    }
    return true;
  });
  if (playable.length === 0) return null;
  return (
    playable.find((tr) => tr.format?.protocol === 'progressive' && tr.format?.mime_type?.includes('mpeg')) ||
    playable.find((tr) => tr.format?.protocol === 'hls' && tr.preset === 'aac_160k') ||
    playable.find((tr) => tr.format?.protocol === 'hls' && tr.format?.mime_type?.includes('mp4')) ||
    playable.find((tr) => tr.format?.protocol === 'hls' && tr.format?.mime_type?.includes('mpeg')) ||
    playable.find((tr) => tr.format?.protocol === 'hls') ||
    playable.find((tr) => tr.format?.protocol === 'progressive') ||
    null
  );
}

function scoreCandidate(
  candTitle: string,
  candArtist: string,
  candDurationSec: number,
  targetTitle: string,
  targetArtist: string,
  expectedDurSec: number,
  playCount = 0
): { score: number; titleHits: number; hasNoise: boolean } {
  const foldedCandTitle = foldAccents(candTitle).toLowerCase();
  const combinedCand = `${foldedCandTitle} ${foldAccents(candArtist).toLowerCase()}`;
  const combinedTarget = foldAccents(`${targetTitle} ${targetArtist}`).toLowerCase();
  const titleTokens = normalizeTokens(targetTitle);
  const artistTokens = normalizeTokens(targetArtist);

  let score = 0;
  let titleHits = 0;
  for (const tok of titleTokens) {
    if (foldedCandTitle.includes(tok)) {
      score += 16;
      titleHits++;
    } else if (combinedCand.includes(tok)) {
      score += 9;
      titleHits++;
    }
  }
  if (titleTokens.length > 0 && titleHits === titleTokens.length) {
    score += 24;
  }

  let artistHits = 0;
  for (const tok of artistTokens) {
    if (combinedCand.includes(tok)) {
      score += 12;
      artistHits++;
    }
  }
  if (artistTokens.length > 0 && artistHits === 0) {
    score -= 10;
  }

  // Strongly prefer original recordings over sped-up / slowed / remix / karaoke
  let hasNoise = false;
  for (const nw of NOISE_WORDS) {
    if (combinedCand.includes(nw) && !combinedTarget.includes(nw)) {
      score -= 28;
      hasNoise = true;
    }
  }

  // Prefer real full songs (90s to 540s); strongly penalize 1-hour loops or <55s snippets
  if (candDurationSec >= 90 && candDurationSec <= 540) {
    score += 22;
  } else if (candDurationSec >= 55 && candDurationSec < 90) {
    score += 6;
  } else if (candDurationSec < 55) {
    score -= 120;
  } else if (candDurationSec > 720 && (expectedDurSec <= 0 || expectedDurSec <= 540)) {
    score -= 48;
  }

  // Match expected duration closely when known (Spotify / iTunes trackTimeMillis)
  if (expectedDurSec > 55) {
    const diff = Math.abs(candDurationSec - expectedDurSec);
    if (diff <= 6) score += 40;
    else if (diff <= 15) score += 26;
    else if (diff <= 32) score += 14;
    else if (diff > 180) score -= 30;
    else if (diff > 90) score -= 18;
  }

  if (playCount > 50000) score += 8;
  else if (playCount > 10000) score += 4;
  return { score, titleHits, hasNoise };
}

function buildSearchQueries(title: string, artist: string): string[] {
  const cleanT = cleanQueryPart(title) || title;
  const cleanA = cleanQueryPart(artist.split(/[,&]| feat\.? | ft\.? /i)[0] || artist);
  const foldedT = foldAccents(cleanT).replace(/['"]/g, '');
  const foldedA = foldAccents(cleanA).replace(/['"]/g, '');
  const raw = [
    cleanA ? `${cleanT} ${cleanA}` : cleanT,
    foldedA ? `${foldedT} ${foldedA}` : foldedT,
    cleanA ? `${foldedT} ${foldedA} audio` : `${foldedT} audio`,
    cleanT,
    foldedT,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of raw) {
    const t = q.replace(/\s+/g, ' ').trim();
    const k = t.toLowerCase();
    if (t && !seen.has(k)) {
      seen.add(k);
      out.push(t);
    }
  }
  return out;
}

interface ScCandidate {
  track: ScTrack;
  transcoding: ScTranscoding;
  score: number;
  hasNoise: boolean;
  titleHits: number;
}

async function resolveFromSoundCloudCandidates(
  title: string,
  artist: string,
  expectedDurSec: number,
  options?: { excludeIds?: Set<string>; maxResults?: number }
): Promise<ScCandidate[]> {
  let clientId = await getScClientId();
  if (!clientId) return [];

  const excludeIds = options?.excludeIds;
  const maxResults = options?.maxResults || 8;
  const queries = buildSearchQueries(title, artist);
  const titleTokensCount = normalizeTokens(title).length;
  const byId = new Map<string, ScCandidate>();

  for (let qi = 0; qi < queries.length; qi++) {
    const q = queries[qi];
    let res: Response;
    try {
      res = await fetch(
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&client_id=${clientId}&limit=25`,
        { signal: AbortSignal.timeout(6500) }
      );
      if (res.status === 401 || res.status === 403) {
        const freshId = await getScClientId(true);
        if (!freshId) break;
        clientId = freshId;
        res = await fetch(
          `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&client_id=${clientId}&limit=25`,
          { signal: AbortSignal.timeout(6500) }
        );
      }
    } catch {
      continue;
    }
    if (!res.ok) continue;
    const json = (await res.json()) as { collection?: ScTrack[] };
    const candidates = (json.collection || []).filter((t) => {
      const idStr = String(t.id);
      if (excludeIds?.has(idStr)) return false;
      const durSec = Math.round((t.duration || 0) / 1000);
      const allowedPolicy = !t.policy || t.policy === 'ALLOW' || t.policy === 'MONETIZE';
      return durSec >= 55 && allowedPolicy && Boolean(pickBestScTranscoding(t));
    });

    for (const tr of candidates) {
      const tc = pickBestScTranscoding(tr);
      if (!tc) continue;
      const idStr = String(tr.id);
      const durSec = Math.round((tr.duration || 0) / 1000);
      const candArtist = tr.publisher_metadata?.artist || tr.user?.username || '';
      const { score, titleHits, hasNoise } = scoreCandidate(
        tr.title || '',
        candArtist,
        durSec,
        title,
        artist,
        expectedDurSec,
        tr.playback_count || 0
      );
      const minTitleOk = titleTokensCount === 0 || titleHits >= Math.max(1, Math.ceil(titleTokensCount * 0.5));
      if (!minTitleOk && score < 8) continue;
      const existing = byId.get(idStr);
      if (!existing || score > existing.score) {
        byId.set(idStr, { track: tr, transcoding: tc, score, hasNoise, titleHits });
        scTrackMetaCache.set(idStr, { transcodingUrl: tc.url, durationSec: durSec });
      }
    }

    // Stop early if we already have several strong clean matches
    const strongClean = Array.from(byId.values()).filter((c) => !c.hasNoise && c.score >= 48);
    if (strongClean.length >= 2 && qi >= 0) {
      break;
    }
    if (qi >= 1 && byId.size >= 8 && Array.from(byId.values()).some((c) => !c.hasNoise && c.score >= 30)) {
      break;
    }
  }

  const all = Array.from(byId.values());
  const clean = all.filter((c) => !c.hasNoise && c.score >= 6).sort((a, b) => b.score - a.score);
  const fallback = all.filter((c) => c.hasNoise || c.score < 6).sort((a, b) => b.score - a.score);
  const combined = [...clean, ...fallback].slice(0, maxResults);
  return combined;
}

async function resolveFromSoundCloud(
  title: string,
  artist: string,
  expectedDurSec: number,
  excludeIds?: Set<string>
): Promise<{ track: ScTrack; transcoding: ScTranscoding; score: number } | null> {
  const list = await resolveFromSoundCloudCandidates(title, artist, expectedDurSec, {
    excludeIds,
    maxResults: 1,
  });
  return list[0] || null;
}

async function fetchScPlayableMeta(scId: string, forceRefreshClient = false): Promise<{
  transcodingUrl: string;
  durationSec: number;
  clientId: string;
} | null> {
  let clientId = await getScClientId(forceRefreshClient);
  let meta = scTrackMetaCache.get(scId);
  if (!meta && clientId) {
    try {
      const trackRes = await fetch(
        `https://api-v2.soundcloud.com/tracks/${scId}?client_id=${clientId}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (trackRes.ok) {
        const t = (await trackRes.json()) as ScTrack;
        const tc = pickBestScTranscoding(t);
        if (tc) {
          meta = { transcodingUrl: tc.url, durationSec: Math.round((t.duration || 0) / 1000) };
          scTrackMetaCache.set(scId, meta);
        }
      }
    } catch {
      return null;
    }
  }
  if (!meta || !clientId) return null;
  return { ...meta, clientId };
}

function sumM3u8DurationSec(m3u8Text: string): number {
  let total = 0;
  const re = /#EXTINF:\s*([\d.]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(m3u8Text)) !== null) {
    const v = parseFloat(m[1]);
    if (Number.isFinite(v) && v > 0) total += v;
  }
  return total;
}

async function checkScHlsPlayable(
  transcodingUrl: string,
  expectedDurSec = 0
): Promise<{ ok: boolean; encrypted?: boolean; tooShort?: boolean }> {
  try {
    let clientId = await getScClientId();
    const sep = transcodingUrl.includes('?') ? '&' : '?';
    let transRes = await fetch(`${transcodingUrl}${sep}client_id=${clientId}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (transRes.status === 401 || transRes.status === 403) {
      clientId = await getScClientId(true);
      transRes = await fetch(`${transcodingUrl}${sep}client_id=${clientId}`, {
        signal: AbortSignal.timeout(3500),
      });
    }
    if (!transRes.ok) return { ok: false };
    const transJson = (await transRes.json()) as { url?: string };
    if (!transJson.url || !isAllowedMediaHost(transJson.url)) return { ok: false };
    const m3u8Text = await fetch(transJson.url, { signal: AbortSignal.timeout(3500) }).then((r) =>
      r.ok ? r.text() : ''
    );
    if (!m3u8Text) return { ok: false };
    if (m3u8Text.includes('#EXT-X-KEY:')) return { ok: false, encrypted: true };
    const totalSec = sumM3u8DurationSec(m3u8Text);
    if (totalSec > 0 && totalSec < 48 && (expectedDurSec === 0 || expectedDurSec >= 55)) {
      return { ok: false, tooShort: true };
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

async function resolveFromAudius(
  title: string,
  artist: string,
  expectedDurSec: number,
  excludeIds?: Set<string>
): Promise<{ track: AudiusTrack; score: number } | null> {
  if (Date.now() < audiusDownUntil) return null;
  const queries = buildSearchQueries(title, artist).slice(0, 1);
  let best: { track: AudiusTrack; score: number } | null = null;
  let anyNetworkResponse = false;

  for (const host of AUDIUS_HOSTS) {
    for (const q of queries) {
      try {
        const res = await fetch(
          `${host}/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Zynova&limit=10`,
          { signal: AbortSignal.timeout(2500) }
        );
        anyNetworkResponse = true;
        if (!res.ok) continue;
        const json = (await res.json()) as { data?: AudiusTrack[] };
        const list = (json.data || []).filter(
          (t) => t.is_streamable && (t.duration || 0) >= 55 && !excludeIds?.has(t.id)
        );
        for (const tr of list) {
          const durSec = Math.round(tr.duration || 0);
          const { score } = scoreCandidate(
            tr.title || '',
            tr.user?.name || '',
            durSec,
            title,
            artist,
            expectedDurSec
          );
          if (!best || score > best.score) {
            best = { track: tr, score };
          }
        }
        if (best && best.score >= 30) {
          return best;
        }
      } catch {
        // try next host
      }
    }
  }
  if (!anyNetworkResponse) {
    // Cool down dead Audius for 5 minutes so it doesn't stall every song resolve
    audiusDownUntil = Date.now() + 5 * 60 * 1000;
  }
  return best && best.score >= 16 ? best : null;
}

function isAllowedMediaHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h.endsWith('.soundcloud.cloud') ||
      h.endsWith('.sndcdn.com') ||
      h.endsWith('.audius.co')
    );
  } catch {
    return false;
  }
}

function parseSpotifyInput(input: string): {
  type: 'playlist' | 'album' | 'track' | 'artist';
  id: string;
  url: string;
  embedUrl: string;
} | null {
  const raw = input.trim();
  if (!raw) return null;
  const uriMatch = raw.match(/^spotify:(playlist|album|track|artist):([a-zA-Z0-9]+)$/);
  if (uriMatch) {
    const type = uriMatch[1] as 'playlist' | 'album' | 'track' | 'artist';
    const id = uriMatch[2];
    return {
      type,
      id,
      url: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    };
  }
  const urlMatch = raw.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist)\/([a-zA-Z0-9]+)/i
  );
  if (urlMatch) {
    const type = urlMatch[1].toLowerCase() as 'playlist' | 'album' | 'track' | 'artist';
    const id = urlMatch[2];
    return {
      type,
      id,
      url: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    };
  }
  return null;
}

async function lookupCoverArt(title: string, artist: string): Promise<string> {
  try {
    const term = `${cleanQueryPart(title)} ${cleanQueryPart(artist.split(',')[0] || '')}`.trim();
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=1&country=ID`,
      { signal: AbortSignal.timeout(2600) }
    );
    if (!res.ok) return '';
    const json = (await res.json()) as { results?: Array<{ artworkUrl100?: string }> };
    const art = json.results?.[0]?.artworkUrl100;
    return art ? art.replace('100x100bb', '600x600bb') : '';
  } catch {
    return '';
  }
}

async function lookupSpotifyTrackCover(
  trackId: string,
  title: string,
  artist: string
): Promise<string> {
  const safeId = /^[a-zA-Z0-9]{10,40}$/.test(trackId) ? trackId : '';
  if (safeId && spotifyTrackCoverCache.has(safeId)) {
    return spotifyTrackCoverCache.get(safeId) || '';
  }

  let coverUrl = '';
  if (safeId) {
    try {
      const html = await fetch(`https://open.spotify.com/embed/track/${safeId}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(4500),
      }).then((r) => (r.ok ? r.text() : ''));
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (m?.[1]) {
        const parsed = JSON.parse(m[1]) as {
          props?: {
            pageProps?: {
              state?: {
                data?: {
                  entity?: {
                    coverArt?: { sources?: Array<{ url?: string; width?: number }> };
                    visualIdentity?: { image?: Array<{ url?: string; maxWidth?: number }> };
                  };
                };
              };
            };
          };
        };
        const ent = parsed?.props?.pageProps?.state?.data?.entity;
        const visualImgs = (ent?.visualIdentity?.image || [])
          .slice()
          .sort((a, b) => (b.maxWidth || 0) - (a.maxWidth || 0));
        const artImgs = (ent?.coverArt?.sources || [])
          .slice()
          .sort((a, b) => (b.width || 0) - (a.width || 0));
        coverUrl = visualImgs[0]?.url || artImgs[0]?.url || '';
      }
    } catch {
      coverUrl = '';
    }
  }

  if (!coverUrl && title) {
    coverUrl = await lookupCoverArt(title, artist);
  }

  if (safeId && coverUrl) {
    if (spotifyTrackCoverCache.size >= SPOTIFY_COVER_CACHE_MAX) {
      const firstKey = spotifyTrackCoverCache.keys().next().value;
      if (firstKey) spotifyTrackCoverCache.delete(firstKey);
    }
    spotifyTrackCoverCache.set(safeId, coverUrl);
  }
  return coverUrl;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.allSettled(runners);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use((req, res, next) => {
    if (req.path === '/api/global-chat/upload') return next();
    return express.json({ limit: '1mb' })(req, res, next);
  });

  const isTrustedCorsOrigin = (origin: string, reqHost?: string): boolean => {
    try {
      const parsed = new URL(origin);
      const hostname = parsed.hostname.toLowerCase();
      if (parsed.protocol === 'capacitor:' && hostname === 'localhost') return true;
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      if (hostname === 'zynova-music.ai.studio') return true;
      if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
      if (hostname.endsWith('.ai.studio') || hostname.endsWith('.run.app')) return true;
      if (reqHost) {
        const cleanHost = reqHost.split(':')[0].trim().toLowerCase();
        if (cleanHost && hostname === cleanHost) return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Enable CORS on all API & full-audio routes so local Capacitor APKs (https://localhost)
  // and official web hosts can access full audio streams, Spotify extraction, offline downloads, and AI endpoints.
  app.use('/api', (req, res, next) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin && typeof reqOrigin === 'string') {
      if (isTrustedCorsOrigin(reqOrigin, req.headers.host)) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      } else {
        res.setHeader('Access-Control-Allow-Origin', 'https://zynova-music.ai.studio');
        res.setHeader('Vary', 'Origin');
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, HEAD, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Range, Authorization, Accept, Origin, X-Requested-With'
    );
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Zynova-Duration, X-Zynova-Audio-Source'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // 0a. In-app Update & Changelog manifest endpoint (supports both /api/app-version and /api/app/version)
  let githubReleaseCache: { at: number; data: Record<string, unknown> | null } = { at: 0, data: null };
  const handleAppVersion = async (_req: express.Request, res: express.Response) => {
    try {
      const publicManifestPath = path.resolve(__dirname, 'public', 'version.json');
      let manifest: Record<string, unknown> = {
        version: '2.5.0',
        versionCode: 250,
        releaseDate: '2027-01-02',
        title: 'Zynova 2.5.0',
        summary: 'Versi terbaru Zynova siap digunakan.',
        apkSizeBytes: 0,
        apkSizeLabel: '',
        changelog: { fixed: [], added: [], removed: [] },
        highlights: [],
        apkUrl: '',
        releaseUrl: 'https://github.com/baybp48-lab/Auralieys/releases/latest',
        forceUpdate: false,
      };
      if (fs.existsSync(publicManifestPath)) {
        const raw = fs.readFileSync(publicManifestPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          manifest = { ...manifest, ...parsed };
        }
      }
      // Allow deployment env overrides without rebuilding client
      if (process.env.ZYNOVA_LATEST_VERSION) manifest.version = process.env.ZYNOVA_LATEST_VERSION;
      if (process.env.ZYNOVA_LATEST_VERSION_CODE) {
        const codeNum = Number(process.env.ZYNOVA_LATEST_VERSION_CODE);
        if (Number.isFinite(codeNum) && codeNum > 0) manifest.versionCode = codeNum;
      }
      if (process.env.ZYNOVA_APK_URL) manifest.apkUrl = process.env.ZYNOVA_APK_URL;
      if (process.env.ZYNOVA_RELEASE_URL) manifest.releaseUrl = process.env.ZYNOVA_RELEASE_URL;
      if (process.env.ZYNOVA_RELEASE_NOTES_JSON) {
        try {
          const notes = JSON.parse(process.env.ZYNOVA_RELEASE_NOTES_JSON);
          if (Array.isArray(notes)) manifest.highlights = notes;
        } catch {
          // keep default highlights
        }
      }

      // Optional GitHub Releases enrichment when no direct apkUrl is configured
      if (!manifest.apkUrl) {
        const now = Date.now();
        if (now - githubReleaseCache.at > 10 * 60 * 1000) {
          try {
            const ghRes = await fetch(
              'https://api.github.com/repos/baybp48-lab/Auralieys/releases/latest',
              {
                headers: {
                  Accept: 'application/vnd.github+json',
                  'User-Agent': 'Zynova-Music-App',
                },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (ghRes.ok) {
              githubReleaseCache = { at: now, data: (await ghRes.json()) as Record<string, unknown> };
            } else {
              githubReleaseCache = { at: now, data: null };
            }
          } catch {
            githubReleaseCache = { at: now, data: null };
          }
        }
        const gh = githubReleaseCache.data;
        if (gh && typeof gh === 'object') {
          const assets = Array.isArray(gh.assets) ? (gh.assets as Array<Record<string, unknown>>) : [];
          const apkAsset = assets.find(
            (a) =>
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.apk') &&
              typeof a.browser_download_url === 'string' &&
              /^https:\/\//i.test(a.browser_download_url)
          );
          if (apkAsset) {
            manifest.apkUrl = apkAsset.browser_download_url;
            if (typeof apkAsset.size === 'number' && apkAsset.size > 0) {
              manifest.apkSizeBytes = apkAsset.size;
              manifest.apkSizeLabel = `${(apkAsset.size / (1024 * 1024)).toFixed(1)} MB`;
            }
          }
          if (typeof gh.html_url === 'string' && /^https:\/\//i.test(gh.html_url)) {
            manifest.releaseUrl = gh.html_url;
          }
        }
      }

      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.json(manifest);
    } catch {
      res.status(500).json({ error: 'Gagal membaca info versi aplikasi' });
    }
  };
  app.get('/api/app-version', handleAppVersion);
  app.get('/api/app/version', handleAppVersion);

  // 0b. Real-time "Dengar Bersama" (Listen Together) room manager (WebSocket + REST fallback)
  interface ServerRoomMember {
    id: string;
    name: string;
    avatar?: string;
    isHost: boolean;
    joinedAt: number;
    lastSeenMs: number;
  }
  interface ServerRoomTrack {
    id: string;
    title: string;
    artist: string;
    cover: string;
    duration: number;
    audioUrl?: string;
    c1?: string;
    c2?: string;
  }
  interface ServerRoomMessage {
    id: string;
    senderId: string;
    senderName: string;
    senderAvatar?: string;
    text: string;
    kind: 'chat' | 'system' | 'reaction';
    createdAt: number;
  }
  interface ServerRoomSongRequest {
    id: string;
    track: ServerRoomTrack;
    requestedById: string;
    requestedByName: string;
    createdAt: number;
  }
  interface ServerRoomState {
    code: string;
    roomName: string;
    hostId: string;
    isPrivate: boolean;
    showInPublicLobby: boolean;
    allowEveryoneControl: boolean;
    allowMemberRequests: boolean;
    inviteKey: string;
    authorizedMembers: Set<string>;
    members: Map<string, ServerRoomMember>;
    playback: {
      track: ServerRoomTrack | null;
      isPlaying: boolean;
      positionSec: number;
      updatedAtServerMs: number;
      updatedBy: string;
    };
    requests: ServerRoomSongRequest[];
    messages: ServerRoomMessage[];
    messageIds: Set<string>;
    updatedAtMs: number;
  }

  interface ServerGlobalChatMessage {
    id: string;
    senderId: string;
    senderName: string;
    senderAvatar?: string;
    kind: 'text' | 'sticker' | 'image' | 'video' | 'room_share' | 'system';
    text: string;
    stickerId?: string;
    mediaUrl?: string;
    mediaMime?: string;
    roomShare?: {
      code: string;
      roomName: string;
      isPrivate: boolean;
      inviteKey?: string;
      memberCount: number;
      trackTitle?: string;
      trackArtist?: string;
      trackCover?: string;
    };
    createdAt: number;
    reports: Set<string>;
  }

  interface UserModerationRecord {
    strikes: number;
    mutedUntilMs: number;
    muteReason: string;
    recentTexts: Array<{ norm: string; at: number }>;
  }

  const CHAT_RULES = [
    'Dilarang promosi judi online, slot, taruhan, atau pinjol ilegal.',
    'Dilarang spam pesan berulang atau menyebar tautan mencurigakan/promosi tanpa izin.',
    'Dilarang menghina, merundung, memfitnah, atau menggunakan kata kasar & SARA.',
    'Dilarang mengirim gambar/video pornografi, kekerasan, atau konten berbahaya.',
    'Saling menghormati sesama pendengar agar obrolan Zynova tetap nyaman.',
  ];

  const MAX_ROOM_MESSAGES = 120;
  const MAX_ROOM_REQUESTS = 20;
  const MAX_GLOBAL_MESSAGES = 150;
  const ROOM_IDLE_TTL_MS = 24 * 60 * 60 * 1000;
  const MEMBER_STALE_MS = 90 * 1000;
  const GLOBAL_MEDIA_DIR = path.resolve(os.tmpdir(), 'zynova-chat-media');
  try {
    fs.mkdirSync(GLOBAL_MEDIA_DIR, { recursive: true });
  } catch {
    // ignore
  }
  const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
  const GLOBAL_MEDIA_TTL_MS = 24 * 60 * 60 * 1000;

  const listenRooms = new Map<string, ServerRoomState>();
  const wsClientsByRoom = new Map<string, Set<WebSocket>>();
  const globalChatWsClients = new Set<WebSocket>();
  const globalOnlineMembers = new Map<string, { id: string; name: string; avatar?: string; lastSeenMs: number }>();
  const globalMessages: ServerGlobalChatMessage[] = [];
  const globalMessageIds = new Set<string>();
  const userModeration = new Map<string, UserModerationRecord>();
  const allWsClients = new Set<WebSocket>();
  const wsMeta = new WeakMap<WebSocket, { code: string; memberId: string }>();
  const wsGlobalMeta = new WeakMap<WebSocket, { memberId: string; name: string; avatar?: string }>();

  const sanitizeRoomCode = (raw: unknown): string =>
    String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 18) || 'ZYNOVA-2027';

  const sanitizeText = (raw: unknown, maxLen: number): string =>
    String(raw || '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, maxLen);

  const sanitizeAvatarUrl = (raw: unknown): string | undefined => {
    if (typeof raw !== 'string') return undefined;
    const s = raw.trim();
    if (!s || s.length > 65000) return undefined;
    if (/^https:\/\//i.test(s)) return s.slice(0, 1000);
    if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(s)) return s;
    return undefined;
  };

  const sanitizeInviteKey = (raw: unknown): string =>
    String(raw || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);

  const generateInviteKey = (): string => crypto.randomBytes(12).toString('base64url');

  const safeKeysEqual = (expected: string, provided: string): boolean => {
    if (!expected || !provided) return false;
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  };

  const getModRecord = (memberId: string): UserModerationRecord => {
    let rec = userModeration.get(memberId);
    if (!rec) {
      rec = { strikes: 0, mutedUntilMs: 0, muteReason: '', recentTexts: [] };
      userModeration.set(memberId, rec);
    }
    return rec;
  };

  const getMuteStatus = (memberId: string) => {
    const rec = userModeration.get(memberId);
    if (!rec) return { muted: false, mutedUntilMs: 0, strikes: 0, reason: '' };
    const now = Date.now();
    if (rec.mutedUntilMs > now) {
      return {
        muted: true,
        mutedUntilMs: rec.mutedUntilMs,
        strikes: rec.strikes,
        reason: rec.muteReason,
      };
    }
    return { muted: false, mutedUntilMs: 0, strikes: rec.strikes, reason: '' };
  };

  const normalizeForModeration = (raw: string): string =>
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[0@]/g, 'o')
      .replace(/[1!|]/g, 'i')
      .replace(/3/g, 'e')
      .replace(/4/g, 'a')
      .replace(/[5$]/g, 's')
      .replace(/7/g, 't')
      .replace(/[^a-z0-9\s.:/-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const collapseLetters = (raw: string): string =>
    normalizeForModeration(raw).replace(/[^a-z]/g, '');

  const GAMBLING_PATTERNS: RegExp[] = [
    /\b(judi\s*online|judol|slot\s*gacor|situs\s*gacor|situs\s*judi|link\s*gacor|rtp\s*live|maxwin|pola\s*gacor|spin\s*gacor|deposit\s*pulsa|depo\s*10k|depo\s*25k|casino\s*online|togel\s*online|sbobet|pragmatic\s*play|pg\s*soft|joker123|bandar\s*bola|taruhan\s*bola|scatter\s*hitam|anti\s*rungkad|bonus\s*new\s*member|pinjol\s*ilegal)\b/i,
    /\b(gacor|maxwin|judol|sbobet|togel|jackpot|casino|slot88|zeus88|olympus88|mahjong\s*ways)\b/i,
  ];
  const GAMBLING_COMPACT = ['judionline', 'slotgacor', 'situsslot', 'situsjudi', 'rtplive', 'depo10k', 'sbobet', 'maxwin', 'antirungkad', 'bonusnewmember'];
  const PROMO_SPAM_PATTERNS: RegExp[] = [
    /(bit\.ly|tinyurl\.com|cutt\.ly|s\.id|linktr\.ee|t\.me\/|wa\.me\/)/i,
    /\b(open\s*order|jastip|jual\s*akun|beli\s*followers|suntik\s*followers|dm\s*for\s*promo|klik\s*link\s*bio|daftar\s*sekarang|join\s*grup\s*wa)\b/i,
  ];
  const INSULT_PATTERNS: RegExp[] = [
    /\b(anjing|babi|bangsat|kontol|memek|ngentot|jancok|jancuk|goblok|tolol|bajingan|keparat|lonte|perek|pelacur|sundal|kampret|pecundang|idiot|brengsek|kunyuk|setan\s*lu|matilah\s*lu|bunuh\s*diri)\b/i,
  ];

  const evaluateModeration = (
    memberId: string,
    text: string
  ): { allowed: boolean; reason?: string; category?: string; mutedUntilMs?: number; strikes?: number } => {
    const mute = getMuteStatus(memberId);
    if (mute.muted) {
      const mins = Math.max(1, Math.ceil((mute.mutedUntilMs - Date.now()) / 60000));
      return {
        allowed: false,
        category: 'MUTED',
        reason: `Akun kamu sedang dibisukan (${mins} menit lagi): ${mute.reason || 'Melanggar aturan obrolan.'}`,
        mutedUntilMs: mute.mutedUntilMs,
        strikes: mute.strikes,
      };
    }

    const norm = normalizeForModeration(text);
    const compact = collapseLetters(text);
    let violation = '';
    if (
      GAMBLING_PATTERNS.some((re) => re.test(norm)) ||
      GAMBLING_COMPACT.some((kw) => compact.includes(kw))
    ) {
      violation = 'Promosi judi online / taruhan dilarang';
    } else if (PROMO_SPAM_PATTERNS.some((re) => re.test(text))) {
      violation = 'Promosi atau tautan spam tidak diizinkan';
    } else if (INSULT_PATTERNS.some((re) => re.test(norm))) {
      violation = 'Bahasa kasar atau penghinaan terhadap orang lain dilarang';
    } else if (memberId) {
      const rec = getModRecord(memberId);
      const now = Date.now();
      rec.recentTexts = rec.recentTexts.filter((x) => now - x.at < 20000);
      const sameCount = rec.recentTexts.filter((x) => x.norm === norm && norm.length >= 4).length;
      if (sameCount >= 2) {
        violation = 'Spam pesan berulang tidak diizinkan';
      } else {
        rec.recentTexts.push({ norm, at: now });
      }
    }

    if (!violation) return { allowed: true };

    const rec = getModRecord(memberId);
    rec.strikes += 1;
    let mutedUntilMs = 0;
    if (rec.strikes === 2) {
      mutedUntilMs = Date.now() + 15 * 60 * 1000;
      rec.mutedUntilMs = mutedUntilMs;
      rec.muteReason = violation;
    } else if (rec.strikes >= 3) {
      mutedUntilMs = Date.now() + 24 * 60 * 60 * 1000;
      rec.mutedUntilMs = mutedUntilMs;
      rec.muteReason = violation;
    }
    return {
      allowed: false,
      category: mutedUntilMs ? 'AUTO_MUTED' : 'AUTO_DELETED',
      reason: mutedUntilMs
        ? `Pesan dihapus otomatis (${violation}). Akun dibisukan sementara (${rec.strikes >= 3 ? '24 jam' : '15 menit'}).`
        : `Pesan dihapus otomatis: ${violation} (Peringatan ${rec.strikes}/3).`,
      mutedUntilMs: mutedUntilMs || undefined,
      strikes: rec.strikes,
    };
  };

  const canAccessRoom = (
    room: ServerRoomState,
    memberId: string,
    providedKey: string
  ): boolean => {
    if (!room.isPrivate) return true;
    if (memberId && room.hostId === memberId) return true;
    if (providedKey && safeKeysEqual(room.inviteKey, providedKey)) {
      if (memberId) room.authorizedMembers.add(memberId);
      return true;
    }
    return false;
  };

  const getOrCreateRoom = (
    code: string,
    createOpts?: {
      isPrivate?: boolean;
      roomName?: string;
      showInPublicLobby?: boolean;
      allowEveryoneControl?: boolean;
      allowMemberRequests?: boolean;
    }
  ): ServerRoomState => {
    const clean = sanitizeRoomCode(code);
    let room = listenRooms.get(clean);
    if (!room) {
      const isPrivate = Boolean(createOpts?.isPrivate);
      const roomName = sanitizeText(createOpts?.roomName, 40) || `Ruang ${clean}`;
      const showInPublicLobby = isPrivate
        ? false
        : typeof createOpts?.showInPublicLobby === 'boolean'
        ? createOpts.showInPublicLobby
        : true;
      room = {
        code: clean,
        roomName,
        hostId: '',
        isPrivate,
        showInPublicLobby,
        allowEveryoneControl:
          typeof createOpts?.allowEveryoneControl === 'boolean'
            ? createOpts.allowEveryoneControl
            : true,
        allowMemberRequests:
          typeof createOpts?.allowMemberRequests === 'boolean'
            ? createOpts.allowMemberRequests
            : true,
        inviteKey: isPrivate ? generateInviteKey() : '',
        authorizedMembers: new Set(),
        members: new Map(),
        playback: {
          track: null,
          isPlaying: false,
          positionSec: 0,
          updatedAtServerMs: Date.now(),
          updatedBy: '',
        },
        requests: [],
        messages: [],
        messageIds: new Set(),
        updatedAtMs: Date.now(),
      };
      listenRooms.set(clean, room);
    }
    room.updatedAtMs = Date.now();
    return room;
  };

  const pruneRoomMembers = (room: ServerRoomState) => {
    const now = Date.now();
    for (const [mid, m] of room.members.entries()) {
      if (now - m.lastSeenMs > MEMBER_STALE_MS) {
        room.members.delete(mid);
      }
    }
    if (room.hostId && !room.members.has(room.hostId)) {
      const next = room.members.values().next().value;
      room.hostId = next ? next.id : '';
    }
    for (const m of room.members.values()) {
      m.isHost = m.id === room.hostId;
    }
  };

  const serializeRoom = (room: ServerRoomState, includeInviteKey = false) => {
    pruneRoomMembers(room);
    return {
      code: room.code,
      roomName: room.roomName,
      hostId: room.hostId,
      isPrivate: room.isPrivate,
      showInPublicLobby: !room.isPrivate && room.showInPublicLobby,
      allowEveryoneControl: room.allowEveryoneControl,
      allowMemberRequests: room.allowMemberRequests,
      inviteKey: includeInviteKey && room.isPrivate ? room.inviteKey : undefined,
      members: Array.from(room.members.values()).map(({ id, name, avatar, isHost, joinedAt }) => ({
        id,
        name,
        avatar,
        isHost,
        joinedAt,
      })),
      playback: room.playback,
      requests: room.requests,
      messages: room.messages,
      serverTimeMs: Date.now(),
    };
  };

  const listPublicRooms = () => {
    const items: Array<{
      code: string;
      roomName: string;
      memberCount: number;
      hostName: string;
      allowEveryoneControl: boolean;
      allowMemberRequests: boolean;
      track: {
        id: string;
        title: string;
        artist: string;
        cover: string;
        isPlaying: boolean;
      } | null;
      updatedAtMs: number;
    }> = [];
    for (const room of listenRooms.values()) {
      pruneRoomMembers(room);
      if (room.isPrivate || !room.showInPublicLobby) continue;
      if (room.members.size === 0) continue;
      const hostMember = room.members.get(room.hostId) || room.members.values().next().value;
      items.push({
        code: room.code,
        roomName: room.roomName,
        memberCount: room.members.size,
        hostName: hostMember?.name || 'Pendengar Zynova',
        allowEveryoneControl: room.allowEveryoneControl,
        allowMemberRequests: room.allowMemberRequests,
        track: room.playback.track
          ? {
              id: room.playback.track.id,
              title: room.playback.track.title,
              artist: room.playback.track.artist,
              cover: room.playback.track.cover,
              isPlaying: room.playback.isPlaying,
            }
          : null,
        updatedAtMs: room.updatedAtMs,
      });
    }
    return items.sort((a, b) => b.memberCount - a.memberCount || b.updatedAtMs - a.updatedAtMs).slice(0, 30);
  };

  let lobbyNotifyTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleLobbyNotify = () => {
    if (lobbyNotifyTimer) return;
    lobbyNotifyTimer = setTimeout(() => {
      lobbyNotifyTimer = null;
      const payload = JSON.stringify({ type: 'lobby_changed' });
      for (const client of allWsClients) {
        if (client.readyState === WebSocket.OPEN) {
          try {
            client.send(payload);
          } catch {
            // ignore dead socket
          }
        }
      }
    }, 350);
    if (typeof lobbyNotifyTimer.unref === 'function') lobbyNotifyTimer.unref();
  };

  const pushRoomMessage = (room: ServerRoomState, msg: ServerRoomMessage): boolean => {
    if (room.messageIds.has(msg.id)) return false;
    room.messageIds.add(msg.id);
    room.messages.push(msg);
    while (room.messages.length > MAX_ROOM_MESSAGES) {
      const removed = room.messages.shift();
      if (removed) room.messageIds.delete(removed.id);
    }
    room.updatedAtMs = Date.now();
    return true;
  };

  const touchMember = (
    room: ServerRoomState,
    memberIdRaw: unknown,
    nameRaw: unknown,
    avatarRaw?: unknown
  ): boolean => {
    const memberId = sanitizeText(memberIdRaw, 64);
    if (!memberId) return false;
    const name = sanitizeText(nameRaw, 32) || 'Pendengar Zynova';
    const avatar = sanitizeAvatarUrl(avatarRaw);
    const now = Date.now();
    const existing = room.members.get(memberId);
    if (existing) {
      existing.name = name;
      if (avatar !== undefined) existing.avatar = avatar;
      existing.lastSeenMs = now;
      return false;
    }
    if (!room.hostId) room.hostId = memberId;
    room.members.set(memberId, {
      id: memberId,
      name,
      avatar,
      isHost: room.hostId === memberId,
      joinedAt: now,
      lastSeenMs: now,
    });
    return true;
  };

  const broadcastRoom = (room: ServerRoomState) => {
    const clients = wsClientsByRoom.get(room.code);
    if (!clients || clients.size === 0) return;
    const payload = JSON.stringify({ type: 'snapshot', room: serializeRoom(room, true) });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(payload);
        } catch {
          // ignore dead socket
        }
      }
    }
  };

  // Global Chat helpers
  const pruneGlobalPresence = () => {
    const now = Date.now();
    for (const [mid, info] of globalOnlineMembers.entries()) {
      if (now - info.lastSeenMs > MEMBER_STALE_MS) {
        globalOnlineMembers.delete(mid);
      }
    }
  };

  const serializeGlobalMsg = (m: ServerGlobalChatMessage) => ({
    id: m.id,
    senderId: m.senderId,
    senderName: m.senderName,
    senderAvatar: m.senderAvatar,
    kind: m.kind,
    text: m.text,
    stickerId: m.stickerId,
    mediaUrl: m.mediaUrl,
    mediaMime: m.mediaMime,
    roomShare: m.roomShare,
    createdAt: m.createdAt,
    reportCount: m.reports.size,
  });

  const pushGlobalMessage = (msg: ServerGlobalChatMessage): boolean => {
    if (globalMessageIds.has(msg.id)) return false;
    globalMessageIds.add(msg.id);
    globalMessages.push(msg);
    while (globalMessages.length > MAX_GLOBAL_MESSAGES) {
      const removed = globalMessages.shift();
      if (removed) globalMessageIds.delete(removed.id);
    }
    return true;
  };

  const broadcastGlobal = (payloadObj: Record<string, unknown>) => {
    const payload = JSON.stringify(payloadObj);
    for (const client of globalChatWsClients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(payload);
        } catch {
          // ignore dead socket
        }
      }
    }
  };

  const broadcastGlobalPresence = () => {
    pruneGlobalPresence();
    broadcastGlobal({
      type: 'global_presence',
      onlineCount: Math.max(globalOnlineMembers.size, globalChatWsClients.size),
    });
  };

  const applyRoomSettingsUpdate = (
    room: ServerRoomState,
    body: Record<string, unknown>
  ): string[] => {
    const notes: string[] = [];
    if (typeof body.roomName === 'string') {
      const cleanName = sanitizeText(body.roomName, 40);
      if (cleanName && cleanName !== room.roomName) {
        room.roomName = cleanName;
        notes.push(`Nama ruang diubah menjadi "${cleanName}"`);
      }
    }
    if (typeof body.isPrivate === 'boolean' && body.isPrivate !== room.isPrivate) {
      room.isPrivate = body.isPrivate;
      if (room.isPrivate) {
        if (!room.inviteKey) room.inviteKey = generateInviteKey();
        room.showInPublicLobby = false;
        notes.push('Ruang diubah ke Privat — anggota baru wajib memakai tautan atau QR');
      } else {
        room.showInPublicLobby = true;
        notes.push('Ruang diubah ke Publik');
      }
    }
    if (typeof body.showInPublicLobby === 'boolean') {
      const nextShow = room.isPrivate ? false : body.showInPublicLobby;
      if (nextShow !== room.showInPublicLobby) {
        room.showInPublicLobby = nextShow;
        notes.push(
          nextShow
            ? 'Ruang ditampilkan di daftar Ruang Aktif Publik'
            : 'Ruang disembunyikan dari daftar Ruang Aktif Publik'
        );
      }
    }
    if (
      typeof body.allowEveryoneControl === 'boolean' &&
      body.allowEveryoneControl !== room.allowEveryoneControl
    ) {
      room.allowEveryoneControl = body.allowEveryoneControl;
      notes.push(
        body.allowEveryoneControl
          ? 'Semua anggota kini boleh mengatur musik'
          : 'Kini hanya host yang boleh mengatur musik'
      );
    }
    if (
      typeof body.allowMemberRequests === 'boolean' &&
      body.allowMemberRequests !== room.allowMemberRequests
    ) {
      room.allowMemberRequests = body.allowMemberRequests;
      notes.push(
        body.allowMemberRequests
          ? 'Anggota kini boleh meminta lagu'
          : 'Permintaan lagu dari anggota dimatikan'
      );
    }
    room.updatedAtMs = Date.now();
    return notes;
  };

  // Prune stale idle rooms, global presence & expired chat media periodically
  const roomPruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of listenRooms.entries()) {
      pruneRoomMembers(room);
      if (room.members.size === 0 && now - room.updatedAtMs > ROOM_IDLE_TTL_MS) {
        listenRooms.delete(code);
        wsClientsByRoom.delete(code);
      }
    }
    pruneGlobalPresence();
    try {
      const files = fs.readdirSync(GLOBAL_MEDIA_DIR);
      for (const f of files) {
        const full = path.resolve(GLOBAL_MEDIA_DIR, f);
        if (!full.startsWith(GLOBAL_MEDIA_DIR + path.sep)) continue;
        const st = fs.statSync(full);
        if (now - st.mtimeMs > GLOBAL_MEDIA_TTL_MS) {
          fs.unlinkSync(full);
        }
      }
    } catch {
      // ignore
    }
  }, 15 * 60 * 1000);
  if (typeof roomPruneTimer.unref === 'function') roomPruneTimer.unref();

  const applyTrackSanitize = (raw: unknown): ServerRoomTrack | null => {
    if (!raw || typeof raw !== 'object') return null;
    const t = raw as Record<string, unknown>;
    const id = sanitizeText(t.id, 128);
    const title = sanitizeText(t.title, 160);
    if (!id || !title) return null;
    const rawAudio = typeof t.audioUrl === 'string' ? t.audioUrl.trim() : '';
    const safeAudio =
      rawAudio && !rawAudio.startsWith('blob:') && (/^https?:\/\//i.test(rawAudio) || rawAudio.startsWith('/api/'))
        ? rawAudio.slice(0, 1000)
        : undefined;
    const rawCover = typeof t.cover === 'string' ? t.cover.trim() : '';
    const safeCover = /^https?:\/\//i.test(rawCover) || rawCover.startsWith('data:image/')
      ? rawCover.slice(0, 1200)
      : '';
    return {
      id,
      title,
      artist: sanitizeText(t.artist, 120) || 'Artis',
      cover: safeCover,
      duration: Math.max(10, Math.min(7200, Math.round(Number(t.duration) || 180))),
      audioUrl: safeAudio,
      c1: typeof t.c1 === 'string' ? t.c1.slice(0, 24) : undefined,
      c2: typeof t.c2 === 'string' ? t.c2.slice(0, 24) : undefined,
    };
  };

  // List active PUBLIC rooms only (never exposes private rooms or invite keys)
  app.get('/api/rooms/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ rooms: listPublicRooms(), serverTimeMs: Date.now() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const memberId = sanitizeText(req.query.memberId, 64);
    const providedKey = sanitizeInviteKey(req.query.key);
    const wantPrivate = req.query.isPrivate === '1' || req.query.isPrivate === 'true';
    const wantShowLobby = req.query.showInPublicLobby === '0' ? false : req.query.showInPublicLobby === '1' ? true : undefined;
    const wantAllControl = req.query.allowEveryoneControl === '0' ? false : req.query.allowEveryoneControl === '1' ? true : undefined;
    const wantRequests = req.query.allowMemberRequests === '0' ? false : req.query.allowMemberRequests === '1' ? true : undefined;
    const wantName = typeof req.query.roomName === 'string' ? req.query.roomName : undefined;
    const room =
      listenRooms.get(clean) ||
      getOrCreateRoom(clean, {
        isPrivate: wantPrivate,
        roomName: wantName,
        showInPublicLobby: wantShowLobby,
        allowEveryoneControl: wantAllControl,
        allowMemberRequests: wantRequests,
      });

    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({
        error: 'Ruang ini privat. Masuk menggunakan tautan undangan atau QR.',
        code: 'PRIVATE_ROOM',
      });
      return;
    }

    const joined = touchMember(room, memberId, req.query.name);
    if (room.isPrivate && memberId) {
      room.authorizedMembers.add(memberId);
    }
    if (joined) {
      pushRoomMessage(room, {
        id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Zynova',
        text: `${sanitizeText(req.query.name, 32) || 'Pendengar Zynova'} bergabung ke ruang`,
        kind: 'system',
        createdAt: Date.now(),
      });
      broadcastRoom(room);
      if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/settings', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const room = listenRooms.get(clean);
    if (!room) {
      res.status(404).json({ error: 'Ruang tidak ditemukan' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64);
    const providedKey = sanitizeInviteKey(body.inviteKey);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({ error: 'Akses ruang ditolak', code: 'PRIVATE_ROOM' });
      return;
    }
    pruneRoomMembers(room);
    if (room.hostId && memberId !== room.hostId) {
      res.status(403).json({ error: 'Hanya host yang dapat mengubah pengaturan ruang' });
      return;
    }
    const notes = applyRoomSettingsUpdate(room, body);
    for (const note of notes) {
      pushRoomMessage(room, {
        id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Zynova',
        text: note,
        kind: 'system',
        createdAt: Date.now(),
      });
    }
    broadcastRoom(room);
    scheduleLobbyNotify();
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/privacy', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const room = listenRooms.get(clean);
    if (!room) {
      res.status(404).json({ error: 'Ruang tidak ditemukan' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64);
    const providedKey = sanitizeInviteKey(body.inviteKey);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({ error: 'Akses ruang ditolak', code: 'PRIVATE_ROOM' });
      return;
    }
    pruneRoomMembers(room);
    if (room.hostId && memberId !== room.hostId) {
      res.status(403).json({ error: 'Hanya host yang dapat mengubah privasi ruang' });
      return;
    }
    const notes = applyRoomSettingsUpdate(room, { isPrivate: Boolean(body.isPrivate) });
    for (const note of notes) {
      pushRoomMessage(room, {
        id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Zynova',
        text: note,
        kind: 'system',
        createdAt: Date.now(),
      });
    }
    broadcastRoom(room);
    scheduleLobbyNotify();
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/requests', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const room = listenRooms.get(clean);
    if (!room) {
      res.status(404).json({ error: 'Ruang tidak ditemukan' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64) || 'guest';
    const providedKey = sanitizeInviteKey(body.inviteKey);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({ error: 'Akses ruang ditolak', code: 'PRIVATE_ROOM' });
      return;
    }
    pruneRoomMembers(room);
    if (!room.allowMemberRequests && room.hostId && memberId !== room.hostId) {
      res.status(403).json({ error: 'Host mematikan fitur permintaan lagu', code: 'REQUESTS_DISABLED' });
      return;
    }
    const track = applyTrackSanitize(body.track);
    if (!track) {
      res.status(400).json({ error: 'Data lagu tidak valid' });
      return;
    }
    const name = sanitizeText(body.name, 32) || 'Pendengar Zynova';
    touchMember(room, memberId, name, body.avatar);
    const reqItem: ServerRoomSongRequest = {
      id: `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      track,
      requestedById: memberId,
      requestedByName: name,
      createdAt: Date.now(),
    };
    room.requests.push(reqItem);
    while (room.requests.length > MAX_ROOM_REQUESTS) room.requests.shift();
    pushRoomMessage(room, {
      id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: 'Zynova',
      text: `${name} meminta lagu "${track.title}"`,
      kind: 'system',
      createdAt: Date.now(),
    });
    broadcastRoom(room);
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/requests/:reqId/resolve', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const room = listenRooms.get(clean);
    if (!room) {
      res.status(404).json({ error: 'Ruang tidak ditemukan' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64);
    const providedKey = sanitizeInviteKey(body.inviteKey);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({ error: 'Akses ruang ditolak', code: 'PRIVATE_ROOM' });
      return;
    }
    pruneRoomMembers(room);
    if (room.hostId && memberId !== room.hostId) {
      res.status(403).json({ error: 'Hanya host yang dapat mengelola permintaan lagu' });
      return;
    }
    const reqId = sanitizeText(req.params.reqId, 64);
    const idx = room.requests.findIndex((r) => r.id === reqId);
    if (idx === -1) {
      res.status(404).json({ error: 'Permintaan tidak ditemukan' });
      return;
    }
    const [item] = room.requests.splice(idx, 1);
    const accept = body.action === 'accept';
    const hostName = sanitizeText(body.name, 32) || 'Host';
    if (accept) {
      room.playback = {
        track: item.track,
        isPlaying: true,
        positionSec: 0,
        updatedAtServerMs: Date.now(),
        updatedBy: hostName,
      };
      pushRoomMessage(room, {
        id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Zynova',
        text: `Host memutar permintaan dari ${item.requestedByName}: "${item.track.title}"`,
        kind: 'system',
        createdAt: Date.now(),
      });
    }
    room.updatedAtMs = Date.now();
    broadcastRoom(room);
    if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/messages', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64) || 'guest';
    const providedKey = sanitizeInviteKey(body.inviteKey);
    const room = listenRooms.get(clean) || getOrCreateRoom(clean);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({
        error: 'Ruang ini privat. Masuk menggunakan tautan undangan atau QR.',
        code: 'PRIVATE_ROOM',
      });
      return;
    }
    const name = sanitizeText(body.name, 32) || 'Pendengar Zynova';
    const text = sanitizeText(body.text, 280);
    if (!text) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong' });
      return;
    }
    const kind = body.kind === 'reaction' ? 'reaction' : 'chat';
    if (kind === 'chat') {
      const mod = evaluateModeration(memberId, text);
      if (!mod.allowed) {
        res.status(422).json({
          error: mod.reason || 'Pesan melanggar aturan obrolan',
          code: mod.category || 'AUTO_DELETED',
          mutedUntilMs: mod.mutedUntilMs,
          strikes: mod.strikes,
        });
        return;
      }
    }
    touchMember(room, memberId, name, body.avatar);
    const msgId = sanitizeText(body.id, 64) || `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    pushRoomMessage(room, {
      id: msgId,
      senderId: memberId,
      senderName: name,
      senderAvatar: sanitizeAvatarUrl(body.avatar),
      text,
      kind,
      createdAt: Date.now(),
    });
    broadcastRoom(room);
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  app.post('/api/rooms/:code/sync', (req, res) => {
    const clean = sanitizeRoomCode(req.params.code);
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64) || 'guest';
    const providedKey = sanitizeInviteKey(body.inviteKey);
    const room = listenRooms.get(clean) || getOrCreateRoom(clean);
    if (!canAccessRoom(room, memberId, providedKey)) {
      res.status(403).json({
        error: 'Ruang ini privat. Masuk menggunakan tautan undangan atau QR.',
        code: 'PRIVATE_ROOM',
      });
      return;
    }
    pruneRoomMembers(room);
    if (!room.allowEveryoneControl && room.hostId && memberId !== room.hostId) {
      res.status(403).json({
        error: 'Hanya host yang dapat mengatur musik di ruang ini.',
        code: 'HOST_ONLY_CONTROL',
      });
      return;
    }
    const name = sanitizeText(body.name, 32) || 'Pendengar Zynova';
    touchMember(room, memberId, name, body.avatar);
    const nextTrack = applyTrackSanitize(body.track);
    if (nextTrack) {
      room.playback = {
        track: nextTrack,
        isPlaying: Boolean(body.isPlaying),
        positionSec: Math.max(0, Math.min(nextTrack.duration, Number(body.positionSec) || 0)),
        updatedAtServerMs: Date.now(),
        updatedBy: name,
      };
    } else if (room.playback.track) {
      room.playback = {
        ...room.playback,
        isPlaying: Boolean(body.isPlaying),
        positionSec: Math.max(0, Number(body.positionSec) || room.playback.positionSec),
        updatedAtServerMs: Date.now(),
        updatedBy: name,
      };
    }
    room.updatedAtMs = Date.now();
    broadcastRoom(room);
    if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
    res.json({ ok: true, room: serializeRoom(room, true) });
  });

  // 0c. Global Chat (Obrolan Umum) REST API + Safe Media Upload
  app.get('/api/global-chat', (req, res) => {
    const memberId = sanitizeText(req.query.memberId, 64);
    const name = sanitizeText(req.query.name, 32) || 'Pendengar Zynova';
    if (memberId) {
      globalOnlineMembers.set(memberId, {
        id: memberId,
        name,
        lastSeenMs: Date.now(),
      });
    }
    pruneGlobalPresence();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      messages: globalMessages.map(serializeGlobalMsg),
      onlineCount: Math.max(globalOnlineMembers.size, globalChatWsClients.size),
      rules: CHAT_RULES,
      muteStatus: memberId ? getMuteStatus(memberId) : { muted: false, mutedUntilMs: 0, strikes: 0, reason: '' },
      serverTimeMs: Date.now(),
    });
  });

  const ALLOWED_CHAT_MEDIA: Record<string, { ext: string; canonMime: string; maxBytes: number; kind: 'image' | 'video' }> = {
    'image/jpeg': { ext: 'jpg', canonMime: 'image/jpeg', maxBytes: MAX_IMAGE_BYTES, kind: 'image' },
    'image/jpg': { ext: 'jpg', canonMime: 'image/jpeg', maxBytes: MAX_IMAGE_BYTES, kind: 'image' },
    'image/png': { ext: 'png', canonMime: 'image/png', maxBytes: MAX_IMAGE_BYTES, kind: 'image' },
    'image/webp': { ext: 'webp', canonMime: 'image/webp', maxBytes: MAX_IMAGE_BYTES, kind: 'image' },
    'image/gif': { ext: 'gif', canonMime: 'image/gif', maxBytes: MAX_IMAGE_BYTES, kind: 'image' },
    'video/mp4': { ext: 'mp4', canonMime: 'video/mp4', maxBytes: MAX_VIDEO_BYTES, kind: 'video' },
    'video/quicktime': { ext: 'mp4', canonMime: 'video/mp4', maxBytes: MAX_VIDEO_BYTES, kind: 'video' },
    'video/x-m4v': { ext: 'mp4', canonMime: 'video/mp4', maxBytes: MAX_VIDEO_BYTES, kind: 'video' },
    'video/3gpp': { ext: 'mp4', canonMime: 'video/mp4', maxBytes: MAX_VIDEO_BYTES, kind: 'video' },
    'video/webm': { ext: 'webm', canonMime: 'video/webm', maxBytes: MAX_VIDEO_BYTES, kind: 'video' },
  };

  const hasValidMagicBytes = (buf: Buffer, canonMime: string): boolean => {
    if (buf.length < 12) return false;
    if (canonMime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (canonMime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (canonMime === 'image/gif') return buf.slice(0, 4).toString('ascii') === 'GIF8';
    if (canonMime === 'image/webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
    if (canonMime === 'video/mp4') {
      const box = buf.slice(4, 8).toString('ascii');
      return box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'free' || box === 'wide' || box === 'skip';
    }
    if (canonMime === 'video/webm') return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    return false;
  };

  app.post('/api/global-chat/upload', express.json({ limit: '14mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64) || 'guest';
    const mute = getMuteStatus(memberId);
    if (mute.muted) {
      const mins = Math.max(1, Math.ceil((mute.mutedUntilMs - Date.now()) / 60000));
      res.status(403).json({
        error: `Akun kamu sedang dibisukan (${mins} menit lagi). Tidak dapat mengunggah media.`,
        code: 'MUTED',
        mutedUntilMs: mute.mutedUntilMs,
      });
      return;
    }
    const rawMime = String(body.mime || '').toLowerCase().split(';')[0].trim();
    const spec = ALLOWED_CHAT_MEDIA[rawMime];
    if (!spec) {
      res.status(400).json({ error: 'Format file tidak didukung (gunakan JPG, PNG, WebP, GIF, MP4, MOV, atau WebM).' });
      return;
    }
    const rawData = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    const cleanedBase64 = (rawData.includes(',') ? rawData.split(',')[1] || '' : rawData).replace(/\s+/g, '');
    if (!cleanedBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
      res.status(400).json({ error: 'Data media tidak valid.' });
      return;
    }
    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (buffer.length === 0 || buffer.length > spec.maxBytes) {
      res.status(413).json({
        error: spec.kind === 'video' ? 'Ukuran video maksimal 8 MB.' : 'Ukuran gambar maksimal 3 MB.',
      });
      return;
    }
    if (!hasValidMagicBytes(buffer, spec.canonMime)) {
      res.status(400).json({ error: 'Isi file tidak sesuai dengan format gambar/video.' });
      return;
    }
    const fileName = `${crypto.randomUUID()}.${spec.ext}`;
    const dest = path.resolve(GLOBAL_MEDIA_DIR, fileName);
    if (!dest.startsWith(GLOBAL_MEDIA_DIR + path.sep)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }
    try {
      fs.writeFileSync(dest, buffer);
    } catch {
      res.status(500).json({ error: 'Gagal menyimpan media.' });
      return;
    }
    res.json({
      ok: true,
      mediaUrl: `/api/global-chat/media/${fileName}`,
      mediaMime: spec.canonMime,
      kind: spec.kind,
    });
  });

  app.get('/api/global-chat/media/:fileId', (req, res) => {
    const fileId = String(req.params.fileId || '').trim();
    if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif|mp4|webm)$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid media ID' });
      return;
    }
    const full = path.resolve(GLOBAL_MEDIA_DIR, fileId);
    if (!full.startsWith(GLOBAL_MEDIA_DIR + path.sep) || !fs.existsSync(full)) {
      res.status(404).json({ error: 'Media tidak ditemukan' });
      return;
    }
    const ext = fileId.split('.').pop() || '';
    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
      mp4: 'video/mp4',
      webm: 'video/webm',
    };
    const stat = fs.statSync(full);
    const total = stat.size;
    const contentType = mimeMap[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const range = req.headers.range;
    if (range && typeof range === 'string') {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(full, { start, end }).pipe(res);
          return;
        }
      }
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(full).pipe(res);
  });

  const buildSanitizedGlobalMessage = (
    body: Record<string, unknown>,
    memberId: string,
    name: string
  ): { ok: true; msg: ServerGlobalChatMessage } | { ok: false; status: number; error: string; code?: string; mutedUntilMs?: number; strikes?: number } => {
    const mute = getMuteStatus(memberId);
    if (mute.muted) {
      const mins = Math.max(1, Math.ceil((mute.mutedUntilMs - Date.now()) / 60000));
      return {
        ok: false,
        status: 403,
        code: 'MUTED',
        error: `Akun kamu sedang dibisukan (${mins} menit lagi): ${mute.reason || 'Melanggar aturan obrolan.'}`,
        mutedUntilMs: mute.mutedUntilMs,
        strikes: mute.strikes,
      };
    }

    const rawKind = String(body.kind || 'text');
    const kind: ServerGlobalChatMessage['kind'] =
      rawKind === 'sticker' || rawKind === 'image' || rawKind === 'video' || rawKind === 'room_share'
        ? rawKind
        : 'text';
    const text = sanitizeText(body.text, 360);

    if (text) {
      const mod = evaluateModeration(memberId, text);
      if (!mod.allowed) {
        return {
          ok: false,
          status: 422,
          code: mod.category || 'AUTO_DELETED',
          error: mod.reason || 'Pesan melanggar aturan obrolan dan dihapus otomatis.',
          mutedUntilMs: mod.mutedUntilMs,
          strikes: mod.strikes,
        };
      }
    }

    const msgId = sanitizeText(body.id, 64) || `gc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const senderAvatar = sanitizeAvatarUrl(body.avatar);

    if (kind === 'sticker') {
      const stickerId = sanitizeText(body.stickerId, 32);
      if (!stickerId) return { ok: false, status: 400, error: 'Stiker tidak valid' };
      return {
        ok: true,
        msg: {
          id: msgId,
          senderId: memberId,
          senderName: name,
          senderAvatar,
          kind: 'sticker',
          text,
          stickerId,
          createdAt: Date.now(),
          reports: new Set(),
        },
      };
    }

    if (kind === 'image' || kind === 'video') {
      const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';
      if (!/^\/api\/global-chat\/media\/[a-f0-9-]{36}\.(jpg|png|webp|gif|mp4|webm)$/.test(mediaUrl)) {
        return { ok: false, status: 400, error: 'URL media tidak valid' };
      }
      const mediaMime = sanitizeText(body.mediaMime, 32);
      return {
        ok: true,
        msg: {
          id: msgId,
          senderId: memberId,
          senderName: name,
          senderAvatar,
          kind,
          text,
          mediaUrl,
          mediaMime,
          createdAt: Date.now(),
          reports: new Set(),
        },
      };
    }

    if (kind === 'room_share') {
      const rs = (body.roomShare || {}) as Record<string, unknown>;
      const code = sanitizeRoomCode(rs.code);
      const room = listenRooms.get(code);
      const isPrivate = Boolean(room?.isPrivate ?? rs.isPrivate);
      const providedShareKey = sanitizeInviteKey(rs.inviteKey);
      const safeKey = isPrivate
        ? room
          ? canAccessRoom(room, memberId, providedShareKey)
            ? room.inviteKey
            : undefined
          : providedShareKey || undefined
        : undefined;
      return {
        ok: true,
        msg: {
          id: msgId,
          senderId: memberId,
          senderName: name,
          senderAvatar,
          kind: 'room_share',
          text: text || `Yuk gabung ke ruang ${room?.roomName || code}!`,
          roomShare: {
            code,
            roomName: sanitizeText(room?.roomName || rs.roomName, 40) || `Ruang ${code}`,
            isPrivate,
            inviteKey: safeKey || undefined,
            memberCount: room ? room.members.size : Math.max(1, Number(rs.memberCount) || 1),
            trackTitle: sanitizeText(room?.playback.track?.title || rs.trackTitle, 120) || undefined,
            trackArtist: sanitizeText(room?.playback.track?.artist || rs.trackArtist, 100) || undefined,
            trackCover: (() => {
              const raw = String(room?.playback.track?.cover || rs.trackCover || '').trim();
              return /^https?:\/\//i.test(raw) ? raw.slice(0, 600) : undefined;
            })(),
          },
          createdAt: Date.now(),
          reports: new Set(),
        },
      };
    }

    if (!text) return { ok: false, status: 400, error: 'Pesan tidak boleh kosong' };
    return {
      ok: true,
      msg: {
        id: msgId,
        senderId: memberId,
        senderName: name,
        senderAvatar,
        kind: 'text',
        text,
        createdAt: Date.now(),
        reports: new Set(),
      },
    };
  };

  app.post('/api/global-chat/messages', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeText(body.memberId, 64) || 'guest';
    const name = sanitizeText(body.name, 32) || 'Pendengar Zynova';
    const result = buildSanitizedGlobalMessage(body, memberId, name);
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        code: result.code,
        mutedUntilMs: result.mutedUntilMs,
        strikes: result.strikes,
      });
      return;
    }
    globalOnlineMembers.set(memberId, {
      id: memberId,
      name,
      avatar: sanitizeAvatarUrl(body.avatar),
      lastSeenMs: Date.now(),
    });
    const pushed = pushGlobalMessage(result.msg);
    const serialized = serializeGlobalMsg(result.msg);
    if (pushed) {
      broadcastGlobal({ type: 'global_message', message: serialized });
      broadcastGlobalPresence();
    }
    res.json({ ok: true, message: serialized, onlineCount: Math.max(globalOnlineMembers.size, globalChatWsClients.size) });
  });

  app.delete('/api/global-chat/messages/:msgId', (req, res) => {
    const msgId = sanitizeText(req.params.msgId, 64);
    const memberId = sanitizeText(req.query.memberId || (req.body as Record<string, unknown>)?.memberId, 64);
    const idx = globalMessages.findIndex((m) => m.id === msgId);
    if (idx === -1) {
      res.status(404).json({ error: 'Pesan tidak ditemukan' });
      return;
    }
    if (globalMessages[idx].senderId !== memberId) {
      res.status(403).json({ error: 'Hanya pengirim yang dapat menghapus pesan ini' });
      return;
    }
    globalMessages.splice(idx, 1);
    globalMessageIds.delete(msgId);
    broadcastGlobal({ type: 'global_message_deleted', msgId, reason: 'Dihapus oleh pengirim' });
    res.json({ ok: true });
  });

  app.post('/api/global-chat/messages/:msgId/report', (req, res) => {
    const msgId = sanitizeText(req.params.msgId, 64);
    const body = (req.body || {}) as Record<string, unknown>;
    const reporterId = sanitizeText(body.memberId, 64) || 'guest';
    const idx = globalMessages.findIndex((m) => m.id === msgId);
    if (idx === -1) {
      res.status(404).json({ error: 'Pesan sudah dihapus atau tidak ditemukan' });
      return;
    }
    const target = globalMessages[idx];
    target.reports.add(reporterId);
    // Auto-delete if 2 unique users report the message & mute the sender for 15 minutes
    if (target.reports.size >= 2) {
      globalMessages.splice(idx, 1);
      globalMessageIds.delete(msgId);
      const rec = getModRecord(target.senderId);
      rec.strikes += 1;
      rec.mutedUntilMs = Math.max(rec.mutedUntilMs, Date.now() + 15 * 60 * 1000);
      rec.muteReason = 'Laporan berulang dari pengguna (melanggar aturan obrolan)';
      broadcastGlobal({
        type: 'global_message_deleted',
        msgId,
        reason: 'Dihapus otomatis karena laporan pelanggaran aturan',
      });
      res.json({ ok: true, deleted: true, reportCount: target.reports.size });
      return;
    }
    res.json({ ok: true, deleted: false, reportCount: target.reports.size });
  });

  // WebSocket server mounted strictly on /ws/rooms (noServer avoids any Vite conflict)
  const roomWss = new WebSocketServer({ noServer: true });
  httpServer.on('upgrade', (req, socket, head) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath !== '/ws/rooms') return;
    roomWss.handleUpgrade(req, socket, head, (ws) => {
      roomWss.emit('connection', ws, req);
    });
  });

  roomWss.on('connection', (ws) => {
    allWsClients.add(ws);

    const detachFromCurrent = () => {
      const meta = wsMeta.get(ws);
      if (!meta) return;
      const set = wsClientsByRoom.get(meta.code);
      if (set) {
        set.delete(ws);
        if (set.size === 0) wsClientsByRoom.delete(meta.code);
      }
      const room = listenRooms.get(meta.code);
      if (room) {
        room.members.delete(meta.memberId);
        broadcastRoom(room);
        if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
      }
      wsMeta.delete(ws);
    };

    const detachFromGlobal = () => {
      if (!globalChatWsClients.has(ws)) return;
      globalChatWsClients.delete(ws);
      const gm = wsGlobalMeta.get(ws);
      if (gm) {
        globalOnlineMembers.delete(gm.memberId);
        wsGlobalMeta.delete(ws);
      }
      broadcastGlobalPresence();
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw || '{}')) as Record<string, unknown>;
        const type = String(msg.type || '');
        if (type === 'join') {
          const code = sanitizeRoomCode(msg.code);
          const memberId = sanitizeText(msg.memberId, 64) || `g_${Math.random().toString(36).slice(2, 8)}`;
          const name = sanitizeText(msg.name, 32) || 'Pendengar Zynova';
          const providedKey = sanitizeInviteKey(msg.inviteKey);
          const wantPrivate = Boolean(msg.isPrivate);
          const room =
            listenRooms.get(code) ||
            getOrCreateRoom(code, {
              isPrivate: wantPrivate,
              roomName: typeof msg.roomName === 'string' ? msg.roomName : undefined,
              showInPublicLobby:
                typeof msg.showInPublicLobby === 'boolean' ? msg.showInPublicLobby : undefined,
              allowEveryoneControl:
                typeof msg.allowEveryoneControl === 'boolean' ? msg.allowEveryoneControl : undefined,
              allowMemberRequests:
                typeof msg.allowMemberRequests === 'boolean' ? msg.allowMemberRequests : undefined,
            });

          if (!canAccessRoom(room, memberId, providedKey)) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'PRIVATE_ROOM',
                roomCode: code,
                message: 'Ruang ini privat. Masuk menggunakan tautan undangan atau QR.',
              })
            );
            return;
          }

          detachFromCurrent();
          let set = wsClientsByRoom.get(room.code);
          if (!set) {
            set = new Set();
            wsClientsByRoom.set(room.code, set);
          }
          set.add(ws);
          wsMeta.set(ws, { code: room.code, memberId });
          if (room.isPrivate && memberId) room.authorizedMembers.add(memberId);
          const isNew = touchMember(room, memberId, name, msg.avatar);
          if (isNew) {
            pushRoomMessage(room, {
              id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: 'system',
              senderName: 'Zynova',
              text: `${name} bergabung ke ruang`,
              kind: 'system',
              createdAt: Date.now(),
            });
          }
          broadcastRoom(room);
          if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
        } else if (type === 'setPrivacy' || type === 'updateSettings') {
          const meta = wsMeta.get(ws);
          if (!meta) return;
          const room = listenRooms.get(meta.code);
          if (!room) return;
          pruneRoomMembers(room);
          if (room.hostId && meta.memberId !== room.hostId) return;
          const notes = applyRoomSettingsUpdate(room, msg);
          for (const note of notes) {
            pushRoomMessage(room, {
              id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: 'system',
              senderName: 'Zynova',
              text: note,
              kind: 'system',
              createdAt: Date.now(),
            });
          }
          broadcastRoom(room);
          scheduleLobbyNotify();
        } else if (type === 'chat') {
          const meta = wsMeta.get(ws);
          const code = sanitizeRoomCode(msg.code || meta?.code);
          const room = listenRooms.get(code);
          if (!room) return;
          const memberId = sanitizeText(msg.memberId || meta?.memberId, 64) || 'guest';
          const providedKey = sanitizeInviteKey(msg.inviteKey);
          if (!meta && !canAccessRoom(room, memberId, providedKey)) return;
          if (meta && meta.code !== room.code) return;
          const name = sanitizeText(msg.name, 32) || 'Pendengar Zynova';
          const text = sanitizeText(msg.text, 280);
          if (!text) return;
          const kind = msg.kind === 'reaction' ? 'reaction' : 'chat';
          if (kind === 'chat') {
            const mod = evaluateModeration(memberId, text);
            if (!mod.allowed) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  code: mod.category || 'AUTO_DELETED',
                  roomCode: code,
                  message: mod.reason || 'Pesan melanggar aturan obrolan dan dihapus otomatis.',
                  mutedUntilMs: mod.mutedUntilMs,
                  strikes: mod.strikes,
                })
              );
              return;
            }
          }
          touchMember(room, memberId, name, msg.avatar);
          const msgId = sanitizeText(msg.id, 64) || `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
          pushRoomMessage(room, {
            id: msgId,
            senderId: memberId,
            senderName: name,
            senderAvatar: sanitizeAvatarUrl(msg.avatar),
            text,
            kind,
            createdAt: Date.now(),
          });
          broadcastRoom(room);
        } else if (type === 'sync') {
          const meta = wsMeta.get(ws);
          const code = sanitizeRoomCode(msg.code || meta?.code);
          const room = listenRooms.get(code);
          if (!room) return;
          const memberId = sanitizeText(msg.memberId || meta?.memberId, 64) || 'guest';
          const providedKey = sanitizeInviteKey(msg.inviteKey);
          if (!meta && !canAccessRoom(room, memberId, providedKey)) return;
          if (meta && meta.code !== room.code) return;
          pruneRoomMembers(room);
          if (!room.allowEveryoneControl && room.hostId && memberId !== room.hostId) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'HOST_ONLY_CONTROL',
                roomCode: code,
                message: 'Hanya host yang dapat mengatur musik di ruang ini.',
              })
            );
            return;
          }
          const name = sanitizeText(msg.name, 32) || 'Pendengar Zynova';
          touchMember(room, memberId, name, msg.avatar);
          const nextTrack = applyTrackSanitize(msg.track);
          if (nextTrack) {
            const changed = room.playback.track?.id !== nextTrack.id;
            room.playback = {
              track: nextTrack,
              isPlaying: Boolean(msg.isPlaying),
              positionSec: Math.max(0, Math.min(nextTrack.duration, Number(msg.positionSec) || 0)),
              updatedAtServerMs: Date.now(),
              updatedBy: name,
            };
            if (changed) {
              pushRoomMessage(room, {
                id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                senderId: 'system',
                senderName: 'Zynova',
                text: `${name} memutar "${nextTrack.title}"`,
                kind: 'system',
                createdAt: Date.now(),
              });
            }
          } else if (room.playback.track) {
            room.playback = {
              ...room.playback,
              isPlaying: Boolean(msg.isPlaying),
              positionSec: Math.max(0, Number(msg.positionSec) || room.playback.positionSec),
              updatedAtServerMs: Date.now(),
              updatedBy: name,
            };
          }
          broadcastRoom(room);
          if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
        } else if (type === 'requestTrack') {
          const meta = wsMeta.get(ws);
          if (!meta) return;
          const room = listenRooms.get(meta.code);
          if (!room) return;
          pruneRoomMembers(room);
          if (!room.allowMemberRequests && room.hostId && meta.memberId !== room.hostId) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'REQUESTS_DISABLED',
                roomCode: room.code,
                message: 'Host mematikan fitur permintaan lagu.',
              })
            );
            return;
          }
          const track = applyTrackSanitize(msg.track);
          if (!track) return;
          const name = sanitizeText(msg.name, 32) || 'Pendengar Zynova';
          room.requests.push({
            id: `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            track,
            requestedById: meta.memberId,
            requestedByName: name,
            createdAt: Date.now(),
          });
          while (room.requests.length > MAX_ROOM_REQUESTS) room.requests.shift();
          pushRoomMessage(room, {
            id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: 'system',
            senderName: 'Zynova',
            text: `${name} meminta lagu "${track.title}"`,
            kind: 'system',
            createdAt: Date.now(),
          });
          broadcastRoom(room);
        } else if (type === 'resolveRequest') {
          const meta = wsMeta.get(ws);
          if (!meta) return;
          const room = listenRooms.get(meta.code);
          if (!room) return;
          pruneRoomMembers(room);
          if (room.hostId && meta.memberId !== room.hostId) return;
          const reqId = sanitizeText(msg.reqId, 64);
          const idx = room.requests.findIndex((r) => r.id === reqId);
          if (idx === -1) return;
          const [item] = room.requests.splice(idx, 1);
          if (msg.action === 'accept') {
            room.playback = {
              track: item.track,
              isPlaying: true,
              positionSec: 0,
              updatedAtServerMs: Date.now(),
              updatedBy: sanitizeText(msg.name, 32) || 'Host',
            };
            pushRoomMessage(room, {
              id: `sys_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: 'system',
              senderName: 'Zynova',
              text: `Host memutar permintaan dari ${item.requestedByName}: "${item.track.title}"`,
              kind: 'system',
              createdAt: Date.now(),
            });
          }
          broadcastRoom(room);
          if (!room.isPrivate && room.showInPublicLobby) scheduleLobbyNotify();
        } else if (type === 'global_join') {
          const memberId = sanitizeText(msg.memberId, 64) || `g_${Math.random().toString(36).slice(2, 8)}`;
          const name = sanitizeText(msg.name, 32) || 'Pendengar Zynova';
          const avatar = sanitizeAvatarUrl(msg.avatar);
          globalChatWsClients.add(ws);
          wsGlobalMeta.set(ws, { memberId, name, avatar });
          globalOnlineMembers.set(memberId, { id: memberId, name, avatar, lastSeenMs: Date.now() });
          ws.send(
            JSON.stringify({
              type: 'global_init',
              messages: globalMessages.map(serializeGlobalMsg),
              onlineCount: Math.max(globalOnlineMembers.size, globalChatWsClients.size),
              rules: CHAT_RULES,
              muteStatus: getMuteStatus(memberId),
            })
          );
          broadcastGlobalPresence();
        } else if (type === 'global_leave') {
          detachFromGlobal();
        } else if (type === 'global_send') {
          const gm = wsGlobalMeta.get(ws);
          const memberId = sanitizeText(msg.memberId || gm?.memberId, 64) || 'guest';
          const name = sanitizeText(msg.name || gm?.name, 32) || 'Pendengar Zynova';
          const result = buildSanitizedGlobalMessage(msg, memberId, name);
          if (!result.ok) {
            ws.send(
              JSON.stringify({
                type: 'global_error',
                code: result.code || 'AUTO_DELETED',
                message: result.error,
                mutedUntilMs: result.mutedUntilMs,
                strikes: result.strikes,
              })
            );
            return;
          }
          globalOnlineMembers.set(memberId, {
            id: memberId,
            name,
            avatar: sanitizeAvatarUrl(msg.avatar),
            lastSeenMs: Date.now(),
          });
          if (pushGlobalMessage(result.msg)) {
            broadcastGlobal({ type: 'global_message', message: serializeGlobalMsg(result.msg) });
          }
        } else if (type === 'leave') {
          detachFromCurrent();
        }
      } catch {
        // ignore invalid json
      }
    });

    const onDisconnect = () => {
      allWsClients.delete(ws);
      detachFromCurrent();
      detachFromGlobal();
    };
    ws.on('close', onDisconnect);
    ws.on('error', onDisconnect);
  });

  // 1. Full-song resolver (fast SoundCloud-first multi-candidate with DRM pre-check + Audius fallback)
  app.get('/api/full-audio/resolve', async (req, res) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const expectedDurSec = Number(req.query.duration || 0) || 0;
    const skipCache = String(req.query.skipCache || '') === '1';
    const excludeRaw = String(req.query.exclude || '').trim();
    const excludeIds = new Set(
      excludeRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );

    if (!rawTitle) {
      res.status(400).json({ found: false, error: 'title wajib diisi' });
      return;
    }

    const cleanTitle = cleanQueryPart(rawTitle) || rawTitle;
    const cleanArtist = cleanQueryPart(rawArtist.split(/[,&]| feat\.? | ft\.? /i)[0] || rawArtist);
    const cacheKey = `v5::${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
    if (!skipCache && excludeIds.size === 0) {
      const cached = resolveCache.get(cacheKey);
      if (cached && Date.now() - cached.at < RESOLVE_TTL_MS) {
        res.json(cached.data);
        return;
      }
    }

    try {
      let payload: ResolvedAudio = { found: false };

      // Try SoundCloud ranked candidates FIRST (fast 300-700ms; avoids waiting on dead Audius)
      const scCandidates = await resolveFromSoundCloudCandidates(cleanTitle, cleanArtist, expectedDurSec, {
        excludeIds,
        maxResults: 6,
      });

      for (const cand of scCandidates) {
        const scId = String(cand.track.id);
        const durSec = Math.round((cand.track.duration || 0) / 1000);
        const isHls = cand.transcoding.format?.protocol === 'hls';

        // Pre-verify top HLS candidates aren't DRM-encrypted (#EXT-X-KEY:) or 30s snippets
        if (isHls) {
          const check = await checkScHlsPlayable(cand.transcoding.url, expectedDurSec || durSec);
          if (!check.ok) {
            continue;
          }
        }

        scTrackMetaCache.set(scId, {
          transcodingUrl: cand.transcoding.url,
          durationSec: durSec,
        });
        scTrackQueryCache.set(scId, {
          title: cleanTitle,
          artist: cleanArtist,
          durationSec: expectedDurSec || durSec,
        });
        const directUrl = `/api/full-audio/stream/${scId}`;
        payload = {
          found: true,
          streamUrl: directUrl,
          directStreamUrl: directUrl,
          duration: durSec,
          source: 'soundcloud',
          isHls: false,
          cover: cand.track.artwork_url
            ? cand.track.artwork_url.replace('-large.', '-t500x500.')
            : undefined,
        };
        break;
      }

      // Only hit Audius if SoundCloud found no playable full stream
      if (!payload.found) {
        const auRes = await resolveFromAudius(cleanTitle, cleanArtist, expectedDurSec, excludeIds);
        if (auRes) {
          payload = {
            found: true,
            streamUrl: `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`,
            duration: Math.round(auRes.track.duration || 180),
            source: 'audius',
            isHls: false,
            cover: auRes.track.artwork?.['480x480'] || auRes.track.artwork?.['150x150'],
          };
        }
      }

      if (payload.found && excludeIds.size === 0) {
        resolveCache.set(cacheKey, { data: payload, at: Date.now() });
      }
      res.json(payload);
    } catch {
      res.json({ found: false });
    }
  });

  // 2. Same-origin HLS playlist rewriter for SoundCloud fMP4/MP3 VOD streams
  app.get('/api/full-audio/hls/:scId/playlist.m3u8', async (req, res) => {
    const scId = String(req.params.scId || '').replace(/[^0-9]/g, '');
    if (!scId) {
      res.status(400).send('Invalid track ID');
      return;
    }

    try {
      let clientId = await getScClientId();
      let meta = scTrackMetaCache.get(scId);
      if (!meta && clientId) {
        const trackRes = await fetch(
          `https://api-v2.soundcloud.com/tracks/${scId}?client_id=${clientId}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (trackRes.ok) {
          const t = (await trackRes.json()) as ScTrack;
          const tc = pickBestScTranscoding(t);
          if (tc) {
            meta = { transcodingUrl: tc.url, durationSec: Math.round((t.duration || 0) / 1000) };
            scTrackMetaCache.set(scId, meta);
          }
        }
      }
      if (!meta) {
        res.status(404).send('Track stream unavailable');
        return;
      }

      const sep = meta.transcodingUrl.includes('?') ? '&' : '?';
      let transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (transRes.status === 401 || transRes.status === 403) {
        clientId = await getScClientId(true);
        transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
          signal: AbortSignal.timeout(6000),
        });
      }
      if (!transRes.ok) {
        res.status(502).send('Failed to get transcoding stream');
        return;
      }
      const transJson = (await transRes.json()) as { url?: string };
      if (!transJson.url || !isAllowedMediaHost(transJson.url)) {
        res.status(502).send('Missing or disallowed playlist URL');
        return;
      }

      const m3u8Text = await fetch(transJson.url, { signal: AbortSignal.timeout(6000) }).then((r) =>
        r.text()
      );
      if (m3u8Text.includes('#EXT-X-KEY:')) {
        res.status(422).send('DRM encrypted stream not playable in browser');
        return;
      }
      const rewritten = m3u8Text
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('#EXT-X-MAP:')) {
            return trimmed.replace(/URI="([^"]+)"/, (_, uri: string) => {
              const absUri = /^https?:\/\//i.test(uri) ? uri : new URL(uri, transJson.url).toString();
              return `URI="/api/full-audio/seg?u=${encodeURIComponent(absUri)}"`;
            });
          }
          if (trimmed && !trimmed.startsWith('#')) {
            const absUri = /^https?:\/\//i.test(trimmed)
              ? trimmed
              : new URL(trimmed, transJson.url).toString();
            return `/api/full-audio/seg?u=${encodeURIComponent(absUri)}`;
          }
          return line;
        })
        .join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-store');
      res.send(rewritten);
    } catch {
      res.status(502).send('Stream proxy error');
    }
  });

  // 3. Legacy progressive SoundCloud route upgraded to full buffered HTTP-206 Range streamer
  app.get('/api/full-audio/prog/:scId', (req, res) => {
    const scId = String(req.params.scId || '').replace(/[^0-9]/g, '');
    if (!scId) {
      res.status(400).send('Invalid track ID');
      return;
    }
    const qsIdx = req.originalUrl.indexOf('?');
    const suffix = qsIdx >= 0 ? req.originalUrl.slice(qsIdx) : '';
    res.redirect(307, `/api/full-audio/stream/${scId}${suffix}`);
  });

  // 4. SSRF-safe media segment proxy for fMP4 / MP3 chunks
  app.get('/api/full-audio/seg', async (req, res) => {
    const u = String(req.query.u || '');
    if (!u || !isAllowedMediaHost(u)) {
      res.status(403).send('Forbidden media host');
      return;
    }
    try {
      const upstream = await fetch(u, {
        headers: req.headers.range ? { Range: String(req.headers.range) } : undefined,
        signal: AbortSignal.timeout(12000),
      });
      res.status(upstream.status);
      ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      });
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (upstream.body) {
        Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send('Segment fetch failed');
    }
  });

  // 4b. Direct stitched full-audio stream (standard faststart audio/mp4 or audio/mpeg) with HTTP 206 Range support & LRU cache
  // Guarantees full-length playback & smooth seeking on 100% of browsers, iOS Safari & Android WebViews!
  const streamBufCache = new Map<string, { buf: Buffer; mime: string; at: number }>();
  const streamInflight = new Map<string, Promise<{ buf: Buffer; mime: string } | null>>();
  const STREAM_CACHE_MAX = 24;
  let ffmpegAvailable: boolean | null = null;

  const remuxToFaststartM4a = async (rawBuf: Buffer): Promise<Buffer> => {
    if (ffmpegAvailable === false) return rawBuf;
    const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const tmpDir = os.tmpdir();
    const inPath = path.join(tmpDir, `zy_in_${stamp}.mp4`);
    const outPath = path.join(tmpDir, `zy_out_${stamp}.m4a`);
    try {
      await fs.promises.writeFile(inPath, rawBuf);
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(
          'ffmpeg',
          ['-y', '-v', 'error', '-i', inPath, '-c', 'copy', '-movflags', '+faststart', outPath],
          { stdio: 'ignore' }
        );
        const timer = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch { /* ignore */ }
          reject(new Error('ffmpeg timeout'));
        }, 8000);
        proc.on('error', (err) => {
          clearTimeout(timer);
          ffmpegAvailable = false;
          reject(err);
        });
        proc.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) {
            ffmpegAvailable = true;
            resolve();
          } else {
            reject(new Error(`ffmpeg exit ${code}`));
          }
        });
      });
      const remuxed = await fs.promises.readFile(outPath);
      return remuxed.length > 16384 ? remuxed : rawBuf;
    } catch {
      return rawBuf;
    } finally {
      fs.promises.unlink(inPath).catch(() => {});
      fs.promises.unlink(outPath).catch(() => {});
    }
  };

  const fetchStitchedScAudio = async (
    scId: string
  ): Promise<{ buf: Buffer; mime: string } | null> => {
    const cached = streamBufCache.get(scId);
    if (cached && Date.now() - cached.at < 20 * 60 * 1000) {
      return { buf: cached.buf, mime: cached.mime };
    }
    const existing = streamInflight.get(scId);
    if (existing) return existing;

    const job = (async (): Promise<{ buf: Buffer; mime: string } | null> => {
      const meta = await fetchScPlayableMeta(scId);
      if (!meta) return null;
      let clientId = meta.clientId;
      const sep = meta.transcodingUrl.includes('?') ? '&' : '?';
      let transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
        signal: AbortSignal.timeout(7000),
      });
      if (transRes.status === 401 || transRes.status === 403) {
        clientId = await getScClientId(true);
        transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
          signal: AbortSignal.timeout(7000),
        });
      }
      if (!transRes.ok) return null;
      const transJson = (await transRes.json()) as { url?: string };
      if (!transJson.url || !isAllowedMediaHost(transJson.url)) return null;

      // Progressive MP3/M4A shortcut
      if (!transJson.url.includes('.m3u8')) {
        const up = await fetch(transJson.url, { signal: AbortSignal.timeout(35000) });
        if (!up.ok) return null;
        const ct = (up.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('mpegurl') && !ct.includes('x-mpegurl')) {
          const buf = Buffer.from(await up.arrayBuffer());
          if (buf.length < 16384) return null;
          if (meta.durationSec > 60 && buf.length < 240 * 1024) return null;
          const mime = ct.includes('mp4') || ct.includes('m4a') ? 'audio/mp4' : 'audio/mpeg';
          return { buf, mime };
        }
      }

      // HLS fMP4/MP3 stitch with retry + higher concurrency
      const m3u8Res = await fetch(transJson.url, { signal: AbortSignal.timeout(8000) });
      if (!m3u8Res.ok) return null;
      const m3u8 = await m3u8Res.text();
      if (!m3u8 || m3u8.includes('#EXT-X-KEY:')) return null;
      const totalHlsSec = sumM3u8DurationSec(m3u8);
      if (totalHlsSec > 0 && totalHlsSec < 48 && meta.durationSec >= 55) {
        return null;
      }
      const segUrls: string[] = [];
      for (const rawLine of m3u8.split('\n')) {
        const line = rawLine.trim();
        if (line.startsWith('#EXT-X-MAP:')) {
          const m = line.match(/URI="([^"]+)"/);
          if (m?.[1]) {
            const abs = /^https?:\/\//i.test(m[1]) ? m[1] : new URL(m[1], transJson.url).toString();
            if (isAllowedMediaHost(abs)) segUrls.push(abs);
          }
        } else if (line && !line.startsWith('#')) {
          const abs = /^https?:\/\//i.test(line) ? line : new URL(line, transJson.url).toString();
          if (isAllowedMediaHost(abs)) segUrls.push(abs);
        }
      }
      if (segUrls.length === 0) return null;
      const limited = segUrls.slice(0, 180);
      const chunks: Array<Buffer | null> = new Array(limited.length).fill(null);
      let failCount = 0;
      for (let i = 0; i < limited.length; i += 16) {
        const batch = limited.slice(i, i + 16);
        await Promise.all(
          batch.map(async (u, off) => {
            for (let a = 0; a < 4; a++) {
              try {
                const r = await fetch(u, { signal: AbortSignal.timeout(12000) });
                if (r.ok) {
                  const ab = await r.arrayBuffer();
                  if (ab.byteLength > 0) {
                    chunks[i + off] = Buffer.from(ab);
                    return;
                  }
                }
              } catch {
                // retry
              }
              await new Promise((res2) => setTimeout(res2, 200 * (a + 1) + Math.floor(Math.random() * 120)));
            }
            failCount++;
          })
        );
      }
      // Reject if init segment (index 0) failed or too many segments failed
      const validChunks = chunks.filter((c): c is Buffer => c !== null && c.length > 0);
      if (!chunks[0] || validChunks.length === 0) return null;
      if (failCount > Math.max(2, Math.floor(limited.length * 0.1))) return null;
      const combined = Buffer.concat(validChunks);
      if (combined.length < 16384) return null;
      // Guard against accidentally truncated/snipped streams on full-length songs
      if (meta.durationSec > 60 && combined.length < 240 * 1024) return null;
      const isMp3Seg = m3u8.includes('.mp3');
      if (isMp3Seg) {
        return { buf: combined, mime: 'audio/mpeg' };
      }
      const finalBuf = await remuxToFaststartM4a(combined);
      return { buf: finalBuf, mime: 'audio/mp4' };
    })()
      .then((res2) => {
        if (res2) {
          if (streamBufCache.size >= STREAM_CACHE_MAX) {
            const oldestKey = streamBufCache.keys().next().value;
            if (oldestKey) streamBufCache.delete(oldestKey);
          }
          streamBufCache.set(scId, { buf: res2.buf, mime: res2.mime, at: Date.now() });
        }
        return res2;
      })
      .finally(() => {
        streamInflight.delete(scId);
      });

    streamInflight.set(scId, job);
    return job;
  };

  app.get('/api/full-audio/stream/:scId', async (req, res) => {
    const scId = String(req.params.scId || '').replace(/[^0-9]/g, '');
    if (!scId) {
      res.status(400).send('Invalid track ID');
      return;
    }
    try {
      let data = await fetchStitchedScAudio(scId);

      // Self-heal server-side if primary scId fails (DRM/403/deleted/timeout): try alternate SoundCloud candidates!
      if (!data) {
        const qInfo = scTrackQueryCache.get(scId);
        const fallbackTitle = String(req.query.title || qInfo?.title || '').trim();
        const fallbackArtist = String(req.query.artist || qInfo?.artist || '').trim();
        const fallbackDur = Number(req.query.duration || qInfo?.durationSec || 0) || 0;
        if (fallbackTitle) {
          const alts = await resolveFromSoundCloudCandidates(fallbackTitle, fallbackArtist, fallbackDur, {
            excludeIds: new Set([scId]),
            maxResults: 4,
          });
          for (const alt of alts) {
            const altId = String(alt.track.id);
            const altData = await fetchStitchedScAudio(altId);
            if (altData) {
              data = altData;
              break;
            }
          }
        }
      }

      if (!data) {
        res.status(404).send('Full audio stream unavailable');
        return;
      }
      const { buf, mime } = data;
      const total = buf.length;
      const range = req.headers.range;
      res.setHeader('Content-Type', mime);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      if (range) {
        const m = range.match(/bytes=(\d*)-(\d*)/);
        if (m) {
          const start = m[1] ? parseInt(m[1], 10) : 0;
          const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
          if (start >= 0 && start <= end && start < total) {
            const slice = buf.subarray(start, end + 1);
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', String(slice.length));
            res.end(slice);
            return;
          }
        }
      }
      res.status(200);
      res.setHeader('Content-Length', String(total));
      res.end(buf);
    } catch {
      res.status(502).send('Direct full-audio stream error');
    }
  });

  // 4c. Custom Zynova Playlist Share Links (zero Spotify dependency)
  interface SharedPlaylistTrack {
    id: string;
    title: string;
    artist: string;
    duration?: number;
    cover?: string;
    mood?: string;
    audioUrl?: string;
    previewUrl?: string;
  }
  interface SharedPlaylistRecord {
    id: string;
    name: string;
    author: string;
    subtitle: string;
    cover: string;
    createdAt: number;
    tracks: SharedPlaylistTrack[];
  }
  const sharedPlaylistsMap = new Map<string, SharedPlaylistRecord>();
  const sharedPlaylistsFile = path.join(os.tmpdir(), 'zynova_shared_playlists.json');
  try {
    if (fs.existsSync(sharedPlaylistsFile)) {
      const raw = JSON.parse(fs.readFileSync(sharedPlaylistsFile, 'utf8')) as SharedPlaylistRecord[];
      if (Array.isArray(raw)) {
        raw.forEach((rec) => {
          if (rec && rec.id && rec.name) sharedPlaylistsMap.set(rec.id, rec);
        });
      }
    }
  } catch {
    // ignore corrupt cache file
  }
  const persistSharedPlaylists = () => {
    try {
      const list = Array.from(sharedPlaylistsMap.values()).slice(-500);
      fs.promises.writeFile(sharedPlaylistsFile, JSON.stringify(list), 'utf8').catch(() => {});
    } catch {
      // ignore
    }
  };
  const makeShareId = (): string => {
    const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    let id = '';
    for (let i = 0; i < 8; i++) {
      id += chars[Math.floor(Math.random() * chars.length)];
    }
    return sharedPlaylistsMap.has(id) ? makeShareId() : id;
  };

  app.post('/api/playlists/share', (req, res) => {
    try {
      const body = (req.body || {}) as Partial<SharedPlaylistRecord>;
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) {
        res.status(400).json({ error: 'Nama playlist wajib diisi.' });
        return;
      }
      const rawTracks = Array.isArray(body.tracks) ? body.tracks : [];
      const tracks: SharedPlaylistTrack[] = rawTracks
        .filter((t) => t && String(t.title || '').trim())
        .slice(0, 500)
        .map((t, i) => ({
          id: String(t.id || `zpl-tr-${Date.now()}-${i}`).slice(0, 100),
          title: String(t.title || '').trim().slice(0, 160),
          artist: String(t.artist || 'Artis').trim().slice(0, 140),
          duration: Math.max(10, Math.min(3600, Math.round(Number(t.duration) || 180))),
          cover: String(t.cover || '').trim().slice(0, 500),
          mood: String(t.mood || 'Pop').trim().slice(0, 60),
          audioUrl: t.audioUrl && /^https?:\/\//i.test(String(t.audioUrl)) ? String(t.audioUrl).slice(0, 500) : undefined,
          previewUrl: t.previewUrl && /^https?:\/\//i.test(String(t.previewUrl)) ? String(t.previewUrl).slice(0, 500) : undefined,
        }));
      const id = makeShareId();
      const record: SharedPlaylistRecord = {
        id,
        name,
        author: String(body.author || 'Pengguna Zynova').trim().slice(0, 80),
        subtitle: String(body.subtitle || `${tracks.length} lagu · Playlist Zynova`).trim().slice(0, 200),
        cover: String(body.cover || tracks.find((t) => t.cover)?.cover || '').trim().slice(0, 500),
        createdAt: Date.now(),
        tracks,
      };
      sharedPlaylistsMap.set(id, record);
      persistSharedPlaylists();
      res.json({ shareId: id, playlist: record });
    } catch {
      res.status(500).json({ error: 'Gagal membuat tautan playlist Zynova.' });
    }
  });

  app.get('/api/playlists/share/:shareId', (req, res) => {
    const shareId = String(req.params.shareId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!shareId) {
      res.status(400).json({ error: 'ID playlist tidak valid.' });
      return;
    }
    const found = sharedPlaylistsMap.get(shareId);
    if (!found) {
      res.status(404).json({ error: 'Playlist tidak ditemukan atau sudah kedaluwarsa.' });
      return;
    }
    res.json({ playlist: found });
  });

  // 5. Same-origin Audius full-track stream proxy (with host fallback)
  app.get('/api/full-audio/audius/:id', async (req, res) => {
    const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id) {
      res.status(400).send('Invalid Audius ID');
      return;
    }
    try {
      let upstream: Response | null = null;
      for (const host of AUDIUS_HOSTS) {
        try {
          const r = await fetch(
            `${host}/v1/tracks/${id}/stream?app_name=Zynova`,
            {
              headers: req.headers.range ? { Range: String(req.headers.range) } : undefined,
              redirect: 'follow',
              signal: AbortSignal.timeout(8000),
            }
          );
          if (r.ok || r.status === 206) {
            upstream = r;
            break;
          }
        } catch {
          continue;
        }
      }
      if (!upstream) {
        res.status(502).send('Audius stream error');
        return;
      }
      res.status(upstream.status);
      ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
        const val = upstream!.headers.get(h);
        if (val) res.setHeader(h, val);
      });
      if (upstream.body) {
        Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send('Audius stream error');
    }
  });

  // 5b. SoundFreely Test Audio Source (full MP3 via /api/v1/tracks/:slug/download?version=full)
  const soundFreelySignedUrlCache = new Map<string, { url: string; at: number }>();
  const SOUNDFREELY_SIGNED_TTL_MS = 120 * 1000;

  const isAllowedSoundFreelyTarget = (rawUrl: string): boolean => {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return false;
      const h = u.hostname.toLowerCase();
      if (h === 'soundfreely.com' || h.endsWith('.soundfreely.com')) return true;
      if (h.endsWith('.r2.cloudflarestorage.com') && u.pathname.includes('/soundfreely-media/')) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const resolveSoundFreelyDownloadUrl = async (
    slug: string,
    forceRefresh = false
  ): Promise<string | null> => {
    if (!/^[a-z0-9-]+$/i.test(slug)) return null;
    if (!forceRefresh) {
      const cached = soundFreelySignedUrlCache.get(slug);
      if (cached && Date.now() - cached.at < SOUNDFREELY_SIGNED_TTL_MS) {
        return cached.url;
      }
    }

    const endpoint = `https://soundfreely.com/api/v1/tracks/${encodeURIComponent(slug)}/download?version=full`;
    const r = await fetch(endpoint, {
      redirect: 'manual',
      headers: {
        Accept: 'audio/mpeg, application/octet-stream, */*',
        'User-Agent': 'Auvalys-Studio/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      const resolvedLoc = loc ? new URL(loc, endpoint).toString() : '';
      if (!resolvedLoc || !isAllowedSoundFreelyTarget(resolvedLoc)) {
        return null;
      }
      soundFreelySignedUrlCache.set(slug, { url: resolvedLoc, at: Date.now() });
      return resolvedLoc;
    }

    if (r.ok) {
      return endpoint;
    }

    return null;
  };

  app.get('/api/full-audio/soundfreely/tracks', async (req, res) => {
    const rawQ = String(req.query.q || 'lofi').trim().slice(0, 60) || 'lofi';
    const rawLimit = Number(req.query.limit || 5);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(20, Math.round(rawLimit))) : 5;

    try {
      const upstream = await fetch(
        `https://soundfreely.com/api/v1/tracks?q=${encodeURIComponent(rawQ)}&limit=${limit}`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Auvalys-Studio/1.0',
          },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'Gagal mengambil katalog SoundFreely', tracks: [] });
        return;
      }
      const json = (await upstream.json()) as {
        data?: Array<{
          id?: string;
          slug?: string;
          title?: string;
          durationSec?: number;
          coverColor?: string;
          category?: { slug?: string; name?: string };
          moods?: string[];
          genres?: string[];
          credit?: string;
          url?: string;
        }>;
      };
      const items = Array.isArray(json.data) ? json.data : [];
      const tracks = items
        .filter((t) => t && typeof t.slug === 'string' && /^[a-z0-9-]+$/i.test(t.slug))
        .map((t) => {
          const slug = String(t.slug);
          return {
            id: `sf-${String(t.id || slug).replace(/[^a-zA-Z0-9_-]/g, '')}`,
            sfId: String(t.id || ''),
            slug,
            title: String(t.title || slug).trim(),
            artist: 'SoundFreely',
            duration: Math.max(30, Math.round(Number(t.durationSec) || 120)),
            coverColor: String(t.coverColor || 'sleeve/lilac'),
            mood: String(t.category?.name || t.moods?.[0] || 'Lo-fi & Chill'),
            credit: String(t.credit || ''),
            pageUrl: String(t.url || ''),
            audioUrl: `/api/full-audio/soundfreely/${encodeURIComponent(slug)}`,
            downloadEndpoint: `https://soundfreely.com/api/v1/tracks/${encodeURIComponent(slug)}/download?version=full`,
            fullResolved: true,
          };
        });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ tracks });
    } catch {
      res.status(502).json({ error: 'Gagal terhubung ke SoundFreely API', tracks: [] });
    }
  });

  app.get('/api/full-audio/soundfreely/:slug', async (req, res) => {
    const rawSlug = String(req.params.slug || '').trim();
    if (!/^[a-z0-9-]+$/i.test(rawSlug)) {
      res.status(400).send('Invalid SoundFreely slug');
      return;
    }

    try {
      let targetUrl = await resolveSoundFreelyDownloadUrl(rawSlug, false);
      if (!targetUrl) {
        res.status(404).send('SoundFreely track download URL unavailable');
        return;
      }

      const fetchRangeHeaders = req.headers.range
        ? { Range: String(req.headers.range) }
        : undefined;

      let upstream = await fetch(targetUrl, {
        headers: fetchRangeHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(25000),
      });

      if (upstream.status === 401 || upstream.status === 403) {
        soundFreelySignedUrlCache.delete(rawSlug);
        const refreshed = await resolveSoundFreelyDownloadUrl(rawSlug, true);
        if (refreshed) {
          targetUrl = refreshed;
          upstream = await fetch(targetUrl, {
            headers: fetchRangeHeaders,
            redirect: 'follow',
            signal: AbortSignal.timeout(25000),
          });
        }
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.status(502).send('SoundFreely MP3 upstream error');
        return;
      }

      res.status(upstream.status);
      const ct = upstream.headers.get('content-type') || 'audio/mpeg';
      res.setHeader('Content-Type', ct.includes('audio') ? ct : 'audio/mpeg');
      ['content-length', 'content-range', 'accept-ranges'].forEach((h) => {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      });
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Cache-Control', 'public, max-age=180');
      if (upstream.body) {
        Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send('SoundFreely stream error');
    }
  });

  // 6. Spotify Playlist / Album / Track Full Extractor (no iframe lock-in!)
  const resolveSingleFullAudioHelper = async (
    title: string,
    artist: string,
    expectedDur = 0
  ): Promise<{ audioUrl: string; previewUrl: string; duration: number; cover: string; fullResolved: boolean }> => {
    const cTitle = cleanQueryPart(title) || title;
    const cArtist = cleanQueryPart(
      (artist === 'YouTube Music' || artist === 'Artis Spotify' ? '' : artist).split(/[,&]| feat\.? | ft\.? /i)[0] || ''
    );
    const [scRes, itRes] = await Promise.all([
      resolveFromSoundCloud(cTitle, cArtist, expectedDur).catch(() => null),
      lookupItunesAudio(`${cTitle} ${cArtist}`.trim()).catch(() => null),
    ]);
    const auRes = scRes ? null : await resolveFromAudius(cTitle, cArtist, expectedDur).catch(() => null);
    if (scRes && (!auRes || scRes.score >= auRes.score)) {
      const scId = String(scRes.track.id);
      const durSec = Math.round((scRes.track.duration || 0) / 1000);
      scTrackMetaCache.set(scId, {
        transcodingUrl: scRes.transcoding.url,
        durationSec: durSec,
      });
      const streamUrl = `/api/full-audio/stream/${scId}`;
      return {
        audioUrl: streamUrl,
        previewUrl: itRes?.audioUrl || '',
        duration: durSec || itRes?.duration || expectedDur || 210,
        cover: scRes.track.artwork_url?.replace('-large.', '-t500x500.') || itRes?.cover || '',
        fullResolved: true,
      };
    }
    if (auRes) {
      return {
        audioUrl: `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`,
        previewUrl: itRes?.audioUrl || '',
        duration: Math.round(auRes.track.duration || itRes?.duration || expectedDur || 210),
        cover: auRes.track.artwork?.['480x480'] || itRes?.cover || '',
        fullResolved: true,
      };
    }
    return {
      audioUrl: itRes?.audioUrl || '',
      previewUrl: itRes?.audioUrl || '',
      duration: itRes?.duration || expectedDur || 210,
      cover: itRes?.cover || '',
      fullResolved: false,
    };
  };

  const extractSpotifyPayload = async (rawUrl: string) => {
    const parsed = parseSpotifyInput(rawUrl);
    if (!parsed) return null;

    const html = await fetch(parsed.embedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(9000),
    }).then((r) => r.text());

    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match?.[1]) return null;

    const nextData = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                type?: string;
                name?: string;
                subtitle?: string;
                duration?: number;
                uri?: string;
                coverArt?: { sources?: Array<{ url?: string }> };
                visualIdentity?: { image?: Array<{ url?: string; maxWidth?: number }> };
                audioPreview?: { url?: string };
                trackList?: Array<{
                  uri?: string;
                  title?: string;
                  subtitle?: string;
                  duration?: number;
                  audioPreview?: { url?: string };
                }>;
              };
            };
          };
        };
      };
    };

    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;

    const visualImages = entity.visualIdentity?.image || [];
    const largestVisual =
      visualImages.slice().sort((a, b) => (b.maxWidth || 0) - (a.maxWidth || 0))[0]?.url || '';
    const cover = entity.coverArt?.sources?.[0]?.url || largestVisual || '';

    const rawItems =
      Array.isArray(entity.trackList) && entity.trackList.length > 0
        ? entity.trackList
        : parsed.type === 'track' && entity.name
        ? [
            {
              uri: entity.uri || `spotify:track:${parsed.id}`,
              title: entity.name,
              subtitle: entity.subtitle || 'Artis Spotify',
              duration: entity.duration || 180000,
              audioPreview: entity.audioPreview,
            },
          ]
        : [];

    const embedAccessToken = (
      nextData?.props?.pageProps as
        | { state?: { settings?: { session?: { accessToken?: string } } } }
        | undefined
    )?.state?.settings?.session?.accessToken;

    let pathfinderName = '';
    let pathfinderCover = '';
    let pathfinderTotal = 0;
    const pathfinderTracks: Array<{
      id: string;
      spotifyTrackId: string;
      title: string;
      artist: string;
      duration: number;
      audioUrl: string;
      previewUrl: string;
      cover: string;
      hasOwnCover: boolean;
      fullResolved: boolean;
    }> = [];

    // Full unlimited Spotify playlist pagination via Pathfinder API using the embed's live anonymous token
    if (parsed.type === 'playlist' && embedAccessToken) {
      const PF_HASH = 'bb67e0af06e8d6f52b531f97468ee4acd44cd0f82b988e15c2ea47b1148efc77';
      const fetchPfPage = async (offset: number, limit = 100) => {
        const pfRes = await fetch('https://api-partner.spotify.com/pathfinder/v2/query', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${embedAccessToken}`,
            'Content-Type': 'application/json',
            'app-platform': 'WebPlayer',
          },
          body: JSON.stringify({
            variables: {
              uri: `spotify:playlist:${parsed.id}`,
              offset,
              limit,
              enableWatchFeedEntrypoint: false,
            },
            operationName: 'fetchPlaylist',
            extensions: { persistedQuery: { version: 1, sha256Hash: PF_HASH } },
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!pfRes.ok) return null;
        return (await pfRes.json()) as {
          data?: {
            playlistV2?: {
              name?: string;
              images?: { items?: Array<{ sources?: Array<{ url?: string; width?: number }> }> };
              content?: {
                totalCount?: number;
                items?: Array<{
                  itemV2?: {
                    data?: {
                      __typename?: string;
                      uri?: string;
                      name?: string;
                      trackDuration?: { totalMilliseconds?: number };
                      artists?: { items?: Array<{ profile?: { name?: string } }> };
                      albumOfTrack?: { coverArt?: { sources?: Array<{ url?: string; width?: number }> } };
                    };
                  };
                }>;
              };
            };
          };
        };
      };

      const pickCover = (sources?: Array<{ url?: string; width?: number }>): string => {
        if (!Array.isArray(sources) || sources.length === 0) return '';
        const sorted = sources
          .filter((s) => Boolean(s?.url))
          .slice()
          .sort((a, b) => (b.width || 0) - (a.width || 0));
        const ideal = sorted.find((s) => (s.width || 0) >= 300 && (s.width || 0) <= 640);
        return ideal?.url || sorted[0]?.url || '';
      };

      try {
        const first = await fetchPfPage(0, 100);
        const plData = first?.data?.playlistV2;
        const firstContent = plData?.content;
        if (plData && firstContent && Array.isArray(firstContent.items) && firstContent.items.length > 0) {
          pathfinderName = plData.name || '';
          pathfinderCover = pickCover(plData.images?.items?.[0]?.sources);
          pathfinderTotal = Number(firstContent.totalCount || firstContent.items.length);

          const allPfItems = [...firstContent.items];
          const remainingOffsets: number[] = [];
          for (let off = firstContent.items.length; off < pathfinderTotal; off += 100) {
            remainingOffsets.push(off);
          }

          if (remainingOffsets.length > 0) {
            const extraPages: Array<{ offset: number; items: typeof firstContent.items }> = [];
            await runWithConcurrency(remainingOffsets, 4, async (off) => {
              const page = await fetchPfPage(off, 100).catch(() => null);
              const items = page?.data?.playlistV2?.content?.items;
              if (Array.isArray(items) && items.length > 0) {
                extraPages.push({ offset: off, items });
              }
            });
            extraPages.sort((a, b) => a.offset - b.offset);
            for (const p of extraPages) {
              if (p.items) allPfItems.push(...p.items);
            }
          }

          // Map previewUrls from embed trackList if available
          const embedPreviewMap = new Map<string, string>();
          for (const em of rawItems) {
            const idPart = (em.uri || '').split(':').pop() || '';
            if (idPart && em.audioPreview?.url) {
              embedPreviewMap.set(idPart, em.audioPreview.url);
            }
          }

          const pfSeen = new Set<string>();
          allPfItems.forEach((entry, idx) => {
            const d = entry?.itemV2?.data;
            if (!d || !d.name) return;
            const cleanTitle = d.name.replace(/\u00a0/g, ' ').trim();
            const artistList = (d.artists?.items || [])
              .map((a) => a?.profile?.name?.trim())
              .filter(Boolean)
              .join(', ');
            const cleanArtist = (artistList || 'Artis Spotify').replace(/\u00a0/g, ' ').trim();
            const rawTrackId = (d.uri || '').split(':').pop() || '';
            const spotifyTrackId = /^[a-zA-Z0-9]{10,40}$/.test(rawTrackId) ? rawTrackId : '';
            let trackId = spotifyTrackId ? `sp-tr-${spotifyTrackId}` : `sp-tr-${parsed.id}-${idx}`;
            if (pfSeen.has(trackId)) {
              trackId = `${trackId}-${idx}`;
            }
            pfSeen.add(trackId);
            const art = pickCover(d.albumOfTrack?.coverArt?.sources);
            pathfinderTracks.push({
              id: trackId,
              spotifyTrackId,
              title: cleanTitle,
              artist: cleanArtist,
              duration: Math.max(30, Math.round((d.trackDuration?.totalMilliseconds || 180000) / 1000)),
              audioUrl: '',
              previewUrl: spotifyTrackId ? embedPreviewMap.get(spotifyTrackId) || '' : '',
              cover: art,
              hasOwnCover: Boolean(art),
              fullResolved: false,
            });
          });
        }
      } catch {
        // fallback cleanly to embed __NEXT_DATA__ trackList below
      }
    }

    const usedPathfinder = pathfinderTracks.length > 0;
    const seenIds = new Set<string>();
    const baseTracks = usedPathfinder
      ? pathfinderTracks
      : rawItems.map((item, idx) => {
          const cleanTitle = (item.title || `Lagu ${idx + 1}`).replace(/\u00a0/g, ' ').trim();
          const cleanArtist = (item.subtitle || 'Artis Spotify').replace(/\u00a0/g, ' ').trim();
          const rawTrackId = (item.uri || '').split(':').pop() || '';
          const spotifyTrackId = /^[a-zA-Z0-9]{10,40}$/.test(rawTrackId) ? rawTrackId : '';
          let trackId = spotifyTrackId ? `sp-tr-${spotifyTrackId}` : `sp-tr-${parsed.id}-${idx}`;
          if (seenIds.has(trackId)) {
            trackId = `${trackId}-${idx}`;
          }
          seenIds.add(trackId);
          const exactFromParent = parsed.type === 'album' || parsed.type === 'track';
          return {
            id: trackId,
            spotifyTrackId,
            title: cleanTitle,
            artist: cleanArtist,
            duration: Math.max(30, Math.round((item.duration || 180000) / 1000)),
            audioUrl: '',
            previewUrl: item.audioPreview?.url || '',
            cover: exactFromParent ? cover : '',
            hasOwnCover: exactFromParent && Boolean(cover),
            fullResolved: false,
          };
        });

    let totalTracks: number | undefined = usedPathfinder ? pathfinderTotal : undefined;
    const metaPromise =
      parsed.type === 'playlist' && !usedPathfinder
        ? fetch(parsed.url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            signal: AbortSignal.timeout(3000),
          })
            .then((r) => (r.ok ? r.text() : ''))
            .then((pageHtml) => {
              const mc = pageHtml.match(/name="music:song_count" content="(\d+)"/i);
              if (mc?.[1]) totalTracks = parseInt(mc[1], 10);
            })
            .catch(() => {})
        : Promise.resolve();

    const coverPromise =
      parsed.type === 'playlist' && !usedPathfinder && baseTracks.length > 0
        ? Promise.race([
            runWithConcurrency(baseTracks.slice(0, 18), 6, async (tr) => {
              const art = await lookupSpotifyTrackCover(tr.spotifyTrackId, tr.title, tr.artist);
              if (art) {
                tr.cover = art;
                tr.hasOwnCover = true;
              }
            }),
            new Promise<void>((resolve) => setTimeout(resolve, 4500)),
          ])
        : Promise.resolve();

    // Pre-resolve full-length audio for first 3 tracks immediately so playback is never stuck at 30s
    const fullAudioPromise =
      baseTracks.length > 0
        ? Promise.race([
            runWithConcurrency(baseTracks.slice(0, 3), 3, async (tr) => {
              const full = await resolveSingleFullAudioHelper(tr.title, tr.artist, tr.duration);
              if (full.fullResolved && full.audioUrl) {
                tr.audioUrl = full.audioUrl;
                tr.fullResolved = true;
                if (full.duration >= 40) tr.duration = full.duration;
              }
            }),
            new Promise<void>((resolve) => setTimeout(resolve, 4200)),
          ])
        : Promise.resolve();

    await Promise.allSettled([metaPromise, coverPromise, fullAudioPromise]);

    return {
      name: pathfinderName || entity.name || `Spotify ${parsed.type}`,
      type: parsed.type,
      url: parsed.url,
      embedUrl: parsed.embedUrl,
      cover: pathfinderCover || cover,
      totalTracks: totalTracks && totalTracks > baseTracks.length ? totalTracks : baseTracks.length,
      sourceKind: 'spotify' as const,
      tracks: baseTracks,
    };
  };

  app.get('/api/spotify/extract', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!parseSpotifyInput(rawUrl)) {
      res.status(400).json({ error: 'Link Spotify tidak valid' });
      return;
    }

    try {
      const payload = await extractSpotifyPayload(rawUrl);
      if (!payload) {
        res.status(404).json({ error: 'Playlist atau lagu Spotify tidak ditemukan' });
        return;
      }
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Gagal mengambil data dari Spotify' });
    }
  });

  // 6a. Batched exact Spotify per-track album cover hydrator (SSRF-safe ID validation)
  app.post('/api/spotify/covers', async (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const batch = rawItems.slice(0, 24) as Array<{
      id?: string;
      spotifyTrackId?: string;
      title?: string;
      artist?: string;
    }>;
    const covers: Record<string, string> = {};
    if (batch.length === 0) {
      res.json({ covers });
      return;
    }

    await runWithConcurrency(batch, 6, async (item) => {
      const key = typeof item?.id === 'string' ? item.id.slice(0, 100) : '';
      const rawSpId =
        typeof item?.spotifyTrackId === 'string' && item.spotifyTrackId
          ? item.spotifyTrackId
          : key.replace(/^sp-tr-/, '').split('-')[0];
      const safeSpId = /^[a-zA-Z0-9]{10,40}$/.test(rawSpId) ? rawSpId : '';
      const title = typeof item?.title === 'string' ? item.title.slice(0, 160) : '';
      const artist = typeof item?.artist === 'string' ? item.artist.slice(0, 160) : '';
      if (!key || (!safeSpId && !title)) return;
      const art = await lookupSpotifyTrackCover(safeSpId, title, artist);
      if (art) covers[key] = art;
    });

    res.json({ covers });
  });

  // SSRF-safe external URL validator for general music links
  function isSafeExternalUrl(rawUrl: string): URL | null {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        /^fc00:|^fd00:|^fe80:/i.test(host)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async function lookupItunesAudio(query: string): Promise<{
    audioUrl: string;
    cover: string;
    duration: number;
    title?: string;
    artist?: string;
  } | null> {
    try {
      const r = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=1&country=ID`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (!r.ok) return null;
      const j = (await r.json()) as {
        results?: Array<{
          previewUrl?: string;
          artworkUrl100?: string;
          trackTimeMillis?: number;
          trackName?: string;
          artistName?: string;
        }>;
      };
      const first = j.results?.[0];
      if (!first?.previewUrl) return null;
      return {
        audioUrl: first.previewUrl,
        cover: first.artworkUrl100 ? first.artworkUrl100.replace('100x100bb', '600x600bb') : '',
        duration: first.trackTimeMillis ? Math.max(30, Math.round(first.trackTimeMillis / 1000)) : 180,
        title: first.trackName,
        artist: first.artistName,
      };
    } catch {
      return null;
    }
  }

  // 6b. YouTube & YouTube Music Real Extractor (Video oEmbed + Modern Playlist/Mix Parser + Full Audio Resolve)
  app.get('/api/youtube/extract', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const safe = isSafeExternalUrl(rawUrl);
    if (!safe && !/^[a-zA-Z0-9_-]{10,14}$/.test(rawUrl)) {
      res.status(400).json({ error: 'Link YouTube tidak valid' });
      return;
    }

    const listMatch = rawUrl.match(/[?&]list=([a-zA-Z0-9_-]+)/i);
    const vidMatch = rawUrl.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{10,14})/i);
    const directId = /^[a-zA-Z0-9_-]{10,14}$/.test(rawUrl) ? rawUrl : '';
    const videoId = vidMatch?.[1] || directId;
    const listId = (listMatch?.[1] || '').replace(/^VL(?=PL|OLAK|RD|UU|FL|LL)/i, '');

    if (!videoId && !listId) {
      res.status(400).json({ error: 'URL YouTube tidak mengandung ID video atau playlist' });
      return;
    }

    const ytHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+999',
    };

    const parseDurText = (txt: string): number => {
      const clean = (txt || '').trim();
      const parts = clean.split(/[:.]/).map((p) => parseInt(p, 10));
      if (parts.length === 2 && parts.every(Number.isFinite)) {
        return parts[0] * 60 + parts[1];
      }
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      const asSec = parseInt(clean, 10);
      return Number.isFinite(asSec) && asSec >= 20 ? asSec : 0;
    };

    const readText = (node: unknown): string => {
      if (!node || typeof node !== 'object') return '';
      const n = node as { simpleText?: string; content?: string; runs?: Array<{ text?: string }> };
      if (typeof n.simpleText === 'string') return n.simpleText;
      if (typeof n.content === 'string') return n.content;
      if (Array.isArray(n.runs)) return n.runs.map((r) => r?.text || '').join('');
      return '';
    };

    const resolveSingleFullAudio = async (
      title: string,
      artist: string,
      expectedDur = 0
    ): Promise<{ audioUrl: string; previewUrl: string; duration: number; cover: string; fullResolved: boolean }> => {
      const cTitle = cleanQueryPart(title) || title;
      const cArtist = cleanQueryPart(
        (artist === 'YouTube Music' ? '' : artist).split(/[,&]| feat\.? | ft\.? /i)[0] || ''
      );
      const [scRes, auRes, itRes] = await Promise.all([
        resolveFromSoundCloud(cTitle, cArtist, expectedDur).catch(() => null),
        resolveFromAudius(cTitle, cArtist, expectedDur).catch(() => null),
        lookupItunesAudio(`${cTitle} ${cArtist}`.trim()).catch(() => null),
      ]);
      if (scRes && (!auRes || scRes.score >= auRes.score)) {
        const scId = String(scRes.track.id);
        const durSec = Math.round((scRes.track.duration || 0) / 1000);
        scTrackMetaCache.set(scId, {
          transcodingUrl: scRes.transcoding.url,
          durationSec: durSec,
        });
        const streamUrl = `/api/full-audio/stream/${scId}`;
        return {
          audioUrl: streamUrl,
          previewUrl: itRes?.audioUrl || '',
          duration: durSec || itRes?.duration || expectedDur || 210,
          cover:
            scRes.track.artwork_url?.replace('-large.', '-t500x500.') || itRes?.cover || '',
          fullResolved: true,
        };
      }
      if (auRes) {
        const streamUrl = `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`;
        return {
          audioUrl: streamUrl,
          previewUrl: itRes?.audioUrl || '',
          duration: Math.round(auRes.track.duration || itRes?.duration || expectedDur || 210),
          cover: auRes.track.artwork?.['480x480'] || itRes?.cover || '',
          fullResolved: true,
        };
      }
      return {
        audioUrl: itRes?.audioUrl || '',
        previewUrl: itRes?.audioUrl || '',
        duration: itRes?.duration || expectedDur || 210,
        cover: itRes?.cover || '',
        fullResolved: false,
      };
    };

    const walkYtTracksAndContinuation = (
      rootJson: unknown,
      seen: Set<string>,
      items: Array<{ videoId: string; title: string; artist: string; duration: number }>
    ): string | null => {
      let nextToken: string | null = null;
      const walk = (obj: unknown) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) {
          for (const el of obj) walk(el);
          return;
        }
        const rec = obj as Record<string, unknown>;

        // Capture playlist continuation token (modern 2026 continuationItemViewModel + classic continuationItemRenderer)
        if (!nextToken) {
          const contVm = rec.continuationItemViewModel as
            | { continuationCommand?: { innertubeCommand?: { continuationCommand?: { token?: string } } } }
            | undefined;
          const tokVm = contVm?.continuationCommand?.innertubeCommand?.continuationCommand?.token;
          if (typeof tokVm === 'string' && tokVm.length > 20) {
            nextToken = tokVm;
          } else {
            const contRend = rec.continuationItemRenderer as
              | { continuationEndpoint?: { continuationCommand?: { token?: string } } }
              | undefined;
            const tokRend = contRend?.continuationEndpoint?.continuationCommand?.token;
            if (typeof tokRend === 'string' && tokRend.length > 20) {
              nextToken = tokRend;
            }
          }
        }

        // 1. Modern YouTube 2025/2026 playlist item: lockupViewModel
        const lockup = rec.lockupViewModel as Record<string, unknown> | undefined;
        if (lockup && typeof lockup.contentId === 'string') {
          const vid = lockup.contentId;
          if (/^[a-zA-Z0-9_-]{10,14}$/.test(vid) && !seen.has(vid)) {
            const metaWrap = (lockup.metadata as Record<string, unknown> | undefined)
              ?.lockupMetadataViewModel as Record<string, unknown> | undefined;
            const rawTitle = readText(metaWrap?.title).trim();
            let rawArtist = 'YouTube Music';
            const rows = (
              (metaWrap?.metadata as Record<string, unknown> | undefined)
                ?.contentMetadataViewModel as Record<string, unknown> | undefined
            )?.metadataRows;
            if (Array.isArray(rows) && rows.length > 0) {
              const firstRow = rows[0] as { metadataParts?: Array<{ text?: unknown }> };
              const partText = readText(firstRow?.metadataParts?.[0]?.text).trim();
              if (partText) rawArtist = partText.replace(/\s*-\s*Topic$/i, '').trim();
            }
            let lenSec = 0;
            const overlays = (
              (lockup.contentImage as Record<string, unknown> | undefined)
                ?.thumbnailViewModel as Record<string, unknown> | undefined
            )?.overlays;
            if (Array.isArray(overlays)) {
              for (const ov of overlays) {
                const badges = (
                  (ov as Record<string, unknown>)?.thumbnailBottomOverlayViewModel as
                    | Record<string, unknown>
                    | undefined
                )?.badges;
                if (Array.isArray(badges)) {
                  for (const b of badges) {
                    const bTxt = String(
                      ((b as Record<string, unknown>)?.thumbnailBadgeViewModel as
                        | Record<string, unknown>
                        | undefined)?.text || ''
                    ).trim();
                    const d = parseDurText(bTxt);
                    if (d >= 20) {
                      lenSec = d;
                      break;
                    }
                  }
                }
                if (lenSec >= 20) break;
              }
            }
            if (rawTitle) {
              seen.add(vid);
              items.push({
                videoId: vid,
                title: rawTitle,
                artist: rawArtist || 'YouTube Music',
                duration: lenSec >= 20 ? lenSec : 200,
              });
            }
          }
          return;
        }

        // 2. Classic playlistVideoRenderer / playlistPanelVideoRenderer (Mix & RD playlists)
        const renderer =
          (rec.playlistVideoRenderer as Record<string, unknown> | undefined) ||
          (rec.playlistPanelVideoRenderer as Record<string, unknown> | undefined);
        if (renderer && typeof renderer.videoId === 'string') {
          const vid = renderer.videoId;
          if (/^[a-zA-Z0-9_-]{10,14}$/.test(vid) && !seen.has(vid)) {
            const rawTitle = readText(renderer.title).trim();
            const rawArtist = (
              readText(renderer.shortBylineText) ||
              readText(renderer.longBylineText) ||
              'YouTube Music'
            )
              .replace(/\s*-\s*Topic$/i, '')
              .trim();
            const lenSec =
              parseInt(String(renderer.lengthSeconds || ''), 10) ||
              parseDurText(readText(renderer.lengthText));
            if (rawTitle) {
              seen.add(vid);
              items.push({
                videoId: vid,
                title: rawTitle,
                artist: rawArtist || 'YouTube Music',
                duration: Number.isFinite(lenSec) && lenSec >= 20 ? lenSec : 200,
              });
            }
          }
          return;
        }

        for (const key of Object.keys(rec)) {
          walk(rec[key]);
        }
      };
      walk(rootJson);
      return nextToken;
    };

    const parseTracksFromYtHtml = (html: string): {
      items: Array<{ videoId: string; title: string; artist: string; duration: number }>;
      continuation: string | null;
      apiKey: string;
      clientVersion: string;
      seen: Set<string>;
    } => {
      const items: Array<{ videoId: string; title: string; artist: string; duration: number }> = [];
      const seen = new Set<string>();
      const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
      const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261222.00.00';
      const ytDataMatch = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (!ytDataMatch?.[1]) return { items, continuation: null, apiKey, clientVersion, seen };

      let continuation: string | null = null;
      try {
        const ytJson = JSON.parse(ytDataMatch[1]) as unknown;
        continuation = walkYtTracksAndContinuation(ytJson, seen, items);
      } catch {
        // Regex fallback for malformed ytInitialData
        const rendererRegex =
          /"(?:playlistVideoRenderer|playlistPanelVideoRenderer)":\{"videoId":"([a-zA-Z0-9_-]{10,14})"[\s\S]*?"title":\{"runs":\[\{"text":"([^"\\]*(?:\\.[^"\\]*)*)"/g;
        let m: RegExpExecArray | null;
        while ((m = rendererRegex.exec(ytDataMatch[1])) !== null) {
          const vid = m[1];
          if (seen.has(vid)) continue;
          seen.add(vid);
          let rawTitle = m[2];
          try {
            rawTitle = JSON.parse(`"${rawTitle}"`) as string;
          } catch {
            // keep rawTitle
          }
          const snippet = ytDataMatch[1].slice(m.index, m.index + 1600);
          const artistMatch = snippet.match(/"shortBylineText":\{"runs":\[\{"text":"([^"]+)"/);
          const durMatch = snippet.match(/"lengthSeconds":"(\d+)"/);
          items.push({
            videoId: vid,
            title: rawTitle.trim(),
            artist: (artistMatch?.[1] || 'YouTube Music').replace(/\s*-\s*Topic$/i, '').trim(),
            duration: durMatch?.[1] ? Math.max(30, parseInt(durMatch[1], 10)) : 200,
          });
        }
      }
      return { items, continuation, apiKey, clientVersion, seen };
    };

    try {
      // 1. PRIORITY: Playlist extraction whenever list= is present (even if URL also contains v=!)
      if (listId && listId.length >= 6) {
        const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`;
        let plName = 'YouTube Music Playlist';
        let extractedItems: Array<{
          videoId: string;
          title: string;
          artist: string;
          duration: number;
        }> = [];

        try {
          const html = await fetch(playlistUrl, {
            headers: ytHeaders,
            signal: AbortSignal.timeout(9500),
          }).then((r) => r.text());
          const ogTitleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
          if (ogTitleMatch?.[1]?.trim()) {
            plName = ogTitleMatch[1]
              .replace(/&amp;/g, '&')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              .trim();
          }
          const parsedYt = parseTracksFromYtHtml(html);
          extractedItems = parsedYt.items;

          // Follow ALL YouTube Innertube continuation pages so playlists have NO 100-track limit!
          let nextTok = parsedYt.continuation;
          const usedTokens = new Set<string>();
          let safetyLoops = 0;
          while (nextTok && parsedYt.apiKey && !usedTokens.has(nextTok) && safetyLoops < 200) {
            usedTokens.add(nextTok);
            safetyLoops++;
            try {
              const prevCount = extractedItems.length;
              const contRes = await fetch(
                `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(parsedYt.apiKey)}`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': ytHeaders['User-Agent'],
                  },
                  body: JSON.stringify({
                    context: {
                      client: {
                        clientName: 'WEB',
                        clientVersion: parsedYt.clientVersion,
                        hl: 'id',
                        gl: 'ID',
                      },
                    },
                    continuation: nextTok,
                  }),
                  signal: AbortSignal.timeout(8000),
                }
              );
              if (!contRes.ok) break;
              const contJson = (await contRes.json()) as unknown;
              nextTok = walkYtTracksAndContinuation(contJson, parsedYt.seen, extractedItems);
              if (extractedItems.length === prevCount) break;
            } catch {
              break;
            }
          }
        } catch {
          // continue to watch?list fallback below
        }

        // Fallback for Mix / Radio playlists (e.g. RD... / RDCLAK...) using watch page panel
        if (extractedItems.length === 0 && videoId) {
          try {
            const watchListUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
              videoId
            )}&list=${encodeURIComponent(listId)}`;
            const watchHtml = await fetch(watchListUrl, {
              headers: ytHeaders,
              signal: AbortSignal.timeout(9500),
            }).then((r) => r.text());
            const panelTitleMatch = watchHtml.match(
              /"playlist":\{"title":"([^"\\]*(?:\\.[^"\\]*)*)"/
            );
            if (panelTitleMatch?.[1]) {
              try {
                plName = JSON.parse(`"${panelTitleMatch[1]}"`) as string;
              } catch {
                plName = panelTitleMatch[1];
              }
            }
            extractedItems = parseTracksFromYtHtml(watchHtml).items;
          } catch {
            // fall through to single video fallback if any
          }
        }

        if (extractedItems.length > 0) {
          const enriched = extractedItems.map((it) => ({
            id: `yt-pl-${it.videoId}`,
            title: it.title,
            artist: it.artist,
            duration: it.duration,
            cover: `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
            audioUrl: '',
            previewUrl: '',
            videoUrl: `https://www.youtube.com/watch?v=${it.videoId}`,
            embedUrl: `https://www.youtube.com/embed/${it.videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
            isYouTubeMusic: true,
            fullResolved: false,
          }));

          // Resolve full-length audio for first 5 tracks immediately (rest resolve cleanly on play/prefetch!)
          await Promise.race([
            runWithConcurrency(enriched.slice(0, 5), 4, async (tr) => {
              const full = await resolveSingleFullAudio(tr.title, tr.artist, tr.duration);
              if (full.audioUrl) {
                tr.audioUrl = full.audioUrl;
                tr.previewUrl = full.previewUrl;
                tr.fullResolved = full.fullResolved;
                if (full.duration >= 40) tr.duration = full.duration;
              }
            }),
            new Promise<void>((resolve) => setTimeout(resolve, 5200)),
          ]);

          res.json({
            name: plName,
            type: 'playlist',
            url: playlistUrl,
            embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}`,
            cover: enriched[0]?.cover || '',
            totalTracks: enriched.length,
            tracks: enriched,
          });
          return;
        }
      }

      // 2. Single video extraction via YouTube oEmbed + FULL audio resolution (not 30s preview!)
      if (videoId) {
        const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        let title = `Video YouTube (${videoId})`;
        let artist = 'YouTube Music';
        let cover = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        if (oembedRes.ok) {
          const oe = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          if (oe.title) title = oe.title;
          if (oe.author_name) artist = oe.author_name.replace(/\s*-\s*Topic$/i, '').trim();
          if (oe.thumbnail_url) cover = oe.thumbnail_url;
        }
        const resolved = await resolveSingleFullAudio(title, artist);
        res.json({
          name: title,
          type: 'video',
          url: watchUrl,
          embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
          cover: cover || resolved.cover || '',
          tracks: [
            {
              id: `yt-vid-${videoId}`,
              title,
              artist,
              duration: resolved.duration || 210,
              cover: cover || resolved.cover || '',
              audioUrl: resolved.audioUrl || '',
              previewUrl: resolved.previewUrl || '',
              videoUrl: watchUrl,
              embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
              isYouTubeMusic: true,
              fullResolved: resolved.fullResolved,
            },
          ],
        });
        return;
      }

      res.status(404).json({ error: 'Playlist YouTube tidak ditemukan atau bersifat privat' });
    } catch {
      res.status(502).json({ error: 'Gagal mengekstrak data dari YouTube Music' });
    }
  });

  // 6b-2. YouTube Music Real Song Search (returns playable video tracks via ytInitialData JSON)
  app.get('/api/youtube/search', async (req, res) => {
    const rawQ = String(req.query.q || '').trim().slice(0, 140);
    const limit = Math.min(20, Math.max(1, Number(req.query.limit || 12)));
    if (!rawQ) {
      res.json({ tracks: [] });
      return;
    }

    const parseLenSec = (raw: string): number => {
      const cleaned = raw.trim().replace(/\s+/g, '');
      if (!cleaned) return 210;
      const parts = cleaned.split(/[:.]/).map((p) => parseInt(p, 10));
      if (parts.some((n) => !Number.isFinite(n))) return 210;
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return Math.max(30, parts[0] || 210);
    };

    try {
      const searchTerm = /\b(music|song|lagu|audio|mv|official|lyric|lirik)\b/i.test(rawQ)
        ? rawQ
        : `${rawQ} official audio music`;
      const html = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}`,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
          },
          signal: AbortSignal.timeout(7000),
        }
      ).then((r) => r.text());

      const ytDataMatch = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      const readText = (node: unknown): string => {
        if (!node || typeof node !== 'object') return '';
        const n = node as { simpleText?: string; runs?: Array<{ text?: string }> };
        if (typeof n.simpleText === 'string') return n.simpleText;
        if (Array.isArray(n.runs)) return n.runs.map((r) => r?.text || '').join('');
        return '';
      };

      const rawResults: Array<{
        videoId: string;
        title: string;
        artist: string;
        duration: number;
      }> = [];
      const seenVid = new Set<string>();

      if (ytDataMatch?.[1]) {
        const ytJson = JSON.parse(ytDataMatch[1]) as unknown;
        const walk = (obj: unknown) => {
          if (!obj || typeof obj !== 'object' || rawResults.length >= limit * 2) return;
          if (Array.isArray(obj)) {
            for (const el of obj) walk(el);
            return;
          }
          const rec = obj as Record<string, unknown>;
          const vr = rec.videoRenderer as Record<string, unknown> | undefined;
          if (vr && typeof vr.videoId === 'string') {
            const vid = vr.videoId;
            if (/^[a-zA-Z0-9_-]{10,14}$/.test(vid) && !seenVid.has(vid)) {
              const title = readText(vr.title).trim();
              const artist = (
                readText(vr.ownerText) ||
                readText(vr.shortBylineText) ||
                'YouTube Music'
              )
                .replace(/\s*-\s*Topic$/i, '')
                .trim();
              const lenStr = readText(vr.lengthText);
              const duration = parseLenSec(lenStr);
              // Prefer single songs (25s to 12 min), skip huge multi-hour compilations
              if (title && duration >= 25 && duration <= 720) {
                seenVid.add(vid);
                rawResults.push({
                  videoId: vid,
                  title,
                  artist: artist || 'YouTube Music',
                  duration,
                });
              }
            }
            return;
          }
          for (const key of Object.keys(rec)) {
            walk(rec[key]);
          }
        };
        walk(ytJson);
      }

      const trimmed = rawResults.slice(0, limit).map((it) => ({
        id: `yt-s-${it.videoId}`,
        title: it.title,
        artist: it.artist,
        duration: it.duration,
        cover: `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
        audioUrl: '',
        previewUrl: '',
        videoUrl: `https://www.youtube.com/watch?v=${it.videoId}`,
        embedUrl: `https://www.youtube.com/embed/${it.videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`,
        isYouTubeMusic: true,
      }));

      // Fast concurrent preview hydration (full audio auto-resolves on play!)
      if (trimmed.length > 0) {
        await Promise.race([
          runWithConcurrency(trimmed.slice(0, 10), 5, async (tr) => {
            const cleaned = cleanQueryPart(tr.title);
            const hit = await lookupItunesAudio(
              `${cleaned} ${tr.artist !== 'YouTube Music' ? tr.artist : ''}`.trim()
            );
            if (hit?.audioUrl) {
              tr.audioUrl = hit.audioUrl;
              tr.previewUrl = hit.audioUrl;
            }
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      }

      res.json({ tracks: trimmed });
    } catch {
      res.json({ tracks: [] });
    }
  });

  // 6c. Universal Music Link Inspector (Direct audio URLs, SoundCloud, Bandcamp, Apple Music, atau halaman musik manapun)
  app.get('/api/link/inspect', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const safeUrl = isSafeExternalUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'URL tidak valid atau tidak diizinkan' });
      return;
    }

    try {
      const lowerPath = safeUrl.pathname.toLowerCase();
      // 1. Direct audio link by extension
      if (/\.(mp3|m4a|wav|ogg|aac|flac|opus|m3u8)$/i.test(lowerPath)) {
        const rawFile = decodeURIComponent(safeUrl.pathname.split('/').pop() || 'Audio Tautan').replace(/\.[^.]+$/, '');
        const cleanTitle = rawFile.replace(/[_-]+/g, ' ').trim() || 'Audio Tautan';
        res.json({
          name: cleanTitle,
          type: 'track',
          url: safeUrl.toString(),
          cover: '',
          tracks: [
            {
              id: `lnk-${Date.now()}`,
              title: cleanTitle,
              artist: safeUrl.hostname.replace(/^www\./, ''),
              duration: 210,
              cover: '',
              audioUrl: safeUrl.toString(),
              fullResolved: true,
              isYouTubeMusic: false,
            },
          ],
        });
        return;
      }

      // 2. Inspect URL response headers / HTML metadata
      const upstream = await fetch(safeUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(6500),
      });

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (contentType.startsWith('audio/') || contentType.includes('mpegurl')) {
        const rawFile = decodeURIComponent(safeUrl.pathname.split('/').pop() || 'Audio Stream').replace(/\.[^.]+$/, '');
        const cleanTitle = rawFile.replace(/[_-]+/g, ' ').trim() || 'Audio Stream';
        res.json({
          name: cleanTitle,
          type: 'track',
          url: safeUrl.toString(),
          cover: '',
          tracks: [
            {
              id: `lnk-${Date.now()}`,
              title: cleanTitle,
              artist: safeUrl.hostname.replace(/^www\./, ''),
              duration: 210,
              cover: '',
              audioUrl: safeUrl.toString(),
              fullResolved: true,
              isYouTubeMusic: false,
            },
          ],
        });
        return;
      }

      const finalUrl = upstream.url || safeUrl.toString();

      // 2a. Redirected Spotify short links (spotify.link / spoti.fi / spotify.app.link) -> full Spotify playlist!
      if (parseSpotifyInput(finalUrl)) {
        const spPayload = await extractSpotifyPayload(finalUrl);
        if (spPayload && spPayload.tracks.length > 0) {
          res.json(spPayload);
          return;
        }
      }

      // 2b. SoundCloud track or playlist (sets) via SoundCloud resolve API
      if (/^https?:\/\/(?:www\.|m\.)?soundcloud\.com\//i.test(finalUrl)) {
        try {
          const cid = await getScClientId();
          if (cid) {
            const scRes = await fetch(
              `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(finalUrl)}&client_id=${cid}`,
              { signal: AbortSignal.timeout(7000) }
            );
            if (scRes.ok) {
              const scData = (await scRes.json()) as {
                kind?: string;
                title?: string;
                artwork_url?: string | null;
                tracks?: ScTrack[];
                id?: number;
                duration?: number;
                user?: { username?: string };
                media?: { transcodings?: ScTranscoding[] };
              };
              let scList: ScTrack[] =
                scData.kind === 'playlist' && Array.isArray(scData.tracks)
                  ? scData.tracks
                  : scData.kind === 'track' && scData.id
                  ? [scData as ScTrack]
                  : [];

              // Hydrate stub track objects (missing title) so SoundCloud sets import ALL tracks without limit
              const stubIds = scList
                .filter((tr) => tr?.id && !tr.title)
                .map((tr) => String(tr.id));
              if (stubIds.length > 0) {
                const hydratedMap = new Map<number, ScTrack>();
                const chunks: string[][] = [];
                for (let i = 0; i < stubIds.length; i += 50) {
                  chunks.push(stubIds.slice(i, i + 50));
                }
                await runWithConcurrency(chunks, 4, async (chunk) => {
                  try {
                    const hr = await fetch(
                      `https://api-v2.soundcloud.com/tracks?ids=${chunk.join(',')}&client_id=${cid}`,
                      { signal: AbortSignal.timeout(7000) }
                    );
                    if (!hr.ok) return;
                    const hList = (await hr.json()) as ScTrack[];
                    if (Array.isArray(hList)) {
                      for (const item of hList) {
                        if (item?.id) hydratedMap.set(item.id, item);
                      }
                    }
                  } catch {
                    // skip failed chunk
                  }
                });
                scList = scList.map((tr) => (tr.title ? tr : hydratedMap.get(tr.id) || tr));
              }

              const mappedSc = scList
                .filter((tr) => Boolean(tr?.title))
                .map((tr) => {
                  const tc = pickBestScTranscoding(tr);
                  const scId = String(tr.id || '');
                  const durSec = Math.round((tr.duration || 0) / 1000);
                  if (tc && scId) {
                    scTrackMetaCache.set(scId, {
                      transcodingUrl: tc.url,
                      durationSec: durSec,
                    });
                  }
                  const audioUrl = tc ? `/api/full-audio/stream/${scId}` : '';
                  return {
                    id: `sc-tr-${scId || Math.random().toString(36).slice(2, 8)}`,
                    title: tr.title || 'SoundCloud Track',
                    artist: tr.publisher_metadata?.artist || tr.user?.username || 'SoundCloud',
                    duration: durSec >= 20 ? durSec : 200,
                    cover:
                      tr.artwork_url?.replace('-large.', '-t500x500.') ||
                      scData.artwork_url?.replace('-large.', '-t500x500.') ||
                      '',
                    audioUrl,
                    previewUrl: '',
                    fullResolved: Boolean(audioUrl),
                    isYouTubeMusic: false,
                  };
                })
                .filter((t) => Boolean(t.title));
              if (mappedSc.length > 0) {
                res.json({
                  name: scData.title || mappedSc[0].title,
                  type: scData.kind === 'playlist' || mappedSc.length > 1 ? 'playlist' : 'track',
                  url: finalUrl,
                  cover: scData.artwork_url?.replace('-large.', '-t500x500.') || mappedSc[0].cover || '',
                  totalTracks: mappedSc.length,
                  sourceKind: 'link',
                  tracks: mappedSc,
                });
                return;
              }
            }
          }
        } catch {
          // continue to HTML metadata fallback
        }
      }

      const html = (await upstream.text()).slice(0, 480000);

      // 2c. Apple Music playlist / album JSON-LD extraction
      if (/music\.apple\.com/i.test(finalUrl) && /\/(playlist|album)\//i.test(finalUrl)) {
        const ldBlocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
        const appleTracks: Array<{
          id: string;
          title: string;
          artist: string;
          duration: number;
          cover: string;
          audioUrl: string;
          previewUrl: string;
          fullResolved: boolean;
          isYouTubeMusic: boolean;
        }> = [];
        let appleName = '';
        let appleCover = '';
        for (const blk of ldBlocks) {
          try {
            const parsedLd = JSON.parse(blk[1]) as {
              name?: string;
              image?: string;
              track?: Array<{
                name?: string;
                url?: string;
                duration?: string;
                byArtist?: { name?: string } | Array<{ name?: string }>;
              }>;
            };
            if (parsedLd?.name && !appleName) appleName = parsedLd.name;
            if (typeof parsedLd?.image === 'string' && !appleCover) appleCover = parsedLd.image;
            if (Array.isArray(parsedLd?.track) && parsedLd.track.length > 0) {
              for (const tr of parsedLd.track) {
                const tTitle = String(tr?.name || '').trim();
                if (!tTitle) continue;
                const byA = tr?.byArtist;
                const tArtist = Array.isArray(byA)
                  ? String(byA[0]?.name || 'Apple Music')
                  : String(byA?.name || 'Apple Music');
                const durMatch = String(tr?.duration || '').match(/PT(?:(\d+)M)?(?:(\d+)S)?/i);
                const durSec = durMatch
                  ? (parseInt(durMatch[1] || '0', 10) * 60 + parseInt(durMatch[2] || '0', 10)) || 200
                  : 200;
                const idSlug = (tr?.url || tTitle).split('/').pop()?.replace(/[^a-zA-Z0-9_-]/g, '') || String(appleTracks.length);
                appleTracks.push({
                  id: `am-tr-${idSlug}-${appleTracks.length}`,
                  title: tTitle,
                  artist: tArtist,
                  duration: durSec >= 20 ? durSec : 200,
                  cover: appleCover,
                  audioUrl: '',
                  previewUrl: '',
                  fullResolved: false,
                  isYouTubeMusic: false,
                });
              }
            }
          } catch {
            // ignore malformed ld+json
          }
        }
        if (appleTracks.length > 0) {
          await Promise.race([
            runWithConcurrency(appleTracks.slice(0, 3), 3, async (tr) => {
              const full = await resolveSingleFullAudioHelper(tr.title, tr.artist, tr.duration);
              if (full.audioUrl) {
                tr.audioUrl = full.audioUrl;
                tr.previewUrl = full.previewUrl;
                tr.fullResolved = full.fullResolved;
                if (full.duration >= 40) tr.duration = full.duration;
                if (full.cover) tr.cover = full.cover;
              }
            }),
            new Promise<void>((resolve) => setTimeout(resolve, 4200)),
          ]);
          res.json({
            name: appleName || 'Apple Music Playlist',
            type: /\/album\//i.test(finalUrl) ? 'album' : 'playlist',
            url: finalUrl,
            cover: appleCover || appleTracks[0]?.cover || '',
            totalTracks: appleTracks.length,
            sourceKind: 'link',
            tracks: appleTracks,
          });
          return;
        }
      }
      const decodeMeta = (s: string) =>
        s
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim();

      const ogTitle =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
        safeUrl.hostname;
      const ogImage =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || '';
      const ogAudio =
        html.match(/<meta[^>]+property=["']og:audio(?::url)?["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<audio[^>]+src=["']([^"']+)["']/i)?.[1] ||
        '';

      const cleanTitle = decodeMeta(ogTitle)
        .replace(/\s*\|\s*(?:SoundCloud|Apple Music|Bandcamp|YouTube).*$/i, '')
        .slice(0, 100);
      const safeCover = ogImage && isSafeExternalUrl(ogImage) ? ogImage : '';
      const safeAudio = ogAudio && isSafeExternalUrl(ogAudio) ? ogAudio : '';

      let resolvedAudio = safeAudio;
      let resolvedCover = safeCover;
      let resolvedDuration = 210;
      let resolvedArtist = safeUrl.hostname.replace(/^www\./, '');
      let fullResolved = Boolean(safeAudio);

      if (!safeAudio) {
        const cleaned = cleanQueryPart(cleanTitle) || cleanTitle;
        const [scRes, auRes, itFallback] = await Promise.all([
          resolveFromSoundCloud(cleaned, '', 0).catch(() => null),
          resolveFromAudius(cleaned, '', 0).catch(() => null),
          lookupItunesAudio(cleaned).catch(() => null),
        ]);
        if (scRes && (!auRes || scRes.score >= auRes.score)) {
          const scId = String(scRes.track.id);
          const durSec = Math.round((scRes.track.duration || 0) / 1000);
          scTrackMetaCache.set(scId, {
            transcodingUrl: scRes.transcoding.url,
            durationSec: durSec,
          });
          resolvedAudio = `/api/full-audio/stream/${scId}`;
          resolvedDuration = durSec || itFallback?.duration || 210;
          resolvedCover =
            safeCover ||
            scRes.track.artwork_url?.replace('-large.', '-t500x500.') ||
            itFallback?.cover ||
            '';
          resolvedArtist =
            scRes.track.publisher_metadata?.artist ||
            scRes.track.user?.username ||
            itFallback?.artist ||
            resolvedArtist;
          fullResolved = true;
        } else if (auRes) {
          resolvedAudio = `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`;
          resolvedDuration = Math.round(auRes.track.duration || itFallback?.duration || 210);
          resolvedCover = safeCover || auRes.track.artwork?.['480x480'] || itFallback?.cover || '';
          resolvedArtist = auRes.track.user?.name || itFallback?.artist || resolvedArtist;
          fullResolved = true;
        } else if (itFallback) {
          resolvedAudio = itFallback.audioUrl;
          resolvedDuration = itFallback.duration || 210;
          resolvedCover = safeCover || itFallback.cover || '';
          resolvedArtist = itFallback.artist || resolvedArtist;
        }
      }

      res.json({
        name: cleanTitle,
        type: 'track',
        url: safeUrl.toString(),
        cover: resolvedCover,
        tracks: [
          {
            id: `lnk-${Date.now()}`,
            title: cleanTitle,
            artist: resolvedArtist,
            duration: resolvedDuration,
            cover: resolvedCover,
            audioUrl: resolvedAudio,
            previewUrl: resolvedAudio,
            fullResolved,
            isYouTubeMusic: false,
          },
        ],
      });
    } catch {
      res.status(502).json({ error: 'Gagal membaca tautan musik tersebut' });
    }
  });

  // 7. Full-track Audius discovery search endpoint for Indie/Lo-Fi/Phonk full tracks
  app.get('/api/full-audio/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit || 10)));
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    try {
      const r = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Zynova&limit=${limit}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!r.ok) {
        res.json({ tracks: [] });
        return;
      }
      const json = (await r.json()) as { data?: AudiusTrack[] };
      const tracks = (json.data || [])
        .filter((t) => t.is_streamable && (t.duration || 0) >= 45)
        .map((t) => ({
          id: `au-${t.id}`,
          title: t.title || 'Tanpa Judul',
          artist: t.user?.name || 'Artis',
          mood: t.genre || 'Musik',
          duration: Math.round(t.duration || 180),
          cover: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
          audioUrl: `/api/full-audio/audius/${encodeURIComponent(t.id)}`,
        }));
      res.json({ tracks });
    } catch {
      res.json({ tracks: [] });
    }
  });

  // 8. Offline Music Downloader (multi-candidate retry-safe HLS/MP3 stitcher with zero 90-seg cap)
  app.get('/api/offline/download', async (req, res) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const expectedDurSec = Number(req.query.duration || 0) || 0;
    const passedUrl = String(req.query.audioUrl || '').trim();

    if (!rawTitle && !passedUrl) {
      res.status(400).json({ error: 'Judul atau sumber audio wajib diisi' });
      return;
    }

    const safeFilename = `${(rawTitle || 'zynova-track').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'zynova-track'}`;

    const fetchWithRetry = async (url: string, timeoutMs = 15000, attempts = 3): Promise<Buffer> => {
      let lastErr: unknown;
      for (let a = 0; a < attempts; a++) {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
          if (!r.ok) {
            lastErr = new Error(`HTTP ${r.status}`);
          } else {
            const ab = await r.arrayBuffer();
            if (ab.byteLength > 0) return Buffer.from(ab);
            lastErr = new Error('Empty body');
          }
        } catch (err) {
          lastErr = err;
        }
        if (a < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 280 * (a + 1)));
        }
      }
      throw lastErr || new Error('Fetch failed');
    };

    const sendAudioBuffer = (buf: Buffer, contentType: string, ext: string, source: string, durSec = 0) => {
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.${ext}"`);
      res.setHeader('X-Zynova-Source', source);
      if (durSec > 0) res.setHeader('X-Zynova-Duration', String(durSec));
      res.send(buf);
    };

    const downloadScHls = async (scId: string): Promise<{ buf: Buffer; durSec: number } | null> => {
      const meta = await fetchScPlayableMeta(scId);
      if (!meta) return null;
      let clientId = meta.clientId;
      const sep = meta.transcodingUrl.includes('?') ? '&' : '?';
      let transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
        signal: AbortSignal.timeout(7000),
      });
      if (transRes.status === 401 || transRes.status === 403) {
        clientId = await getScClientId(true);
        transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
          signal: AbortSignal.timeout(7000),
        });
      }
      if (!transRes.ok) return null;
      const transJson = (await transRes.json()) as { url?: string };
      if (!transJson.url || !isAllowedMediaHost(transJson.url)) return null;
      const m3u8Res = await fetch(transJson.url, { signal: AbortSignal.timeout(8000) });
      if (!m3u8Res.ok) return null;
      const m3u8 = await m3u8Res.text();
      if (!m3u8 || m3u8.includes('#EXT-X-KEY:')) return null;

      const totalHlsSec = sumM3u8DurationSec(m3u8);
      if (totalHlsSec > 0 && totalHlsSec < 48 && meta.durationSec >= 55) return null;

      const segUrls: string[] = [];
      for (const rawLine of m3u8.split('\n')) {
        const line = rawLine.trim();
        if (line.startsWith('#EXT-X-MAP:')) {
          const m = line.match(/URI="([^"]+)"/);
          if (m?.[1]) {
            const abs = /^https?:\/\//i.test(m[1]) ? m[1] : new URL(m[1], transJson.url).toString();
            if (isAllowedMediaHost(abs)) segUrls.push(abs);
          }
        } else if (line && !line.startsWith('#')) {
          const abs = /^https?:\/\//i.test(line) ? line : new URL(line, transJson.url).toString();
          if (isAllowedMediaHost(abs)) segUrls.push(abs);
        }
      }
      if (segUrls.length === 0) return null;

      // Support full-length songs up to 300 segments (~50 mins) in batches of 8 with per-segment retries
      const limitedUrls = segUrls.slice(0, 300);
      const chunks: Buffer[] = new Array(limitedUrls.length);
      for (let i = 0; i < limitedUrls.length; i += 8) {
        const batch = limitedUrls.slice(i, i + 8);
        await Promise.all(
          batch.map(async (segUrl, offset) => {
            chunks[i + offset] = await fetchWithRetry(segUrl, 15000, 3);
          })
        );
      }
      const combined = Buffer.concat(chunks);
      if (combined.length < 16384) return null;
      if (meta.durationSec > 60 && combined.length < 240 * 1024) return null;
      return { buf: combined, durSec: meta.durationSec };
    };

    const downloadScProg = async (scId: string): Promise<{ buf: Buffer; durSec: number } | null> => {
      const meta = await fetchScPlayableMeta(scId);
      if (!meta) return null;
      let clientId = meta.clientId;
      const sep = meta.transcodingUrl.includes('?') ? '&' : '?';
      let transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
        signal: AbortSignal.timeout(7000),
      });
      if (transRes.status === 401 || transRes.status === 403) {
        clientId = await getScClientId(true);
        transRes = await fetch(`${meta.transcodingUrl}${sep}client_id=${clientId}`, {
          signal: AbortSignal.timeout(7000),
        });
      }
      if (!transRes.ok) return null;
      const transJson = (await transRes.json()) as { url?: string };
      if (!transJson.url || !isAllowedMediaHost(transJson.url)) return null;
      const upstream = await fetch(transJson.url, { signal: AbortSignal.timeout(35000) });
      if (!upstream.ok) return null;
      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('mpegurl') || ct.includes('x-mpegurl')) return null;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 16384) return null;
      if (meta.durationSec > 60 && buf.length < 240 * 1024) return null;
      return { buf, durSec: meta.durationSec };
    };

    const downloadAudiusById = async (audId: string): Promise<Buffer | null> => {
      for (const host of AUDIUS_HOSTS) {
        try {
          const upstream = await fetch(`${host}/v1/tracks/${audId}/stream?app_name=Zynova`, {
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
          });
          if (!upstream.ok) continue;
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length >= 16384) return buf;
        } catch {
          continue;
        }
      }
      return null;
    };

    const triedScIds = new Set<string>();
    const triedAudIds = new Set<string>();

    try {
      // Step 1: Try caller's already-resolved full-audio stream URL first
      if (passedUrl && passedUrl.includes('/api/full-audio/') && !passedUrl.includes('fallback')) {
        const directMatch = passedUrl.match(/\/api\/full-audio\/stream\/([0-9]+)/);
        if (directMatch) {
          triedScIds.add(directMatch[1]);
          try {
            const cachedOut = await fetchStitchedScAudio(directMatch[1]);
            if (cachedOut) {
              const ext = cachedOut.mime.includes('mpeg') ? 'mp3' : 'm4a';
              const meta = scTrackMetaCache.get(directMatch[1]);
              sendAudioBuffer(cachedOut.buf, cachedOut.mime, ext, 'soundcloud-stream', meta?.durationSec || 0);
              return;
            }
          } catch {
            // fall through to candidate search
          }
        }
        const hlsMatch = passedUrl.match(/\/api\/full-audio\/hls\/([0-9]+)\/playlist\.m3u8/);
        if (hlsMatch) {
          triedScIds.add(hlsMatch[1]);
          try {
            const out = await downloadScHls(hlsMatch[1]);
            if (out) {
              sendAudioBuffer(out.buf, 'audio/mp4', 'm4a', 'soundcloud-hls', out.durSec);
              return;
            }
          } catch {
            // fall through to candidate search
          }
        }
        const progMatch = passedUrl.match(/\/api\/full-audio\/prog\/([0-9]+)/);
        if (progMatch) {
          triedScIds.add(progMatch[1]);
          try {
            const out = await downloadScProg(progMatch[1]);
            if (out) {
              sendAudioBuffer(out.buf, 'audio/mpeg', 'mp3', 'soundcloud-prog', out.durSec);
              return;
            }
          } catch {
            // fall through to candidate search
          }
        }
        const audMatch = passedUrl.match(/\/api\/full-audio\/audius\/([a-zA-Z0-9_-]+)/);
        if (audMatch) {
          triedAudIds.add(audMatch[1]);
          const buf = await downloadAudiusById(audMatch[1]);
          if (buf) {
            sendAudioBuffer(buf, 'audio/mpeg', 'mp3', 'audius');
            return;
          }
        }
        const sfMatch = passedUrl.match(/\/api\/full-audio\/soundfreely\/([a-zA-Z0-9-]+)/);
        if (sfMatch) {
          try {
            const targetUrl = await resolveSoundFreelyDownloadUrl(sfMatch[1], false);
            if (targetUrl) {
              const buf = await fetchWithRetry(targetUrl, 25000, 2);
              if (buf.length >= 16384) {
                sendAudioBuffer(buf, 'audio/mpeg', 'mp3', 'soundfreely-full', expectedDurSec);
                return;
              }
            }
          } catch {
            // fall through to candidate search
          }
        }
      }

      // Step 2: Resolve up to 6 ranked SoundCloud candidates & try each until one succeeds completely
      if (rawTitle) {
        const cleanTitle = cleanQueryPart(rawTitle) || rawTitle;
        const cleanArtist = cleanQueryPart(
          rawArtist.split(/[,&]| feat\.? | ft\.? /i)[0] || rawArtist
        );
        const scCandidates = await resolveFromSoundCloudCandidates(
          cleanTitle,
          cleanArtist,
          expectedDurSec,
          { excludeIds: triedScIds, maxResults: 6 }
        );

        for (const cand of scCandidates) {
          const scId = String(cand.track.id);
          if (triedScIds.has(scId)) continue;
          triedScIds.add(scId);
          scTrackMetaCache.set(scId, {
            transcodingUrl: cand.transcoding.url,
            durationSec: Math.round((cand.track.duration || 0) / 1000),
          });
          try {
            if (cand.transcoding.format?.protocol === 'progressive') {
              const out = await downloadScProg(scId);
              if (out) {
                sendAudioBuffer(out.buf, 'audio/mpeg', 'mp3', 'soundcloud-prog', out.durSec);
                return;
              }
            } else {
              const out = await downloadScHls(scId);
              if (out) {
                sendAudioBuffer(out.buf, 'audio/mp4', 'm4a', 'soundcloud-hls', out.durSec);
                return;
              }
            }
          } catch {
            // move cleanly to next SoundCloud candidate
            continue;
          }
        }

        // Step 3: Fallback to Audius (non-blocking cooldown applies if dead)
        const auRes = await resolveFromAudius(cleanTitle, cleanArtist, expectedDurSec, triedAudIds);
        if (auRes) {
          const buf = await downloadAudiusById(auRes.track.id);
          if (buf) {
            sendAudioBuffer(buf, 'audio/mpeg', 'mp3', 'audius', Math.round(auRes.track.duration || 0));
            return;
          }
        }
      }

      // Step 4: Last-resort allowlisted direct HTTPS audio (e.g., direct CDN URL or custom safe host)
      if (/^https:\/\//i.test(passedUrl)) {
        const u = new URL(passedUrl);
        const h = u.hostname.toLowerCase();
        if (
          h.endsWith('.mzstatic.com') ||
          h.endsWith('.scdn.co') ||
          h.endsWith('.sndcdn.com') ||
          h.endsWith('.audius.co')
        ) {
          const upstream = await fetch(passedUrl, { signal: AbortSignal.timeout(15000) });
          if (upstream.ok) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            if (buf.length >= 4096) {
              const ct = upstream.headers.get('content-type') || 'audio/mp4';
              const ext = ct.includes('mpeg') ? 'mp3' : 'm4a';
              sendAudioBuffer(buf, ct, ext, 'direct-fallback');
              return;
            }
          }
        }
      }

      res.status(404).json({ error: 'Audio belum tersedia untuk diunduh offline — coba lagi' });
    } catch {
      res.status(502).json({ error: 'Gagal mengunduh lagu offline, coba lagi.' });
    }
  });

  // Helper to safely extract JSON object even if a model wraps output in markdown fences
  const parseAiJsonObject = (raw: string): Record<string, unknown> | null => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    try {
      const direct = JSON.parse(trimmed);
      return direct && typeof direct === 'object' ? (direct as Record<string, unknown>) : null;
    } catch {
      const stripped = trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const firstBrace = stripped.indexOf('{');
      const lastBrace = stripped.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          const sliced = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
          return sliced && typeof sliced === 'object' ? (sliced as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      }
      return null;
    }
  };

  const VALID_AI_ACTION_TYPES = new Set([
    'enable_bypass',
    'set_quality_balanced',
    'set_style',
    'boost_power',
    'toggle_karaoke',
    'open_song_studio',
    'open_search',
    'open_offline',
    'open_fx',
    'open_listen_room',
    'open_settings',
  ]);
  const VALID_SOUND_STYLE_IDS = new Set([
    'asli',
    'bening_hd',
    'bass_tebal',
    'keliling',
    'konser',
    'pelan_gema',
    'lofi',
    'cepat',
    'melesat',
  ]);
  const VALID_DRUM_STYLES = new Set(['pop', 'lofi', 'phonk', 'acoustic', 'synth']);
  const VALID_LEAD_TIMBRES = new Set(['piano', 'synth', 'guitar', 'bell']);

  // 9. Zynova AI endpoint powered by @google/genai Interactions API (gemini-helium)
  // Helper: tries gemini-helium first (12s deadline), falls back to gemini-3.5-flash-lite so requests never hang or time out
  const runResilientAiText = async (
    ai: GoogleGenAI,
    params: Record<string, unknown>
  ): Promise<{ output_text?: string }> => {
    const attempt = async (model: string, timeoutMs: number) => {
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          ai.interactions.create({ ...params, model } as Parameters<GoogleGenAI['interactions']['create']>[0]) as Promise<{ output_text?: string }>,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${model} timeout`)), timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    try {
      return await attempt('gemini-helium', 12000);
    } catch {
      return await attempt('gemini-3.5-flash-lite', 22000);
    }
  };

  app.post('/api/ai/chat', async (req, res) => {
    const body = (req.body || {}) as {
      message?: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
      appContext?: {
        currentTrack?: string;
        soundStyle?: string;
        volume?: number;
        volumeBoost?: number;
        karaokeMode?: boolean;
        fxBypass?: boolean;
        pbQuality?: string;
        libraryCount?: number;
        offlineCount?: number;
        playlistCount?: number;
      };
    };

    const userMsg = String(body.message || '').trim().slice(0, 1500);
    if (!userMsg) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Zynova AI membutuhkan GEMINI_API_KEY di Secrets/environment server.',
      });
      return;
    }

    const ctxInfo = body.appContext || {};
    const bypassActive = Boolean(ctxInfo.fxBypass);
    const systemInstruction = [
      'Kamu adalah "Zynova AI", asisten teknis & musik resmi di dalam aplikasi pemutar musik Zynova.',
      'ATURAN WAJIB CARA MENJAWAB:',
      '- Jawab dalam Bahasa Indonesia yang jelas, tegas, pasti, dan langsung ke solusi (tanpa kata ragu seperti "mungkin" atau jawaban mengambang).',
      '- Gunakan poin bernomor singkat (1, 2, 3) jika ada beberapa langkah agar mudah dibaca di layar HP.',
      '- Sebutkan nama menu/tombol ASLI yang benar-benar ada di Zynova.',
      '',
      'PANDUAN SOLUSI PASTI ZYNOVA:',
      '1. JIKA SUARA MUSIK PATAH-PATAH / PUTUS-PUTUS / MACET / KRESEK / BERAT:',
      bypassActive
        ? '   - Status saat ini Bypass Efek SUDAH ON. Jelaskan dengan pasti agar: (1) turunkan Kualitas Audio di tab "Efek" ke "160k Normal" atau "96k Low", (2) unduh lagu lewat tombol Download agar diputar dari "Musik Offline" tanpa buffering jaringan, dan (3) tutup aplikasi berat lain di latar belakang. Sertakan aksi "set_quality_balanced" dan "open_offline".'
        : '   - SOLUSI UTAMA: Aktifkan "Bypass Efek"! Jelaskan bahwa efek DSP (EQ, Bass, Reverb, Compressor) dapat memberatkan prosesor audio HP/browser. Cara mengaktifkannya: buka tab "Efek" (atau buka pemutar -> menu "Suara") lalu tekan tombol "Bypass Efek" sampai menjadi "Bypass ON" agar audio lewat jalur murni tanpa beban DSP.',
      '   - Langkah tambahan jika masih tersendat: ubah Kualitas Audio ke "160k Normal" / "96k Low", atau simpan lagu ke "Musik Offline" agar bebas gangguan sinyal. WAJIB sertakan aksi cepat "enable_bypass" jika Bypass belum aktif!',
      '2. SUARA PELAN / INGIN BASS NENDANG / EQUALIZER:',
      '   - Aktifkan Power Amp Booster (hingga 200%), pilih Gaya Suara ("Bening HD", "Bass Tebal", "Keliling 8D", "Konser", "Pelan+Gema", "Lo-Fi", "Cepat", "Melesat"), atau atur Equalizer 5-band & Bass/Treble di tab "Efek". Pastikan "Bypass Efek" OFF jika ingin efek EQ & Gaya Suara terdengar.',
      '3. LAGU TIDAK MEMUTAR / BUFFERING / OFFLINE & IMPOR:',
      '   - Gunakan tombol Download untuk simpan lagu ke "Musik Offline" (tab "Pustaka" -> Offline) agar lancar tanpa internet.',
      '   - Pengguna bisa putar file lokal (MP3/WAV/M4A/FLAC) atau impor playlist Spotify/YouTube Music lewat tab "Pustaka".',
      '4. DENGAR BERSAMA & OBROLAN UMUM:',
      '   - Masuk ke menu "Dengar Bersama": tab "Ruang" untuk gabung Ruang Aktif, buat Ruang Publik/Privat (undangan Link & Kode QR), atau tab "Obrolan Umum" untuk kirim teks, stiker, foto/video dengan keterangan, dan bagikan ruang.',
      '5. FITUR LAIN & UPDATE APK:',
      '   - "Studio Lagu AI" membuat lagu lengkap vokal AI + lirik + file .WAV.',
      '   - Foto profil & PIN 4 digit diatur di tab "Kamu" / "Pengaturan". Dynamic Island aktif lewat Pengaturan.',
      '   - Cek & pasang pembaruan APK terbaru tanpa hapus data di "Pengaturan" -> "Tentang Zynova" -> "Cek Pembaruan".',
      '',
      `KONDISI PENGGUNA SAAT INI: Lagu diputar=${ctxInfo.currentTrack || 'belum ada'}, Bypass Efek=${bypassActive ? 'ON (Jalur Murni)' : 'OFF (DSP Aktif)'}, Kualitas=${ctxInfo.pbQuality || 'Seimbang'}, Gaya suara=${ctxInfo.soundStyle || 'Asli'}, Volume=${ctxInfo.volume ?? 92}%, Power Amp=${ctxInfo.volumeBoost ?? 145}%, Karaoke=${ctxInfo.karaokeMode ? 'Aktif' : 'Mati'}, Total Lagu=${ctxInfo.libraryCount ?? 0}, Offline=${ctxInfo.offlineCount ?? 0}, Playlist=${ctxInfo.playlistCount ?? 0}.`,
      '',
      'Sertakan 1 sampai 3 tombol aksi cepat ("actions") yang paling tepat dari daftar ini:',
      '- "enable_bypass" (WAJIB sertakan saat keluhan suara patah-patah/macet & Bypass masih OFF)',
      '- "set_quality_balanced" (turunkan kualitas audio ke 160k Normal agar ringan)',
      '- "open_fx" (buka tab Efek & Equalizer)',
      '- "open_offline" (buka Musik Offline)',
      '- "set_style" dengan payload: "asli" | "bening_hd" | "bass_tebal" | "keliling" | "konser" | "pelan_gema" | "lofi"',
      '- "boost_power" (naikkan Power Amp & Bass)',
      '- "toggle_karaoke"',
      '- "open_song_studio"',
      '- "open_search" (payload: kata kunci lagu)',
      '- "open_listen_room" (buka Dengar Bersama & Obrolan Umum)',
      '- "open_settings" (buka Pengaturan & Cek Update APK)',
    ].join('\n');

    // Strip duplicate trailing user turn if the client already included the active message in history
    const rawHistory = Array.isArray(body.history)
      ? body.history
          .map((h) => ({
            role: h?.role === 'model' ? ('model' as const) : ('user' as const),
            text: String(h?.text || '').trim().slice(0, 800),
          }))
          .filter((h) => h.text.length > 0)
      : [];

    if (
      rawHistory.length > 0 &&
      rawHistory[rawHistory.length - 1].role === 'user' &&
      rawHistory[rawHistory.length - 1].text === userMsg
    ) {
      rawHistory.pop();
    }

    const priorTurns = rawHistory.slice(-6).map((h) => ({
      type: h.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: h.text }],
    }));

    const inputPayload =
      priorTurns.length > 0
        ? [
            ...priorTurns,
            { type: 'user_input' as const, content: [{ type: 'text' as const, text: userMsg }] },
          ]
        : userMsg;

    try {
      const interaction = await runResilientAiText(ai, {
        system_instruction: systemInstruction,
        input: inputPayload,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description:
                  'Jawaban tegas, jelas, pasti, dan terstruktur langkah demi langkah dalam Bahasa Indonesia.',
              },
              actions: {
                type: 'array',
                description: 'Daftar 0-3 tombol aksi cepat relevan di aplikasi Zynova.',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      enum: [
                        'enable_bypass',
                        'set_quality_balanced',
                        'set_style',
                        'boost_power',
                        'toggle_karaoke',
                        'open_song_studio',
                        'open_search',
                        'open_offline',
                        'open_fx',
                        'open_listen_room',
                        'open_settings',
                      ],
                    },
                    label: {
                      type: 'string',
                      description: 'Teks singkat tombol aksi (maks 4 kata).',
                    },
                    payload: {
                      type: 'string',
                      description: 'Parameter opsional misal style id atau kata kunci pencarian.',
                    },
                  },
                  required: ['type', 'label'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const rawText = (interaction.output_text || '').trim();
      const parsed = parseAiJsonObject(rawText);
      const reply =
        parsed && typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : rawText || 'Siap! Ada lagi yang ingin ditanyakan tentang Zynova?';

      const sanitizedActions =
        parsed && Array.isArray(parsed.actions)
          ? parsed.actions
              .map((a) => {
                if (!a || typeof a !== 'object') return null;
                const rec = a as Record<string, unknown>;
                const type = String(rec.type || '').trim();
                const label = String(rec.label || '').trim().slice(0, 42);
                const payload =
                  typeof rec.payload === 'string' ? rec.payload.trim().slice(0, 80) : undefined;
                if (!VALID_AI_ACTION_TYPES.has(type) || !label) return null;
                if (type === 'set_style' && (!payload || !VALID_SOUND_STYLE_IDS.has(payload))) {
                  return null;
                }
                return payload ? { type, label, payload } : { type, label };
              })
              .filter((x): x is { type: string; label: string; payload?: string } => x !== null)
              .slice(0, 3)
          : [];

      res.json({ reply, actions: sanitizedActions });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi Zynova AI.';
      res.status(502).json({ error: message });
    }
  });

  // 10. AI Song Composer endpoint (generates musical blueprint + timed Indonesian/English lyrics via gemini-helium)
  app.post('/api/ai/compose-song', async (req, res) => {
    const body = (req.body || {}) as {
      prompt?: string;
      genre?: string;
      mood?: string;
      tempoMode?: 'pelan' | 'sedang' | 'cepat';
      durationSec?: number;
      artistName?: string;
    };

    const prompt = String(body.prompt || '').trim().slice(0, 600);
    const genre = String(body.genre || 'Lo-Fi Chill').trim().slice(0, 60);
    const mood = String(body.mood || 'Estetik').trim().slice(0, 60);
    const tempoMode =
      body.tempoMode === 'pelan' || body.tempoMode === 'cepat' ? body.tempoMode : 'sedang';
    const durationSec = Math.min(90, Math.max(30, Math.round(Number(body.durationSec) || 45)));
    const artistName = String(body.artistName || 'Zynova Studio').trim().slice(0, 40);

    if (!prompt) {
      res.status(400).json({ error: 'Deskripsikan ide atau tema lagu yang ingin dibuat.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Pembuat Lagu AI membutuhkan GEMINI_API_KEY pada Secrets/environment server.',
      });
      return;
    }

    const bpmHint =
      tempoMode === 'pelan' ? '74-92 BPM' : tempoMode === 'cepat' ? '124-146 BPM' : '98-118 BPM';

    const systemInstruction = [
      'Kamu adalah komposer musik profesional & penulis lirik untuk studio musik Zynova AI.',
      'Buat rancangan komposisi lagu orisinal yang harmonis, enak didengar, dan lirik puitis yang pas ketukan.',
      `Target durasi lagu adalah ${durationSec} detik. Gunakan ${bpmHint} sesuai genre "${genre}" dan mood "${mood}".`,
      `Nama artis default adalah "${artistName}" kecuali pengguna menyebut nama artis lain.`,
      'Aturan format output:',
      '- rootHz: frekuensi nada dasar antara 130 dan 330 Hz (misal 220, 261.63, 196, 174.61).',
      '- scaleSemis: array 5 sampai 7 angka interval semitone tangga nada (misal [0,3,5,7,10] atau [0,2,4,7,9,12]).',
      '- chordRoots: array 4 angka offset semitone progresi akor (misal [0,-4,-2,-5] atau [0,5,7,3]).',
      '- drumStyle: pilih satu dari "pop" | "lofi" | "phonk" | "acoustic" | "synth".',
      '- leadTimbre: pilih satu dari "piano" | "synth" | "guitar" | "bell".',
      '- c1 & c2: dua kode warna hex #RRGGBB yang serasi untuk sampul album.',
      `- lyrics: 6 sampai 10 baris lirik pendek yang enak dinyanyikan dengan timestamp "t" merata dari 2 hingga ${Math.max(12, durationSec - 5)} detik, sesuai bahasa prompt pengguna.`,
    ].join('\n');

    try {
      const interaction = await runResilientAiText(ai, {
        system_instruction: systemInstruction,
        input: `Ide lagu: "${prompt}". Genre: ${genre}. Mood: ${mood}. Tempo: ${tempoMode}. Durasi: ${durationSec} detik.`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              artist: { type: 'string' },
              mood: { type: 'string' },
              bpm: { type: 'number' },
              rootHz: { type: 'number' },
              scaleSemis: { type: 'array', items: { type: 'number' } },
              chordRoots: { type: 'array', items: { type: 'number' } },
              drumStyle: { type: 'string', enum: ['pop', 'lofi', 'phonk', 'acoustic', 'synth'] },
              leadTimbre: { type: 'string', enum: ['piano', 'synth', 'guitar', 'bell'] },
              c1: { type: 'string' },
              c2: { type: 'string' },
              lyrics: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    t: { type: 'number' },
                    text: { type: 'string' },
                  },
                  required: ['t', 'text'],
                },
              },
            },
            required: [
              'title',
              'artist',
              'mood',
              'bpm',
              'rootHz',
              'scaleSemis',
              'chordRoots',
              'drumStyle',
              'leadTimbre',
              'c1',
              'c2',
              'lyrics',
            ],
          },
        },
      });

      const raw = (interaction.output_text || '').trim();
      const parsed = parseAiJsonObject(raw);
      if (!parsed) {
        res.status(502).json({ error: 'Format komposisi AI tidak valid, silakan coba lagi.' });
        return;
      }

      const hexRe = /^#[0-9a-fA-F]{6}$/;
      const rawScale = Array.isArray(parsed.scaleSemis)
        ? parsed.scaleSemis.map(Number).filter((n) => Number.isFinite(n) && n >= -12 && n <= 24)
        : [];
      const rawChords = Array.isArray(parsed.chordRoots)
        ? parsed.chordRoots.map(Number).filter((n) => Number.isFinite(n) && n >= -12 && n <= 12)
        : [];
      const rawLyrics = Array.isArray(parsed.lyrics)
        ? parsed.lyrics
            .map((item) => {
              const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
              return {
                t: Math.max(0, Math.min(durationSec - 1, Number(rec.t) || 0)),
                text: String(rec.text || '').trim().slice(0, 140),
              };
            })
            .filter((l) => l.text.length > 0)
            .sort((a, b) => a.t - b.t)
        : [];

      const safeSpec = {
        title: String(parsed.title || 'Melodi Zynova').trim().slice(0, 64) || 'Melodi Zynova',
        artist: String(parsed.artist || artistName).trim().slice(0, 40) || artistName,
        mood: String(parsed.mood || mood).trim().slice(0, 40) || mood,
        bpm: Math.max(68, Math.min(165, Math.round(Number(parsed.bpm) || 108))),
        rootHz: Math.max(130, Math.min(330, Number(parsed.rootHz) || 220)),
        scaleSemis: rawScale.length >= 4 ? rawScale.slice(0, 8) : [0, 3, 5, 7, 10],
        chordRoots: rawChords.length >= 4 ? rawChords.slice(0, 4) : [0, -4, -2, -5],
        drumStyle: VALID_DRUM_STYLES.has(String(parsed.drumStyle || ''))
          ? String(parsed.drumStyle)
          : genre.toLowerCase().includes('lo-fi')
          ? 'lofi'
          : genre.toLowerCase().includes('phonk')
          ? 'phonk'
          : 'pop',
        leadTimbre: VALID_LEAD_TIMBRES.has(String(parsed.leadTimbre || ''))
          ? String(parsed.leadTimbre)
          : 'piano',
        c1: hexRe.test(String(parsed.c1 || '')) ? String(parsed.c1) : '#1ed760',
        c2: hexRe.test(String(parsed.c2 || '')) ? String(parsed.c2) : '#161b26',
        lyrics:
          rawLyrics.length >= 2
            ? rawLyrics.slice(0, 12)
            : [
                { t: 2, text: String(parsed.title || 'Melodi Zynova').trim() },
                { t: 8, text: `Karya orisinal bersama ${artistName}` },
              ],
      };

      res.json(safeSpec);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal membuat komposisi lagu AI.';
      res.status(502).json({ error: message });
    }
  });

  // 10b. AI Playlist Generator endpoint (curates playlist title, description, and search queries via Gemini + fallback)
  app.post('/api/ai/generate-playlist', async (req, res) => {
    const body = (req.body || {}) as {
      prompt?: string;
      targetCount?: number;
    };

    const prompt = String(body.prompt || '').trim().slice(0, 400);
    const targetCount = Math.min(24, Math.max(4, Math.round(Number(body.targetCount) || 12)));

    if (!prompt) {
      res.status(400).json({ error: 'Tuliskan suasana, aktivitas, atau genre playlist yang diinginkan.' });
      return;
    }

    const buildFallbackPlan = (rawPrompt: string) => {
      const low = rawPrompt.toLowerCase();
      if (/(ngoding|coding|begadang|belajar|study|fokus|kerja|skripsi)/.test(low)) {
        return {
          title: 'Fokus Malam & Ngoding',
          description: `Kurasi beat lo-fi, instrumental hangat, dan synth tenang untuk menemani "${rawPrompt}".`,
          moodTag: 'Fokus & Santai',
          searchQueries: ['lofi chill beats', 'chillhop instrumental study', 'ambient synth focus', 'piano lofi night'],
        };
      }
      if (/(gym|olahraga|lari|workout|lari|angkat|bakar|cardio|energ|semangat)/.test(low)) {
        return {
          title: 'Pump Energi & Gym',
          description: `Beat cepat dan bass bertenaga pilihan untuk "${rawPrompt}".`,
          moodTag: 'Energi Tinggi',
          searchQueries: ['workout edm hits', 'brazilian phonk gym', 'high energy electro house', 'running workout music'],
        };
      }
      if (/(galau|sedih|hujan|malam|senja|patah|rindu|nangis)/.test(low)) {
        return {
          title: 'Rintik Malam & Senja',
          description: `Lagu akustik dan pop melankolis yang pas untuk "${rawPrompt}".`,
          moodTag: 'Galau & Syahdu',
          searchQueries: ['galau indonesia populer', 'indie akustik indonesia', 'lagu sedih indonesia', 'acoustic ballad night'],
        };
      }
      if (/(game|gaming|mabar|push|phonk|drift|mobil|nyetir)/.test(low)) {
        return {
          title: 'Neon Drive & Phonk',
          description: `Drift phonk dan bass nendang buat menemani "${rawPrompt}".`,
          moodTag: 'Adrenalin',
          searchQueries: ['drift phonk', 'brazilian phonk', 'synthwave night drive', 'gaming bass music'],
        };
      }
      if (/(tidur|sleep|rebahan|santai|kopi|kafe|pagi)/.test(low)) {
        return {
          title: 'Kafe Santai & Adem',
          description: `Pilihan musik ringan dan akustik santai sesuai permintaan "${rawPrompt}".`,
          moodTag: 'Santai',
          searchQueries: ['acoustic chill cafe', 'indie pop chill indonesia', 'jazz bossa nova relax', 'lofi acoustic'],
        };
      }
      const cleanWords = rawPrompt
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, 4)
        .join(' ');
      return {
        title: `Mix: ${cleanWords || 'Pilihan AI'}`,
        description: `Playlist khusus Zynova yang disusun otomatis untuk "${rawPrompt}".`,
        moodTag: 'Kustom AI',
        searchQueries: [
          rawPrompt.slice(0, 70),
          `${cleanWords} musik populer`,
          `${cleanWords} hits`,
        ].filter(Boolean),
      };
    };

    const ai = getGeminiClient();
    if (!ai) {
      res.json({ ...buildFallbackPlan(prompt), targetCount, source: 'fallback' });
      return;
    }

    const systemInstruction = [
      'Kamu adalah kurator musik profesional untuk aplikasi pemutar musik Zynova.',
      'Tugasmu adalah menyusun rencana playlist berdasarkan permintaan pengguna dalam bahasa Indonesia maupun Inggris.',
      'Hasilkan JSON dengan:',
      '- title: judul playlist yang catchy, singkat (2-5 kata), berbahasa Indonesia (atau campuran natural).',
      '- description: deskripsi singkat 1 kalimat (maks 130 karakter) yang menjelaskan vibe playlist.',
      '- moodTag: 1-2 kata label mood (misal "Fokus Santai", "Energi Gym", "Indie Senja").',
      '- searchQueries: array berisi 3 sampai 5 kata kunci pencarian lagu/artis/genre yang sangat efektif untuk mencari lagu nyata di katalog musik (misal "lofi chill beats", "tulus pamit", "workout phonk", "nadhif basalamah").',
    ].join('\n');

    try {
      const interaction = await runResilientAiText(ai, {
        system_instruction: systemInstruction,
        input: `Buatkan playlist untuk permintaan: "${prompt}" (target sekitar ${targetCount} lagu).`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              moodTag: { type: 'string' },
              searchQueries: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['title', 'description', 'moodTag', 'searchQueries'],
          },
        },
      });

      const raw = (interaction.output_text || '').trim();
      const parsed = parseAiJsonObject(raw);
      const fallback = buildFallbackPlan(prompt);
      const queries = Array.isArray(parsed?.searchQueries)
        ? parsed!.searchQueries
            .map((q) => String(q || '').trim().slice(0, 80))
            .filter((q) => q.length >= 2)
            .slice(0, 5)
        : [];

      res.json({
        title: String(parsed?.title || fallback.title).trim().slice(0, 60) || fallback.title,
        description: String(parsed?.description || fallback.description).trim().slice(0, 160) || fallback.description,
        moodTag: String(parsed?.moodTag || fallback.moodTag).trim().slice(0, 32) || fallback.moodTag,
        searchQueries: queries.length > 0 ? queries : fallback.searchQueries,
        targetCount,
        source: parsed ? 'ai' : 'fallback',
      });
    } catch {
      res.json({ ...buildFallbackPlan(prompt), targetCount, source: 'fallback' });
    }
  });

  // 11. AI Singing/Vocal TTS endpoint via dedicated v1beta audioAi client (flash-lite-tts primary, flash-tts fallback)
  app.post('/api/ai/vocal-tts', async (req, res) => {
    const body = (req.body || {}) as {
      lyrics?: Array<{ t?: number; text?: string }>;
      voice?: string;
      genre?: string;
      mood?: string;
      tempoMode?: 'pelan' | 'sedang' | 'cepat';
    };

    const rawLines = Array.isArray(body.lyrics)
      ? body.lyrics
          .map((l, idx) => ({
            idx,
            t: Math.max(0, Number(l?.t) || 0),
            text: String(l?.text || '').trim().slice(0, 180),
          }))
          .filter((l) => l.text.length > 0)
      : [];

    if (rawLines.length === 0) {
      res.status(400).json({ error: 'Lirik lagu kosong untuk direkam vokal.' });
      return;
    }

    const audioAi = getGeminiAudioClient();
    if (!audioAi) {
      res.status(503).json({
        error: 'Vokal AI membutuhkan GEMINI_API_KEY di environment server.',
      });
      return;
    }

    const VALID_VOICES = new Set(['Kore', 'Puck', 'Zephyr', 'Charon', 'Fenrir']);
    const voice = VALID_VOICES.has(String(body.voice || '')) ? String(body.voice) : 'Kore';
    const genre = String(body.genre || 'Pop Indo').trim().slice(0, 60);
    const mood = String(body.mood || 'Hangat').trim().slice(0, 60);
    const tempoMode =
      body.tempoMode === 'pelan' || body.tempoMode === 'cepat' ? body.tempoMode : 'sedang';

    const pacingHint =
      tempoMode === 'pelan'
        ? 'slow, gentle, dreamy rhythm with soft pauses between lines'
        : tempoMode === 'cepat'
        ? 'upbeat, energetic, rhythmic vocal flow with crisp phrasing'
        : 'steady, melodic mid-tempo pop flow with smooth musical phrasing';

    const stylePrompt =
      `Expressive melodic ${genre} singer performing vocals in Indonesian (${mood}). ` +
      `Use a lyrical, musical singing cadence with ${pacingHint}, warm emotion, clear pronunciation, and brief natural pauses between phrases.`;

    // Group lyrics into 2 balanced musical sections (Verse & Chorus) so vocals align across song duration
    const chunks: Array<{ lineIndices: number[]; startT: number; text: string; sectionLabel: string }> = [];
    if (rawLines.length >= 4) {
      const splitAt = Math.ceil(rawLines.length / 2);
      const partA = rawLines.slice(0, splitAt);
      const partB = rawLines.slice(splitAt);
      chunks.push({
        lineIndices: partA.map((l) => l.idx),
        startT: partA[0].t,
        text: partA.map((l) => l.text).join(' ... '),
        sectionLabel: 'verse',
      });
      chunks.push({
        lineIndices: partB.map((l) => l.idx),
        startT: partB[0].t,
        text: partB.map((l) => l.text).join(' ... '),
        sectionLabel: 'chorus',
      });
    } else {
      chunks.push({
        lineIndices: rawLines.map((l) => l.idx),
        startT: rawLines[0].t,
        text: rawLines.map((l) => l.text).join(' ... '),
        sectionLabel: 'main',
      });
    }

    const synthesizeChunk = async (chunk: (typeof chunks)[number]) => {
      const sectionStyle =
        chunk.sectionLabel === 'chorus'
          ? `${stylePrompt} Lift your energy and emotional projection slightly for the chorus.`
          : stylePrompt;

      // Default to gemini-3.8-flash-lite-tts for low-latency single-speaker TTS, fallback to flash-tts
      const models = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
      let lastErr: unknown = null;

      for (const model of models) {
        try {
          const interaction = await audioAi.interactions.create({
            model,
            input: [
              {
                type: 'text',
                text: chunk.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: sectionStyle,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'id-ID',
                  voice,
                },
              ],
            },
            store: false,
          });

          const base64Data = interaction.output_audio?.data;
          if (base64Data) {
            return {
              lineIndices: chunk.lineIndices,
              startT: chunk.startT,
              audioBase64: base64Data,
              mimeType: 'audio/wav',
              model,
            };
          }
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('Model vokal AI tidak mengembalikan audio.');
    };

    try {
      const sections = await Promise.all(chunks.map((c) => synthesizeChunk(c)));
      res.json({
        voice,
        sections,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal merekam vokal AI.';
      res.status(502).json({ error: message });
    }
  });

  // Clean JSON error handler for malformed JSON bodies, payload limits, or unexpected /api errors (no stack traces leaked)
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) return next();
    if (res.headersSent) return next(err);
    const errObj = err as { status?: number; statusCode?: number; type?: string };
    const statusNum = errObj.status || errObj.statusCode;
    const isPayloadTooLarge = statusNum === 413 || errObj.type === 'entity.too.large';
    const isJsonSyntax = err instanceof SyntaxError && statusNum === 400;
    if (isPayloadTooLarge || isJsonSyntax || req.path.startsWith('/api')) {
      const status = isPayloadTooLarge ? 413 : isJsonSyntax ? 400 : 500;
      const message = isPayloadTooLarge
        ? 'Ukuran file terlalu besar. Pilih gambar maksimal 3 MB atau video maksimal 8 MB.'
        : isJsonSyntax
        ? 'Format permintaan JSON tidak valid.'
        : 'Terjadi kesalahan pada server.';
      res.status(status).json({ error: message });
      return;
    }
    return next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    // Serve a clean self-unregistering JS worker in dev so stale SW registrations
    // never receive text/html from Vite SPA fallback or serve stale hashed chunks.
    app.get(['/sw.js', '/workbox-*.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(
        `self.addEventListener('install',function(){self.skipWaiting();});` +
          `self.addEventListener('activate',function(e){e.waitUntil((async function(){` +
          `try{var ks=await caches.keys();await Promise.all(ks.map(function(k){return caches.delete(k);}));}catch(err){}` +
          `try{await self.registration.unregister();}catch(err){}` +
          `})());});`
      );
    });

    // If a stale browser requests old production hashed /assets/*.js or *.css, return 404 instead of HTML.
    app.get('/assets/*', (req, res, next) => {
      const publicCandidate = path.resolve(__dirname, 'public', req.path.replace(/^\/+/, ''));
      if (fs.existsSync(publicCandidate)) return next();
      if (/\.(js|mjs|css|map)$/i.test(req.path)) {
        res.status(404).type('text/plain').send('Asset not found');
        return;
      }
      return next();
    });

    // Serve immutable cover images and public icons with browser caching before Vite
    // so refreshes don't re-request ~4.8MB of static assets through the preview proxy.
    app.use(
      '/src/assets/images',
      express.static(path.resolve(__dirname, 'src/assets/images'), {
        maxAge: '1d',
        immutable: true,
      })
    );
    app.use(
      express.static(path.resolve(__dirname, 'public'), {
        maxAge: '1h',
      })
    );

    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.get('/sw.js', (_req, res, next) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        next();
      });
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (/\.[a-z0-9]{2,6}$/i.test(req.path) || req.path.startsWith('/assets/')) {
          res.status(404).type('text/plain').send('Not found');
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Zynova server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
