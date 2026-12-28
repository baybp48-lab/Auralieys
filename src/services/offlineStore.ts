import { Track } from '../types';

const DB_NAME = 'auvalys_offline_audio_v1';
const STORE_NAME = 'tracks';
const DB_VERSION = 1;

export interface OfflineTrackMeta {
  id: string;
  title: string;
  artist: string;
  mood: string;
  duration: number;
  cover: string;
  mimeType: string;
  sizeBytes: number;
  savedAt: number;
}

interface StoredOfflineRecord extends OfflineTrackMeta {
  blob: Blob;
}

const objectUrlCache = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak didukung di browser ini'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan offline'));
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function listOfflineTracks(): Promise<OfflineTrackMeta[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredOfflineRecord[];
        resolve(
          rows
            .map(({ blob: _b, ...meta }) => meta)
            .sort((a, b) => b.savedAt - a.savedAt)
        );
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getOfflineRecord(id: string): Promise<StoredOfflineRecord | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredOfflineRecord) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getOfflineBlobUrl(id: string): Promise<string | null> {
  const cached = objectUrlCache.get(id);
  if (cached) return cached;
  const rec = await getOfflineRecord(id);
  if (!rec || !rec.blob) return null;
  const url = URL.createObjectURL(rec.blob);
  objectUrlCache.set(id, url);
  return url;
}

export async function downloadTrackOffline(
  track: Track
): Promise<{ sizeBytes: number; duration: number; mimeType: string }> {
  const qs = new URLSearchParams({
    title: track.title,
    artist: track.artist,
    duration: String(Math.round(track.duration || 0)),
  });
  if (track.audioUrl && !track.audioUrl.startsWith('blob:')) {
    qs.set('audioUrl', track.audioUrl);
  }

  let blob: Blob;
  let mimeType = 'audio/mp4';

  if (track.audioUrl && track.audioUrl.startsWith('blob:')) {
    const res = await fetch(track.audioUrl);
    if (!res.ok) throw new Error('Gagal membaca file audio lokal');
    blob = await res.blob();
    mimeType = blob.type || 'audio/mpeg';
  } else {
    const res = await fetch(`/api/offline/download?${qs.toString()}`);
    if (!res.ok) {
      let errMsg = 'Gagal mengunduh lagu offline';
      try {
        const j = (await res.json()) as { error?: string };
        if (j.error) errMsg = j.error;
      } catch {
        // ignore
      }
      throw new Error(errMsg);
    }
    blob = await res.blob();
    mimeType = res.headers.get('content-type') || blob.type || 'audio/mp4';
  }

  if (blob.size < 4096) {
    throw new Error('File audio hasil unduhan terlalu kecil / rusak');
  }

  // Probe true duration from decoded Blob
  const blobUrl = URL.createObjectURL(blob);
  objectUrlCache.set(track.id, blobUrl);

  let measuredDur = track.duration || 180;
  try {
    measuredDur = await new Promise<number>((resolve) => {
      const probe = new Audio(blobUrl);
      const timer = window.setTimeout(() => resolve(track.duration || 180), 2500);
      probe.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve(isFinite(probe.duration) && probe.duration > 5 ? Math.round(probe.duration) : measuredDur);
      };
      probe.onerror = () => {
        window.clearTimeout(timer);
        resolve(measuredDur);
      };
    });
  } catch {
    // keep fallback duration
  }

  const record: StoredOfflineRecord = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    mood: track.mood || 'Offline',
    duration: measuredDur,
    cover: track.cover,
    mimeType,
    sizeBytes: blob.size,
    savedAt: Date.now(),
    blob,
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan musik offline'));
  });

  return {
    sizeBytes: blob.size,
    duration: measuredDur,
    mimeType,
  };
}

export async function removeOfflineTrack(id: string): Promise<void> {
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  const db = await openDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function exportOfflineTrackToDevice(trackId: string): Promise<boolean> {
  const rec = await getOfflineRecord(trackId);
  if (!rec || !rec.blob) return false;
  const ext = rec.mimeType.includes('wav')
    ? 'wav'
    : rec.mimeType.includes('mpeg')
    ? 'mp3'
    : 'm4a';
  const safeName = `${rec.title.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'auvalys-track'}.${ext}`;
  const url = URL.createObjectURL(rec.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
