import { Playlist, Track } from '../types';

const DB_NAME = 'zynova_library_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const TRACKS_KEY = 'tracks_v1';
const PLAYLISTS_KEY = 'playlists_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLibraryTracksOverflow(tracks: Track[]): Promise<void> {
  // Strip transient blob URLs before saving
  const safeTracks = tracks.map((t) =>
    t.audioUrl && t.audioUrl.startsWith('blob:') ? { ...t, audioUrl: undefined } : t
  );
  await idbSet(TRACKS_KEY, safeTracks);
}

export async function saveLibraryPlaylistsOverflow(playlists: Playlist[]): Promise<void> {
  await idbSet(PLAYLISTS_KEY, playlists);
}

export async function loadLibraryTracksOverflow(): Promise<Track[] | null> {
  return idbGet<Track[]>(TRACKS_KEY);
}

export async function loadLibraryPlaylistsOverflow(): Promise<Playlist[] | null> {
  return idbGet<Playlist[]>(PLAYLISTS_KEY);
}

export async function clearLibraryOverflow(): Promise<void> {
  await Promise.all([idbSet(TRACKS_KEY, []), idbSet(PLAYLISTS_KEY, [])]);
}
