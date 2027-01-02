import { useEffect, useMemo, useRef, useState } from 'react';
import { Playlist, Track } from '../types';
import { apiUrl } from './apiConfig';

const MAX_CACHE_ENTRIES = 80;
const DEFAULT_MAX_SUGGESTIONS = 7;

// Popular Indonesian & global music keywords for instant prefix matching
const POPULAR_KEYWORDS: string[] = [
  'Hindia',
  'Hindia Evaluasi',
  'Hindia Secukupnya',
  'Bernadya',
  'Bernadya Satu Bulan',
  'Bernadya Untungnya Hidup Harus Tetap Berjalan',
  'Tulus',
  'Tulus Hati-Hati di Jalan',
  'Tulus Monokrom',
  'Juicy Luicy',
  'Juicy Luicy Lantas',
  'Mahalini',
  'Mahalini Sial',
  'Mahalini Bohongi Hati',
  'Rizky Febian',
  'Sal Priadi',
  'Nadin Amizah',
  'Sheila On 7',
  'Dewa 19',
  'Noah',
  'Peterpan',
  'Fourtwnty',
  'Lomba Sihir',
  'Kunto Aji',
  'Yura Yunita',
  'Lyodra',
  'Tiara Andini',
  'Raisa',
  'Isyana Sarasvati',
  'Afgan',
  'Glenn Fredly',
  'Maliq & D’Essentials',
  'Pamungkas',
  'Feast',
  'Reality Club',
  'Bruno Mars',
  'Coldplay',
  'Taylor Swift',
  'Billie Eilish',
  'The Weeknd',
  'Ed Sheeran',
  'Arctic Monkeys',
  'Joji',
  'Laufey',
  'SZA',
  'NewJeans',
  'BTS',
  'BLACKPINK',
  'Lofi Chill',
  'Akustik Indonesia',
  'Lagu Galau Terbaru',
  'Pop Indonesia Hits',
  'Slow Rock Malaysia',
  'Dangdut Koplo',
  'DJ Remix Full Bass',
  'Musik Santai Ngoding',
];

const suggestionCache = new Map<string, string[]>();

function cacheSet(key: string, values: string[]): void {
  if (suggestionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = suggestionCache.keys().next().value;
    if (oldest) suggestionCache.delete(oldest);
  }
  suggestionCache.set(key, values);
}

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function scoreMatch(candidate: string, q: string): number {
  const lower = candidate.toLowerCase();
  if (lower === q) return 100;
  if (lower.startsWith(q)) return 80;
  const words = lower.split(/[\s\-–—()[\],.&/]+/);
  if (words.some((w) => w.startsWith(q))) return 60;
  if (lower.includes(q)) return 35;
  return 0;
}

export function buildLocalSuggestions(
  query: string,
  opts: {
    tracks?: Track[];
    playlists?: Playlist[];
    history?: string[];
    extraTracks?: Track[];
    max?: number;
  }
): string[] {
  const q = normalizeText(query).toLowerCase();
  if (!q) return [];
  const max = opts.max ?? DEFAULT_MAX_SUGGESTIONS;

  const scored = new Map<string, { text: string; score: number }>();
  const addCandidate = (raw: string | undefined, bonus = 0) => {
    if (!raw) return;
    const text = normalizeText(raw);
    if (!text || text.length < 2) return;
    const base = scoreMatch(text, q);
    if (base <= 0) return;
    const total = base + bonus;
    const key = text.toLowerCase();
    const prev = scored.get(key);
    if (!prev || total > prev.score) {
      scored.set(key, { text, score: total });
    }
  };

  (opts.history || []).forEach((h) => addCandidate(h, 14));
  (opts.tracks || []).forEach((t) => {
    addCandidate(t.title, 12);
    addCandidate(t.artist, 10);
  });
  (opts.extraTracks || []).forEach((t) => {
    addCandidate(t.title, 8);
    addCandidate(t.artist, 6);
  });
  (opts.playlists || []).forEach((p) => addCandidate(p.name, 5));
  POPULAR_KEYWORDS.forEach((kw) => addCandidate(kw, 2));

  return Array.from(scored.values())
    .sort((a, b) => b.score - a.score || a.text.length - b.text.length)
    .slice(0, max)
    .map((item) => item.text);
}

function mergeSuggestions(local: string[], online: string[], q: string, max: number): string[] {
  const lowerQ = q.toLowerCase();
  const seen = new Set<string>();
  const scored: Array<{ text: string; score: number }> = [];

  const push = (raw: string, sourceBonus: number) => {
    const text = normalizeText(raw);
    if (!text || text.length < 2) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const base = scoreMatch(text, lowerQ);
    scored.push({ text, score: (base || 20) + sourceBonus });
  };

  // Prefer online matches when available while preserving strong local prefix matches
  local.forEach((item) => push(item, 4));
  online.forEach((item) => push(item, 6));

  return scored
    .sort((a, b) => b.score - a.score || a.text.length - b.text.length)
    .slice(0, max)
    .map((x) => x.text);
}

async function fetchOnlineSuggestionTerms(query: string, signal: AbortSignal): Promise<string[]> {
  const q = normalizeText(query);
  if (!q) return [];
  const terms: string[] = [];

  const itunesTask = (async () => {
    try {
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=6&country=ID`,
        { signal }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        results?: Array<{ trackName?: string; artistName?: string }>;
      };
      (data.results || []).forEach((r) => {
        if (r.trackName) terms.push(r.trackName);
        if (r.artistName) terms.push(r.artistName);
      });
    } catch {
      // ignore abort or offline errors
    }
  })();

  const backendTask = (async () => {
    try {
      const url = apiUrl(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=6`);
      const credentials: RequestCredentials =
        /^https?:\/\//i.test(url) &&
        typeof window !== 'undefined' &&
        new URL(url, window.location.href).origin !== window.location.origin
          ? 'omit'
          : 'same-origin';
      const res = await fetch(url, { signal, credentials });
      if (!res.ok) return;
      const data = (await res.json()) as {
        tracks?: Array<{ title?: string; artist?: string }>;
      };
      (data.tracks || []).forEach((r) => {
        if (r.title) terms.push(r.title);
        if (r.artist && !/youtube|official|topic|vevo/i.test(r.artist)) {
          terms.push(r.artist);
        }
      });
    } catch {
      // ignore abort or offline errors
    }
  })();

  await Promise.all([itunesTask, backendTask]);
  return terms;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);
  return online;
}

export function useSearchSuggestions(
  query: string,
  opts: {
    enabled?: boolean;
    tracks?: Track[];
    playlists?: Playlist[];
    history?: string[];
    extraTracks?: Track[];
    max?: number;
    debounceMs?: number;
  }
): { suggestions: string[]; loading: boolean } {
  const enabled = opts.enabled ?? true;
  const max = opts.max ?? DEFAULT_MAX_SUGGESTIONS;
  const debounceMs = opts.debounceMs ?? 250;
  const trimmed = normalizeText(query);
  const cacheKey = `${trimmed.toLowerCase()}::${max}`;

  const localMatches = useMemo(() => {
    if (!enabled || !trimmed) return [];
    return buildLocalSuggestions(trimmed, {
      tracks: opts.tracks,
      playlists: opts.playlists,
      history: opts.history,
      extraTracks: opts.extraTracks,
      max,
    });
  }, [enabled, trimmed, opts.tracks, opts.playlists, opts.history, opts.extraTracks, max]);

  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    if (!enabled || !trimmed) {
      setRemoteSuggestions([]);
      setLoading(false);
      return;
    }

    // Return cached suggestions instantly with zero network spam
    const cached = suggestionCache.get(cacheKey);
    if (cached && cached.length > 0) {
      setRemoteSuggestions(cached);
      setLoading(false);
      return;
    }

    // Skip network request when device has no internet
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setRemoteSuggestions([]);
      setLoading(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      void fetchOnlineSuggestionTerms(trimmed, controller.signal)
        .then((terms) => {
          if (!active || controller.signal.aborted) return;
          if (terms.length > 0) {
            const unique = Array.from(new Set(terms.map(normalizeText).filter(Boolean)));
            cacheSet(cacheKey, unique);
            setRemoteSuggestions(unique);
          } else {
            setRemoteSuggestions([]);
          }
        })
        .finally(() => {
          if (active && !controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, debounceMs);

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [enabled, trimmed, cacheKey, debounceMs]);

  const suggestions = useMemo(() => {
    if (!enabled || !trimmed) return [];
    const cached = suggestionCache.get(cacheKey) || remoteSuggestions;
    return mergeSuggestions(localMatches, cached, trimmed, max);
  }, [enabled, trimmed, cacheKey, localMatches, remoteSuggestions, max]);

  return { suggestions, loading };
}
