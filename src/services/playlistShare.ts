import { Playlist, Track } from '../types';
import { apiUrl } from './apiConfig';

export interface SharedPlaylistPayload {
  id?: string;
  name: string;
  author?: string;
  subtitle?: string;
  cover?: string;
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    duration?: number;
    cover?: string;
    mood?: string;
    audioUrl?: string;
    previewUrl?: string;
  }>;
}

const ACCENT_PAIRS: [string, string][] = [
  ['#1ed760', '#062614'],
  ['#3b82f6', '#0c1c3d'],
  ['#ff6b35', '#361509'],
  ['#8b5cf6', '#1e113d'],
  ['#ec4899', '#340b24'],
  ['#06b6d4', '#082c36'],
];

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const ZYNOVA_SHARED_APP_ORIGIN =
  'https://ais-pre-i3fk3nhowpftwmyy4sk7y2-409187286390.asia-east1.run.app';

function getAppOrigin(): string {
  if (typeof window === 'undefined') return ZYNOVA_SHARED_APP_ORIGIN;
  const { origin, protocol, hostname, port } = window.location;
  // Inside Capacitor APK (https://localhost or file:/capacitor:/ionic:), always emit the live app URL
  if (protocol !== 'http:' && protocol !== 'https:') {
    return ZYNOVA_SHARED_APP_ORIGIN;
  }
  if (hostname === 'localhost' && (!port || port === '80' || port === '443')) {
    return ZYNOVA_SHARED_APP_ORIGIN;
  }
  return origin;
}

export async function createZynovaShareLink(
  playlist: Playlist,
  allKnownTracks: Track[],
  authorName?: string
): Promise<string> {
  const resolvedTracks = playlist.trackIds
    .map((id) => allKnownTracks.find((t) => t.id === id))
    .filter((t): t is Track => Boolean(t))
    .map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      duration: t.duration || 180,
      cover: t.cover && !t.cover.startsWith('data:') ? t.cover : '',
      mood: t.mood || 'Pop',
      audioUrl:
        t.audioUrl && /^https?:\/\//i.test(t.audioUrl) && !t.audioUrl.includes('blob:')
          ? t.audioUrl
          : undefined,
      previewUrl:
        t.previewUrl && /^https?:\/\//i.test(t.previewUrl) ? t.previewUrl : undefined,
    }));

  const payload: SharedPlaylistPayload = {
    name: playlist.name,
    author: playlist.author || authorName || 'Pengguna Zynova',
    subtitle: playlist.subtitle || `${resolvedTracks.length} lagu · Dibagikan dari Zynova`,
    cover:
      (playlist.cover && !playlist.cover.startsWith('data:') ? playlist.cover : '') ||
      resolvedTracks.find((t) => t.cover)?.cover ||
      '',
    tracks: resolvedTracks,
  };

  const origin = getAppOrigin();

  // 1. Prefer short Zynova server link (?zpl=<id>)
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch(apiUrl('/api/playlists/share'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.ok) {
        const json = (await res.json()) as { shareId?: string };
        if (json.shareId) {
          return `${origin}/?zpl=${encodeURIComponent(json.shareId)}`;
        }
      }
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  } catch {
    // Fall back to self-contained Zynova link below
  }

  // 2. Self-contained Zynova hash link (works even without server storage / across restarts)
  const compact = {
    n: payload.name.slice(0, 80),
    a: (payload.author || '').slice(0, 40),
    c: payload.cover || '',
    t: payload.tracks.slice(0, 45).map((tr) => [
      tr.title.slice(0, 80),
      tr.artist.slice(0, 60),
      Math.round(tr.duration || 180),
      tr.cover || '',
    ]),
  };
  return `${origin}/#zpl=${toBase64Url(JSON.stringify(compact))}`;
}

export function extractZynovaShareRef(input: string): { id?: string; encoded?: string } | null {
  const raw = input.trim();
  if (!raw) return null;
  const queryMatch = raw.match(/[?&]zpl=([a-zA-Z0-9_-]{4,24})(?:&|#|$)/);
  if (queryMatch?.[1]) return { id: queryMatch[1] };
  const hashMatch = raw.match(/#zpl=([a-zA-Z0-9_-]+)/);
  if (hashMatch?.[1]) return { encoded: hashMatch[1] };
  return null;
}

export function mapSharedPayloadToPlaylist(payload: SharedPlaylistPayload): {
  playlist: Playlist;
  tracks: Track[];
} {
  const plId = `pl-zshare-${Date.now()}`;
  const tracks: Track[] = (payload.tracks || []).map((t, idx) => {
    const [c1, c2] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    const dur = Math.max(30, Number(t.duration) || 180);
    return {
      id: t.id || `zpl-tr-${Date.now()}-${idx}`,
      title: t.title,
      artist: t.artist || 'Artis',
      mood: t.mood || 'Playlist Zynova',
      duration: dur,
      c1,
      c2,
      shape: idx % 3 === 0 ? 'wave' : idx % 3 === 1 ? 'circle' : 'rect',
      cover: t.cover || '',
      tag: 'baru',
      audioUrl: t.audioUrl || t.previewUrl || undefined,
      previewUrl: t.previewUrl || t.audioUrl || undefined,
      fullResolved: false,
      isPreviewOnly: true,
      isCustom: true,
      synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
      lyrics: [
        { t: 0, text: `${t.title} — ${t.artist || 'Artis'}` },
        { t: 16, text: 'Playlist dibagikan melalui tautan Zynova' },
      ],
    };
  });

  const playlist: Playlist = {
    id: plId,
    name: payload.name || 'Playlist Zynova',
    author: payload.author || 'Pengguna Zynova',
    subtitle: payload.subtitle || `${tracks.length} lagu · Tautan Zynova`,
    cover: payload.cover || tracks.find((t) => t.cover)?.cover || '',
    countDisplay: tracks.length,
    pinned: false,
    trackIds: tracks.map((t) => t.id),
  };

  return { playlist, tracks };
}

export async function resolveZynovaShareRef(ref: {
  id?: string;
  encoded?: string;
}): Promise<{ playlist: Playlist; tracks: Track[] } | null> {
  if (ref.id) {
    try {
      const res = await fetch(apiUrl(`/api/playlists/share/${encodeURIComponent(ref.id)}`));
      if (res.ok) {
        const json = (await res.json()) as { playlist?: SharedPlaylistPayload };
        if (json.playlist?.name && Array.isArray(json.playlist.tracks)) {
          return mapSharedPayloadToPlaylist(json.playlist);
        }
      }
    } catch {
      // ignore
    }
  }

  if (ref.encoded) {
    try {
      const decoded = JSON.parse(fromBase64Url(ref.encoded)) as {
        n?: string;
        a?: string;
        c?: string;
        t?: Array<[string, string, number?, string?]>;
      };
      if (decoded?.n && Array.isArray(decoded.t)) {
        const payload: SharedPlaylistPayload = {
          name: decoded.n,
          author: decoded.a || 'Pengguna Zynova',
          cover: decoded.c || '',
          tracks: decoded.t.map((row, idx) => ({
            id: `zpl-h-${Date.now()}-${idx}`,
            title: String(row[0] || 'Tanpa Judul'),
            artist: String(row[1] || 'Artis'),
            duration: Number(row[2]) || 180,
            cover: String(row[3] || ''),
          })),
        };
        return mapSharedPayloadToPlaylist(payload);
      }
    } catch {
      // invalid hash payload
    }
  }

  return null;
}
