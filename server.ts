import { GoogleGenAI } from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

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
  duration?: number;
  source?: 'soundcloud' | 'audius';
  isHls?: boolean;
  cover?: string;
}

let cachedScClientId = '';
let cachedScClientIdAt = 0;
const SC_CLIENT_TTL_MS = 6 * 60 * 60 * 1000;

const scTrackMetaCache = new Map<string, { transcodingUrl: string; durationSec: number }>();
const resolveCache = new Map<string, { data: ResolvedAudio; at: number }>();
const RESOLVE_TTL_MS = 20 * 60 * 1000;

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

function cleanQueryPart(raw: string): string {
  return raw
    .replace(/\s*\((?:feat\.?|ft\.?|with|prod\.?|remaster(?:ed)?|single|version|ver\.?|explicit)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*-\s*(?:single|remaster(?:ed)?|radio edit).*$/i, '')
    .trim();
}

function normalizeTokens(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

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
    for (const sUrl of scripts.slice(-5).reverse()) {
      const js = await fetch(sUrl, { signal: AbortSignal.timeout(6000) }).then((r) => r.text());
      const m = js.match(/client_id:"([a-zA-Z0-9]{20,40})"/);
      if (m?.[1]) {
        cachedScClientId = m[1];
        cachedScClientIdAt = Date.now();
        return cachedScClientId;
      }
    }
  } catch {
    // ignore
  }
  return cachedScClientId;
}

function pickBestScTranscoding(t: ScTrack): ScTranscoding | null {
  const list = t.media?.transcodings || [];
  const fullOnly = list.filter((tr) => !tr.snipped);
  if (fullOnly.length === 0) return null;
  return (
    fullOnly.find((tr) => tr.preset === 'aac_160k') ||
    fullOnly.find((tr) => tr.format?.protocol === 'hls' && tr.format?.mime_type?.includes('mp4')) ||
    fullOnly.find((tr) => tr.format?.protocol === 'hls') ||
    fullOnly.find((tr) => tr.format?.protocol === 'progressive') ||
    fullOnly[0]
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
): number {
  const combinedCand = `${candTitle} ${candArtist}`.toLowerCase();
  const combinedTarget = `${targetTitle} ${targetArtist}`.toLowerCase();
  const titleTokens = normalizeTokens(targetTitle);
  const artistTokens = normalizeTokens(targetArtist);

  let score = 0;
  let titleHits = 0;
  for (const tok of titleTokens) {
    if (candTitle.toLowerCase().includes(tok)) {
      score += 14;
      titleHits++;
    } else if (combinedCand.includes(tok)) {
      score += 8;
      titleHits++;
    }
  }
  if (titleTokens.length > 0 && titleHits === titleTokens.length) {
    score += 22;
  }

  for (const tok of artistTokens) {
    if (combinedCand.includes(tok)) {
      score += 10;
    }
  }

  // Penalize sped-up / slowed / remix / karaoke unless requested
  for (const nw of NOISE_WORDS) {
    if (combinedCand.includes(nw) && !combinedTarget.includes(nw)) {
      score -= 35;
    }
  }

  // Prefer real full songs (90s to 480s)
  if (candDurationSec >= 90 && candDurationSec <= 480) {
    score += 18;
  } else if (candDurationSec < 55) {
    score -= 80;
  }

  // Match expected duration closely when known (Spotify / iTunes trackTimeMillis)
  if (expectedDurSec > 55) {
    const diff = Math.abs(candDurationSec - expectedDurSec);
    if (diff <= 6) score += 35;
    else if (diff <= 15) score += 22;
    else if (diff <= 30) score += 10;
    else if (diff > 75) score -= 18;
  }

  if (playCount > 50000) score += 6;
  return score;
}

async function resolveFromSoundCloud(
  title: string,
  artist: string,
  expectedDurSec: number
): Promise<{ track: ScTrack; transcoding: ScTranscoding; score: number } | null> {
  const clientId = await getScClientId();
  if (!clientId) return null;

  const queries = [
    artist ? `${title} ${artist}` : title,
    title,
  ];

  for (const q of queries) {
    const url = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&client_id=${clientId}&limit=10`;
    let res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.status === 401 || res.status === 403) {
      const freshId = await getScClientId(true);
      if (!freshId) return null;
      res = await fetch(
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&client_id=${freshId}&limit=10`,
        { signal: AbortSignal.timeout(7000) }
      );
    }
    if (!res.ok) continue;
    const json = (await res.json()) as { collection?: ScTrack[] };
    const candidates = (json.collection || []).filter((t) => {
      const durSec = Math.round((t.duration || 0) / 1000);
      return durSec >= 55 && t.policy === 'ALLOW' && Boolean(pickBestScTranscoding(t));
    });

    let best: { track: ScTrack; transcoding: ScTranscoding; score: number } | null = null;
    for (const tr of candidates) {
      const tc = pickBestScTranscoding(tr);
      if (!tc) continue;
      const durSec = Math.round((tr.duration || 0) / 1000);
      const candArtist = tr.publisher_metadata?.artist || tr.user?.username || '';
      const sc = scoreCandidate(
        tr.title || '',
        candArtist,
        durSec,
        title,
        artist,
        expectedDurSec,
        tr.playback_count || 0
      );
      if (!best || sc > best.score) {
        best = { track: tr, transcoding: tc, score: sc };
      }
    }
    if (best && best.score >= 10) {
      return best;
    }
  }
  return null;
}

async function resolveFromAudius(
  title: string,
  artist: string,
  expectedDurSec: number
): Promise<{ track: AudiusTrack; score: number } | null> {
  try {
    const q = artist ? `${title} ${artist}` : title;
    const res = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Auvalys&limit=8`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: AudiusTrack[] };
    const list = (json.data || []).filter((t) => t.is_streamable && (t.duration || 0) >= 55);
    let best: { track: AudiusTrack; score: number } | null = null;
    for (const tr of list) {
      const durSec = Math.round(tr.duration || 0);
      const sc = scoreCandidate(
        tr.title || '',
        tr.user?.name || '',
        durSec,
        title,
        artist,
        expectedDurSec
      );
      if (!best || sc > best.score) {
        best = { track: tr, score: sc };
      }
    }
    if (best && best.score >= 16) {
      return best;
    }
  } catch {
    // ignore
  }
  return null;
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
      { signal: AbortSignal.timeout(2200) }
    );
    if (!res.ok) return '';
    const json = (await res.json()) as { results?: Array<{ artworkUrl100?: string }> };
    const art = json.results?.[0]?.artworkUrl100;
    return art ? art.replace('100x100bb', '600x600bb') : '';
  } catch {
    return '';
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', true);
  app.use(express.json());

  // 1. Full-song resolver (SoundCloud 160kbps AAC HLS / Audius MP3)
  app.get('/api/full-audio/resolve', async (req, res) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const expectedDurSec = Number(req.query.duration || 0) || 0;

    if (!rawTitle) {
      res.status(400).json({ found: false, error: 'title wajib diisi' });
      return;
    }

    const cleanTitle = cleanQueryPart(rawTitle) || rawTitle;
    const cleanArtist = cleanQueryPart(rawArtist.split(/[,&]| feat\.? | ft\.? /i)[0] || rawArtist);
    const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
    const cached = resolveCache.get(cacheKey);
    if (cached && Date.now() - cached.at < RESOLVE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    try {
      const [scRes, auRes] = await Promise.all([
        resolveFromSoundCloud(cleanTitle, cleanArtist, expectedDurSec),
        resolveFromAudius(cleanTitle, cleanArtist, expectedDurSec),
      ]);

      let payload: ResolvedAudio = { found: false };

      if (scRes && (!auRes || scRes.score >= auRes.score)) {
        const scId = String(scRes.track.id);
        const durSec = Math.round((scRes.track.duration || 0) / 1000);
        scTrackMetaCache.set(scId, {
          transcodingUrl: scRes.transcoding.url,
          durationSec: durSec,
        });
        const isHls = scRes.transcoding.format?.protocol === 'hls';
        payload = {
          found: true,
          streamUrl: isHls
            ? `/api/full-audio/hls/${scId}/playlist.m3u8`
            : `/api/full-audio/prog/${scId}`,
          duration: durSec,
          source: 'soundcloud',
          isHls,
          cover: scRes.track.artwork_url
            ? scRes.track.artwork_url.replace('-large.', '-t500x500.')
            : undefined,
        };
      } else if (auRes) {
        payload = {
          found: true,
          streamUrl: `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`,
          duration: Math.round(auRes.track.duration || 180),
          source: 'audius',
          isHls: false,
          cover: auRes.track.artwork?.['480x480'] || auRes.track.artwork?.['150x150'],
        };
      }

      if (payload.found) {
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

      let transRes = await fetch(`${meta.transcodingUrl}?client_id=${clientId}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (transRes.status === 401 || transRes.status === 403) {
        clientId = await getScClientId(true);
        transRes = await fetch(`${meta.transcodingUrl}?client_id=${clientId}`, {
          signal: AbortSignal.timeout(6000),
        });
      }
      if (!transRes.ok) {
        res.status(502).send('Failed to get transcoding stream');
        return;
      }
      const transJson = (await transRes.json()) as { url?: string };
      if (!transJson.url) {
        res.status(502).send('Missing playlist URL');
        return;
      }

      const m3u8Text = await fetch(transJson.url, { signal: AbortSignal.timeout(6000) }).then((r) =>
        r.text()
      );
      const rewritten = m3u8Text
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('#EXT-X-MAP:')) {
            return trimmed.replace(/URI="([^"]+)"/, (_, uri: string) => {
              return `URI="/api/full-audio/seg?u=${encodeURIComponent(uri)}"`;
            });
          }
          if (trimmed && !trimmed.startsWith('#') && /^https?:\/\//i.test(trimmed)) {
            return `/api/full-audio/seg?u=${encodeURIComponent(trimmed)}`;
          }
          return line;
        })
        .join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-store');
      res.send(rewritten);
    } catch {
      res.status(502).send('Stream proxy error');
    }
  });

  // 3. Same-origin progressive SoundCloud MP3 proxy (if progressive transcoding exists)
  app.get('/api/full-audio/prog/:scId', async (req, res) => {
    const scId = String(req.params.scId || '').replace(/[^0-9]/g, '');
    const meta = scTrackMetaCache.get(scId);
    if (!meta) {
      res.status(404).send('Track unavailable');
      return;
    }
    try {
      const clientId = await getScClientId();
      const transJson = (await fetch(`${meta.transcodingUrl}?client_id=${clientId}`).then((r) =>
        r.json()
      )) as { url?: string };
      if (!transJson.url || !isAllowedMediaHost(transJson.url)) {
        res.status(502).send('Invalid progressive URL');
        return;
      }
      const upstream = await fetch(transJson.url, {
        headers: req.headers.range ? { Range: String(req.headers.range) } : undefined,
      });
      res.status(upstream.status);
      ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      });
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (upstream.body) {
        Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send('Audio proxy error');
    }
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
      res.setHeader('Access-Control-Allow-Origin', '*');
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

  // 5. Same-origin Audius full-track stream proxy
  app.get('/api/full-audio/audius/:id', async (req, res) => {
    const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id) {
      res.status(400).send('Invalid Audius ID');
      return;
    }
    try {
      const upstream = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/${id}/stream?app_name=Auvalys`,
        {
          headers: req.headers.range ? { Range: String(req.headers.range) } : undefined,
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        }
      );
      res.status(upstream.status);
      ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      });
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (upstream.body) {
        Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send('Audius stream error');
    }
  });

  // 6. Spotify Playlist / Album / Track Full Extractor (no iframe lock-in!)
  app.get('/api/spotify/extract', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const parsed = parseSpotifyInput(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'Link Spotify tidak valid' });
      return;
    }

    try {
      const html = await fetch(parsed.embedUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(9000),
      }).then((r) => r.text());

      const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!match?.[1]) {
        res.status(502).json({ error: 'Gagal membaca metadata playlist Spotify' });
        return;
      }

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
      if (!entity) {
        res.status(404).json({ error: 'Playlist atau lagu Spotify tidak ditemukan' });
        return;
      }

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

      // Enrich covers for up to first 14 tracks in parallel with strict 2.2s cap
      const baseTracks = rawItems.slice(0, 50).map((item, idx) => {
        const cleanTitle = (item.title || `Lagu ${idx + 1}`).replace(/\u00a0/g, ' ').trim();
        const cleanArtist = (item.subtitle || 'Artis Spotify').replace(/\u00a0/g, ' ').trim();
        const trackIdPart = (item.uri || '').split(':').pop() || `${parsed.id}-${idx}`;
        return {
          id: `sp-tr-${trackIdPart}`,
          title: cleanTitle,
          artist: cleanArtist,
          duration: Math.max(30, Math.round((item.duration || 180000) / 1000)),
          previewUrl: item.audioPreview?.url || '',
          cover: parsed.type === 'album' || parsed.type === 'track' ? cover : '',
        };
      });

      if (parsed.type === 'playlist' && baseTracks.length > 0) {
        await Promise.race([
          Promise.allSettled(
            baseTracks.slice(0, 14).map(async (tr) => {
              const art = await lookupCoverArt(tr.title, tr.artist);
              if (art) tr.cover = art;
            })
          ),
          new Promise<void>((resolve) => setTimeout(resolve, 2300)),
        ]);
      }

      res.json({
        name: entity.name || `Spotify ${parsed.type}`,
        type: parsed.type,
        url: parsed.url,
        embedUrl: parsed.embedUrl,
        cover,
        tracks: baseTracks.map((tr) => ({
          ...tr,
          cover: tr.cover || cover,
        })),
      });
    } catch {
      res.status(502).json({ error: 'Gagal mengambil data dari Spotify' });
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
        `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Auvalys&limit=${limit}`,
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

  // 8. Offline Music Downloader (concatenates HLS fMP4 segments into single playable audio/mp4 or pipes MP3)
  app.get('/api/offline/download', async (req, res) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const expectedDurSec = Number(req.query.duration || 0) || 0;
    let passedUrl = String(req.query.audioUrl || '').trim();

    if (!rawTitle && !passedUrl) {
      res.status(400).json({ error: 'Judul atau sumber audio wajib diisi' });
      return;
    }

    try {
      let targetUrl = passedUrl;
      const isAlreadyFull =
        targetUrl.startsWith('/api/full-audio/') && !targetUrl.includes('fallback');

      if (!isAlreadyFull && rawTitle) {
        const cleanTitle = cleanQueryPart(rawTitle) || rawTitle;
        const cleanArtist = cleanQueryPart(
          rawArtist.split(/[,&]| feat\.? | ft\.? /i)[0] || rawArtist
        );
        const [scRes, auRes] = await Promise.all([
          resolveFromSoundCloud(cleanTitle, cleanArtist, expectedDurSec),
          resolveFromAudius(cleanTitle, cleanArtist, expectedDurSec),
        ]);
        if (scRes && (!auRes || scRes.score >= auRes.score)) {
          const scId = String(scRes.track.id);
          scTrackMetaCache.set(scId, {
            transcodingUrl: scRes.transcoding.url,
            durationSec: Math.round((scRes.track.duration || 0) / 1000),
          });
          targetUrl =
            scRes.transcoding.format?.protocol === 'hls'
              ? `/api/full-audio/hls/${scId}/playlist.m3u8`
              : `/api/full-audio/prog/${scId}`;
        } else if (auRes) {
          targetUrl = `/api/full-audio/audius/${encodeURIComponent(auRes.track.id)}`;
        }
      }

      const safeFilename = `${(rawTitle || 'auvalys-track').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'auvalys-track'}`;

      // Case A: SoundCloud HLS -> fetch init + segments & stitch into a playable MP4/M4A binary
      const hlsMatch = targetUrl.match(/\/api\/full-audio\/hls\/([0-9]+)\/playlist\.m3u8/);
      if (hlsMatch) {
        const scId = hlsMatch[1];
        let clientId = await getScClientId();
        let meta = scTrackMetaCache.get(scId);
        if (!meta && clientId) {
          const tRes = await fetch(
            `https://api-v2.soundcloud.com/tracks/${scId}?client_id=${clientId}`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (tRes.ok) {
            const t = (await tRes.json()) as ScTrack;
            const tc = pickBestScTranscoding(t);
            if (tc) {
              meta = { transcodingUrl: tc.url, durationSec: Math.round((t.duration || 0) / 1000) };
              scTrackMetaCache.set(scId, meta);
            }
          }
        }
        if (!meta) {
          res.status(404).json({ error: 'Sumber offline tidak ditemukan' });
          return;
        }
        let transRes = await fetch(`${meta.transcodingUrl}?client_id=${clientId}`, {
          signal: AbortSignal.timeout(7000),
        });
        if (transRes.status === 401 || transRes.status === 403) {
          clientId = await getScClientId(true);
          transRes = await fetch(`${meta.transcodingUrl}?client_id=${clientId}`, {
            signal: AbortSignal.timeout(7000),
          });
        }
        const transJson = (await transRes.json()) as { url?: string };
        if (!transJson.url) {
          res.status(502).json({ error: 'Gagal mengambil playlist unduhan' });
          return;
        }
        const m3u8 = await fetch(transJson.url, { signal: AbortSignal.timeout(7000) }).then((r) =>
          r.text()
        );
        const segUrls: string[] = [];
        for (const rawLine of m3u8.split('\n')) {
          const line = rawLine.trim();
          if (line.startsWith('#EXT-X-MAP:')) {
            const m = line.match(/URI="([^"]+)"/);
            if (m?.[1] && isAllowedMediaHost(m[1])) segUrls.push(m[1]);
          } else if (line && !line.startsWith('#') && /^https?:\/\//i.test(line) && isAllowedMediaHost(line)) {
            segUrls.push(line);
          }
        }
        if (segUrls.length === 0) {
          res.status(502).json({ error: 'Segmen audio offline kosong' });
          return;
        }

        // Download up to 90 segments in parallel batches of 6
        const limitedUrls = segUrls.slice(0, 90);
        const chunks: Buffer[] = new Array(limitedUrls.length);
        for (let i = 0; i < limitedUrls.length; i += 6) {
          const batch = limitedUrls.slice(i, i + 6);
          await Promise.all(
            batch.map(async (segUrl, offset) => {
              const r = await fetch(segUrl, { signal: AbortSignal.timeout(12000) });
              if (!r.ok) throw new Error(`Seg ${i + offset} failed`);
              const ab = await r.arrayBuffer();
              chunks[i + offset] = Buffer.from(ab);
            })
          );
        }
        const combined = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'audio/mp4');
        res.setHeader('Content-Length', String(combined.length));
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.m4a"`);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(combined);
        return;
      }

      // Case B: SoundCloud Progressive MP3
      const progMatch = targetUrl.match(/\/api\/full-audio\/prog\/([0-9]+)/);
      if (progMatch) {
        const scId = progMatch[1];
        const meta = scTrackMetaCache.get(scId);
        if (!meta) {
          res.status(404).json({ error: 'Sumber MP3 tidak tersedia' });
          return;
        }
        const clientId = await getScClientId();
        const transJson = (await fetch(`${meta.transcodingUrl}?client_id=${clientId}`).then((r) =>
          r.json()
        )) as { url?: string };
        if (!transJson.url || !isAllowedMediaHost(transJson.url)) {
          res.status(502).json({ error: 'URL progresif tidak valid' });
          return;
        }
        const upstream = await fetch(transJson.url, { signal: AbortSignal.timeout(25000) });
        const ab = await upstream.arrayBuffer();
        const buf = Buffer.from(ab);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.mp3"`);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(buf);
        return;
      }

      // Case C: Audius direct stream MP3
      const audMatch = targetUrl.match(/\/api\/full-audio\/audius\/([a-zA-Z0-9_-]+)/);
      if (audMatch) {
        const audId = audMatch[1];
        const upstream = await fetch(
          `https://discoveryprovider.audius.co/v1/tracks/${audId}/stream?app_name=Auvalys`,
          { redirect: 'follow', signal: AbortSignal.timeout(25000) }
        );
        if (!upstream.ok) {
          res.status(502).json({ error: 'Gagal mengunduh trek Audius' });
          return;
        }
        const ab = await upstream.arrayBuffer();
        const buf = Buffer.from(ab);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.mp3"`);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(buf);
        return;
      }

      // Case D: Direct HTTPS audio fallback (iTunes / Spotify preview / custom safe audio)
      if (/^https:\/\//i.test(targetUrl)) {
        const u = new URL(targetUrl);
        const h = u.hostname.toLowerCase();
        if (
          h.endsWith('.mzstatic.com') ||
          h.endsWith('.scdn.co') ||
          h.endsWith('.sndcdn.com') ||
          h.endsWith('.audius.co')
        ) {
          const upstream = await fetch(targetUrl, { signal: AbortSignal.timeout(15000) });
          const ab = await upstream.arrayBuffer();
          const buf = Buffer.from(ab);
          const ct = upstream.headers.get('content-type') || 'audio/mp4';
          res.setHeader('Content-Type', ct);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.m4a"`);
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.send(buf);
          return;
        }
      }

      res.status(404).json({ error: 'Audio belum tersedia untuk diunduh offline' });
    } catch {
      res.status(502).json({ error: 'Gagal mengunduh lagu offline, coba lagi.' });
    }
  });

  // 9. Auralieys AI endpoint powered by @google/genai Interactions API (gemini-helium)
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
        error: 'Auralieys AI membutuhkan GEMINI_API_KEY di Secrets/environment server.',
      });
      return;
    }

    const ctxInfo = body.appContext || {};
    const systemInstruction = [
      'Kamu adalah "Auralieys AI", asisten pintar resmi di dalam aplikasi pemutar musik Auralieys Studio (Auvalys).',
      'Jawab selalu dalam bahasa Indonesia yang ramah, santai, jelas, dan langsung membantu (maksimal 2-4 kalimat padat atau poin singkat).',
      'Pengetahuan fitur lengkap Auralieys Studio yang wajib kamu kuasai:',
      '1. Pemutaran Full, Crossfade & Gapless: Putar lagu penuh dari Beranda, Pencarian Online, file HP (MP3/WAV/M4A), atau playlist Spotify. Dukung Crossfade halus (0-12 detik) & Gapless Playback tanpa jeda.',
      '2. Suara Besar Power Amp & DSP: Fitur Power Amp Booster (hingga 200%), Gaya Suara (Bening HD, Bass Tebal, Keliling 8D, Konser, Pelan+Gema, Lo-Fi, Cepat, Melesat), Equalizer 5-band, Mode Karaoke, Balance Kiri-Kanan, serta Mixer Suara Alam (Hujan, Vinyl Crackle, Kafe Malam).',
      '3. Studio Lagu AI & Playlist Cerdas: Pengguna bisa bikin lagu orisinal sendiri lengkap dengan lirik & audio .WAV di Studio Lagu AI! Juga ada Playlist Cerdas otomatis (Sering Diputar, Lagu Favoritku, Karya Lagu AI, Baru Diputar) & Download Offline.',
      '4. Tampilan Estetik & Produktivitas: Mode Vinyl Putar, Kaset Retro, Layar Ambien (Jam Standby), Tema Atmosfer Ruang, Lirik otomatis + Buat Kartu Lirik, Kunci Gitar, Loop A-B, Momen Tersimpan, Dynamic Island, dan Kunci PIN 4 digit.',
      `Kondisi aplikasi pengguna saat ini: Lagu diputar=${ctxInfo.currentTrack || 'belum ada'}, Gaya suara=${ctxInfo.soundStyle || 'Asli'}, Volume=${ctxInfo.volume ?? 92}%, Power Amp=${ctxInfo.volumeBoost ?? 145}%, Mode Karaoke=${ctxInfo.karaokeMode ? 'Aktif' : 'Mati'}, Total Lagu=${ctxInfo.libraryCount ?? 0}, Lagu Offline=${ctxInfo.offlineCount ?? 0}, Playlist=${ctxInfo.playlistCount ?? 0}.`,
      'Jika cocok dengan pertanyaan pengguna, berikan 1 sampai 3 tombol aksi cepat ("actions") dengan type valid berikut:',
      '- "set_style" dengan payload salah satu: "asli" | "bening_hd" | "bass_tebal" | "keliling" | "konser" | "pelan_gema" | "lofi"',
      '- "boost_power" (mengaktifkan Power Amp 175% + volume 100% agar suara ekstra besar)',
      '- "toggle_karaoke" (menyalakan Mode Karaoke penghapus vokal)',
      '- "open_song_studio" (membuka Studio Lagu AI untuk bikin lagu sendiri)',
      '- "open_search" dengan payload kata kunci lagu/genre (misal "lagu santai indie" atau "phonk gaming")',
      '- "open_offline" (membuka halaman Musik Offline)',
      '- "open_fx" (membuka tab Audio FX)',
    ].join('\n');

    const priorTurns = Array.isArray(body.history)
      ? body.history.slice(-6).map((h) => ({
          type: h.role === 'user' ? ('user_input' as const) : ('model_output' as const),
          content: [{ type: 'text' as const, text: String(h.text || '').slice(0, 800) }],
        }))
      : [];

    const inputPayload =
      priorTurns.length > 0
        ? [
            ...priorTurns,
            { type: 'user_input' as const, content: [{ type: 'text' as const, text: userMsg }] },
          ]
        : userMsg;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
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
                description: 'Jawaban ramah dan jelas untuk pengguna dalam Bahasa Indonesia.',
              },
              actions: {
                type: 'array',
                description: 'Daftar 0-3 tombol aksi cepat relevan di aplikasi Auralieys.',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      description:
                        'Salah satu: set_style, boost_power, toggle_karaoke, open_song_studio, open_search, open_offline, open_fx',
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
      let parsed: { reply?: string; actions?: Array<{ type: string; label: string; payload?: string }> } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { reply: rawText || 'Maaf, coba tanyakan lagi ya!' };
      }

      res.json({
        reply: parsed.reply || 'Siap! Ada lagi yang ingin ditanyakan tentang Auralieys?',
        actions: Array.isArray(parsed.actions) ? parsed.actions.slice(0, 3) : [],
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi Auralieys AI';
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
    const tempoMode = body.tempoMode || 'sedang';
    const durationSec = Math.min(90, Math.max(30, Number(body.durationSec || 45)));
    const artistName = String(body.artistName || 'Auralieys Studio').trim().slice(0, 40);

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
      'Kamu adalah komposer musik profesional & penulis lirik untuk studio musik Auralieys AI.',
      'Buat rancangan komposisi lagu orisinal yang harmonis, enak didengar, dan lirik puitis yang pas ketukan.',
      `Target durasi lagu adalah ${durationSec} detik. Gunakan ${bpmHint} sesuai genre "${genre}" dan mood "${mood}".`,
      `Nama artis default adalah "${artistName}" kecuali pengguna menyebut nama artis lain.`,
      'Aturan format output:',
      '- rootHz: frekuensi nada dasar antara 130 dan 330 Hz (misal 220, 261.63, 196, 174.61).',
      '- scaleSemis: array 5 sampai 7 angka interval semitone tangga nada (misal minor pentatonik [0,3,5,7,10] atau mayor [0,2,4,7,9,12]).',
      '- chordRoots: array 4 angka offset semitone progresi akor (misal [0,-4,-2,-5] atau [0,5,7,3]).',
      '- drumStyle: pilih satu dari "pop" | "lofi" | "phonk" | "acoustic" | "synth".',
      '- leadTimbre: pilih satu dari "piano" | "synth" | "guitar" | "bell".',
      '- c1 & c2: dua kode warna hex estetik yang serasi untuk sampul album.',
      `- lyrics: 8 sampai 12 baris lirik tersinkron dengan timestamp "t" merata dari 2 hingga ${durationSec - 5} detik, berbahasa sesuai prompt pengguna.`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Ide lagu: "${prompt}". Genre: ${genre}. Mood: ${mood}. Tempo: ${tempoMode}. Durasi: ${durationSec} detik.`,
        store: false,
        generation_config: { thinking_level: 'low' },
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
              drumStyle: { type: 'string' },
              leadTimbre: { type: 'string' },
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
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal membuat komposisi lagu AI';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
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
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Auvalys Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
