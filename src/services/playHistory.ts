import { Track } from '../types';

export interface PlayHistoryEntry {
  entryId: string;
  trackId: string;
  title: string;
  artist: string;
  cover: string;
  duration: number;
  playedAt: number;
  mood?: string;
  audioUrl?: string;
  isYouTubeMusic?: boolean;
}

const STORAGE_KEY = 'zynova_play_history_v1';
const MAX_ENTRIES = 120;

export function loadPlayHistory(): PlayHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PlayHistoryEntry =>
        Boolean(item && typeof item.entryId === 'string' && typeof item.trackId === 'string' && typeof item.title === 'string')
    );
  } catch {
    return [];
  }
}

function savePlayHistory(entries: PlayHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // ignore storage quota errors
  }
}

export function recordPlayHistory(track: Track): PlayHistoryEntry[] {
  const now = Date.now();
  const prev = loadPlayHistory();
  // Avoid spamming identical consecutive entry within 15 seconds
  const head = prev[0];
  if (head && head.trackId === track.id && now - head.playedAt < 15000) {
    return prev;
  }
  const safeAudio =
    track.audioUrl && !track.audioUrl.startsWith('blob:') ? track.audioUrl : undefined;
  const entry: PlayHistoryEntry = {
    entryId: `ph_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    trackId: track.id,
    title: track.title || 'Tanpa Judul',
    artist: track.artist || 'Artis',
    cover: track.cover || '',
    duration: Math.max(15, Math.round(track.duration || 180)),
    playedAt: now,
    mood: track.mood,
    audioUrl: safeAudio,
    isYouTubeMusic: track.isYouTubeMusic,
  };
  const next = [entry, ...prev].slice(0, MAX_ENTRIES);
  savePlayHistory(next);
  return next;
}

export function removePlayHistoryEntries(entryIds: string[]): PlayHistoryEntry[] {
  const idSet = new Set(entryIds);
  const next = loadPlayHistory().filter((e) => !idSet.has(e.entryId));
  savePlayHistory(next);
  return next;
}

export function toDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function formatHistoryDayLabel(ts: number): string {
  const now = new Date();
  const target = new Date(ts);
  const todayKey = toDayKey(now.getTime());
  const targetKey = toDayKey(ts);
  if (targetKey === todayKey) return 'Hari ini';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (targetKey === toDayKey(yesterday.getTime())) return 'Kemarin';

  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${dayNames[target.getDay()]}, ${target.getDate()} ${monthNames[target.getMonth()]} ${target.getFullYear()}`;
}

export function formatTotalDurationId(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const totalMin = Math.max(1, Math.round(safe / 60));
  if (totalMin < 60) return `${totalMin} mnt`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} j ${mins} mnt` : `${hours} j`;
}

export function groupPlayHistoryByDay(entries: PlayHistoryEntry[]): Array<{
  dayKey: string;
  label: string;
  totalSec: number;
  items: PlayHistoryEntry[];
}> {
  const map = new Map<
    string,
    { dayKey: string; label: string; totalSec: number; items: PlayHistoryEntry[] }
  >();
  entries.forEach((entry) => {
    const key = toDayKey(entry.playedAt);
    let group = map.get(key);
    if (!group) {
      group = {
        dayKey: key,
        label: formatHistoryDayLabel(entry.playedAt),
        totalSec: 0,
        items: [],
      };
      map.set(key, group);
    }
    group.items.push(entry);
    group.totalSec += entry.duration || 0;
  });
  return Array.from(map.values()).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
}

export function historyEntryToTrack(entry: PlayHistoryEntry): Track {
  return {
    id: entry.trackId,
    title: entry.title,
    artist: entry.artist,
    mood: entry.mood || 'Riwayat',
    duration: entry.duration || 180,
    c1: '#1ed760',
    c2: '#3b82f6',
    shape: 'wave',
    cover: entry.cover || '',
    tag: 'campur',
    audioUrl: entry.audioUrl,
    isYouTubeMusic: entry.isYouTubeMusic,
    isCustom: true,
    synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
    lyrics: [],
  };
}
