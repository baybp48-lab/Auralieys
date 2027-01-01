import { formatTime } from '../data';
import { Playlist, Track } from '../types';

export type DjExportFormat = 'm3u' | 'm3u8' | 'json' | 'csv';

export interface DjExportMetadataRow {
  index: number;
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  durationFormatted: string;
  mood: string;
  bpm: number | null;
  key: string | null;
  sourceUrl: string;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Derive approximate musical key (e.g. "Am", "C", "F#m") from Track synth root Hz & scale intervals.
 * Returns null if track lacks meaningful synth root metadata.
 */
export function deriveTrackMusicalKey(track: Track): string | null {
  const rootHz = track.synth?.root;
  if (!rootHz || !Number.isFinite(rootHz) || rootHz <= 0) return null;
  const midi = Math.round(69 + 12 * Math.log2(rootHz / 440));
  const pitchClass = ((midi % 12) + 12) % 12;
  const note = NOTE_NAMES[pitchClass] || 'C';
  const scale = Array.isArray(track.synth?.scale) ? track.synth.scale : [];
  const isMinor = scale.includes(3) && !scale.includes(4);
  return `${note}${isMinor ? 'm' : ''}`;
}

export function deriveTrackBpm(track: Track): number | null {
  const bpm = track.synth?.bpm;
  if (!bpm || !Number.isFinite(bpm) || bpm < 40 || bpm > 240) return null;
  return Math.round(bpm);
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'zynova-playlist';
}

function csvEscape(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildDjExportPayload(
  playlist: Playlist,
  tracks: Track[],
  format: DjExportFormat
): { filename: string; mimeType: string; content: string; rows: DjExportMetadataRow[] } {
  const rows: DjExportMetadataRow[] = tracks.map((t, i) => ({
    index: i + 1,
    id: t.id,
    title: t.title,
    artist: t.artist,
    durationSec: Math.max(0, Math.round(t.duration || 0)),
    durationFormatted: formatTime(t.duration || 0),
    mood: t.mood || 'Musik',
    bpm: deriveTrackBpm(t),
    key: deriveTrackMusicalKey(t),
    sourceUrl: t.audioUrl || t.previewUrl || `zynova://track/${t.id}`,
  }));

  const baseName = `${sanitizeFilename(playlist.name)}-dj`;

  if (format === 'm3u' || format === 'm3u8') {
    const lines: string[] = [
      '#EXTM3U',
      `#PLAYLIST:${playlist.name}`,
      `#EXTENC:${format === 'm3u8' ? 'UTF-8' : 'ASCII'}`,
      '#ZYNOVA-COMPAT:Rekordbox,Serato,VirtualDJ,Mixxx',
    ];
    for (const row of rows) {
      const metaParts = [
        row.bpm ? `BPM=${row.bpm}` : '',
        row.key ? `KEY=${row.key}` : '',
        row.mood ? `MOOD=${row.mood}` : '',
      ].filter(Boolean);
      if (metaParts.length > 0) {
        lines.push(`#EXTZYNOVA:${metaParts.join(';')}`);
      }
      lines.push(`#EXTINF:${row.durationSec},${row.artist} - ${row.title}`);
      lines.push(row.sourceUrl);
    }
    return {
      filename: `${baseName}.${format}`,
      mimeType: format === 'm3u8' ? 'application/vnd.apple.mpegurl;charset=utf-8' : 'audio/x-mpegurl;charset=utf-8',
      content: `${lines.join('\n')}\n`,
      rows,
    };
  }

  if (format === 'csv') {
    const header = 'No,Title,Artist,DurationSec,Duration,Mood,BPM,Key,SourceUrl';
    const bodyLines = rows.map((r) =>
      [
        r.index,
        csvEscape(r.title),
        csvEscape(r.artist),
        r.durationSec,
        csvEscape(r.durationFormatted),
        csvEscape(r.mood),
        r.bpm ?? '',
        csvEscape(r.key ?? ''),
        csvEscape(r.sourceUrl),
      ].join(',')
    );
    return {
      filename: `${baseName}.csv`,
      mimeType: 'text/csv;charset=utf-8',
      content: `\uFEFF${[header, ...bodyLines].join('\n')}\n`,
      rows,
    };
  }

  const jsonPayload = {
    app: 'Zynova',
    schema: 'zynova-dj-playlist-v1',
    compatibleWith: ['Rekordbox', 'Serato DJ', 'VirtualDJ', 'Mixxx'],
    exportedAt: new Date().toISOString(),
    playlist: {
      id: playlist.id,
      name: playlist.name,
      subtitle: playlist.subtitle || null,
      trackCount: rows.length,
    },
    tracks: rows,
  };

  return {
    filename: `${baseName}.json`,
    mimeType: 'application/json;charset=utf-8',
    content: JSON.stringify(jsonPayload, null, 2),
    rows,
  };
}

export async function exportPlaylistForDj(
  playlist: Playlist,
  tracks: Track[],
  format: DjExportFormat
): Promise<{ method: 'download' | 'share' | 'clipboard'; filename: string }> {
  const { filename, mimeType, content } = buildDjExportPayload(playlist, tracks, format);

  // Primary client-side Blob download (works in browsers and modern Capacitor WebViews)
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
    return { method: 'download', filename };
  } catch {
    // Fallback for restricted Android WebView environments
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${playlist.name} (${format.toUpperCase()})`,
          files: [file],
        });
        return { method: 'share', filename };
      }
      await navigator.share({
        title: `${playlist.name} (${format.toUpperCase()})`,
        text: content,
      });
      return { method: 'share', filename };
    } catch {
      // fall through to clipboard
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(content);
    return { method: 'clipboard', filename };
  }

  throw new Error('Perangkat tidak mengizinkan penyimpanan atau berbagi file.');
}
