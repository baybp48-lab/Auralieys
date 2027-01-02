import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Library,
  SlidersHorizontal,
  User,
  Search,
  Heart,
  Play,
  Pause,
  SkipForward,
  Plus,
  Upload,
  Link2,
  FileText,
  Music2,
  Trash2,
  ShieldCheck,
  Lock,
  UserPen,
  X,
  Download,
  ListEnd,
  Sparkles,
  Camera,
} from 'lucide-react';
import { type User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { audioEngine } from './audioEngine';
import {
  auth,
  fetchStudioPrefsFromCloud,
  signInWithGoogle,
  signOutGoogle,
  syncStudioPrefsToCloud,
  updateUserProfileInCloud,
  upsertGoogleUserDocs,
} from './firebase';
import type { AiAction } from './components/AuralieysAiModal';
import { HomeTab, NEW_YEAR_2027_EXPIRY_MS } from './components/HomeTab';
import { StringLights, WaveformDots } from './components/SharedUI';
import { OfflineIndicator } from './components/PwaInstallKit';
import { ZynovaIntroSplash } from './components/ZynovaIntroSplash';

const AiPlaylistModal = lazy(() =>
  import('./components/AiPlaylistModal').then((m) => ({ default: m.AiPlaylistModal }))
);
const AiSongStudioModal = lazy(() =>
  import('./components/AiSongStudioModal').then((m) => ({ default: m.AiSongStudioModal }))
);
const AudioFxTab = lazy(() =>
  import('./components/AudioFxTab').then((m) => ({ default: m.AudioFxTab }))
);
const AuralieysAiModal = lazy(() =>
  import('./components/AuralieysAiModal').then((m) => ({ default: m.AuralieysAiModal }))
);
const FocusTimerSheet = lazy(() =>
  import('./components/FocusTimerSheet').then((m) => ({ default: m.FocusTimerSheet }))
);
const LibraryTab = lazy(() =>
  import('./components/LibraryTab').then((m) => ({ default: m.LibraryTab }))
);
const LockScreen = lazy(() =>
  import('./components/LockScreen').then((m) => ({ default: m.LockScreen }))
);
const MusicQuizModal = lazy(() =>
  import('./components/MusicQuizModal').then((m) => ({ default: m.MusicQuizModal }))
);
const NowPlaying = lazy(() =>
  import('./components/NowPlaying').then((m) => ({ default: m.NowPlaying }))
);
const SuaraSheet = lazy(() =>
  import('./components/PlayerSheets').then((m) => ({ default: m.SuaraSheet }))
);
const SettingsPages = lazy(() =>
  import('./components/SettingsPages').then((m) => ({ default: m.SettingsPages }))
);
const StandbyOverlay = lazy(() =>
  import('./components/StandbyOverlay').then((m) => ({ default: m.StandbyOverlay }))
);
const YouTab = lazy(() =>
  import('./components/YouTab').then((m) => ({ default: m.YouTab }))
);
import {
  createCoverDataUri,
  DEFAULT_PLAYLISTS,
  DEFAULT_PLAYER_STATE,
  DEFAULT_SETTINGS,
  DEFAULT_TRACKS,
  formatTime,
  hashPin,
  PRESET_COVER_MAP,
  SOUND_STYLES,
  STORAGE_KEYS,
} from './data';
import {
  extractFullAudioSourceId,
  extractSpotifyPlaylist,
  extractUniversalMusicLink,
  fetchFullAudioBlobUrl,
  fetchRealLyrics,
  fetchSpotifyTrackCovers,
  getCachedFullAudioBlobUrl,
  loadCommunityPlaylistTracks,
  parseLrcText,
  resolveFullTrackAudio,
  searchOnlineSongs,
  type SpotifyCoverLookupItem,
} from './services/musicSearch';
import { POPULAR_TRACKS } from './services/popularPlaylists';
import {
  createZynovaShareLink,
  extractZynovaShareRef,
  resolveZynovaShareRef,
} from './services/playlistShare';
import { type DjExportFormat, exportPlaylistForDj } from './services/djExport';
import { recordPlayHistory } from './services/playHistory';
import { isFullAudioUrl, isPreviewAudioUrl, isSameOriginStreamUrl, normalizeFullStreamUrl, resolveStreamUrl } from './services/apiConfig';
import {
  clearLibraryOverflow,
  loadLibraryPlaylistsOverflow,
  loadLibraryTracksOverflow,
  saveLibraryPlaylistsOverflow,
  saveLibraryTracksOverflow,
} from './services/libraryStore';
import {
  checkOverlayPermission,
  isNativeOverlaySupported,
  requestOverlayPermission,
  subscribeNativeDynamicIslandActions,
  subscribeNativeOverlayPermissionChange,
  syncNativeDynamicIsland,
  updateFloatingPipState,
} from './services/dynamicIslandBridge';
import { logAudioDiagnostic } from './services/audioDiagnostics';
import { getApiBaseUrl } from './services/apiConfig';
import {
  APP_VERSION,
  isUpdateAvailable,
  RemoteVersionManifest,
} from './config/appVersion';
import { UpdateModal } from './components/UpdateModal';
import { ListenRoomSheet } from './components/ListenRoomSheet';
import { globalChatClient } from './services/globalChatClient';
import { compressImageFileToDataUrl } from './utils/imageCompress';
import {
  computeLiveRoomPosition,
  listenRoomClient,
  normalizeRoomCode,
  RoomErrorEvent,
  RoomSnapshot,
  RoomTrackSnapshot,
  toRoomTrackSnapshot,
} from './services/listenRoomClient';
import {
  downloadTrackOffline,
  exportOfflineTrackToDevice,
  formatBytes,
  getOfflineBlobUrl,
  listOfflineTracks,
  OfflineTrackMeta,
  removeOfflineTrack,
} from './services/offlineStore';
import {
  CustomAudioPreset,
  LyricLine,
  MainTab,
  PlayerState,
  Playlist,
  SavedMoment,
  SoundStyleId,
  StudioSettings,
  SubPage,
  Track,
} from './types';

type SheetState =
  | null
  | { type: 'trackMenu'; trackId: string }
  | { type: 'addToPlaylist'; trackId: string }
  | { type: 'playlistMenu'; playlistId: string }
  | { type: 'djExport'; playlistId: string }
  | { type: 'renamePlaylist'; playlistId: string }
  | { type: 'editLyrics'; trackId: string }
  | { type: 'libPlus' }
  | { type: 'newPlaylist' }
  | { type: 'importMenu' }
  | { type: 'importLink' }
  | { type: 'confirmClearAll' }
  | { type: 'help' }
  | { type: 'profile' }
  | { type: 'editProfile' }
  | { type: 'pinSetup' }
  | { type: 'titik' }
  | { type: 'room' }
  | { type: 'globalChat' }
  | { type: '2026' }
  | { type: 'history' };

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [tracks, setTracks] = useState<Track[]>(() => {
    const saved = loadJson<Track[] | null>(STORAGE_KEYS.TRACKS, null);
    if (Array.isArray(saved)) {
      return saved
        .filter((t): t is Track => Boolean(t && typeof t === 'object' && typeof t.id === 'string' && typeof t.title === 'string'))
        .map((t) => {
          const cleanAudioUrl =
            t.audioUrl && t.audioUrl.startsWith('blob:') ? undefined : normalizeFullStreamUrl(t.audioUrl);
          const isPrev = isPreviewAudioUrl(cleanAudioUrl);
          return {
            ...t,
            audioUrl: cleanAudioUrl,
            fullResolved: isPrev ? false : Boolean(t.fullResolved || isFullAudioUrl(cleanAudioUrl)),
            isPreviewOnly: isPrev ? true : t.isPreviewOnly,
            cover:
              PRESET_COVER_MAP[t.id] ||
              t.cover ||
              createCoverDataUri(t.title, t.c1 || '#1ed760', t.c2 || '#141416', t.shape || 'wave'),
          };
        });
    }
    return DEFAULT_TRACKS;
  });

  const clearedPlaylistsOnBootRef = useRef(false);
  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const saved = loadJson<Playlist[] | null>(STORAGE_KEYS.PLAYLISTS, null);
    const validSaved = Array.isArray(saved)
      ? saved.filter((p): p is Playlist => Boolean(p && typeof p === 'object' && typeof p.id === 'string' && Array.isArray(p.trackIds)))
      : null;
    try {
      if (!localStorage.getItem('zynova_clear_all_playlists_v1')) {
        localStorage.setItem('zynova_clear_all_playlists_v1', '1');
        // Never wipe playlists that the user already has when updating the app
        if (!validSaved || validSaved.length === 0) {
          localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify([]));
          clearedPlaylistsOnBootRef.current = true;
          return [];
        }
      }
    } catch {
      // ignore storage access issues
    }
    return validSaved ?? DEFAULT_PLAYLISTS;
  });

  const [settings, setSettings] = useState<StudioSettings>(() => {
    const saved = loadJson<Partial<StudioSettings>>(STORAGE_KEYS.SETTINGS, {});
    let migratedLiquidLand = false;
    let migratedCleanAudio = false;
    try {
      migratedLiquidLand = Boolean(localStorage.getItem('zynova_liquid_landscape_v3'));
      if (!migratedLiquidLand) localStorage.setItem('zynova_liquid_landscape_v3', '1');
      migratedCleanAudio = Boolean(localStorage.getItem('zynova_clean_audio_v1'));
      if (!migratedCleanAudio) localStorage.setItem('zynova_clean_audio_v1', '1');
    } catch {
      migratedLiquidLand = true;
      migratedCleanAudio = true;
    }
    const nextLayout = !migratedLiquidLand
      ? 'kaca'
      : (saved.playerLayout || DEFAULT_SETTINGS.playerLayout);
    let rawName = saved.profileName || DEFAULT_SETTINGS.profileName;
    if (/auvalys/i.test(rawName)) rawName = 'Zynova User';
    const nextBoost = !migratedCleanAudio && saved.volumeBoost === 145 ? 100 : (saved.volumeBoost ?? DEFAULT_SETTINGS.volumeBoost);
    const nextSpace = !migratedCleanAudio && saved.pbSpacePct === 18 ? 0 : (saved.pbSpacePct ?? DEFAULT_SETTINGS.pbSpacePct);
    const nextReverb = !migratedCleanAudio && saved.reverb === 18 ? 0 : (saved.reverb ?? DEFAULT_SETTINGS.reverb);
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      profileName: rawName,
      playerLayout: nextLayout,
      orientationMode: !migratedLiquidLand ? 'landscape' : (saved.orientationMode || 'landscape'),
      karaokeMode: false,
      volumeBoost: nextBoost,
      pbSpacePct: nextSpace,
      reverb: nextReverb,
    };
  });

  const [playerState, setPlayerState] = useState<PlayerState>(() => ({
    ...DEFAULT_PLAYER_STATE,
    ...loadJson<Partial<PlayerState>>(STORAGE_KEYS.STATE, {}),
  }));

  const [subPage, setSubPage] = useState<SubPage>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [nowPlayingSource, setNowPlayingSource] = useState('Beranda');
  const [showIntroSplash, setShowIntroSplash] = useState(true);
  const handleDoneIntroSplash = useCallback(() => setShowIntroSplash(false), []);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [newPlName, setNewPlName] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [customPlTitle, setCustomPlTitle] = useState('');
  const [importingSpotify, setImportingSpotify] = useState(false);
  const [searchSeedQuery, setSearchSeedQuery] = useState('');
  const [previewTrack, setPreviewTrack] = useState<Track | null>(null);
  const [activeShelfTracks, setActiveShelfTracks] = useState<Track[]>([]);
  const [activeSpotifyId, setActiveSpotifyId] = useState<string | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [lyricDraft, setLyricDraft] = useState('');
  const [isLocked, setIsLocked] = useState<boolean>(() => Boolean(settings.pinHash));
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [profileHandleDraft, setProfileHandleDraft] = useState('');
  const [profileAvatarDraft, setProfileAvatarDraft] = useState('');
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
  const [upgradingSpotifyId, setUpgradingSpotifyId] = useState<string | null>(null);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [catalogTracks, setCatalogTracks] = useState<Track[]>([]);
  const [previewPlaylist, setPreviewPlaylist] = useState<Playlist | null>(null);
  const [previewPlaylistTracks, setPreviewPlaylistTracks] = useState<Track[]>([]);

  // New features: Saved Moments, A-B Loop, Tebak Lagu Live, Mode Fokus Pomodoro
  const [moments, setMoments] = useState<SavedMoment[]>(() =>
    loadJson<SavedMoment[]>('zynova_studio_moments_v1', [])
  );
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [focusTotalSec, setFocusTotalSec] = useState(25 * 60);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusSessions, setFocusSessions] = useState<number>(() =>
    loadJson<number>('zynova_studio_focus_v1', 0)
  );
  const [offlineList, setOfflineList] = useState<OfflineTrackMeta[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const [customPresets, setCustomPresets] = useState<CustomAudioPreset[]>(() =>
    loadJson<CustomAudioPreset[]>('zynova_custom_presets_v1', [])
  );
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadJson<string[]>('zynova_search_history_v1', [])
  );
  const [aiOpen, setAiOpen] = useState(false);
  const [songStudioOpen, setSongStudioOpen] = useState(false);
  const [aiPlaylistOpen, setAiPlaylistOpen] = useState(false);
  const [standbyOpen, setStandbyOpen] = useState(false);
  const [suaraSheetGlobalOpen, setSuaraSheetGlobalOpen] = useState(false);
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [overlayPermissionMissing, setOverlayPermissionMissing] = useState(false);
  const [overlayPromptDismissed, setOverlayPromptDismissed] = useState(false);

  // In-app Update & Changelog checker state
  const [remoteVersion, setRemoteVersion] = useState<RemoteVersionManifest | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateLastCheckedAt, setUpdateLastCheckedAt] = useState<string | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  // Real-time Dengar Bersama (Listen Together) state
  const [roomCode, setRoomCode] = useState<string>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('room');
      if (p) return normalizeRoomCode(p) || 'ZYNOVA-2027';
    } catch {
      // ignore
    }
    return 'ZYNOVA-2027';
  });
  const [roomInviteKey, setRoomInviteKey] = useState<string>(() => {
    try {
      return (new URLSearchParams(window.location.search).get('key') || '').trim().slice(0, 64);
    } catch {
      return '';
    }
  });
  const [roomError, setRoomError] = useState<RoomErrorEvent | null>(null);
  const [roomSnapshot, setRoomSnapshot] = useState<RoomSnapshot | null>(null);
  const [roomConnStatus, setRoomConnStatus] = useState<'connecting' | 'connected' | 'fallback' | 'disconnected'>('disconnected');
  const [roomAutoSync, setRoomAutoSync] = useState(true);
  const isRemoteRoomSyncRef = useRef(false);
  const lastRoomTrackSyncedIdRef = useRef<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoLyricAttemptedRef = useRef<Set<string>>(new Set());
  const autoUpgradedSpotifyRef = useRef<Set<string>>(new Set());
  const autoCacheAttemptedRef = useRef<Set<string>>(new Set());
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const miniTouchY = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const listenAccumRef = useRef<number>(0);
  const activeTrackIdRef = useRef<string>(playerState.currentTrackId);
  const isPlayingRef = useRef<boolean>(false);
  const playTokenRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const nextTrackRef = useRef<() => void>(() => {});
  const repeatRef = useRef<PlayerState['repeat']>(playerState.repeat);
  const shuffleRef = useRef<boolean>(playerState.shuffle);
  const endQueueRef = useRef<string>(settings.pbEndQueue);
  const queueTracksRef = useRef<Track[]>([]);
  const currentTrackRef = useRef<Track | undefined>(undefined);
  const crossfadedFromIdRef = useRef<string | null>(null);
  const gaplessPreloadedForIdRef = useRef<string | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);
  const preResolvedNextKeyRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  // Persist to localStorage + IndexedDB fallback for unlimited playlists exceeding 5MB quota
  const idbHydratedRef = useRef(false);
  useEffect(() => {
    if (idbHydratedRef.current) return;
    idbHydratedRef.current = true;
    (async () => {
      try {
        const overflowTracks = await loadLibraryTracksOverflow();
        const overflowPls = await loadLibraryPlaylistsOverflow();
        if (Array.isArray(overflowTracks) && overflowTracks.length > tracks.length) {
          setTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const merged = [...prev];
            for (const t of overflowTracks) {
              if (!seen.has(t.id)) {
                seen.add(t.id);
                const cleanAudioUrl =
                  t.audioUrl && t.audioUrl.startsWith('blob:') ? undefined : normalizeFullStreamUrl(t.audioUrl);
                const isPrev = isPreviewAudioUrl(cleanAudioUrl);
                merged.push({
                  ...t,
                  audioUrl: cleanAudioUrl,
                  fullResolved: isPrev ? false : Boolean(t.fullResolved || isFullAudioUrl(cleanAudioUrl)),
                  isPreviewOnly: isPrev ? true : t.isPreviewOnly,
                  cover:
                    PRESET_COVER_MAP[t.id] ||
                    t.cover ||
                    createCoverDataUri(t.title, t.c1 || '#1ed760', t.c2 || '#141416', t.shape || 'wave'),
                });
              }
            }
            return merged;
          });
        }
        if (clearedPlaylistsOnBootRef.current) {
          void saveLibraryPlaylistsOverflow([]);
        } else if (Array.isArray(overflowPls) && overflowPls.length > playlists.length) {
          setPlaylists((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const merged = [...prev];
            for (const p of overflowPls) {
              if (!seen.has(p.id)) merged.push(p);
            }
            return merged;
          });
        }
      } catch {
        // ignore idb read error
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tracksPersistRef = useRef(tracks);
  const playlistsPersistRef = useRef(playlists);
  const playerStatePersistRef = useRef(playerState);
  tracksPersistRef.current = tracks;
  playlistsPersistRef.current = playlists;
  playerStatePersistRef.current = playerState;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.TRACKS, JSON.stringify(tracks));
      } catch {
        void saveLibraryTracksOverflow(tracks);
      }
      if (tracks.length > 250) {
        void saveLibraryTracksOverflow(tracks);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [tracks]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify(playlists));
      } catch {
        void saveLibraryPlaylistsOverflow(playlists);
      }
      if (playlists.some((p) => p.trackIds.length > 100)) {
        void saveLibraryPlaylistsOverflow(playlists);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [playlists]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(playerState)); } catch { /* ignore */ }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [playerState]);

  useEffect(() => {
    const flushState = () => {
      try {
        localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(playerStatePersistRef.current));
      } catch { /* ignore */ }
      try {
        localStorage.setItem(STORAGE_KEYS.TRACKS, JSON.stringify(tracksPersistRef.current));
      } catch {
        void saveLibraryTracksOverflow(tracksPersistRef.current);
      }
      try {
        localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify(playlistsPersistRef.current));
      } catch {
        void saveLibraryPlaylistsOverflow(playlistsPersistRef.current);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushState();
    };
    window.addEventListener('pagehide', flushState);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushState);
      document.removeEventListener('visibilitychange', onVisibility);
      flushState();
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem('zynova_studio_moments_v1', JSON.stringify(moments)); } catch { /* ignore */ }
  }, [moments]);

  useEffect(() => {
    try { localStorage.setItem('zynova_studio_focus_v1', JSON.stringify(focusSessions)); } catch { /* ignore */ }
  }, [focusSessions]);

  useEffect(() => {
    try { localStorage.setItem('zynova_custom_presets_v1', JSON.stringify(customPresets)); } catch { /* ignore */ }
  }, [customPresets]);

  useEffect(() => {
    try { localStorage.setItem('zynova_search_history_v1', JSON.stringify(searchHistory)); } catch { /* ignore */ }
  }, [searchHistory]);

  useEffect(() => {
    listOfflineTracks().then(setOfflineList).catch(() => {});
  }, []);

  // Reset A-B Loop when changing track
  useEffect(() => {
    setLoopA(null);
    setLoopB(null);
  }, [playerState.currentTrackId]);

  // Helper maps for compact Firestore StudioCloudPrefs
  const accentLabelToHex = (label: string): string => {
    if (label === 'Biru Laut') return '#3b82f6';
    if (label === 'Senja') return '#ff6b35';
    if (label === 'Netral') return '#a1a1aa';
    return '#1ed760';
  };
  const hexToAccentLabel = (hex: string): StudioSettings['appAccent'] => {
    const h = hex.toLowerCase();
    if (h === '#3b82f6') return 'Biru Laut';
    if (h === '#ff6b35') return 'Senja';
    if (h === '#a1a1aa') return 'Netral';
    return 'Hijau Neon';
  };

  // Subscribe to Firebase Google Auth state & hydrate profile + cloud prefs
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user || !user.emailVerified) return;
      try {
        const profile = await upsertGoogleUserDocs(user);
        if (profile) {
          setSettings((prev) => ({
            ...prev,
            profileName: profile.displayName || prev.profileName,
            profileHandle: profile.handle || prev.profileHandle,
          }));
        }
        const cloudPrefs = await fetchStudioPrefsFromCloud(user);
        if (cloudPrefs) {
          setSettings((prev) => ({
            ...prev,
            theme: cloudPrefs.themeMode === 'Terang' ? 'light' : 'dark',
            appAccent: hexToAccentLabel(cloudPrefs.accentColor),
            soundStyle: (cloudPrefs.soundStyle as StudioSettings['soundStyle']) || prev.soundStyle,
            volumeBoost: cloudPrefs.volumeBoost || prev.volumeBoost,
            playerLayout:
              cloudPrefs.playerLayout === 'tegak' ||
              cloudPrefs.playerLayout === 'klasik' ||
              cloudPrefs.playerLayout === 'kaca' ||
              cloudPrefs.playerLayout === 'vinyl' ||
              cloudPrefs.playerLayout === 'kaset'
                ? cloudPrefs.playerLayout
                : prev.playerLayout,
          }));
        }
      } catch {
        // Error details are already logged by handleFirestoreError
      }
    });
    return unsub;
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    if (authLoading) return;
    setAuthLoading(true);
    try {
      const user = await signInWithGoogle();
      showToast(`Selamat datang, ${user.displayName || user.email || 'Pengguna Google'}!`);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('Login Google dibatalkan');
      } else if (code === 'auth/popup-blocked') {
        showToast('Popup login diblokir browser. Izinkan popup lalu coba lagi.');
      } else {
        showToast('Gagal masuk dengan Google. Coba lagi.');
      }
    } finally {
      setAuthLoading(false);
    }
  }, [authLoading, showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    if (authLoading) return;
    setAuthLoading(true);
    try {
      await signOutGoogle();
      showToast('Berhasil keluar dari akun Google');
    } catch {
      showToast('Gagal keluar dari akun Google');
    } finally {
      setAuthLoading(false);
    }
  }, [authLoading, showToast]);

  const handleSyncCloudNow = useCallback(async () => {
    if (!authUser || cloudSyncing) return;
    setCloudSyncing(true);
    try {
      await syncStudioPrefsToCloud(authUser, {
        themeMode: settings.theme === 'light' ? 'Terang' : 'Gelap',
        accentColor: accentLabelToHex(settings.appAccent),
        soundStyle: settings.soundStyle || 'asli',
        volumeBoost: settings.volumeBoost || 100,
        playerLayout: settings.playerLayout || 'klasik',
        likedTrackCount: playerState.likes.length,
        playlistCount: playlists.length,
        streakDays: playerState.streakDays || 0,
      });
      const d = new Date();
      const stamp = `${d.getDate()} Des, ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')} (Cloud)`;
      setPlayerState((prev) => ({ ...prev, lastBackup: stamp }));
      showToast('Setelan Zynova tersimpan ke cloud Google!');
    } catch {
      showToast('Gagal menyinkronkan ke cloud. Cek koneksi.');
    } finally {
      setCloudSyncing(false);
    }
  }, [
    authUser,
    cloudSyncing,
    settings.theme,
    settings.appAccent,
    settings.soundStyle,
    settings.volumeBoost,
    settings.playerLayout,
    playerState.likes.length,
    playerState.streakDays,
    playlists.length,
    showToast,
  ]);

  // Focus Pomodoro countdown timer
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setFocusRunning(false);
          setFocusSessions((c) => c + 1);
          setIsPlaying(false);
          audioEngine.stop();
          audioEngine.playTestChime();
          showToast('Sesi fokus selesai! Saatnya istirahat sebentar.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, showToast]);

  // Global one-time gesture unlock for mobile/iframe browsers
  useEffect(() => {
    const unlockOnce = () => {
      audioEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Sync DOM theme / performance / scale / appearance attributes
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.classList.toggle('no-blur', !settings.pBlur);
    root.classList.toggle('no-anim', !settings.pSmoothAnim);
    root.classList.toggle('bold-ui', settings.appBoldText);
    root.style.setProperty('--lyric-size', `${settings.lyrSize}px`);
    const scale =
      settings.appDisplaySize === 'Kecil' ? '0.94' : settings.appDisplaySize === 'Besar' ? '1.06' : '1';
    root.style.setProperty('--ui-scale', scale);

    const accent =
      settings.appAccent === 'Biru Laut'
        ? '#3b82f6'
        : settings.appAccent === 'Senja'
        ? '#ff6b35'
        : '#1ed760';
    root.style.setProperty('--accent-green', accent);

    const font =
      settings.appFont === 'Mono'
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : settings.appFont === 'Sistem'
        ? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
        : '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    root.style.setProperty('--font-studio', font);

    const glassBg =
      settings.theme === 'dark'
        ? settings.appGlass === 'Pekat'
          ? 'rgba(12, 12, 16, 0.74)'
          : settings.appGlass === 'Bening'
          ? 'rgba(18, 18, 26, 0.22)'
          : 'rgba(18, 18, 26, 0.38)'
        : settings.appGlass === 'Pekat'
        ? 'rgba(255, 255, 255, 0.84)'
        : settings.appGlass === 'Bening'
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(255, 255, 255, 0.46)';
    root.style.setProperty('--glass-bg', glassBg);
  }, [
    settings.theme,
    settings.pBlur,
    settings.pSmoothAnim,
    settings.appBoldText,
    settings.lyrSize,
    settings.appDisplaySize,
    settings.appAccent,
    settings.appFont,
    settings.appGlass,
  ]);

  // Sync Web Audio FX nodes
  useEffect(() => {
    audioEngine.applyFx({
      bass: settings.bass,
      treble: settings.treble,
      reverb: settings.reverb,
      volume: settings.volume,
      eqPreset: settings.eqPreset,
      eqBands: settings.eqBands,
      visualizerStyle: settings.visualizerStyle,
    });
  }, [
    settings.bass,
    settings.treble,
    settings.reverb,
    settings.volume,
    settings.eqPreset,
    settings.eqBands,
    settings.visualizerStyle,
  ]);

  useEffect(() => {
    audioEngine.setQuality(settings.pbQuality);
  }, [settings.pbQuality]);

  useEffect(() => {
    audioEngine.setLoudnessMode(settings.pbLoudness);
  }, [settings.pbLoudness]);

  useEffect(() => {
    audioEngine.setCrossfade(settings.pbCrossfade);
  }, [settings.pbCrossfade]);

  useEffect(() => {
    audioEngine.setAutoMixOptions({
      enabled: Boolean(settings.autoMixEnabled),
      crossfadeSec: settings.autoMixCrossfadeSec ?? 4,
      bassDip: settings.autoMixBassDip ?? true,
    });
  }, [settings.autoMixEnabled, settings.autoMixCrossfadeSec, settings.autoMixBassDip]);

  useEffect(() => {
    audioEngine.setGapless(settings.pbGapless ?? true);
  }, [settings.pbGapless]);

  useEffect(() => {
    audioEngine.setAmbientMix({
      rain: settings.ambientRain ?? 0,
      vinyl: settings.ambientVinyl ?? 0,
      cafe: settings.ambientCafe ?? 0,
    });
  }, [settings.ambientRain, settings.ambientVinyl, settings.ambientCafe]);

  useEffect(() => {
    audioEngine.setPlaybackRate(settings.pbSpeed || 1);
  }, [settings.pbSpeed]);

  useEffect(() => {
    const style = SOUND_STYLES.find((s) => s.id === settings.soundStyle);
    audioEngine.setSoundDsp({
      pitchSemi: settings.pbPitch ?? 0,
      octaveShift: settings.pbOctave ?? 0,
      spacePct: settings.pbSpacePct ?? settings.reverb ?? 0,
      spatial: style?.spatial,
      lowpassHz: style?.lowpassHz,
    });
  }, [settings.soundStyle, settings.pbPitch, settings.pbOctave, settings.pbSpacePct, settings.reverb]);

  useEffect(() => {
    audioEngine.setPowerOptions({
      volumeBoost: settings.volumeBoost ?? 100,
      karaokeMode: Boolean(settings.karaokeMode),
      panBalance: settings.panBalance ?? 0,
      smoothPauseFade: settings.smoothPauseFade ?? true,
      fxBypass: Boolean(settings.fxBypass),
    });
  }, [
    settings.volumeBoost,
    settings.karaokeMode,
    settings.panBalance,
    settings.smoothPauseFade,
    settings.fxBypass,
  ]);

  // Real Sleep Timer with live countdown
  useEffect(() => {
    if (!isPlaying || settings.pbSleepTimer === 'Mati') {
      setSleepRemainingSec(null);
      return;
    }
    const mins = parseInt(settings.pbSleepTimer, 10);
    if (!mins || isNaN(mins)) {
      setSleepRemainingSec(null);
      return;
    }
    const targetEnd = Date.now() + mins * 60 * 1000;
    setSleepRemainingSec(mins * 60);
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.round((targetEnd - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        window.clearInterval(id);
        setIsPlaying(false);
        audioEngine.stop();
        setSleepRemainingSec(null);
        setSettings((prev) => ({ ...prev, pbSleepTimer: 'Mati' }));
        showToast('Jam tidur selesai — musik dijeda');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, settings.pbSleepTimer, showToast]);

  // Smart Auto-Cache Offline: automatically cache frequently played tracks (>= 2 plays) to IndexedDB
  useEffect(() => {
    if (settings.autoCacheOffline === false) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (offlineList.length >= 12) return;
    const counts = playerState.playCounts || {};
    const offlineSet = new Set(offlineList.map((o) => o.id));
    const candidate = tracks.find(
      (t) =>
        (counts[t.id] || 0) >= 2 &&
        !offlineSet.has(t.id) &&
        !downloadingIds.includes(t.id) &&
        !autoCacheAttemptedRef.current.has(t.id) &&
        (t.fullResolved || Boolean(t.audioUrl))
    );
    if (!candidate) return;
    autoCacheAttemptedRef.current.add(candidate.id);
    const timer = window.setTimeout(() => {
      downloadTrackOffline(candidate)
        .then(async () => {
          const updated = await listOfflineTracks();
          setOfflineList(updated);
        })
        .catch(() => {
          // silent background cache failure
        });
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [settings.autoCacheOffline, playerState.playCounts, tracks, offlineList, downloadingIds]);

  // Default/community playlists are intentionally NOT auto-hydrated so users choose or import their own playlists.

  const allKnownTracks = useMemo(() => {
    const map = new Map<string, Track>();
    tracks.forEach((t) => map.set(t.id, t));
    POPULAR_TRACKS.forEach((t) => {
      if (!map.has(t.id)) map.set(t.id, t);
    });
    catalogTracks.forEach((t) => {
      if (!map.has(t.id)) map.set(t.id, t);
    });
    recentTracks.forEach((t) => {
      if (!map.has(t.id)) map.set(t.id, t);
    });
    previewPlaylistTracks.forEach((t) => {
      if (!map.has(t.id)) map.set(t.id, t);
    });
    return Array.from(map.values());
  }, [tracks, catalogTracks, recentTracks, previewPlaylistTracks]);

  const currentTrack: Track | undefined = useMemo(() => {
    const found = tracks.find((t) => t.id === playerState.currentTrackId);
    if (found) return found;
    const fromShelf = activeShelfTracks.find((t) => t.id === playerState.currentTrackId);
    if (fromShelf) return fromShelf;
    const fromRecent = recentTracks.find((t) => t.id === playerState.currentTrackId);
    if (fromRecent) return fromRecent;
    const fromAll = allKnownTracks.find((t) => t.id === playerState.currentTrackId);
    if (fromAll) return fromAll;
    if (previewTrack && previewTrack.id === playerState.currentTrackId) return previewTrack;
    return tracks[0] || POPULAR_TRACKS[0] || previewTrack || activeShelfTracks[0] || undefined;
  }, [tracks, activeShelfTracks, recentTracks, allKnownTracks, playerState.currentTrackId, previewTrack]);

  const queueTracks = useMemo(() => {
    if (
      activeShelfTracks.length > 0 &&
      activeShelfTracks.some((t) => t.id === playerState.currentTrackId)
    ) {
      return activeShelfTracks;
    }
    const list = playerState.queue
      .map((id) => allKnownTracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    return list.length ? list : (tracks.length ? tracks : POPULAR_TRACKS);
  }, [activeShelfTracks, playerState.currentTrackId, playerState.queue, allKnownTracks, tracks]);

  // Keep refs synced for async callbacks & <audio> events
  useEffect(() => {
    activeTrackIdRef.current = playerState.currentTrackId;
  }, [playerState.currentTrackId]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    repeatRef.current = playerState.repeat;
    shuffleRef.current = playerState.shuffle;
  }, [playerState.repeat, playerState.shuffle]);

  useEffect(() => {
    endQueueRef.current = settings.pbEndQueue;
  }, [settings.pbEndQueue]);

  useEffect(() => {
    queueTracksRef.current = queueTracks;
  }, [queueTracks]);

  const resolvingTrackIdRef = useRef<string | null>(null);
  const failedAudioUrlsRef = useRef<Map<string, Set<string>>>(new Map());
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);
  useEffect(() => {
    resolvingTrackIdRef.current = resolvingTrackId;
  }, [resolvingTrackId]);

  const isLiked = currentTrack ? playerState.likes.includes(currentTrack.id) : false;

  const updateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const recordRecentTrack = useCallback((tr: Track) => {
    setRecentTracks((prev) => [tr, ...prev.filter((x) => x.id !== tr.id)].slice(0, 24));
    recordPlayHistory(tr);
  }, []);

  const applyFullAudioToTrack = useCallback(
    (trackId: string, resolved: { streamUrl: string; duration: number }) => {
      const patch = (tr: Track): Track =>
        tr.id === trackId
          ? {
              ...tr,
              audioUrl: resolved.streamUrl,
              duration: resolved.duration > 10 ? resolved.duration : tr.duration,
              fullResolved: true,
              isPreviewOnly: false,
            }
          : tr;
      setTracks((prev) => prev.map(patch));
      setActiveShelfTracks((prev) => prev.map(patch));
      setRecentTracks((prev) => prev.map(patch));
      setPreviewTrack((prev) => (prev && prev.id === trackId ? patch(prev) : prev));
    },
    []
  );

  const hydrateSpotifyCovers = useCallback((items: SpotifyCoverLookupItem[]) => {
    if (!items.length) return;
    void fetchSpotifyTrackCovers(items, (coversMap) => {
      const applyCovers = (tr: Track): Track => {
        const nextCover = coversMap[tr.id];
        return nextCover && nextCover !== tr.cover ? { ...tr, cover: nextCover } : tr;
      };
      setTracks((prev) => prev.map(applyCovers));
      setActiveShelfTracks((prev) => prev.map(applyCovers));
      setRecentTracks((prev) => prev.map(applyCovers));
      setPreviewTrack((prev) => (prev ? applyCovers(prev) : prev));
    });
  }, []);

  const pauseTrack = useCallback(() => {
    playTokenRef.current += 1;
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
    isPlayingRef.current = false;
    setResolvingTrackId(null);
    setIsPlaying(false);
    audioEngine.stop();
  }, []);

  const activateSpotify = useCallback(
    (playlistId: string) => {
      pauseTrack();
      setActiveSpotifyId(playlistId);
      showToast('Spotify aktif — lagu Zynova otomatis dijeda');
    },
    [pauseTrack, showToast]
  );

  const stopSpotify = useCallback(() => {
    setActiveSpotifyId(null);
    showToast('Pemutar Spotify ditutup');
  }, [showToast]);

  const offlineIds = useMemo(() => offlineList.map((o) => o.id), [offlineList]);

  const startTrackAndResolveFull = useCallback(
    (target: Track, resetPosition: boolean, seekSec: number) => {
      crossfadedFromIdRef.current = null;
      gaplessPreloadedForIdRef.current = null;
      preResolvedNextKeyRef.current = null;
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
      }
      recordRecentTrack(target);
      playTokenRef.current += 1;
      const myToken = playTokenRef.current;
      activeTrackIdRef.current = target.id;
      isPlayingRef.current = true;

      // Unlock AudioContext & media elements synchronously inside the user click gesture
      audioEngine.unlockAudio();

      // Auto-upgrade legacy /prog/:id or /hls/:id URLs to direct full /stream/:id & prevent preview URLs being marked fullResolved
      const normalizedUrl = normalizeFullStreamUrl(target.audioUrl);
      const isTargetPreview = isPreviewAudioUrl(normalizedUrl);
      const normalizedTarget: Track = {
        ...target,
        audioUrl: normalizedUrl,
        fullResolved: isTargetPreview ? false : Boolean(target.fullResolved || isFullAudioUrl(normalizedUrl)),
        isPreviewOnly: isTargetPreview ? true : target.isPreviewOnly,
      };

      const stillActive = () =>
        playTokenRef.current === myToken &&
        activeTrackIdRef.current === normalizedTarget.id &&
        isPlayingRef.current;

      const prefetchNext = (curId: string) => {
        if (prefetchTimerRef.current !== null) {
          window.clearTimeout(prefetchTimerRef.current);
          prefetchTimerRef.current = null;
        }
        prefetchTimerRef.current = window.setTimeout(() => {
          prefetchTimerRef.current = null;
          if (!stillActive()) return;
          const list = queueTracksRef.current;
          const idx = list.findIndex((t) => t.id === curId);
          if (idx < 0 || list.length < 2) return;
          const nextCandidate = list[(idx + 1) % list.length];
          if (!nextCandidate || nextCandidate.audioUrl?.startsWith('blob:')) return;
          if (
            (!nextCandidate.fullResolved || isPreviewAudioUrl(nextCandidate.audioUrl)) &&
            !isFullAudioUrl(nextCandidate.audioUrl)
          ) {
            void resolveFullTrackAudio(nextCandidate).then((nextRes) => {
              if (nextRes?.streamUrl && !isPreviewAudioUrl(nextRes.streamUrl)) {
                applyFullAudioToTrack(nextCandidate.id, nextRes);
              }
            });
          }
        }, 3200);
      };

      const resolvePlaybackUrl = (streamUrl: string): string => {
        if (streamUrl.startsWith('blob:')) return streamUrl;
        const cachedBlob = getCachedFullAudioBlobUrl(streamUrl);
        if (cachedBlob) return cachedBlob;
        return normalizeFullStreamUrl(streamUrl) || streamUrl;
      };

      const startVerifiedFull = async (streamUrl: string, targetDur: number): Promise<boolean> => {
        const playUrl = resolvePlaybackUrl(streamUrl);
        if (!stillActive()) return true;
        audioEngine.start(
          {
            ...normalizedTarget,
            audioUrl: playUrl,
            duration: targetDur,
            fullResolved: true,
            isPreviewOnly: false,
          },
          resetPosition,
          seekSec
        );
        return true;
      };

      const isAlreadyBlob = Boolean(normalizedTarget.audioUrl?.startsWith('blob:'));
      const isAlreadyFull = Boolean(
        !isPreviewAudioUrl(normalizedTarget.audioUrl) &&
          (normalizedTarget.fullResolved || isFullAudioUrl(normalizedTarget.audioUrl))
      );

      // Instant path: local blob or full stream -> play immediately in 0ms with zero delay!
      if (isAlreadyBlob) {
        setResolvingTrackId(null);
        audioEngine.start(normalizedTarget, resetPosition, seekSec);
        prefetchNext(normalizedTarget.id);
        return;
      }

      if (isAlreadyFull && normalizedTarget.audioUrl) {
        setResolvingTrackId(null);
        const playUrl = resolvePlaybackUrl(normalizedTarget.audioUrl);
        audioEngine.start(
          {
            ...normalizedTarget,
            audioUrl: playUrl,
            fullResolved: true,
            isPreviewOnly: false,
          },
          resetPosition,
          seekSec
        );
        prefetchNext(normalizedTarget.id);
        return;
      }

      // Wait briefly for offline blob or full-audio resolution BEFORE falling back to preview
      // so tracks start cleanly ONCE instead of starting preview -> stuttering -> swapping mid-song.
      let previewStarted = false;
      let previewTimer: number | null = null;
      const startPreviewFallbackIfSlow = () => {
        if (previewStarted || !stillActive() || !normalizedTarget.audioUrl) return;
        previewStarted = true;
        audioEngine.start(normalizedTarget, resetPosition, seekSec);
      };

      if (normalizedTarget.audioUrl && !isPreviewAudioUrl(normalizedTarget.audioUrl)) {
        // Non-preview URL can start immediately
        previewStarted = true;
        audioEngine.start(normalizedTarget, resetPosition, seekSec);
      } else if (normalizedTarget.audioUrl) {
        // Give full-audio resolution a fast head start (1.3s) to avoid preview->full swap stutter
        previewTimer = window.setTimeout(startPreviewFallbackIfSlow, 1300);
      }

      // Concurrently resolve offline blob or full-length audio stream
      setResolvingTrackId(normalizedTarget.id);
      void getOfflineBlobUrl(normalizedTarget.id)
        .then(async (offlineBlobUrl) => {
          if (!stillActive()) {
            if (previewTimer !== null) window.clearTimeout(previewTimer);
            return;
          }
          if (offlineBlobUrl) {
            if (previewTimer !== null) window.clearTimeout(previewTimer);
            setResolvingTrackId(null);
            const curSec = previewStarted ? (audioEngine.getHtmlAudioTime() ?? seekSec) : seekSec;
            audioEngine.start(
              {
                ...normalizedTarget,
                audioUrl: offlineBlobUrl,
                fullResolved: true,
                isPreviewOnly: false,
              },
              !previewStarted && resetPosition,
              curSec
            );
            prefetchNext(normalizedTarget.id);
            return;
          }

          let res = await resolveFullTrackAudio(normalizedTarget);
          if (!stillActive()) {
            if (previewTimer !== null) window.clearTimeout(previewTimer);
            setResolvingTrackId((prev) => (prev === normalizedTarget.id ? null : prev));
            return;
          }
          if (!res?.streamUrl) {
            const simplifiedTitle = normalizedTarget.title
              .replace(/\s*\([^)]*\)/g, '')
              .replace(/\s*\[[^\]]*\]/g, '')
              .replace(/\s*[-–|].*$/, '')
              .trim();
            if (simplifiedTitle && simplifiedTitle !== normalizedTarget.title) {
              res = await resolveFullTrackAudio(
                { ...normalizedTarget, title: simplifiedTitle, fullResolved: false },
                { skipCache: true }
              );
            }
          }
          if (!stillActive()) {
            if (previewTimer !== null) window.clearTimeout(previewTimer);
            setResolvingTrackId((prev) => (prev === normalizedTarget.id ? null : prev));
            return;
          }
          if (previewTimer !== null) window.clearTimeout(previewTimer);
          if (res?.streamUrl && !isPreviewAudioUrl(res.streamUrl)) {
            applyFullAudioToTrack(normalizedTarget.id, res);
            const targetDur = res.duration || normalizedTarget.duration;
            const currentSec = previewStarted ? (audioEngine.getHtmlAudioTime() ?? seekSec) : seekSec;
            await startVerifiedFull(res.streamUrl, targetDur);
            if (previewStarted && currentSec && currentSec > 2.2) {
              audioEngine.seekHtmlAudio(currentSec);
            }
            setResolvingTrackId((prev) => (prev === normalizedTarget.id ? null : prev));
          } else {
            setResolvingTrackId((prev) => (prev === normalizedTarget.id ? null : prev));
            if (isPreviewAudioUrl(normalizedTarget.audioUrl)) {
              logAudioDiagnostic({
                trackTitle: normalizedTarget.title,
                stage: 'fallback-preview',
                url: normalizedTarget.audioUrl,
                detail: 'Stream penuh belum tersedia — tetap memutar preview 30 detik',
              });
            }
            if (!previewStarted && normalizedTarget.audioUrl) {
              previewStarted = true;
              audioEngine.start(normalizedTarget, resetPosition, seekSec);
            } else if (!normalizedTarget.audioUrl) {
              audioEngine.start(normalizedTarget, resetPosition, seekSec);
            }
          }
          prefetchNext(normalizedTarget.id);
        })
        .catch(() => {
          if (previewTimer !== null) window.clearTimeout(previewTimer);
          setResolvingTrackId((prev) => (prev === normalizedTarget.id ? null : prev));
          if (stillActive() && !previewStarted) {
            audioEngine.start(normalizedTarget, resetPosition, seekSec);
          }
        });
    },
    [applyFullAudioToTrack, recordRecentTrack, showToast]
  );

  const playTrack = useCallback(
    (trackId?: string, sourceLabel?: string) => {
      const target =
        (trackId &&
          (tracks.find((t) => t.id === trackId) ||
            allKnownTracks.find((t) => t.id === trackId) ||
            activeShelfTracks.find((t) => t.id === trackId) ||
            recentTracks.find((t) => t.id === trackId) ||
            (previewTrack && previewTrack.id === trackId ? previewTrack : undefined))) ||
        currentTrack;
      if (!target) {
        showToast('Belum ada lagu — pilih lagu populer atau impor dulu');
        return;
      }
      if (trackId) {
        failedAudioUrlsRef.current.delete(trackId);
      }
      setActiveSpotifyId(null);
      const inLibrary = tracks.some((t) => t.id === target.id);
      if (inLibrary && activeShelfTracks.length > 0 && !activeShelfTracks.some((t) => t.id === target.id)) {
        setActiveShelfTracks([]);
      }
      if (trackId && trackId !== playerState.currentTrackId) {
        setCurrentTime(0);
        setPlayerState((prev) => ({
          ...prev,
          currentTrackId: target.id,
          queue: inLibrary
            ? prev.queue.includes(target.id)
              ? prev.queue
              : [...prev.queue, target.id]
            : prev.queue,
          history: [target.id, ...prev.history.filter((id) => id !== target.id)].slice(0, 12),
          playCounts: {
            ...(prev.playCounts || {}),
            [target.id]: ((prev.playCounts || {})[target.id] || 0) + 1,
          },
        }));
      } else if (trackId) {
        setCurrentTime(0);
        setPlayerState((prev) => ({
          ...prev,
          history: [target.id, ...prev.history.filter((id) => id !== target.id)].slice(0, 12),
          playCounts: {
            ...(prev.playCounts || {}),
            [target.id]: ((prev.playCounts || {})[target.id] || 0) + 1,
          },
        }));
      }
      if (sourceLabel) setNowPlayingSource(sourceLabel);
      setIsPlaying(true);
      startTrackAndResolveFull(target, Boolean(trackId), trackId ? 0 : currentTime);
    },
    [
      tracks,
      allKnownTracks,
      activeShelfTracks,
      recentTracks,
      previewTrack,
      currentTrack,
      playerState.currentTrackId,
      currentTime,
      showToast,
      startTrackAndResolveFull,
    ]
  );

  const togglePlay = useCallback(() => {
    if (!currentTrack) {
      setSheet({ type: 'importLink' });
      return;
    }
    if (isPlaying) pauseTrack();
    else playTrack();
  }, [currentTrack, isPlaying, pauseTrack, playTrack]);

  const nextTrack = useCallback(() => {
    if (!currentTrack) return;
    const ids = queueTracks.map((t) => t.id);
    if (!ids.length) return;
    let nextId = ids[(ids.indexOf(currentTrack.id) + 1) % ids.length];
    if (playerState.shuffle && ids.length > 1) {
      do {
        nextId = ids[Math.floor(Math.random() * ids.length)];
      } while (nextId === currentTrack.id);
    }
    playTrack(nextId);
  }, [queueTracks, currentTrack, playerState.shuffle, playTrack]);

  useEffect(() => {
    nextTrackRef.current = nextTrack;
  }, [nextTrack]);

  const prevTrack = useCallback(() => {
    if (!currentTrack) return;
    if (currentTime > 3) {
      setCurrentTime(0);
      audioEngine.seekHtmlAudio(0);
      return;
    }
    const ids = queueTracks.map((t) => t.id);
    if (!ids.length) return;
    const prevId = ids[(ids.indexOf(currentTrack.id) - 1 + ids.length) % ids.length];
    playTrack(prevId);
  }, [currentTime, queueTracks, currentTrack, playTrack]);

  // Real <audio> metadata duration & track ended synchronization
  useEffect(() => {
    const pickPlayableUrl = async (streamUrl: string): Promise<string> => {
      if (streamUrl.startsWith('blob:')) return streamUrl;
      const cached = getCachedFullAudioBlobUrl(streamUrl);
      if (cached) return cached;
      if (isSameOriginStreamUrl(streamUrl)) return streamUrl;
      const blob = await fetchFullAudioBlobUrl(streamUrl);
      return blob || streamUrl;
    };

    const getSimplifiedTitle = (title: string): string =>
      title
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\[[^\]]*\]/g, '')
        .replace(/\s*[-–|].*$/, '')
        .trim();

    audioEngine.setMediaCallbacks({
      onDuration: (trackId, durSec) => {
        if (!isFinite(durSec) || durSec < 5) return;
        const rounded = Math.round(durSec);

        // Proactive 30s snippet guard: if a full stream turns out to be <= 38s for a full-length song,
        // swap cleanly to an alternate full candidate before ever reaching 30s.
        const activeTr = currentTrackRef.current?.id === trackId ? currentTrackRef.current : null;
        const activeLoadedUrl = audioEngine.getActiveLoadedUrl();
        if (
          activeTr &&
          rounded <= 38 &&
          activeTr.duration > 48 &&
          activeLoadedUrl &&
          !activeLoadedUrl.startsWith('blob:') &&
          !isPreviewAudioUrl(activeLoadedUrl)
        ) {
          let guardSet = failedAudioUrlsRef.current.get(trackId);
          if (!guardSet) {
            guardSet = new Set<string>();
            failedAudioUrlsRef.current.set(trackId, guardSet);
          }
          const guardKey = `__dur_rescue_${activeLoadedUrl}`;
          if (!guardSet.has(guardKey)) {
            guardSet.add(guardKey);
            const failedSrcId = extractFullAudioSourceId(activeLoadedUrl);
            if (failedSrcId) guardSet.add(`__ex_${failedSrcId}`);
            const excludeIds = Array.from(guardSet)
              .filter((k) => k.startsWith('__ex_'))
              .map((k) => k.slice(5));
            const simplifiedTitle = getSimplifiedTitle(activeTr.title);
            void resolveFullTrackAudio(
              { ...activeTr, fullResolved: false },
              { skipCache: true, excludeIds }
            ).then(async (alt) => {
              if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
              let chosen = alt;
              if ((!chosen?.streamUrl || chosen.streamUrl === activeLoadedUrl) && simplifiedTitle && simplifiedTitle !== activeTr.title) {
                chosen = await resolveFullTrackAudio(
                  { ...activeTr, title: simplifiedTitle, fullResolved: false },
                  { skipCache: true, excludeIds }
                );
              }
              if (
                chosen?.streamUrl &&
                chosen.streamUrl !== activeLoadedUrl &&
                !isPreviewAudioUrl(chosen.streamUrl) &&
                activeTrackIdRef.current === trackId &&
                isPlayingRef.current
              ) {
                applyFullAudioToTrack(trackId, chosen);
                const playUrl = await pickPlayableUrl(chosen.streamUrl);
                if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
                const resumePos = currentTimeRef.current > 2 && currentTimeRef.current < 34 ? currentTimeRef.current : 0;
                audioEngine.start(
                  {
                    ...activeTr,
                    audioUrl: playUrl,
                    duration: chosen.duration || activeTr.duration,
                    fullResolved: true,
                    isPreviewOnly: false,
                  },
                  true,
                  resumePos
                );
              }
            });
          }
        }

        const updateDur = (tr: Track): Track => {
          if (tr.id !== trackId || Math.abs(tr.duration - rounded) <= 2) return tr;
          // Never overwrite a real full-song duration with a short preview/snippet duration
          if (rounded <= 38 && tr.duration > 48 && !tr.audioUrl?.startsWith('blob:')) {
            return tr;
          }
          return {
            ...tr,
            duration: rounded,
            isPreviewOnly: rounded <= 38 ? tr.isPreviewOnly : false,
          };
        };
        setTracks((prev) => prev.map(updateDur));
        setActiveShelfTracks((prev) => prev.map(updateDur));
        setRecentTracks((prev) => prev.map(updateDur));
        setPreviewTrack((prev) => (prev && prev.id === trackId ? updateDur(prev) : prev));
      },
      onEnded: (trackId) => {
        if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
        const endedAt = currentTimeRef.current || 0;
        // Wait only if initial full-length resolution is still running cleanly before playback began
        if (resolvingTrackIdRef.current === trackId && endedAt < 5) return;

        // 30-second rescue guard: ALWAYS rescue when a >48s song stops between 5s and 38s,
        // even if the source had been marked fullResolved earlier (e.g. truncated/snipped stream or preview fallback).
        const endingTrack = currentTrackRef.current?.id === trackId ? currentTrackRef.current : null;
        const rescueSet = failedAudioUrlsRef.current.get(trackId) || new Set<string>();
        if (
          endingTrack &&
          endingTrack.duration > 48 &&
          endedAt >= 5 &&
          endedAt <= 38 &&
          !rescueSet.has('__rescued_30s__')
        ) {
          rescueSet.add('__rescued_30s__');
          const loadedUrl = audioEngine.getActiveLoadedUrl() || endingTrack.audioUrl || '';
          const failedSrcId = extractFullAudioSourceId(loadedUrl);
          if (failedSrcId) rescueSet.add(`__ex_${failedSrcId}`);
          failedAudioUrlsRef.current.set(trackId, rescueSet);

          const excludeIds = Array.from(rescueSet)
            .filter((k) => k.startsWith('__ex_'))
            .map((k) => k.slice(5));
          const simplifiedTitle = getSimplifiedTitle(endingTrack.title);

          setResolvingTrackId(trackId);
          void resolveFullTrackAudio(
            { ...endingTrack, fullResolved: false },
            { skipCache: true, excludeIds }
          ).then(async (res) => {
            if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) {
              setResolvingTrackId((prev) => (prev === trackId ? null : prev));
              return;
            }
            let chosen = res;
            if ((!chosen?.streamUrl || chosen.streamUrl === loadedUrl || isPreviewAudioUrl(chosen.streamUrl)) && simplifiedTitle && simplifiedTitle !== endingTrack.title) {
              chosen = await resolveFullTrackAudio(
                { ...endingTrack, title: simplifiedTitle, fullResolved: false },
                { skipCache: true, excludeIds }
              );
            }
            if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) {
              setResolvingTrackId((prev) => (prev === trackId ? null : prev));
              return;
            }
            if (chosen?.streamUrl && !isPreviewAudioUrl(chosen.streamUrl)) {
              applyFullAudioToTrack(trackId, chosen);
              const playUrl = await pickPlayableUrl(chosen.streamUrl);
              setResolvingTrackId((prev) => (prev === trackId ? null : prev));
              if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
              audioEngine.start(
                {
                  ...endingTrack,
                  audioUrl: playUrl,
                  duration: chosen.duration || endingTrack.duration,
                  fullResolved: true,
                  isPreviewOnly: false,
                },
                true,
                Math.max(0, Math.min(28, endedAt - 1))
              );
              return;
            }
            setResolvingTrackId((prev) => (prev === trackId ? null : prev));
            nextTrackRef.current();
          });
          return;
        }

        if (repeatRef.current === 'one') {
          setCurrentTime(0);
          audioEngine.seekHtmlAudio(0);
          const tr = currentTrackRef.current;
          if (tr) audioEngine.start(tr, true, 0);
          return;
        }
        const list = queueTracksRef.current;
        if (
          repeatRef.current === 'off' &&
          !shuffleRef.current &&
          endQueueRef.current === 'Berhenti' &&
          list[list.length - 1]?.id === trackId
        ) {
          pauseTrack();
          setCurrentTime(0);
          return;
        }
        if (audioEngine.isGaplessEnabled() && list.length > 0 && !shuffleRef.current) {
          const idx = list.findIndex((t) => t.id === trackId);
          const nextTr = list[(idx + 1) % list.length];
          const nextIsFullReady = Boolean(
            nextTr?.audioUrl &&
              !isPreviewAudioUrl(nextTr.audioUrl) &&
              (nextTr.fullResolved || isFullAudioUrl(nextTr.audioUrl))
          );
          if (nextTr && nextIsFullReady && audioEngine.crossfadeTo(nextTr, 0.03)) {
            crossfadedFromIdRef.current = trackId;
            gaplessPreloadedForIdRef.current = null;
            activeTrackIdRef.current = nextTr.id;
            recordRecentTrack(nextTr);
            setCurrentTime(0);
            setPlayerState((prev) => ({
              ...prev,
              currentTrackId: nextTr.id,
              history: [nextTr.id, ...prev.history.filter((id) => id !== nextTr.id)].slice(0, 12),
              playCounts: {
                ...(prev.playCounts || {}),
                [nextTr.id]: ((prev.playCounts || {})[nextTr.id] || 0) + 1,
              },
            }));
            return;
          }
        }
        nextTrackRef.current();
      },
      onError: (trackId, failedUrl) => {
        if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
        let failedSet = failedAudioUrlsRef.current.get(trackId);
        if (!failedSet) {
          failedSet = new Set<string>();
          failedAudioUrlsRef.current.set(trackId, failedSet);
        }
        failedSet.add(failedUrl);
        const tr = currentTrackRef.current?.id === trackId ? currentTrackRef.current : null;
        if (!tr) {
          pauseTrack();
          return;
        }

        // 1. Always try fresh alternate FULL audio streams (excluding failed IDs) before ever using a 30s preview!
        const failedSrcId = extractFullAudioSourceId(failedUrl);
        if (failedSrcId) {
          failedSet.add(`__ex_${failedSrcId}`);
        }
        const excludeIds = Array.from(failedSet)
          .filter((k) => k.startsWith('__ex_'))
          .map((k) => k.slice(5));

        if (excludeIds.length <= 4 && !failedSet.has('__full_exhausted__')) {
          setResolvingTrackId(trackId);
          const simplifiedTitle = getSimplifiedTitle(tr.title);
          const retryTarget =
            excludeIds.length >= 2 && simplifiedTitle && simplifiedTitle !== tr.title
              ? { ...tr, title: simplifiedTitle, fullResolved: false }
              : { ...tr, fullResolved: false };
          void resolveFullTrackAudio(retryTarget, { skipCache: true, excludeIds }).then(async (res) => {
            if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) {
              setResolvingTrackId((prev) => (prev === trackId ? null : prev));
              return;
            }
            if (res?.streamUrl && !failedSet!.has(res.streamUrl)) {
              applyFullAudioToTrack(trackId, res);
              const playUrl = await pickPlayableUrl(res.streamUrl);
              setResolvingTrackId((prev) => (prev === trackId ? null : prev));
              if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
              audioEngine.start(
                {
                  ...tr,
                  audioUrl: playUrl,
                  duration: res.duration || tr.duration,
                  fullResolved: true,
                  isPreviewOnly: false,
                },
                true,
                0
              );
              return;
            }
            setResolvingTrackId((prev) => (prev === trackId ? null : prev));
            if (simplifiedTitle && simplifiedTitle !== tr.title && !failedSet!.has('__tried_simple__')) {
              failedSet!.add('__tried_simple__');
              setResolvingTrackId(trackId);
              void resolveFullTrackAudio(
                { ...tr, title: simplifiedTitle, fullResolved: false },
                { skipCache: true, excludeIds }
              ).then(async (res2) => {
                if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) {
                  setResolvingTrackId((prev) => (prev === trackId ? null : prev));
                  return;
                }
                if (res2?.streamUrl && !failedSet!.has(res2.streamUrl)) {
                  applyFullAudioToTrack(trackId, res2);
                  const playUrl2 = await pickPlayableUrl(res2.streamUrl);
                  setResolvingTrackId((prev) => (prev === trackId ? null : prev));
                  if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
                  audioEngine.start(
                    {
                      ...tr,
                      audioUrl: playUrl2,
                      duration: res2.duration || tr.duration,
                      fullResolved: true,
                      isPreviewOnly: false,
                    },
                    true,
                    0
                  );
                  return;
                }
                setResolvingTrackId((prev) => (prev === trackId ? null : prev));
                failedSet!.add('__full_exhausted__');
                const pv = tr.previewUrl;
                if (pv && pv !== failedUrl && !failedSet!.has(pv)) {
                  logAudioDiagnostic({
                    trackTitle: tr.title,
                    stage: 'fallback-preview',
                    url: pv,
                    detail: 'Stream penuh gagal diputar — fallback ke URL preview 30 detik',
                  });
                  audioEngine.start({ ...tr, audioUrl: pv, fullResolved: false, isPreviewOnly: true }, true, 0);
                  showToast('Stream penuh sibuk — memutar versi cadangan');
                } else {
                  pauseTrack();
                  showToast('Lagu ini gagal dimuat — coba lagu lain');
                }
              });
              return;
            }
            failedSet!.add('__full_exhausted__');
            // 2. Fallback to preview only if all full-audio candidates genuinely failed
            const preview = tr.previewUrl;
            if (preview && preview !== failedUrl && !failedSet!.has(preview)) {
              logAudioDiagnostic({
                trackTitle: tr.title,
                stage: 'fallback-preview',
                url: preview,
                detail: 'Semua kandidat stream penuh habis — fallback ke URL preview 30 detik',
              });
              const fallbackTrack: Track = {
                ...tr,
                audioUrl: preview,
                fullResolved: false,
                isPreviewOnly: true,
              };
              audioEngine.start(fallbackTrack, true, 0);
              showToast('Stream penuh sibuk — memutar versi cadangan');
              return;
            }
            // 3. Final fallback: fresh search lookup
            const altKey = '__tried_alt__';
            if (failedSet!.has(altKey)) {
              pauseTrack();
              showToast('Lagu ini gagal dimuat — coba lagu lain');
              return;
            }
            failedSet!.add(altKey);
            void searchOnlineSongs(`${tr.title} ${tr.artist}`, 3)
              .then((hits) => {
                if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
                const candidate = hits.find((h) => h.audioUrl && !failedSet!.has(h.audioUrl));
                if (candidate?.audioUrl) {
                  const patched: Track = {
                    ...tr,
                    audioUrl: candidate.audioUrl,
                    previewUrl: candidate.audioUrl,
                    fullResolved: false,
                    isPreviewOnly: true,
                  };
                  setTracks((prev) =>
                    prev.map((item) => (item.id === trackId ? patched : item))
                  );
                  setActiveShelfTracks((prev) =>
                    prev.map((item) => (item.id === trackId ? patched : item))
                  );
                  setPreviewTrack((prev) =>
                    prev && prev.id === trackId ? patched : prev
                  );
                  audioEngine.start(patched, true, 0);
                  showToast('Memutar sumber audio alternatif');
                } else {
                  pauseTrack();
                  showToast('Lagu ini gagal dimuat — coba lagu lain');
                }
              })
              .catch(() => {
                if (activeTrackIdRef.current === trackId) {
                  pauseTrack();
                  showToast('Lagu ini gagal dimuat — coba lagu lain');
                }
              });
          });
          return;
        }

        // 2. Final fallback to preview if full retries exhausted
        const preview = tr.previewUrl;
        if (preview && preview !== failedUrl && !failedSet.has(preview)) {
          const fallbackTrack: Track = {
            ...tr,
            audioUrl: preview,
            fullResolved: false,
            isPreviewOnly: true,
          };
          audioEngine.start(fallbackTrack, true, 0);
          showToast('Stream penuh sibuk — memutar versi cadangan');
          return;
        }

        pauseTrack();
        showToast('Lagu ini gagal dimuat — coba lagu lain');
      },
    });
  }, [pauseTrack, recordRecentTrack, applyFullAudioToTrack, showToast]);

  // Delete single track cleanly
  const deleteTrack = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      setPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== trackId),
        }))
      );
      setPlayerState((prev) => {
        const nextQueue = prev.queue.filter((id) => id !== trackId);
        const nextLikes = prev.likes.filter((id) => id !== trackId);
        const nextHistory = prev.history.filter((id) => id !== trackId);
        const nextCurrent = prev.currentTrackId === trackId ? nextQueue[0] || '' : prev.currentTrackId;
        return {
          ...prev,
          queue: nextQueue,
          likes: nextLikes,
          history: nextHistory,
          currentTrackId: nextCurrent,
        };
      });
      if (playerState.currentTrackId === trackId) {
        pauseTrack();
        setCurrentTime(0);
        setNowPlayingOpen(false);
      }
      if (target) showToast(`Lagu "${target.title}" dihapus`);
    },
    [tracks, playerState.currentTrackId, pauseTrack, showToast]
  );

  // Delete single playlist cleanly (and prune exclusive imported tracks so Pustaka stays spotless)
  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      const remainingPlaylists = playlists.filter((p) => p.id !== playlistId);
      setPlaylists(remainingPlaylists);

      if (target && target.trackIds.length > 0) {
        const stillReferenced = new Set<string>();
        remainingPlaylists.forEach((p) => p.trackIds.forEach((id) => stillReferenced.add(id)));
        const likedSet = new Set(playerState.likes);
        const offlineSet = new Set(offlineIds);
        const removedSet = new Set(target.trackIds);
        setTracks((prev) =>
          prev.filter((t) => {
            if (!removedSet.has(t.id)) return true;
            if (stillReferenced.has(t.id)) return true;
            if (likedSet.has(t.id) || offlineSet.has(t.id) || t.isAiGenerated) return true;
            if (t.audioUrl && t.audioUrl.startsWith('blob:')) return true;
            return false;
          })
        );
      }

      if (selectedPlaylistId === playlistId) {
        setSelectedPlaylistId(null);
        setSubPage(null);
      }
      if (target) showToast(`Playlist "${target.name}" dihapus`);
    },
    [playlists, playerState.likes, offlineIds, selectedPlaylistId, showToast]
  );

  const saveOnlineTrack = useCallback(
    (track: Track) => {
      setTracks((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      setPlayerState((prev) => ({
        ...prev,
        queue: prev.queue.includes(track.id) ? prev.queue : [...prev.queue, track.id],
      }));
      showToast(`"${track.title}" disimpan ke Pustaka`);
    },
    [showToast]
  );

  const playShelfTrack = useCallback(
    (track: Track, shelfTracks: Track[], categoryLabel: string) => {
      if (playerState.currentTrackId === track.id && isPlaying) {
        pauseTrack();
        return;
      }
      failedAudioUrlsRef.current.delete(track.id);
      setActiveSpotifyId(null);
      setActiveShelfTracks(shelfTracks);
      setPreviewTrack(track);
      setCurrentTime(0);
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: track.id,
        history: [track.id, ...prev.history.filter((id) => id !== track.id)].slice(0, 12),
        playCounts: {
          ...(prev.playCounts || {}),
          [track.id]: ((prev.playCounts || {})[track.id] || 0) + 1,
        },
      }));
      setNowPlayingSource(categoryLabel);
      setIsPlaying(true);
      startTrackAndResolveFull(track, true, 0);
    },
    [playerState.currentTrackId, isPlaying, pauseTrack, startTrackAndResolveFull]
  );

  const playOnlineTrack = useCallback(
    (track: Track, shouldSave = false) => {
      if (playerState.currentTrackId === track.id && isPlaying) {
        pauseTrack();
        return;
      }
      failedAudioUrlsRef.current.delete(track.id);
      setActiveSpotifyId(null);
      setActiveShelfTracks([]);
      if (shouldSave) {
        saveOnlineTrack(track);
      } else {
        setPreviewTrack(track);
      }
      setCurrentTime(0);
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: track.id,
        history: [track.id, ...prev.history.filter((id) => id !== track.id)].slice(0, 12),
        playCounts: {
          ...(prev.playCounts || {}),
          [track.id]: ((prev.playCounts || {})[track.id] || 0) + 1,
        },
      }));
      setNowPlayingSource('Pencarian Online');
      setIsPlaying(true);
      startTrackAndResolveFull(track, true, 0);
    },
    [playerState.currentTrackId, isPlaying, pauseTrack, saveOnlineTrack, startTrackAndResolveFull]
  );

  const handleSelectSoundStyle = useCallback(
    (id: SoundStyleId) => {
      const preset = SOUND_STYLES.find((s) => s.id === id) || SOUND_STYLES[0];
      updateSettings({
        soundStyle: preset.id,
        bass: preset.bass,
        treble: preset.treble,
        eqPreset: preset.id === 'asli' ? 'Mati' : preset.label,
        eqBands: [...preset.eqBands],
        pbSpeed: preset.speed,
        pbPitch: preset.pitch,
        pbOctave: preset.octave,
        pbSpacePct: preset.spacePct,
        reverb: preset.spacePct,
      });
      showToast(`Gaya suara: ${preset.label}`);
    },
    [updateSettings, showToast]
  );

  const handleResetSound = useCallback(() => {
    updateSettings({
      soundStyle: 'asli',
      bass: 0,
      treble: 0,
      eqPreset: 'Mati',
      eqBands: [0, 0, 0, 0, 0],
      pbSpeed: 1,
      pbPitch: 0,
      pbOctave: 0,
      pbSpacePct: 0,
      reverb: 0,
      volumeBoost: 100,
      karaokeMode: false,
      panBalance: 0,
      smoothPauseFade: true,
      fxBypass: false,
    });
    showToast('Pengaturan suara diatur ulang');
  }, [updateSettings, showToast]);

  const downloadingIdsRef = useRef<Set<string>>(new Set());
  const handleDownloadOffline = useCallback(
    async (track: Track) => {
      if (offlineIds.includes(track.id)) {
        setSubPage('offline');
        showToast('Lagu sudah tersedia di Musik Offline');
        return;
      }
      if (downloadingIdsRef.current.has(track.id)) return;
      downloadingIdsRef.current.add(track.id);
      setDownloadingIds((prev) => (prev.includes(track.id) ? prev : [...prev, track.id]));
      showToast(`Mengunduh "${track.title}" untuk offline...`);
      try {
        const meta = await downloadTrackOffline(track);
        const updated = await listOfflineTracks();
        setOfflineList(updated);
        // Save metadata to library automatically if not saved yet
        setTracks((prev) =>
          prev.some((t) => t.id === track.id)
            ? prev
            : [{ ...track, fullResolved: true, isPreviewOnly: false }, ...prev]
        );
        showToast(`"${track.title}" tersimpan offline (${formatBytes(meta.sizeBytes)})`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal mengunduh lagu offline';
        showToast(msg);
      } finally {
        downloadingIdsRef.current.delete(track.id);
        setDownloadingIds((prev) => prev.filter((id) => id !== track.id));
      }
    },
    [offlineIds, showToast]
  );

  const [bulkDownloadState, setBulkDownloadState] = useState<{
    playlistId: string;
    done: number;
    total: number;
  } | null>(null);
  const bulkDownloadLockRef = useRef<string | null>(null);

  const handleDownloadAllPlaylist = useCallback(
    async (pl: Playlist, overrideTracks?: Track[]) => {
      if (bulkDownloadLockRef.current) {
        showToast('Sedang mengunduh playlist lain, tunggu sebentar...');
        return;
      }
      const list =
        overrideTracks && overrideTracks.length > 0
          ? overrideTracks
          : pl.trackIds
              .map((id) => allKnownTracks.find((t) => t.id === id))
              .filter((t): t is Track => Boolean(t));
      const existingOffline = new Set(offlineIds);
      const pending = list.filter((t) => !existingOffline.has(t.id));
      if (list.length === 0) {
        showToast('Belum ada lagu di playlist ini');
        return;
      }
      if (pending.length === 0) {
        showToast('Semua lagu di playlist ini sudah tersimpan offline');
        return;
      }

      bulkDownloadLockRef.current = pl.id;
      setBulkDownloadState({ playlistId: pl.id, done: 0, total: pending.length });
      showToast(`Mengunduh ${pending.length} lagu dari "${pl.name}"...`);

      let done = 0;
      let ok = 0;
      let fail = 0;
      const savedTracks: Track[] = [];
      let cursor = 0;
      const concurrency = 2;

      const worker = async () => {
        while (cursor < pending.length) {
          const track = pending[cursor++];
          if (downloadingIdsRef.current.has(track.id)) {
            done++;
            setBulkDownloadState({ playlistId: pl.id, done, total: pending.length });
            continue;
          }
          downloadingIdsRef.current.add(track.id);
          setDownloadingIds((prev) => (prev.includes(track.id) ? prev : [...prev, track.id]));
          try {
            await downloadTrackOffline(track);
            ok++;
            savedTracks.push(track);
          } catch {
            fail++;
          } finally {
            downloadingIdsRef.current.delete(track.id);
            setDownloadingIds((prev) => prev.filter((id) => id !== track.id));
            done++;
            setBulkDownloadState({ playlistId: pl.id, done, total: pending.length });
          }
        }
      };

      try {
        await Promise.all(
          Array.from({ length: Math.min(concurrency, pending.length) }, () => worker())
        );
        const updated = await listOfflineTracks();
        setOfflineList(updated);
        if (savedTracks.length > 0) {
          setTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const additions = savedTracks
              .filter((t) => !seen.has(t.id))
              .map((t) => ({ ...t, fullResolved: true, isPreviewOnly: false }));
            return additions.length > 0 ? [...additions, ...prev] : prev;
          });
        }
        if (fail === 0) {
          showToast(`Selesai! ${ok} lagu dari "${pl.name}" tersimpan offline`);
        } else if (ok > 0) {
          showToast(`${ok} lagu berhasil diunduh, ${fail} gagal`);
        } else {
          showToast('Gagal mengunduh lagu dari playlist ini');
        }
      } finally {
        bulkDownloadLockRef.current = null;
        setBulkDownloadState(null);
      }
    },
    [allKnownTracks, offlineIds, showToast]
  );

  const handleRemoveOffline = useCallback(
    async (trackId: string) => {
      await removeOfflineTrack(trackId);
      const updated = await listOfflineTracks();
      setOfflineList(updated);
      showToast('Lagu dihapus dari penyimpanan offline');
    },
    [showToast]
  );

  const handleExportOfflineFile = useCallback(
    async (trackId: string) => {
      const ok = await exportOfflineTrackToDevice(trackId);
      showToast(ok ? 'File audio diekspor ke folder Unduhan HP!' : 'File offline tidak ditemukan');
    },
    [showToast]
  );

  const handlePlayOfflineTrack = useCallback(
    (meta: OfflineTrackMeta) => {
      const trackFromMeta = (m: OfflineTrackMeta): Track => {
        const existing = allKnownTracks.find((t) => t.id === m.id);
        if (existing) return { ...existing, fullResolved: true, isPreviewOnly: false };
        return {
          id: m.id,
          title: m.title,
          artist: m.artist,
          duration: m.duration || 180,
          mood: m.mood || 'Offline',
          c1: '#1ed760',
          c2: '#141416',
          shape: 'wave',
          tag: 'akrab',
          synth: {
            bpm: 118,
            root: 261.63,
            scale: [261.63, 293.66, 329.63, 392.0, 440.0],
            wave: 'sine',
          },
          cover: m.cover || createCoverDataUri(m.title, '#1ed760', '#141416', 'wave'),
          fullResolved: true,
          isPreviewOnly: false,
          lyrics: [
            { t: 0, text: `${m.title} — ${m.artist}` },
            { t: 8, text: 'Diputar dari Musik Offline Zynova' },
          ],
        };
      };
      const shelf = offlineList.map(trackFromMeta);
      const chosen = shelf.find((t) => t.id === meta.id) || trackFromMeta(meta);
      playShelfTrack(chosen, shelf, 'Musik Offline');
    },
    [allKnownTracks, offlineList, playShelfTrack]
  );

  const handlePlayAllOffline = useCallback(
    (shuf: boolean) => {
      if (!offlineList.length) return;
      const list = shuf ? [...offlineList].sort(() => Math.random() - 0.5) : offlineList;
      handlePlayOfflineTrack(list[0]);
      showToast(shuf ? 'Memutar acak Musik Offline' : 'Memutar semua Musik Offline');
    },
    [offlineList, handlePlayOfflineTrack, showToast]
  );

  const handleSkipRelative = useCallback(
    (deltaSec: number) => {
      const jumped = audioEngine.seekRelative(deltaSec);
      if (jumped !== null) {
        setCurrentTime(jumped);
      } else if (currentTrack) {
        const nextT = Math.max(0, Math.min(currentTrack.duration, currentTime + deltaSec));
        setCurrentTime(nextT);
        audioEngine.seekHtmlAudio(nextT);
      }
      showToast(deltaSec > 0 ? `Maju +${deltaSec} detik` : `Mundur ${deltaSec} detik`);
    },
    [currentTrack, currentTime, showToast]
  );

  const handlePlayNext = useCallback(
    (trackId: string) => {
      const curId = playerState.currentTrackId;
      if (activeShelfTracks.length > 0 && activeShelfTracks.some((t) => t.id === curId)) {
        const found =
          allKnownTracks.find((t) => t.id === trackId) ||
          activeShelfTracks.find((t) => t.id === trackId) ||
          (previewTrack && previewTrack.id === trackId ? previewTrack : undefined);
        if (found) {
          setActiveShelfTracks((prev) => {
            const cleaned = prev.filter((x) => x.id !== trackId);
            const curIdx = cleaned.findIndex((x) => x.id === curId);
            const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
            cleaned.splice(insertAt, 0, found);
            return cleaned;
          });
          showToast(`"${found.title}" diputar berikutnya`);
          return;
        }
      }
      setPlayerState((prev) => {
        const base = prev.queue.length ? [...prev.queue] : tracks.map((t) => t.id);
        const cleaned = base.filter((id) => id !== trackId);
        const curIdx = cleaned.indexOf(prev.currentTrackId);
        const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
        cleaned.splice(insertAt, 0, trackId);
        return { ...prev, queue: cleaned };
      });
      const tr = allKnownTracks.find((t) => t.id === trackId);
      showToast(tr ? `"${tr.title}" diputar berikutnya` : 'Dijadwalkan putar berikutnya');
    },
    [playerState.currentTrackId, activeShelfTracks, allKnownTracks, previewTrack, tracks, showToast]
  );

  const handleSavePreset = useCallback(
    (name: string) => {
      const newPreset: CustomAudioPreset = {
        id: `cp-${Date.now()}`,
        name: name.slice(0, 24),
        soundStyle: settings.soundStyle,
        bass: settings.bass,
        treble: settings.treble,
        reverb: settings.reverb,
        volumeBoost: settings.volumeBoost ?? 100,
        pbSpeed: settings.pbSpeed || 1,
        karaokeMode: Boolean(settings.karaokeMode),
        panBalance: settings.panBalance ?? 0,
        eqBands: [...settings.eqBands],
      };
      setCustomPresets((prev) => [newPreset, ...prev].slice(0, 12));
      showToast(`Preset "${newPreset.name}" disimpan`);
    },
    [settings, showToast]
  );

  const handleApplyPreset = useCallback(
    (preset: CustomAudioPreset) => {
      updateSettings({
        soundStyle: preset.soundStyle,
        bass: preset.bass,
        treble: preset.treble,
        reverb: preset.reverb,
        pbSpacePct: preset.reverb,
        volumeBoost: preset.volumeBoost,
        pbSpeed: preset.pbSpeed ?? 1,
        karaokeMode: Boolean(preset.karaokeMode),
        panBalance: preset.panBalance ?? 0,
        eqPreset: preset.name,
        eqBands: [...preset.eqBands],
      });
      showToast(`Preset "${preset.name}" aktif`);
    },
    [updateSettings, showToast]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      setCustomPresets((prev) => prev.filter((p) => p.id !== id));
      showToast('Preset dihapus');
    },
    [showToast]
  );

  const handleRecordSearchHistory = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8));
  }, []);

  const handleAiAction = useCallback(
    (action: AiAction) => {
      switch (action.type) {
        case 'enable_bypass':
          updateSettings({ fxBypass: true });
          showToast('Bypass Efek aktif — jalur audio bersih & bebas patah-patah!');
          break;
        case 'set_quality_balanced':
          updateSettings({ pbQuality: 'Seimbang', fxBypass: false });
          showToast('Kualitas audio disetel ke Normal (160k)');
          break;
        case 'toggle_karaoke': {
          const next = !settings.karaokeMode;
          updateSettings({ karaokeMode: next });
          showToast(next ? 'Mode Karaoke aktif!' : 'Mode Karaoke dimatikan');
          break;
        }
        case 'set_style': {
          const valid = SOUND_STYLES.find((s) => s.id === action.payload);
          if (valid) {
            handleSelectSoundStyle(valid.id);
          }
          break;
        }
        case 'boost_power':
          updateSettings({
            volume: 100,
            volumeBoost: 175,
            bass: Math.max(4, settings.bass),
            fxBypass: false,
            pbLoudness: 'Normalisasi (-14 LUFS)',
          });
          showToast('Power Amp 175% + Suara Besar aktif!');
          break;
        case 'open_song_studio':
          setAiOpen(false);
          setSongStudioOpen(true);
          break;
        case 'open_offline':
          setAiOpen(false);
          setSubPage('offline');
          break;
        case 'open_search':
          setAiOpen(false);
          setSearchSeedQuery(action.payload || '');
          setSubPage('search');
          break;
        case 'open_fx':
          setAiOpen(false);
          setSubPage(null);
          setPlayerState((prev) => ({ ...prev, activeTab: 'fx' }));
          break;
        case 'open_listen_room':
          setAiOpen(false);
          setSubPage(null);
          setSheet({ type: 'room' });
          break;
        case 'open_settings':
          setAiOpen(false);
          setSubPage('settings');
          break;
        default:
          break;
      }
    },
    [handleSelectSoundStyle, updateSettings, settings.bass, settings.karaokeMode, showToast]
  );

  const handleSaveSmartPlaylist = useCallback(
    (name: string, trackIds: string[]) => {
      if (!trackIds.length) return;
      const newId = `pl-smart-${Date.now()}`;
      setPlaylists((prev) => [
        {
          id: newId,
          name: `${name} (Tersimpan)`,
          countDisplay: trackIds.length,
          pinned: false,
          trackIds,
        },
        ...prev,
      ]);
      setSelectedPlaylistId(newId);
      showToast(`Playlist "${name}" disimpan ke Pustaka!`);
    },
    [showToast]
  );

  const handleSaveAiPlaylist = useCallback(
    ({
      name,
      subtitle,
      tracks: curated,
      playNow,
    }: {
      name: string;
      subtitle: string;
      tracks: Track[];
      playNow: boolean;
    }) => {
      if (!curated.length) return;
      setTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const additions = curated.filter((t) => !seen.has(t.id));
        return additions.length ? [...additions, ...prev] : prev;
      });
      const trackIds = curated.map((t) => t.id);
      const newId = `pl-ai-${Date.now()}`;
      setPlaylists((prev) => [
        {
          id: newId,
          name,
          subtitle,
          author: 'Zynova AI',
          cover: curated[0]?.cover,
          countDisplay: trackIds.length,
          pinned: false,
          trackIds,
        },
        ...prev,
      ]);
      setSelectedPlaylistId(newId);
      showToast(`Playlist "${name}" (${trackIds.length} lagu) tersimpan!`);
      if (playNow && curated[0]) {
        playShelfTrack(curated[0], curated, name);
      } else {
        setSubPage('playlist');
      }
    },
    [playShelfTrack, showToast]
  );

  const handlePlayGeneratedAiTrack = useCallback(
    (track: Track) => {
      setTracks((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      setActiveSpotifyId(null);
      setActiveShelfTracks([]);
      setCurrentTime(0);
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: track.id,
        queue: prev.queue.includes(track.id) ? prev.queue : [track.id, ...prev.queue],
        history: [track.id, ...prev.history.filter((id) => id !== track.id)].slice(0, 12),
        playCounts: {
          ...(prev.playCounts || {}),
          [track.id]: ((prev.playCounts || {})[track.id] || 0) + 1,
        },
      }));
      setNowPlayingSource('Studio Lagu AI');
      setIsPlaying(true);
      startTrackAndResolveFull(track, true, 0);
    },
    [startTrackAndResolveFull]
  );

  const applyLyricsToTrack = useCallback((trackId: string, lines: LyricLine[]) => {
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, lyrics: lines } : t)));
    setActiveShelfTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, lyrics: lines } : t)));
    setPreviewTrack((prev) => (prev && prev.id === trackId ? { ...prev, lyrics: lines } : prev));
  }, []);

  const lyricsFetchedMetaRef = useRef<Map<string, { dur: number; isSynced: boolean }>>(new Map());

  const fetchLyricsForTrack = useCallback(
    async (target: Track, manual = false) => {
      if (!target || !target.title) return;
      const durBucket = target.duration > 45 ? Math.round(target.duration / 15) * 15 : 0;
      const attemptKey = `${target.id}::${durBucket}`;
      if (!manual && autoLyricAttemptedRef.current.has(attemptKey)) return;
      autoLyricAttemptedRef.current.add(attemptKey);
      setLyricsLoading(true);
      try {
        const prevMeta = lyricsFetchedMetaRef.current.get(target.id);
        const res = await fetchRealLyrics(target.title, target.artist, target.duration, manual);
        lyricsFetchedMetaRef.current.set(target.id, {
          dur: target.duration,
          isSynced: res.isSynced,
        });
        if (res.found && res.lines.length >= 2) {
          const existingLastT = target.lyrics.length > 0 ? target.lyrics[target.lyrics.length - 1].t : 0;
          const nextLastT = res.lines[res.lines.length - 1].t;
          const isExistingPlaceholder =
            target.lyrics.length <= 3 &&
            target.lyrics.some((l) => /pratinjau|edit untuk tempel|file audio asli|impor lokal/i.test(l.text));
          const durationShifted = Boolean(prevMeta && Math.abs(target.duration - prevMeta.dur) >= 10);
          // Avoid overwriting already-complete lyrics unless user tapped refresh, placeholder, longer/more complete, or real duration shifted
          if (manual || isExistingPlaceholder || durationShifted || nextLastT >= existingLastT - 2 || res.lines.length > target.lyrics.length) {
            applyLyricsToTrack(target.id, res.lines);
          }
          if (manual) {
            showToast(res.isSynced ? `Lirik tersinkron ditemukan (${res.lines.length} baris)` : `Lirik ditemukan (${res.lines.length} baris)`);
          }
        } else if (manual) {
          showToast('Lirik otomatis belum ditemukan — pakai Edit LRC');
        }
      } finally {
        setLyricsLoading(false);
      }
    },
    [applyLyricsToTrack, showToast]
  );

  // Auto-fetch real full-length synced lyrics for placeholders, truncated lyrics, or after real audio duration settles
  useEffect(() => {
    if (!currentTrack) return;
    const isPlaceholder =
      currentTrack.lyrics.length <= 3 &&
      currentTrack.lyrics.some((l) => /pratinjau|edit untuk tempel|file audio asli|impor lokal/i.test(l.text));
    const lastT = currentTrack.lyrics.length > 0 ? currentTrack.lyrics[currentTrack.lyrics.length - 1].t : 0;
    const isTruncated =
      currentTrack.duration >= 70 &&
      currentTrack.lyrics.length >= 2 &&
      lastT < currentTrack.duration * 0.48;
    const fetchedMeta = lyricsFetchedMetaRef.current.get(currentTrack.id);
    const durationSettledChanged =
      Boolean(fetchedMeta) &&
      currentTrack.duration > 45 &&
      Math.abs(currentTrack.duration - (fetchedMeta?.dur || 0)) >= (fetchedMeta?.isSynced ? 10 : 6);
    if (isPlaceholder || isTruncated || durationSettledChanged) {
      fetchLyricsForTrack(currentTrack, false);
    }
  }, [currentTrack, fetchLyricsForTrack]);

  const handleShareTrack = useCallback(
    (track: Track) => {
      const text = `Sedang mendengarkan "${track.title}" — ${track.artist} di Zynova`;
      if (typeof navigator !== 'undefined' && navigator.share) {
        navigator
          .share({ title: track.title, text })
          .catch(() => {
            navigator.clipboard?.writeText(text).catch(() => {});
            showToast('Info lagu disalin!');
          });
      } else {
        navigator.clipboard?.writeText(text).catch(() => {});
        showToast('Info lagu disalin!');
      }
    },
    [showToast]
  );

  const moveQueueItem = useCallback(
    (index: number, dir: -1 | 1) => {
      if (
        activeShelfTracks.length > 0 &&
        activeShelfTracks.some((t) => t.id === playerState.currentTrackId)
      ) {
        setActiveShelfTracks((prev) => {
          const base = [...prev];
          const target = index + dir;
          if (target < 0 || target >= base.length) return prev;
          const [moved] = base.splice(index, 1);
          base.splice(target, 0, moved);
          return base;
        });
        return;
      }
      setPlayerState((prev) => {
        const base = prev.queue.length ? [...prev.queue] : tracks.map((t) => t.id);
        const target = index + dir;
        if (target < 0 || target >= base.length) return prev;
        const [moved] = base.splice(index, 1);
        base.splice(target, 0, moved);
        return { ...prev, queue: base };
      });
    },
    [activeShelfTracks, playerState.currentTrackId, tracks]
  );

  const removeFromQueue = useCallback(
    (trackId: string) => {
      if (
        activeShelfTracks.length > 0 &&
        activeShelfTracks.some((t) => t.id === playerState.currentTrackId)
      ) {
        setActiveShelfTracks((prev) => prev.filter((t) => t.id !== trackId));
        showToast('Dihapus dari antrean');
        return;
      }
      setPlayerState((prev) => {
        const base = prev.queue.length ? prev.queue : tracks.map((t) => t.id);
        return { ...prev, queue: base.filter((id) => id !== trackId) };
      });
      showToast('Dihapus dari antrean');
    },
    [activeShelfTracks, playerState.currentTrackId, tracks, showToast]
  );

  const clearQueue = useCallback(() => {
    if (
      activeShelfTracks.length > 0 &&
      activeShelfTracks.some((t) => t.id === playerState.currentTrackId)
    ) {
      setActiveShelfTracks((prev) => prev.filter((t) => t.id === playerState.currentTrackId));
      showToast('Antrean dikosongkan');
      return;
    }
    setPlayerState((prev) => ({
      ...prev,
      queue: prev.currentTrackId ? [prev.currentTrackId] : [],
    }));
    showToast('Antrean dikosongkan');
  }, [activeShelfTracks, playerState.currentTrackId, showToast]);

  const openEditLyrics = useCallback(
    (trackId: string) => {
      const target =
        tracks.find((t) => t.id === trackId) ||
        activeShelfTracks.find((t) => t.id === trackId) ||
        (previewTrack && previewTrack.id === trackId ? previewTrack : undefined);
      if (!target) return;
      const formatted = target.lyrics
        .map((l) => {
          const m = String(Math.floor(l.t / 60)).padStart(2, '0');
          const s = String(Math.floor(l.t % 60)).padStart(2, '0');
          return `[${m}:${s}] ${l.text}`;
        })
        .join('\n');
      setLyricDraft(formatted);
      setSheet({ type: 'editLyrics', trackId });
    },
    [tracks, activeShelfTracks, previewTrack]
  );

  const handleExportJson = useCallback(() => {
    try {
      const payload = {
        app: 'Zynova',
        version: 6,
        exportedAt: new Date().toISOString(),
        tracks: tracks.map((t) => ({
          ...t,
          audioUrl: t.audioUrl && t.audioUrl.startsWith('blob:') ? undefined : t.audioUrl,
        })),
        playlists,
        settings,
        playerState,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zynova-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const d = new Date();
      const stamp = `${d.getDate()} Des, ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
      setPlayerState((prev) => ({ ...prev, lastBackup: stamp }));
      showToast('Backup JSON berhasil diunduh');
    } catch {
      showToast('Gagal mengekspor backup JSON');
    }
  }, [tracks, playlists, settings, playerState, showToast]);

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}')) as {
          tracks?: Track[];
          playlists?: Playlist[];
          settings?: Partial<StudioSettings>;
          playerState?: Partial<PlayerState>;
        };
        if (Array.isArray(parsed.tracks)) setTracks(parsed.tracks);
        if (Array.isArray(parsed.playlists)) setPlaylists(parsed.playlists);
        if (parsed.settings) setSettings((prev) => ({ ...prev, ...parsed.settings }));
        if (parsed.playerState) setPlayerState((prev) => ({ ...prev, ...parsed.playerState }));
        showToast('Backup JSON berhasil dipulihkan!');
      } catch {
        showToast('File backup JSON tidak valid');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  // Clear ALL songs and playlists cleanly
  const clearAllData = useCallback(() => {
    pauseTrack();
    setPreviewTrack(null);
    setActiveShelfTracks([]);
    setActiveSpotifyId(null);
    setCurrentTime(0);
    setNowPlayingOpen(false);
    setSubPage(null);
    setSelectedPlaylistId(null);
    setTracks([]);
    setPlaylists([]);
    void clearLibraryOverflow();
    setPlayerState((prev) => ({
      ...prev,
      currentTrackId: '',
      queue: [],
      likes: [],
      history: [],
    }));
    setSheet(null);
    showToast('Semua lagu dan playlist telah dihapus');
  }, [pauseTrack, showToast]);

  // Safety nets: prevent Spotify iframe audio from ever colliding with Zynova playback
  useEffect(() => {
    const onBlur = () => {
      const el = document.activeElement;
      if (el instanceof HTMLIFrameElement && el.getAttribute('data-spotify-embed') === 'true') {
        if (isPlaying) {
          pauseTrack();
          const spId = el.getAttribute('data-spotify-id');
          if (spId) setActiveSpotifyId(spId);
          showToast('Lagu Zynova dijeda — Spotify sedang aktif');
        }
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== 'https://open.spotify.com') return;
      const data = e.data as { type?: string; payload?: { isPaused?: boolean } } | null;
      if (data?.type === 'playback_update' && data.payload?.isPaused === false && isPlaying) {
        pauseTrack();
        showToast('Lagu Zynova dijeda — Spotify mulai diputar');
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('message', onMessage);
    };
  }, [isPlaying, pauseTrack, showToast]);

  // Real lock-screen / headset / Android system output MediaSession controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const rawCover = currentTrack.cover || '';
      const isValidRasterCover =
        Boolean(rawCover) && !rawCover.startsWith('data:image/svg+xml');
      const artwork: MediaImage[] = isValidRasterCover
        ? [
            {
              src: rawCover,
              sizes: '512x512',
              type: rawCover.includes('.png') || rawCover.startsWith('data:image/png')
                ? 'image/png'
                : rawCover.includes('.webp') || rawCover.startsWith('data:image/webp')
                ? 'image/webp'
                : 'image/jpeg',
            },
          ]
        : origin
        ? [
            { src: `${origin}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
            { src: `${origin}/pwa-192x192.png`, sizes: '192x192', type: 'image/png' },
          ]
        : [];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || 'Zynova',
        album: 'Zynova',
        artwork,
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
        ['play', () => { if (!isPlaying) togglePlay(); }],
        ['pause', () => { if (isPlaying) pauseTrack(); }],
        ['stop', () => { pauseTrack(); }],
        ['previoustrack', prevTrack],
        ['nexttrack', nextTrack],
        [
          'seekto',
          (details) => {
            if (typeof details.seekTime === 'number' && isFinite(details.seekTime)) {
              audioEngine.seekHtmlAudio(details.seekTime);
              setCurrentTime(details.seekTime);
            }
          },
        ],
        [
          'seekbackward',
          (details) => {
            const target = audioEngine.seekRelative(-(details.seekOffset || 10));
            if (target !== null) setCurrentTime(target);
          },
        ],
        [
          'seekforward',
          (details) => {
            const target = audioEngine.seekRelative(details.seekOffset || 10);
            if (target !== null) setCurrentTime(target);
          },
        ],
      ];
      handlers.forEach(([action, cb]) => {
        try {
          navigator.mediaSession.setActionHandler(action, cb);
        } catch {
          // ignore unsupported action
        }
      });
    } catch {
      // ignore unsupported MediaSession actions
    }
  }, [currentTrack, isPlaying, togglePlay, pauseTrack, prevTrack, nextTrack]);

  // Keep system MediaSession progress bar + PiP synced
  useEffect(() => {
    const dur = Math.max(1, currentTrack?.duration || 180);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && currentTrack) {
      try {
        if (typeof navigator.mediaSession.setPositionState === 'function') {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: settings.pbSpeed || 1,
            position: Math.max(0, Math.min(dur, currentTime)),
          });
        }
      } catch {
        // ignore
      }
    }
    updateFloatingPipState({
      title: currentTrack
        ? settings.diCapsuleText === 'Artis'
          ? currentTrack.artist
          : currentTrack.title
        : 'Zynova',
      artist: currentTrack ? currentTrack.artist : 'Siap memutar',
      isPlaying,
      progress: currentTime / dur,
      coverColor: currentTrack?.c1 || '#1ed760',
    });
  }, [currentTrack, isPlaying, currentTime, settings.pbSpeed, settings.diCapsuleText]);

  // Sync Android native MediaSession / MediaStyle notification & outside-app Dynamic Island overlay
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      const res = await syncNativeDynamicIsland({
        enabled: settings.diEnabled,
        track: currentTrack,
        isPlaying,
        capsuleText: settings.diCapsuleText,
        size: settings.diSize,
        style: settings.diStyle,
        plain: settings.diPlain,
        glass: settings.diGlass,
        colorMode: settings.diColorMode,
        glow: settings.diGlow,
        cardMode: settings.diCardMode,
        coverShape: settings.diCoverShape,
        touchAction: settings.diTouch,
        offsetY: settings.diOffsetY ?? 12,
        opacity: settings.diOpacity ?? 96,
        showProgress: settings.diShowProgress ?? true,
        showBars: settings.diShowBars ?? true,
        accentColor: settings.diAccentColor || '#1ed760',
        positionSec: currentTimeRef.current,
        playbackRate: settings.pbSpeed || 1,
      });
      if (!cancelled && res && typeof res.overlayGranted === 'boolean') {
        setOverlayPermissionMissing(!res.overlayGranted);
      }
    };
    void sync();

    const posTimer =
      isPlaying && currentTrack && isNativeOverlaySupported()
        ? window.setInterval(() => {
            void sync();
          }, 5000)
        : null;

    return () => {
      cancelled = true;
      if (posTimer !== null) window.clearInterval(posTimer);
    };
  }, [
    settings.diEnabled,
    currentTrack,
    isPlaying,
    settings.diCapsuleText,
    settings.diSize,
    settings.diStyle,
    settings.diPlain,
    settings.diGlass,
    settings.diColorMode,
    settings.diGlow,
    settings.diCardMode,
    settings.diCoverShape,
    settings.diTouch,
    settings.diOffsetY,
    settings.diOpacity,
    settings.diShowProgress,
    settings.diShowBars,
    settings.diAccentColor,
    settings.pbSpeed,
  ]);

  // In-app Update Checker (checks /api/app-version on backend, falls back to /api/app/version and /version.json)
  const checkForAppUpdates = useCallback(
    async (manual = false) => {
      setUpdateChecking(true);
      try {
        const base = getApiBaseUrl();
        const originPrefix = base ? base.replace(/\/+$/, '') : '';
        const candidates = [
          originPrefix ? `${originPrefix}/api/app-version` : '/api/app-version',
          originPrefix ? `${originPrefix}/api/app/version` : '/api/app/version',
          '/version.json',
        ];
        let data: RemoteVersionManifest | null = null;
        for (const url of candidates) {
          try {
            const res = await fetch(url, { credentials: 'omit', cache: 'no-store' });
            if (!res.ok) continue;
            const parsed = (await res.json()) as RemoteVersionManifest;
            if (parsed && (typeof parsed.version === 'string' || typeof parsed.versionCode === 'number')) {
              data = {
                ...parsed,
                versionCode: Number(parsed.versionCode) || 0,
              };
              break;
            }
          } catch {
            // try next fallback source
          }
        }
        if (data) {
          setRemoteVersion(data);
          setUpdateLastCheckedAt(
            new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          );
          if (manual) {
            if (isUpdateAvailable(data)) {
              showToast(`Pembaruan Zynova v${data.version} tersedia!`);
            } else {
              showToast(`Zynova sudah versi terbaru (v${APP_VERSION})`);
            }
          }
        } else if (manual) {
          showToast('Belum bisa memeriksa pembaruan — coba lagi nanti.');
        }
      } catch {
        if (manual) showToast('Gagal terhubung ke server pembaruan.');
      } finally {
        setUpdateChecking(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      void checkForAppUpdates(false);
    }, 2400);
    return () => window.clearTimeout(t);
  }, [checkForAppUpdates]);

  // Auto-open Dengar Bersama if launched via ?room=CODE (&key=INVITE_KEY) link
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('room');
      const k = (params.get('key') || '').trim().slice(0, 64);
      if (p) {
        const clean = normalizeRoomCode(p);
        if (clean) {
          setRoomCode(clean);
          setRoomInviteKey(k);
          setRoomError(null);
          setSheet({ type: 'room' });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Connect real-time Listen Together client while room sheet is open (or keep synced when joined)
  useEffect(() => {
    const unsubSnap = listenRoomClient.onSnapshot((snap) => {
      setRoomSnapshot(snap);
      setRoomError(null);
      if (snap.code) {
        setRoomCode((prev) => (prev === snap.code ? prev : snap.code));
      }
    });
    const unsubStatus = listenRoomClient.onStatus((st) => {
      setRoomConnStatus(st);
    });
    const unsubError = listenRoomClient.onError((err) => {
      setRoomError(err);
      showToast(err.message);
    });
    return () => {
      unsubSnap();
      unsubStatus();
      unsubError();
    };
  }, [showToast]);

  useEffect(() => {
    if (sheet?.type === 'room' || sheet?.type === 'globalChat') {
      listenRoomClient.join(roomCode, settings.profileName || 'Pendengar Zynova', {
        inviteKey: roomInviteKey || undefined,
        avatar: settings.profileAvatar || authUser?.photoURL || undefined,
      });
    }
  }, [sheet?.type, roomCode, roomInviteKey, settings.profileName, settings.profileAvatar, authUser?.photoURL]);

  const handleFollowRoomTrack = useCallback(
    (rt: RoomTrackSnapshot, posSec: number, shouldPlay: boolean) => {
      isRemoteRoomSyncRef.current = true;
      lastRoomTrackSyncedIdRef.current = rt.id;
      const existing = allKnownTracks.find((t) => t.id === rt.id);
      const rawUrl = existing?.audioUrl || rt.audioUrl || '';
      const normalizedRaw = rawUrl ? normalizeFullStreamUrl(rawUrl) || rawUrl : '';
      const resolvedUrl = normalizedRaw ? resolveStreamUrl(normalizedRaw) : undefined;
      const trackToPlay: Track = existing
        ? {
            ...existing,
            audioUrl: resolvedUrl || existing.audioUrl,
            fullResolved: resolvedUrl
              ? !isPreviewAudioUrl(resolvedUrl) && isFullAudioUrl(resolvedUrl)
              : existing.fullResolved,
          }
        : {
            id: rt.id,
            title: rt.title,
            artist: rt.artist,
            mood: 'Dengar Bersama',
            duration: rt.duration || 180,
            c1: rt.c1 || '#1ed760',
            c2: rt.c2 || '#0ea5e9',
            shape: 'wave',
            cover: rt.cover || '',
            tag: 'campur',
            synth: { bpm: 112, root: 220, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
            lyrics: [],
            audioUrl: resolvedUrl,
            fullResolved: Boolean(
              resolvedUrl && !isPreviewAudioUrl(resolvedUrl) && isFullAudioUrl(resolvedUrl)
            ),
          };

      setTracks((prev) => (prev.some((t) => t.id === trackToPlay.id) ? prev : [trackToPlay, ...prev]));
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: trackToPlay.id,
        queue: prev.queue.includes(trackToPlay.id) ? prev.queue : [trackToPlay.id, ...prev.queue],
      }));
      setNowPlayingSource(`Ruang ${roomCode}`);
      if (shouldPlay) {
        audioEngine.unlockAudio();
        setIsPlaying(true);
        startTrackAndResolveFull(trackToPlay, false, posSec);
      } else {
        setIsPlaying(false);
        audioEngine.stop();
        setCurrentTime(posSec);
      }
      showToast(
        shouldPlay ? `Memutar lagu ruang: ${rt.title}` : `Dijeda: ${rt.title}`
      );
      window.setTimeout(() => {
        isRemoteRoomSyncRef.current = false;
      }, 1200);
    },
    [allKnownTracks, roomCode, startTrackAndResolveFull, showToast]
  );

  // Auto-follow incoming room track changes when Auto-Sync is ON
  useEffect(() => {
    if (!roomAutoSync || sheet?.type !== 'room' || !roomSnapshot?.playback?.track) return;
    if (isRemoteRoomSyncRef.current) return;
    const rt = roomSnapshot.playback.track;
    if (
      lastRoomTrackSyncedIdRef.current !== rt.id &&
      roomSnapshot.playback.updatedBy &&
      roomSnapshot.playback.updatedBy !== (settings.profileName || 'Pendengar Zynova')
    ) {
      const livePos = computeLiveRoomPosition(roomSnapshot.playback, listenRoomClient.serverOffsetMs);
      handleFollowRoomTrack(rt, livePos, Boolean(roomSnapshot.playback.isPlaying));
    }
  }, [roomAutoSync, sheet?.type, roomSnapshot, settings.profileName, handleFollowRoomTrack]);

  const handleBroadcastCurrentTrack = useCallback(() => {
    if (!currentTrack) {
      showToast('Putar lagu dulu untuk dibagikan ke ruang');
      return;
    }
    lastRoomTrackSyncedIdRef.current = currentTrack.id;
    void listenRoomClient
      .syncPlayback({
        track: toRoomTrackSnapshot(currentTrack),
        isPlaying: true,
        positionSec: currentTimeRef.current,
      })
      .then((ok) => {
        showToast(
          ok
            ? `Lagu "${currentTrack.title}" disiarkan ke ruang ${roomCode}`
            : 'Gagal menyiarkan lagu — cek koneksi server'
        );
      });
  }, [currentTrack, roomCode, showToast]);

  const handleToggleRoomPlayback = useCallback(() => {
    const rt = roomSnapshot?.playback?.track;
    if (!rt) return;
    const sameTrack = currentTrack?.id === rt.id;
    if (sameTrack && isPlaying) {
      setIsPlaying(false);
      audioEngine.stop();
      void listenRoomClient.syncPlayback({
        track: rt,
        isPlaying: false,
        positionSec: currentTimeRef.current,
      });
    } else {
      const livePos = computeLiveRoomPosition(roomSnapshot.playback, listenRoomClient.serverOffsetMs);
      handleFollowRoomTrack(rt, sameTrack ? currentTimeRef.current : livePos, true);
      void listenRoomClient.syncPlayback({
        track: rt,
        isPlaying: true,
        positionSec: sameTrack ? currentTimeRef.current : livePos,
      });
    }
  }, [roomSnapshot?.playback, currentTrack?.id, isPlaying, handleFollowRoomTrack]);

  const handleSelectAndBroadcastTrack = useCallback(
    (track: Track) => {
      audioEngine.unlockAudio();
      const rawUrl = track.audioUrl ? normalizeFullStreamUrl(track.audioUrl) || track.audioUrl : '';
      const resolvedUrl = rawUrl ? resolveStreamUrl(rawUrl) : undefined;
      const normalized: Track = {
        ...track,
        audioUrl: resolvedUrl,
        fullResolved: Boolean(
          resolvedUrl && !isPreviewAudioUrl(resolvedUrl) && isFullAudioUrl(resolvedUrl)
        ),
      };
      lastRoomTrackSyncedIdRef.current = normalized.id;
      isRemoteRoomSyncRef.current = true;
      setTracks((prev) => (prev.some((t) => t.id === normalized.id) ? prev : [normalized, ...prev]));
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: normalized.id,
        queue: prev.queue.includes(normalized.id) ? prev.queue : [normalized.id, ...prev.queue],
      }));
      setNowPlayingSource(`Ruang ${roomCode}`);
      setIsPlaying(true);
      startTrackAndResolveFull(normalized, true, 0);
      void listenRoomClient
        .syncPlayback({
          track: toRoomTrackSnapshot(normalized),
          isPlaying: true,
          positionSec: 0,
        })
        .then((ok) => {
          showToast(
            ok
              ? `Memutar & menyiarkan "${normalized.title}"`
              : `Memutar "${normalized.title}" secara lokal`
          );
        });
      window.setTimeout(() => {
        isRemoteRoomSyncRef.current = false;
      }, 1200);
    },
    [roomCode, startTrackAndResolveFull, showToast]
  );

  useEffect(() => {
    if (!isNativeOverlaySupported()) return;
    checkOverlayPermission()
      .then((granted) => setOverlayPermissionMissing(!granted))
      .catch(() => {});
    const unsubPerm = subscribeNativeOverlayPermissionChange((granted) => {
      setOverlayPermissionMissing(!granted);
      if (granted) setOverlayPromptDismissed(false);
    });
    const onFocus = () => {
      checkOverlayPermission()
        .then((granted) => setOverlayPermissionMissing(!granted))
        .catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsubPerm();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    return subscribeNativeDynamicIslandActions((action) => {
      if (action === 'toggle') togglePlay();
      else if (action === 'play') {
        if (!isPlayingRef.current) togglePlay();
      } else if (action === 'pause') {
        if (isPlayingRef.current) pauseTrack();
      } else if (action === 'prev') prevTrack();
      else if (action === 'next') nextTrack();
      else if (action.startsWith('seek:')) {
        const ms = Number(action.slice(5));
        if (isFinite(ms) && ms >= 0) {
          const sec = ms / 1000;
          audioEngine.seekHtmlAudio(sec);
          setCurrentTime(sec);
        }
      }
    });
  }, [togglePlay, pauseTrack, prevTrack, nextTrack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && currentTrack) {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        nextTrack();
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        prevTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTrack, togglePlay, nextTrack, prevTrack]);

  // Playback timer loop (synced to real audio time when streaming + A-B Loop support)
  useEffect(() => {
    if (!isPlaying || !currentTrack) {
      cancelAnimationFrame(rafRef.current);
      return;
    }
    lastFrameRef.current = performance.now();
    let lastUiSync = 0;
    const tick = (now: number) => {
      const realDt = (now - lastFrameRef.current) / 1000;
      const dt = realDt * (settings.pbSpeed || 1);
      lastFrameRef.current = now;
      listenAccumRef.current += realDt;
      if (listenAccumRef.current >= 1) {
        const whole = Math.floor(listenAccumRef.current);
        listenAccumRef.current -= whole;
        setPlayerState((prev) => ({ ...prev, todayListenSec: prev.todayListenSec + whole }));
      }
      const mediaTime = audioEngine.getHtmlAudioTime();
      const usingRealAudio = audioEngine.isUsingHtmlAudio();
      const curTimeNow =
        mediaTime !== null
          ? mediaTime
          : usingRealAudio
          ? currentTimeRef.current
          : currentTimeRef.current + dt;

      // Dual-deck Gapless Preload & Real Audio Crossfade trigger
      if (
        mediaTime !== null &&
        currentTrack.duration > 12 &&
        playerState.repeat !== 'one' &&
        (loopA === null || loopB === null) &&
        !playerState.shuffle &&
        queueTracks.length > 1
      ) {
        const idx = queueTracks.findIndex((t) => t.id === currentTrack.id);
        const isLastAndStop =
          playerState.repeat === 'off' &&
          settings.pbEndQueue === 'Berhenti' &&
          idx === queueTracks.length - 1;
        if (!isLastAndStop && idx >= 0) {
          const nextTr = queueTracks[(idx + 1) % queueTracks.length];
          const remaining = currentTrack.duration - curTimeNow;
          const fadeSec = audioEngine.getCrossfadeSec();
          const isNextFullReady = Boolean(
            nextTr?.audioUrl &&
              !isPreviewAudioUrl(nextTr.audioUrl) &&
              (nextTr.fullResolved || isFullAudioUrl(nextTr.audioUrl))
          );

          if (nextTr && !isNextFullReady && remaining <= 16 && remaining > 1) {
            const preKey = `${currentTrack.id}:${nextTr.id}`;
            if (preResolvedNextKeyRef.current !== preKey) {
              preResolvedNextKeyRef.current = preKey;
              void resolveFullTrackAudio(nextTr).then((res) => {
                if (res?.streamUrl && !isPreviewAudioUrl(res.streamUrl)) {
                  applyFullAudioToTrack(nextTr.id, res);
                }
              });
            }
          }

          if (
            nextTr &&
            isNextFullReady &&
            (fadeSec > 0 || settings.pbGapless) &&
            remaining <= 14 &&
            remaining > Math.max(0.5, fadeSec) &&
            gaplessPreloadedForIdRef.current !== currentTrack.id
          ) {
            gaplessPreloadedForIdRef.current = currentTrack.id;
            audioEngine.preloadNext(nextTr);
          }

          if (
            fadeSec > 0 &&
            nextTr &&
            isNextFullReady &&
            currentTrack.audioUrl &&
            remaining <= fadeSec &&
            remaining > 0.15 &&
            crossfadedFromIdRef.current !== currentTrack.id
          ) {
            crossfadedFromIdRef.current = currentTrack.id;
            if (audioEngine.crossfadeTo(nextTr, fadeSec)) {
              activeTrackIdRef.current = nextTr.id;
              gaplessPreloadedForIdRef.current = null;
              recordRecentTrack(nextTr);
              setCurrentTime(0);
              setPlayerState((prev) => ({
                ...prev,
                currentTrackId: nextTr.id,
                history: [nextTr.id, ...prev.history.filter((id) => id !== nextTr.id)].slice(0, 12),
                playCounts: {
                  ...(prev.playCounts || {}),
                  [nextTr.id]: ((prev.playCounts || {})[nextTr.id] || 0) + 1,
                },
              }));
              rafRef.current = requestAnimationFrame(tick);
              return;
            }
          }
        }
      }

      // Update React UI clock at ~8fps instead of 60fps to eliminate tap/scroll lag across the entire app
      if (now - lastUiSync >= 125) {
        lastUiSync = now;
        setCurrentTime((prev) => {
          const next = mediaTime !== null ? mediaTime : usingRealAudio ? prev : curTimeNow;
          // Enforce A-B Loop cleanly
          if (loopA !== null && loopB !== null && loopB > loopA + 0.5 && next >= loopB) {
            audioEngine.seekHtmlAudio(loopA);
            currentTimeRef.current = loopA;
            return loopA;
          }
          // Real audio/HLS streams rely on native 'ended' callback; synth fallback advances here
          if (mediaTime === null && next >= currentTrack.duration) {
            if (playerState.repeat === 'one') {
              currentTimeRef.current = 0;
              return 0;
            }
            if (
              playerState.repeat === 'off' &&
              !playerState.shuffle &&
              settings.pbEndQueue === 'Berhenti' &&
              queueTracks[queueTracks.length - 1]?.id === currentTrack.id
            ) {
              pauseTrack();
              currentTimeRef.current = 0;
              return 0;
            }
            window.setTimeout(() => nextTrack(), 0);
            currentTimeRef.current = 0;
            return 0;
          }
          currentTimeRef.current = next;
          return next;
        });
      } else if (mediaTime === null && !usingRealAudio) {
        currentTimeRef.current = curTimeNow;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    isPlaying,
    currentTrack,
    playerState.repeat,
    playerState.shuffle,
    settings.pbEndQueue,
    settings.pbSpeed,
    settings.pbGapless,
    queueTracks,
    loopA,
    loopB,
    nextTrack,
    pauseTrack,
    recordRecentTrack,
    applyFullAudioToTrack,
  ]);

  const toggleLove = useCallback(
    (trackId?: string) => {
      const tid = trackId || currentTrack?.id;
      if (!tid) return;
      setPlayerState((prev) => {
        const exists = prev.likes.includes(tid);
        const likes = exists ? prev.likes.filter((id) => id !== tid) : [...prev.likes, tid];
        showToast(exists ? 'Dihapus dari Favorit' : 'Ditambahkan ke Favorit');
        return { ...prev, likes };
      });
    },
    [currentTrack, showToast]
  );

  // Unified Link Import: supports YouTube Music, YouTube, Spotify, SoundCloud, or any direct music/audio link
  const handleImportUniversalLink = async () => {
    const raw = importUrl.trim();
    if (!raw) {
      showToast('Tempel link YouTube Music, Spotify, atau URL musik terlebih dahulu');
      return;
    }

    setImportingSpotify(true);
    const zynovaRef = extractZynovaShareRef(raw);
    if (zynovaRef) {
      const shared = await resolveZynovaShareRef(zynovaRef);
      setImportingSpotify(false);
      if (!shared) {
        showToast('Tautan playlist Zynova tidak ditemukan atau sudah kedaluwarsa.');
        return;
      }
      const nextName = customPlTitle.trim() || shared.playlist.name;
      const finalPl: Playlist = { ...shared.playlist, name: nextName };
      setTracks((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const fresh = shared.tracks.filter((t) => !existingIds.has(t.id));
        return [...fresh, ...prev];
      });
      setPlaylists((prev) => [finalPl, ...prev]);
      setImportUrl('');
      setCustomPlTitle('');
      setSheet(null);
      setSelectedPlaylistId(finalPl.id);
      setSubPage('playlist');
      showToast(`Playlist Zynova "${finalPl.name}" (${shared.tracks.length} lagu) disimpan!`);
      return;
    }

    const extracted = await extractUniversalMusicLink(raw);
    setImportingSpotify(false);

    if (!extracted || extracted.tracks.length === 0) {
      showToast('Gagal membaca link musik. Pastikan URL publik dan valid.');
      return;
    }

    const name =
      customPlTitle.trim() ||
      extracted.name?.trim() ||
      (extracted.sourceKind === 'youtube'
        ? 'YouTube Music'
        : extracted.sourceKind === 'spotify'
        ? 'Spotify Playlist'
        : 'Musik Tautan');
    const cover = extracted.cover || extracted.tracks.find((t) => t.cover)?.cover || '';
    const uniqueById = new Map<string, Track>();
    for (const tr of extracted.tracks) {
      if (!uniqueById.has(tr.id)) {
        uniqueById.set(tr.id, {
          ...tr,
          cover: tr.cover || cover || createCoverDataUri(tr.title, tr.c1, tr.c2, tr.shape),
        });
      }
    }
    const preparedTracks = Array.from(uniqueById.values());

    setTracks((prev) => {
      const incomingMap = new Map(preparedTracks.map((t) => [t.id, t]));
      const updatedExisting = prev.map((existing) => {
        const inc = incomingMap.get(existing.id);
        if (!inc) return existing;
        const existingIsFallback =
          !existing.cover || existing.cover.startsWith('data:') || existing.cover === cover;
        const incomingIsBetter =
          Boolean(inc.cover) && !inc.cover.startsWith('data:') && inc.cover !== cover;
        return existingIsFallback && incomingIsBetter
          ? { ...existing, cover: inc.cover }
          : existing;
      });
      const existingIds = new Set(prev.map((t) => t.id));
      const fresh = preparedTracks.filter((t) => !existingIds.has(t.id));
      return [...fresh, ...updatedExisting];
    });

    if (extracted.pendingCoverItems && extracted.pendingCoverItems.length > 0) {
      hydrateSpotifyCovers(extracted.pendingCoverItems);
    }

    const trackIds = preparedTracks.map((t) => t.id);
    const newPlId = `${extracted.sourceKind}-${Date.now()}`;
    if (extracted.pendingCoverItems && extracted.pendingCoverItems.length > 0) {
      autoUpgradedSpotifyRef.current.add(`covers:${newPlId}`);
    }

    if (preparedTracks.length === 1 && (extracted.type === 'video' || extracted.type === 'track')) {
      // Single song / video link: add to Library AND start playing immediately
      const single = preparedTracks[0];
      setImportUrl('');
      setCustomPlTitle('');
      setSheet(null);
      setActiveShelfTracks([single]);
      setPreviewTrack(single);
      setPlayerState((prev) => ({
        ...prev,
        currentTrackId: single.id,
        queue: [single.id, ...prev.queue.filter((id) => id !== single.id)],
      }));
      setNowPlayingSource(extracted.sourceKind === 'youtube' ? 'YouTube Music' : 'Tautan Musik');
      setNowPlayingOpen(true);
      setIsPlaying(true);
      startTrackAndResolveFull(single, true, 0);
      showToast(`Memutar "${single.title}" dari ${extracted.sourceKind === 'youtube' ? 'YouTube Music' : extracted.sourceKind === 'spotify' ? 'Spotify' : 'Link'}!`);
      return;
    }

    const newPlaylist: Playlist = {
      id: newPlId,
      name,
      countDisplay: trackIds.length,
      pinned: true,
      trackIds,
      spotifyUrl: extracted.url,
      spotifyEmbedUrl: extracted.embedUrl,
      spotifyType: extracted.type === 'album' ? 'album' : extracted.type === 'video' ? 'track' : 'playlist',
      cover,
    };

    setPlaylists((prev) => [newPlaylist, ...prev]);
    setPlayerState((prev) => ({
      ...prev,
      queue: prev.queue.length ? prev.queue : trackIds,
    }));
    setImportUrl('');
    setCustomPlTitle('');
    setSheet(null);
    setSelectedPlaylistId(newPlId);
    setSubPage('playlist');
    if (extracted.totalTracks && extracted.totalTracks > trackIds.length) {
      showToast(`"${name}": ${trackIds.length} dari ${extracted.totalTracks} lagu diimpor`);
    } else {
      showToast(`"${name}" (${trackIds.length} lagu) berhasil disimpan!`);
    }
  };

  const [renameInput, setRenameInput] = useState('');

  const handleSharePlaylist = useCallback(
    async (pl: Playlist) => {
      const trackCount = pl.trackIds.length;
      showToast('Membuat tautan playlist Zynova...');
      const shareUrl = await createZynovaShareLink(
        pl,
        allKnownTracks,
        settings.profileName || 'Pengguna Zynova'
      );
      const text = `Dengarkan playlist "${pl.name}" (${trackCount} lagu) di Zynova: ${shareUrl}`;
      if (typeof navigator !== 'undefined' && navigator.share) {
        navigator
          .share({ title: pl.name, text, url: shareUrl })
          .catch(() => {
            navigator.clipboard?.writeText(shareUrl).catch(() => {});
            showToast('Tautan playlist Zynova disalin!');
          });
      } else {
        navigator.clipboard?.writeText(shareUrl).catch(() => {});
        showToast('Tautan playlist Zynova disalin!');
      }
    },
    [allKnownTracks, settings.profileName, showToast]
  );

  // Open incoming shared Zynova playlist links (?zpl=<id> or #zpl=<encoded>) automatically
  const handledShareRef = useRef(false);
  useEffect(() => {
    if (handledShareRef.current || typeof window === 'undefined') return;
    const ref = extractZynovaShareRef(window.location.href);
    if (!ref) return;
    handledShareRef.current = true;
    void resolveZynovaShareRef(ref).then((shared) => {
      if (!shared) {
        showToast('Tautan playlist Zynova tidak ditemukan');
        return;
      }
      setTracks((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const fresh = shared.tracks.filter((t) => !existingIds.has(t.id));
        return [...fresh, ...prev];
      });
      setPlaylists((prev) => [shared.playlist, ...prev]);
      setSelectedPlaylistId(shared.playlist.id);
      setSubPage('playlist');
      showToast(`Playlist "${shared.playlist.name}" (${shared.tracks.length} lagu) dibuka!`);
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore
      }
    });
  }, [showToast]);

  const [loadingCommunityId, setLoadingCommunityId] = useState<string | null>(null);
  const expandedCommunityCacheRef = useRef<Map<string, Track[]>>(new Map());

  const expandCommunityPlaylist = useCallback(
    async (pl: Playlist): Promise<Track[]> => {
      const cached = expandedCommunityCacheRef.current.get(pl.id);
      if (cached && cached.length >= 50) return cached;
      const baseTracks = pl.trackIds
        .map((id) => POPULAR_TRACKS.find((t) => t.id === id) || allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      const queries =
        pl.seedQueries && pl.seedQueries.length > 0
          ? pl.seedQueries
          : pl.seedQuery
          ? [pl.seedQuery]
          : [];
      if (queries.length === 0) return baseTracks;
      const expanded = await loadCommunityPlaylistTracks(pl.id, queries, baseTracks, pl.targetCount || 100);
      if (expanded.length > 0) {
        expandedCommunityCacheRef.current.set(pl.id, expanded);
      }
      return expanded;
    },
    [allKnownTracks]
  );

  const handleOpenHomePlaylist = useCallback(
    async (pl: Playlist) => {
      const existing = playlists.find(
        (p) => p.id === pl.id || p.name.toLowerCase() === pl.name.toLowerCase()
      );
      if (existing) {
        setPreviewPlaylist(null);
        setSelectedPlaylistId(existing.id);
        setSubPage('playlist');
        return;
      }

      const cached = expandedCommunityCacheRef.current.get(pl.id);
      if (cached && cached.length > 0) {
        setPreviewPlaylistTracks((prev) => {
          const ids = new Set(prev.map((t) => t.id));
          const additions = cached.filter((t) => !ids.has(t.id));
          return additions.length > 0 ? [...additions, ...prev] : prev;
        });
        setPreviewPlaylist({
          ...pl,
          trackIds: cached.map((t) => t.id),
          countDisplay: cached.length,
        });
        setSelectedPlaylistId(pl.id);
        setSubPage('playlist');
        return;
      }

      setPreviewPlaylist(pl);
      setSelectedPlaylistId(pl.id);
      setSubPage('playlist');

      const hasSeed = Boolean(pl.seedQueries?.length || pl.seedQuery);
      if (hasSeed && pl.trackIds.length < 50) {
        setLoadingCommunityId(pl.id);
        try {
          const expanded = await expandCommunityPlaylist(pl);
          if (expanded.length > 0) {
            setPreviewPlaylistTracks((prev) => {
              const ids = new Set(prev.map((t) => t.id));
              const additions = expanded.filter((t) => !ids.has(t.id));
              return additions.length > 0 ? [...additions, ...prev] : prev;
            });
            setPreviewPlaylist((cur) =>
              cur && cur.id === pl.id
                ? {
                    ...cur,
                    trackIds: expanded.map((t) => t.id),
                    countDisplay: expanded.length,
                  }
                : cur
            );
          }
        } finally {
          setLoadingCommunityId((prev) => (prev === pl.id ? null : prev));
        }
      }
    },
    [playlists, expandCommunityPlaylist]
  );

  const handleSaveCommunityPlaylist = useCallback(
    async (pl: Playlist) => {
      const existing = playlists.find(
        (p) => p.id === pl.id || p.name.toLowerCase() === pl.name.toLowerCase()
      );
      if (existing && (existing.trackIds.length >= 50 || (!pl.seedQuery && !pl.seedQueries?.length))) {
        setPreviewPlaylist(null);
        setSelectedPlaylistId(existing.id);
        setSubPage('playlist');
        return;
      }
      const cached = expandedCommunityCacheRef.current.get(pl.id);
      if (cached && cached.length >= 50) {
        const newPl: Playlist = {
          ...(existing || pl),
          id: existing ? existing.id : pl.id,
          seedQuery: pl.seedQuery || existing?.seedQuery,
          seedQueries: pl.seedQueries || existing?.seedQueries,
          targetCount: pl.targetCount || existing?.targetCount,
          trackIds: cached.map((t) => t.id),
          countDisplay: cached.length,
          pinned: existing ? existing.pinned : false,
        };
        setTracks((prev) => {
          const ids = new Set(prev.map((t) => t.id));
          return [...cached.filter((t) => !ids.has(t.id)), ...prev];
        });
        setPlaylists((prev) =>
          existing ? prev.map((p) => (p.id === existing.id ? newPl : p)) : [newPl, ...prev]
        );
        setPreviewPlaylist(null);
        setSelectedPlaylistId(newPl.id);
        setSubPage('playlist');
        showToast(`"${newPl.name}" (${cached.length} lagu) siap di Pustaka!`);
        return;
      }
      setLoadingCommunityId(pl.id);
      showToast(
        existing
          ? `Memperbanyak lagu "${pl.name}" menjadi 50-100+ lagu...`
          : `Memuat ${pl.targetCount || 100}+ lagu "${pl.name}"...`
      );
      try {
        const finalTracks = await expandCommunityPlaylist(pl);
        const newPl: Playlist = {
          ...(existing || pl),
          id: existing ? existing.id : pl.id,
          seedQuery: pl.seedQuery || existing?.seedQuery,
          seedQueries: pl.seedQueries || existing?.seedQueries,
          targetCount: pl.targetCount || existing?.targetCount,
          trackIds: finalTracks.map((t) => t.id),
          countDisplay: finalTracks.length,
          pinned: existing ? existing.pinned : false,
        };
        setTracks((prev) => {
          const ids = new Set(prev.map((t) => t.id));
          return [...finalTracks.filter((t) => !ids.has(t.id)), ...prev];
        });
        setPlaylists((prev) =>
          existing
            ? prev.map((p) => (p.id === existing.id ? newPl : p))
            : [newPl, ...prev]
        );
        setPreviewPlaylist(null);
        setSelectedPlaylistId(newPl.id);
        setSubPage('playlist');
        showToast(`"${newPl.name}" (${finalTracks.length} lagu) siap di Pustaka!`);
      } finally {
        setLoadingCommunityId((prev) => (prev === pl.id ? null : prev));
      }
    },
    [playlists, expandCommunityPlaylist, showToast]
  );

  const handlePlayHomePlaylist = useCallback(
    async (pl: Playlist, shuf: boolean) => {
      const livePl = playlists.find((p) => p.id === pl.id) || pl;
      const baseTracks = livePl.trackIds
        .map((id) => POPULAR_TRACKS.find((t) => t.id === id) || allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      const hasSeed = Boolean(livePl.seedQueries?.length || livePl.seedQuery);
      let list = baseTracks;
      if (hasSeed && baseTracks.length < 50) {
        setLoadingCommunityId(pl.id);
        showToast(`Memuat ${livePl.targetCount || 100}+ lagu "${livePl.name}"...`);
        try {
          const expanded = await expandCommunityPlaylist(livePl);
          if (expanded.length > 0) {
            list = expanded;
            setPreviewPlaylistTracks((prev) => {
              const ids = new Set(prev.map((t) => t.id));
              const additions = expanded.filter((t) => !ids.has(t.id));
              return additions.length > 0 ? [...additions, ...prev] : prev;
            });
            // If user already saved this playlist in Pustaka, upgrade its track count too
            if (playlists.some((p) => p.id === livePl.id)) {
              setTracks((prev) => {
                const ids = new Set(prev.map((t) => t.id));
                return [...expanded.filter((t) => !ids.has(t.id)), ...prev];
              });
              setPlaylists((prev) =>
                prev.map((p) =>
                  p.id === livePl.id
                    ? { ...p, trackIds: expanded.map((t) => t.id), countDisplay: expanded.length }
                    : p
                )
              );
            }
          }
        } finally {
          setLoadingCommunityId((prev) => (prev === pl.id ? null : prev));
        }
      }
      if (!list.length) list = POPULAR_TRACKS;
      if (!list.length) return;
      const first = shuf ? list[Math.floor(Math.random() * list.length)] : list[0];
      setPlayerState((prev) => ({ ...prev, shuffle: shuf }));
      playShelfTrack(first, list, livePl.name);
    },
    [playlists, allKnownTracks, expandCommunityPlaylist, playShelfTrack, showToast]
  );

  const handlePlayPlaylistNext = useCallback(
    (pl: Playlist) => {
      const plTracks = pl.trackIds
        .map((id) => allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      if (!plTracks.length) {
        showToast('Playlist belum memiliki lagu');
        return;
      }
      const idSet = new Set(plTracks.map((t) => t.id));
      const trackIds = plTracks.map((t) => t.id);
      const curId = playerState.currentTrackId;

      if (activeShelfTracks.length > 0 && activeShelfTracks.some((t) => t.id === curId)) {
        setActiveShelfTracks((prev) => {
          const keepCurrent = idSet.has(curId);
          const cleaned = prev.filter((t) => (keepCurrent ? t.id === curId || !idSet.has(t.id) : !idSet.has(t.id)));
          const toInsert = keepCurrent ? plTracks.filter((t) => t.id !== curId) : plTracks;
          const curIdx = cleaned.findIndex((t) => t.id === curId);
          const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
          cleaned.splice(insertAt, 0, ...toInsert);
          return cleaned;
        });
      }

      setPlayerState((prev) => {
        const base = prev.queue.length ? [...prev.queue] : tracks.map((t) => t.id);
        const keepCurrent = Boolean(prev.currentTrackId && idSet.has(prev.currentTrackId));
        const cleaned = base.filter((id) => (keepCurrent ? id === prev.currentTrackId || !idSet.has(id) : !idSet.has(id)));
        const toInsert = keepCurrent ? trackIds.filter((id) => id !== prev.currentTrackId) : trackIds;
        const curIdx = cleaned.indexOf(prev.currentTrackId);
        const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
        cleaned.splice(insertAt, 0, ...toInsert);
        return { ...prev, queue: cleaned };
      });
      showToast(`"${pl.name}" (${plTracks.length} lagu) diselipkan ke antrean`);
    },
    [allKnownTracks, playerState.currentTrackId, activeShelfTracks, tracks, showToast]
  );

  const handleAddPlaylistToQueue = useCallback(
    (pl: Playlist) => {
      const plTracks = pl.trackIds
        .map((id) => allKnownTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      if (!plTracks.length) {
        showToast('Playlist belum memiliki lagu');
        return;
      }
      const idSet = new Set(plTracks.map((t) => t.id));
      const trackIds = plTracks.map((t) => t.id);
      const curId = playerState.currentTrackId;

      if (activeShelfTracks.length > 0 && activeShelfTracks.some((t) => t.id === curId)) {
        setActiveShelfTracks((prev) => {
          const keepCurrent = idSet.has(curId);
          const cleaned = prev.filter((t) => (keepCurrent ? t.id === curId || !idSet.has(t.id) : !idSet.has(t.id)));
          const toAppend = keepCurrent ? plTracks.filter((t) => t.id !== curId) : plTracks;
          return [...cleaned, ...toAppend];
        });
      }

      setPlayerState((prev) => {
        const base = prev.queue.length ? [...prev.queue] : tracks.map((t) => t.id);
        const keepCurrent = Boolean(prev.currentTrackId && idSet.has(prev.currentTrackId));
        const cleaned = base.filter((id) => (keepCurrent ? id === prev.currentTrackId || !idSet.has(id) : !idSet.has(id)));
        const toAppend = keepCurrent ? trackIds.filter((id) => id !== prev.currentTrackId) : trackIds;
        return { ...prev, queue: [...cleaned, ...toAppend] };
      });
      showToast(`"${pl.name}" (${plTracks.length} lagu) ditambahkan di akhir antrean`);
    },
    [allKnownTracks, playerState.currentTrackId, activeShelfTracks, tracks, showToast]
  );

  // Upgrade existing / legacy imported playlist (Spotify, YouTube Music, SoundCloud, Apple Music) into full native Zynova tracks
  const handleUpgradeSpotifyPlaylist = useCallback(
    async (playlistId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl?.spotifyUrl) return;
      setUpgradingSpotifyId(playlistId);
      try {
        const extracted = await extractUniversalMusicLink(pl.spotifyUrl);
        if (!extracted || extracted.tracks.length === 0) {
          showToast('Playlist belum bisa dimuat — pastikan tautan bersifat publik');
          return;
        }
        const fallbackCover = extracted.cover || pl.cover || '';
        const preparedTracks = extracted.tracks.map((tr) => ({
          ...tr,
          cover: tr.cover || fallbackCover || createCoverDataUri(tr.title, tr.c1, tr.c2, tr.shape),
        }));
        const ids = preparedTracks.map((t) => t.id);
        setTracks((prev) => {
          const incomingMap = new Map(preparedTracks.map((t) => [t.id, t]));
          const updatedExisting = prev.map((existing) => {
            const inc = incomingMap.get(existing.id);
            if (!inc) return existing;
            const existingIsFallback =
              !existing.cover || existing.cover.startsWith('data:') || existing.cover === fallbackCover;
            const incomingIsBetter =
              Boolean(inc.cover) && !inc.cover.startsWith('data:') && inc.cover !== fallbackCover;
            const nextAudio = !existing.fullResolved && inc.fullResolved && inc.audioUrl
              ? {
                  audioUrl: inc.audioUrl,
                  previewUrl: inc.previewUrl || existing.previewUrl,
                  duration: inc.duration || existing.duration,
                  fullResolved: true,
                  isPreviewOnly: false,
                }
              : {};
            return {
              ...existing,
              ...nextAudio,
              ...(existingIsFallback && incomingIsBetter ? { cover: inc.cover } : {}),
            };
          });
          const existingIds = new Set(prev.map((t) => t.id));
          const fresh = preparedTracks.filter((t) => !existingIds.has(t.id));
          return [...fresh, ...updatedExisting];
        });
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? {
                  ...p,
                  name: p.name && !/^YouTube Video|^music\.apple|^soundcloud/i.test(p.name) ? p.name : (extracted.name || p.name),
                  trackIds: ids,
                  countDisplay: ids.length,
                  cover: p.cover || extracted.cover,
                }
              : p
          )
        );
        if (extracted.pendingCoverItems && extracted.pendingCoverItems.length > 0) {
          autoUpgradedSpotifyRef.current.add(`covers:${playlistId}`);
          hydrateSpotifyCovers(extracted.pendingCoverItems);
        }
        if (extracted.totalTracks && extracted.totalTracks > ids.length) {
          showToast(`${ids.length} dari ${extracted.totalTracks} lagu berhasil dimuat!`);
        } else {
          showToast(`${ids.length} lagu berhasil dimuat & siap diputar penuh!`);
        }
      } finally {
        setUpgradingSpotifyId((prev) => (prev === playlistId ? null : prev));
      }
    },
    [playlists, showToast, hydrateSpotifyCovers]
  );

  // Auto-upgrade legacy empty or broken 1-track playlists, small community playlists (<50), and repair duplicate covers when opened
  useEffect(() => {
    if (subPage !== 'playlist' || !selectedPlaylistId) return;
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl) return;
    if ((pl.seedQueries?.length || pl.seedQuery) && pl.trackIds.length < 50) {
      const expandKey = `expand:${pl.id}`;
      if (!autoUpgradedSpotifyRef.current.has(expandKey)) {
        autoUpgradedSpotifyRef.current.add(expandKey);
        void handleSaveCommunityPlaylist(pl);
        return;
      }
    }
    if (!pl.spotifyUrl) return;
    const looksLikePlaylistUrl =
      /[?&]list=|\/playlist\/|\/sets\/|spotify\.link|spoti\.fi|\/album\//i.test(pl.spotifyUrl);
    if (pl.trackIds.length === 0 || (looksLikePlaylistUrl && pl.trackIds.length <= 1)) {
      if (autoUpgradedSpotifyRef.current.has(pl.id)) return;
      autoUpgradedSpotifyRef.current.add(pl.id);
      handleUpgradeSpotifyPlaylist(pl.id);
      return;
    }
    if (pl.spotifyType !== 'album' && pl.spotifyUrl.includes('spotify.com/playlist/')) {
      const repairKey = `covers:${pl.id}`;
      if (autoUpgradedSpotifyRef.current.has(repairKey)) return;
      const plTracks = pl.trackIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t && t.id.startsWith('sp-tr-')));
      const needsCover = plTracks.filter(
        (t) => !t.cover || t.cover.startsWith('data:') || (pl.cover && t.cover === pl.cover)
      );
      if (needsCover.length >= 2) {
        autoUpgradedSpotifyRef.current.add(repairKey);
        hydrateSpotifyCovers(
          needsCover.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
          }))
        );
      }
    }
  }, [subPage, selectedPlaylistId, playlists, tracks, handleUpgradeSpotifyPlaylist, handleSaveCommunityPlaylist, hydrateSpotifyCovers]);

  // Real Audio File (MP3/WAV/M4A/OGG) & CSV/M3U Import
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name)) {
      const audioUrl = URL.createObjectURL(file);
      const rawName = file.name.replace(/\.[^.]+$/, '');
      const parts = rawName.split(' - ');
      const artist = parts.length > 1 ? parts[0].trim() : 'Audio Perangkat';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawName.trim();
      const colors = ['#1ed760', '#2e77e6', '#f97316', '#8b5cf6'];
      const c1 = colors[tracks.length % colors.length];
      const newTrackId = `aud-${Date.now()}`;
      const newTrack: Track = {
        id: newTrackId,
        title: title || 'Lagu Impor',
        artist,
        mood: 'Audio Asli',
        duration: 180,
        c1,
        c2: '#101014',
        shape: 'wave',
        cover: createCoverDataUri(title || 'A', c1, '#101014', 'wave'),
        tag: 'baru',
        audioUrl,
        isCustom: true,
        synth: { bpm: 120, root: 220, scale: [0, 3, 5, 7, 10], wave: 'triangle' },
        lyrics: [
          { t: 0, text: `${title} — ${artist}` },
          { t: 45, text: 'File audio asli diputar langsung dari perangkat kamu' },
        ],
      };

      const probe = new Audio(audioUrl);
      probe.addEventListener('loadedmetadata', () => {
        if (isFinite(probe.duration) && probe.duration > 1) {
          setTracks((prev) =>
            prev.map((tr) => (tr.id === newTrackId ? { ...tr, duration: Math.round(probe.duration) } : tr))
          );
        }
      });

      setTracks((prev) => [newTrack, ...prev]);
      setPlayerState((prev) => ({
        ...prev,
        queue: [newTrackId, ...prev.queue],
        currentTrackId: newTrackId,
      }));
      setCurrentTime(0);
      setIsPlaying(true);
      audioEngine.start(newTrack, true, 0);
      showToast(`Memutar "${title}"`);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const newTracks: Track[] = [];
      const colors = ['#1ed760', '#2e77e6', '#f97316', '#8b5cf6'];

      lines.forEach((line, idx) => {
        if (line.startsWith('#EXTM3U')) return;
        let title = '';
        let artist = 'Impor Lokal';
        if (line.startsWith('#EXTINF:')) {
          const comma = line.indexOf(',');
          if (comma > -1) {
            const parts = line.slice(comma + 1).split(' - ');
            if (parts.length > 1) {
              artist = parts[0].trim();
              title = parts.slice(1).join(' - ').trim();
            } else {
              title = parts[0].trim();
            }
          }
        } else if (!line.startsWith('#')) {
          const cols = line.split(/[,;]/);
          if (idx === 0 && /title|judul/i.test(cols[0])) return;
          title = (cols[0] || '').trim();
          if (cols[1]) artist = cols[1].trim();
        }
        if (title) {
          const c1 = colors[idx % colors.length];
          newTracks.push({
            id: `imp-${Date.now()}-${idx}`,
            title,
            artist,
            mood: 'Impor',
            duration: 138,
            c1,
            c2: '#141416',
            shape: idx % 2 === 0 ? 'wave' : 'circle',
            cover: createCoverDataUri(title, c1, '#141416', idx % 2 === 0 ? 'wave' : 'circle'),
            tag: 'baru',
            isCustom: true,
            synth: {
              bpm: 96 + (idx % 3) * 10,
              root: 196 + (idx % 5) * 18,
              scale: [0, 3, 5, 7, 10],
              wave: 'triangle',
            },
            lyrics: [
              { t: 0, text: `${title} — ${artist}` },
              { t: 45, text: 'Trek hasil impor lokal Zynova' },
            ],
          });
        }
      });

      const plName = file.name.replace(/\.[^.]+$/, '');
      if (newTracks.length > 0) {
        setTracks((prev) => [...prev, ...newTracks]);
        const ids = newTracks.map((t) => t.id);
        setPlaylists((prev) => [
          { id: `pl-file-${Date.now()}`, name: plName, countDisplay: ids.length, pinned: false, trackIds: ids },
          ...prev,
        ]);
        showToast(`Impor ${ids.length} lagu dari ${file.name}`);
      } else {
        showToast('Tidak ada lagu terbaca dari file tersebut');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const progressPct = currentTrack
    ? Math.min(100, Math.max(0, (currentTime / Math.max(1, currentTrack.duration)) * 100))
    : 0;

  const switchMainTab = (tab: MainTab) => {
    setPlayerState((prev) => ({ ...prev, activeTab: tab }));
    setSubPage(null);
  };

  const activeSpotifyPlaylist = useMemo(
    () => (activeSpotifyId ? playlists.find((p) => p.id === activeSpotifyId) || null : null),
    [activeSpotifyId, playlists]
  );

  const ambientCover =
    (activeSpotifyPlaylist?.cover) || currentTrack?.cover || playlists.find((p) => p.cover)?.cover;

  return (
    <div className="relative w-full min-h-screen h-[100dvh] bg-[#040406] flex items-center justify-center overflow-hidden">
      {/* Subtle Desktop Ambient Aura synced to current album art */}
      {ambientCover && (
        <div className="pointer-events-none hidden sm:block absolute inset-0 overflow-hidden">
          <img
            src={ambientCover}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover blur-[120px] scale-125 opacity-25 transition-all duration-700"
          />
          <div className="absolute inset-0 bg-black/55" />
        </div>
      )}

      {/* Responsive Mobile & Landscape Studio Shell (Hanya Klasik & Kartu Kaca yang masuk mode Lanskap!) */}
      <div
        className={`relative z-10 w-full bg-[var(--bg-main)] text-[var(--text-primary)] flex flex-col overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.75)] transition-[max-width,height,border-radius] duration-300 ${
          nowPlayingOpen &&
          (settings.playerLayout === 'klasik' || settings.playerLayout === 'kaca') &&
          (settings.orientationMode || 'landscape') === 'landscape'
            ? 'max-w-[430px] h-[100dvh] sm:max-w-[min(100vw,1060px)] sm:h-[100dvh] lg:h-[min(92dvh,580px)] sm:rounded-none lg:rounded-[34px] sm:border-0 lg:border lg:border-white/14'
            : nowPlayingOpen &&
              (settings.playerLayout === 'klasik' || settings.playerLayout === 'kaca') &&
              settings.orientationMode === 'auto'
            ? 'max-w-[430px] h-[100dvh] sm:h-[min(92dvh,860px)] sm:rounded-[38px] sm:border sm:border-white/12 landscape:max-w-[min(100vw,1060px)] landscape:h-[100dvh] lg:landscape:h-[min(92dvh,580px)] landscape:rounded-none lg:landscape:rounded-[34px] landscape:border-0 lg:landscape:border'
            : 'max-w-[430px] h-[100dvh] sm:h-[min(92dvh,860px)] sm:rounded-[38px] sm:border sm:border-white/12'
        }`}
        style={{ fontSize: 'calc(14px * var(--ui-scale))' }}
      >
        {/* Dynamic Ambient Blurred Cover Backdrop inside phone frame */}
        {ambientCover && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] overflow-hidden z-0 contain-strict">
            <img
              src={ambientCover}
              alt=""
              aria-hidden="true"
              className={`w-full h-full object-cover blur-[42px] scale-125 opacity-22 dark:opacity-36 transition-opacity duration-500 ${
                settings.pSmoothAnim ? 'ambient-drift' : ''
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg-main)]/55 to-[var(--bg-main)]" />
          </div>
        )}

        {/* Aesthetic Feature #6: Atmosfer Ruang Ambient Theme Layer */}
        {settings.atmosphere && settings.atmosphere !== 'obsidian' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 opacity-35 transition-opacity duration-700"
            style={{
              background:
                settings.atmosphere === 'aurora'
                  ? 'radial-gradient(circle at 18% 12%, rgba(16,185,129,0.34), transparent 52%), radial-gradient(circle at 86% 24%, rgba(56,189,248,0.28), transparent 52%)'
                  : settings.atmosphere === 'velvet'
                  ? 'radial-gradient(circle at 20% 10%, rgba(192,38,211,0.30), transparent 54%), radial-gradient(circle at 82% 28%, rgba(244,63,94,0.22), transparent 50%)'
                  : 'radial-gradient(circle at 24% 12%, rgba(30,215,96,0.30), transparent 54%), radial-gradient(circle at 80% 30%, rgba(5,150,105,0.25), transparent 52%)',
            }}
          />
        )}

        {/* Decorative New Year String Lights (auto-hides after Jan 10, 2027 23:59) */}
        <StringLights visible={settings.appNewYearDecor && Date.now() < NEW_YEAR_2027_EXPIRY_MS} />

        {/* Dynamic Island hanya tampil di luar APK (overlay Android / PiP) saat lagu diputar */}

        {/* Toast Notification */}
        {toastMsg && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-full bg-[#18181b] text-[#fafafa] border border-[#1ed760]/45 text-xs font-semibold shadow-xl max-w-[90%] text-center">
            {toastMsg}
          </div>
        )}

        {/* Main Scrollable Content */}
        <main
          className={`relative z-10 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar auv-scroller px-4 pt-[calc(env(safe-area-inset-top,0px)+44px)] ${
            currentTrack || activeSpotifyPlaylist
              ? 'pb-[calc(env(safe-area-inset-bottom,0px)+158px)]'
              : 'pb-[calc(env(safe-area-inset-bottom,0px)+94px)]'
          }`}
        >
          {playerState.activeTab === 'beranda' && (
            <HomeTab
              tracks={tracks}
              allKnownTracks={allKnownTracks}
              playlists={playlists}
              state={playerState}
              settings={settings}
              isPlaying={isPlaying}
              activeSpotifyId={activeSpotifyId}
              offlineIds={offlineIds}
              downloadingIds={downloadingIds}
              onActivateSpotify={activateSpotify}
              onStopSpotify={stopSpotify}
              onShufflePlay={() => {
                if (!tracks.length) return;
                const rnd = tracks[Math.floor(Math.random() * tracks.length)];
                setPlayerState((prev) => ({ ...prev, shuffle: true }));
                playTrack(rnd.id, 'Acak Beranda');
                showToast('Memutar urutan acak');
              }}
              onPlayTrack={(id, src) => playTrack(id, src)}
              onPlayShelfTrack={playShelfTrack}
              onSaveOnlineTrack={saveOnlineTrack}
              onDownloadOffline={handleDownloadOffline}
              onDeleteTrack={deleteTrack}
              onOpenTrackMenu={(trackId) => setSheet({ type: 'trackMenu', trackId })}
              onOpenPlaylist={(playlistId) => {
                setSelectedPlaylistId(playlistId);
                setSubPage('playlist');
              }}
              onOpenSpotifyImport={() => setSheet({ type: 'importLink' })}
              onOpenAudioFileImport={() => fileInputRef.current?.click()}
              onOpenSongStudio={() => setSongStudioOpen(true)}
              onOpenStandby={() => setStandbyOpen(true)}
              onOpenSettings={() => setSubPage('settings')}
              onOpenAi={() => setAiOpen(true)}
              onOpenOffline={() => setSubPage('offline')}
              onOpenOnlineSearch={(seed) => {
                setSearchSeedQuery(seed || '');
                setSubPage('search');
              }}
              onOpenRecap2026={() => setSheet({ type: '2026' })}
              onClearAllPrompt={() => setSheet({ type: 'confirmClearAll' })}
              loadingCommunityId={loadingCommunityId}
              onOpenCommunityPlaylist={handleOpenHomePlaylist}
              onSaveCommunityPlaylist={handleSaveCommunityPlaylist}
              onPlayPlaylist={handlePlayHomePlaylist}
            />
          )}

          {playerState.activeTab === 'pustaka' && (
            <Suspense fallback={null}>
              <LibraryTab
                tracks={tracks}
                allKnownTracks={allKnownTracks}
                playlists={playlists}
                state={playerState}
                offlineIds={offlineIds}
                downloadingIds={downloadingIds}
                onDownloadOffline={handleDownloadOffline}
                onOpenOffline={() => setSubPage('offline')}
                onOpenPlusMenu={() => setSheet({ type: 'libPlus' })}
                onOpenSpotifyImport={() => setSheet({ type: 'importLink' })}
                onOpenAudioFileImport={() => fileInputRef.current?.click()}
                onOpenSongStudio={() => setSongStudioOpen(true)}
                onOpenAi={() => setAiOpen(true)}
                onOpenAiPlaylist={() => setAiPlaylistOpen(true)}
                onOpenPlaylist={(playlistId) => {
                  setSelectedPlaylistId(playlistId);
                  setSubPage('playlist');
                }}
                onOpenPlaylistMenu={(playlistId) => setSheet({ type: 'playlistMenu', playlistId })}
                onDeletePlaylist={deletePlaylist}
                onDeleteTrack={deleteTrack}
                onPlayTrack={(id, src) => {
                  const target = tracks.find((t) => t.id === id);
                  if (target && tracks.length > 1) {
                    playShelfTrack(target, tracks, src || 'Pustaka');
                  } else {
                    playTrack(id, src);
                  }
                }}
                onPlayAllSongs={(shuf) => {
                  if (!tracks.length) return;
                  const ids = tracks.map((t) => t.id);
                  setPlayerState((prev) => ({ ...prev, queue: ids, shuffle: shuf }));
                  const firstId = shuf ? ids[Math.floor(Math.random() * ids.length)] : ids[0];
                  playTrack(firstId, 'Pustaka');
                }}
                onCycleSort={() =>
                  setPlayerState((prev) => {
                    const order: PlayerState['libSort'][] = ['Nama', 'Jumlah', 'Asli'];
                    return { ...prev, libSort: order[(order.indexOf(prev.libSort) + 1) % order.length] };
                  })
                }
                onToggleGrid={() => setPlayerState((prev) => ({ ...prev, libGrid: !prev.libGrid }))}
                onClearAllPrompt={() => setSheet({ type: 'confirmClearAll' })}
              />
            </Suspense>
          )}

          {playerState.activeTab === 'fx' && (
            <Suspense fallback={null}>
              <AudioFxTab
                settings={settings}
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                customPresets={customPresets}
                onUpdateSettings={updateSettings}
                onTogglePlay={togglePlay}
                onSavePreset={handleSavePreset}
                onApplyPreset={handleApplyPreset}
                onDeletePreset={handleDeletePreset}
                onOpenAi={() => setAiOpen(true)}
                onToast={showToast}
              />
            </Suspense>
          )}

          {playerState.activeTab === 'kamu' && (
            <Suspense fallback={null}>
              <YouTab
                tracks={allKnownTracks}
                state={playerState}
                settings={settings}
                offlineCount={offlineList.length}
                focusRemainingSec={focusRunning ? focusRemainingSec : null}
                authUser={authUser}
                authLoading={authLoading}
                cloudSyncing={cloudSyncing}
                onGoogleSignIn={handleGoogleSignIn}
                onGoogleSignOut={handleGoogleSignOut}
                onSyncCloudNow={handleSyncCloudNow}
                onOpenFocusTimer={() => setFocusOpen(true)}
                onOpenSettings={() => setSubPage('settings')}
                onOpenFxTab={() => switchMainTab('fx')}
                onOpenAi={() => setAiOpen(true)}
                onOpenOffline={() => setSubPage('offline')}
                onPlayTrack={(id, src) => playTrack(id, src)}
                onOpenSheet={(type) => {
                  if (type === 'quiz') {
                    setQuizOpen(true);
                  } else if (type === 'profile') {
                    setProfileNameDraft(settings.profileName || 'Zynova User');
                    setProfileHandleDraft(settings.profileHandle || '@zynova');
                    setProfileAvatarDraft(settings.profileAvatar || '');
                    setSheet({ type: 'editProfile' });
                  } else {
                    setSheet({ type });
                  }
                }}
                onToast={showToast}
              />
            </Suspense>
          )}
        </main>

        {/* Sub-pages */}
        {subPage !== null && (
          <Suspense fallback={null}>
          <SettingsPages
          subPage={subPage}
          tracks={tracks}
          allKnownTracks={allKnownTracks}
          playlists={playlists}
          selectedPlaylistId={selectedPlaylistId}
          previewPlaylist={previewPlaylist}
          loadingCommunityId={loadingCommunityId}
          onSaveCommunityPlaylist={handleSaveCommunityPlaylist}
          state={playerState}
          settings={settings}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          activeSpotifyId={activeSpotifyId}
          onActivateSpotify={activateSpotify}
          onStopSpotify={stopSpotify}
          searchSeedQuery={searchSeedQuery}
          sleepRemainingSec={sleepRemainingSec}
          onClearSearchSeed={() => setSearchSeedQuery('')}
          onClose={() => {
            if (
              subPage === 'playback' ||
              subPage === 'lyrics' ||
              subPage === 'appearance' ||
              subPage === 'island' ||
              subPage === 'performance' ||
              subPage === 'security' ||
              subPage === 'offline'
            ) {
              setSubPage('settings');
            } else {
              setSubPage(null);
            }
          }}
          onOpenSub={(s) => setSubPage(s)}
          onUpdateSettings={updateSettings}
          onBackupNow={() => {
            const d = new Date();
            const stamp = `${d.getDate()} Des, ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
            setPlayerState((prev) => ({ ...prev, lastBackup: stamp }));
            showToast('Cadangan lokal berhasil disimpan');
          }}
          onRestoreBackup={() => {
            const savedSet = loadJson<Partial<StudioSettings>>(STORAGE_KEYS.SETTINGS, {});
            setSettings({ ...DEFAULT_SETTINGS, ...savedSet });
            showToast('Pengaturan dipulihkan');
          }}
          onExportJson={handleExportJson}
          onImportJson={() => jsonFileInputRef.current?.click()}
          onOpenFxTab={() => switchMainTab('fx')}
          onPlayTrack={(id, src) => playTrack(id, src)}
          onPlayShelfTrack={playShelfTrack}
          onPlayOnlineTrack={playOnlineTrack}
          onSaveOnlineTrack={saveOnlineTrack}
          onPlayPlaylist={(pl, shuf) => {
            const plTracks = pl.trackIds
              .map((id) => allKnownTracks.find((t) => t.id === id))
              .filter((t): t is Track => Boolean(t));
            const list = plTracks.length ? plTracks : tracks;
            if (!list.length) return;
            const first = shuf ? list[Math.floor(Math.random() * list.length)] : list[0];
            setPlayerState((prev) => ({ ...prev, shuffle: shuf }));
            playShelfTrack(first, list, pl.name);
          }}
          onPlayPlaylistNext={handlePlayPlaylistNext}
          onAddPlaylistToQueue={handleAddPlaylistToQueue}
          onOpenPlaylist={(id) => {
            setSelectedPlaylistId(id);
            setSubPage('playlist');
          }}
          onOpenPlaylistMenu={(id) => setSheet({ type: 'playlistMenu', playlistId: id })}
          onDeletePlaylist={deletePlaylist}
          onUpgradeSpotifyPlaylist={handleUpgradeSpotifyPlaylist}
          upgradingSpotifyId={upgradingSpotifyId}
          onOpenTrackMenu={(trackId) => setSheet({ type: 'trackMenu', trackId })}
          onToggleLove={(trackId) => toggleLove(trackId)}
          onClearAllPrompt={() => setSheet({ type: 'confirmClearAll' })}
          onOpenSpotifyImport={() => setSheet({ type: 'importLink' })}
          onOpenEditProfile={() => {
            setProfileNameDraft(settings.profileName || 'Zynova User');
            setProfileHandleDraft(settings.profileHandle || '@zynova');
            setProfileAvatarDraft(settings.profileAvatar || '');
            setSheet({ type: 'editProfile' });
          }}
          onOpenPinSetup={() => {
            setPinInput('');
            setPinConfirm('');
            setPinError(null);
            setSheet({ type: 'pinSetup' });
          }}
          onDisablePin={() => {
            updateSettings({ pinHash: '' });
            setIsLocked(false);
            showToast('Kunci PIN dimatikan');
          }}
          onLockNow={() => {
            pauseTrack();
            setActiveSpotifyId(null);
            setIsLocked(true);
          }}
          offlineList={offlineList}
          downloadingIds={downloadingIds}
          searchHistory={searchHistory}
          onClearSearchHistory={() => {
            setSearchHistory([]);
            showToast('Riwayat pencarian dibersihkan');
          }}
          onRecordSearchHistory={handleRecordSearchHistory}
          onDownloadOffline={handleDownloadOffline}
          onDownloadAllPlaylist={handleDownloadAllPlaylist}
          bulkDownloadState={bulkDownloadState}
          onRemoveOffline={handleRemoveOffline}
          onExportOfflineFile={handleExportOfflineFile}
          onPlayOfflineTrack={handlePlayOfflineTrack}
          onPlayAllOffline={handlePlayAllOffline}
          onOpenSuaraSheet={() => setSuaraSheetGlobalOpen(true)}
          onSelectSoundStyle={handleSelectSoundStyle}
          onOpenAi={() => setAiOpen(true)}
          onOpenSongStudio={() => setSongStudioOpen(true)}
          onSaveSmartPlaylist={handleSaveSmartPlaylist}
          onOpenDjExport={(playlistId) => setSheet({ type: 'djExport', playlistId })}
          authUser={authUser}
          authLoading={authLoading}
          cloudSyncing={cloudSyncing}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onSyncCloudNow={handleSyncCloudNow}
          onOpenUpdateModal={() => setUpdateModalOpen(true)}
          updateAvailable={isUpdateAvailable(remoteVersion)}
          appVersion={APP_VERSION}
          onToast={showToast}
        />
          </Suspense>
        )}

        {/* Floating Active Spotify Status Bar (takes priority when Spotify is active) */}
        {activeSpotifyPlaylist && !isPlaying && (
          <div className="absolute left-3 right-3 bottom-[74px] z-30">
            <div className="auv-glass-pill !border-[#1ed760]/40 flex items-center gap-2.5 pl-1.5 pr-2 py-1.5 rounded-full shadow-[0_12px_32px_rgba(30,215,96,0.18)]">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylistId(activeSpotifyPlaylist.id);
                  setSubPage('playlist');
                }}
                aria-label="Buka playlist Spotify aktif"
                className="tap-press w-11 h-11 rounded-full overflow-hidden shrink-0 bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center cursor-pointer"
              >
                {activeSpotifyPlaylist.cover ? (
                  <img
                    src={activeSpotifyPlaylist.cover}
                    alt={activeSpotifyPlaylist.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Music2 className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylistId(activeSpotifyPlaylist.id);
                  setSubPage('playlist');
                }}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-[var(--text-primary)] truncate leading-tight">
                    {activeSpotifyPlaylist.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <WaveformDots active={true} color="#1ed760" />
                  <span className="text-[11px] font-semibold text-[#1ed760] truncate leading-tight">
                    Spotify Aktif · Zynova dijeda
                  </span>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlaylistId(activeSpotifyPlaylist.id);
                    setSubPage('playlist');
                  }}
                  className="tap-press px-3 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold cursor-pointer"
                >
                  Buka
                </button>
                <button
                  type="button"
                  onClick={stopSpotify}
                  aria-label="Hentikan Spotify"
                  className="tap-press w-9 h-9 rounded-full bg-white/10 hover:bg-red-500/20 text-[var(--text-secondary)] hover:text-red-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sticky Glass Mini-Player Pill (shown only when a local track exists & Spotify bar isn't taking the slot) */}
        {currentTrack && !(activeSpotifyPlaylist && !isPlaying) && (
          <div
            onTouchStart={(e) => {
              miniTouchY.current = e.touches[0].clientY;
            }}
            onTouchEnd={(e) => {
              if (miniTouchY.current - e.changedTouches[0].clientY > 30) {
                setNowPlayingOpen(true);
              }
            }}
            className="absolute left-3 right-3 bottom-[calc(env(safe-area-inset-bottom,0px)+74px)] z-30"
          >
            <div className="auv-glass-pill flex items-center gap-2.5 pl-1.5 pr-2 py-1.5 rounded-full">
              <button
                type="button"
                onClick={() => setNowPlayingOpen(true)}
                aria-label="Buka pemutar penuh"
                className="tap-press w-11 h-11 rounded-full overflow-hidden shrink-0 cursor-pointer"
              >
                <img
                  src={currentTrack.cover}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
              <button
                type="button"
                onClick={() => setNowPlayingOpen(true)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate leading-tight">
                  {currentTrack.title}
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] truncate leading-tight">
                  {currentTrack.artist}
                </div>
                <div className="h-[2.5px] rounded-full bg-[var(--text-primary)]/15 mt-1 overflow-hidden">
                  <div
                    className="h-full bg-[#1ed760] transition-[width] duration-150 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleLove()}
                  aria-label={isLiked ? 'Hapus dari favorit' : 'Sukai lagu'}
                  className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                    isLiked ? 'text-[#1ed760]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Heart className={`w-[18px] h-[18px] ${isLiked ? 'fill-[#1ed760]' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Jeda' : 'Putar'}
                  className="tap-press w-10 h-10 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] flex items-center justify-center cursor-pointer shadow-md"
                >
                  {isPlaying ? (
                    <Pause className="w-[17px] h-[17px] fill-current" />
                  ) : (
                    <Play className="w-[17px] h-[17px] fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Lagu berikutnya"
                  className="tap-press w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <SkipForward className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Glass Bottom Navigation + Round Search Button */}
        <div className="absolute left-3 right-3 bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] z-30 flex items-center gap-2.5">
          <nav
            aria-label="Navigasi utama"
            className="auv-glass-pill flex-1 grid grid-cols-4 p-1 rounded-full"
          >
            {(
              [
                { id: 'beranda', label: 'Beranda', icon: Home },
                { id: 'pustaka', label: 'Pustaka', icon: Library },
                { id: 'fx', label: 'Audio FX', icon: SlidersHorizontal },
                { id: 'kamu', label: 'Kamu', icon: User },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = playerState.activeTab === item.id && subPage === null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMainTab(item.id)}
                  className={`tap-press flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--text-primary)]/10 text-[#1ed760]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setSubPage('search')}
            aria-label="Buka pencarian penuh"
            className={`auv-glass-pill w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform duration-75 ${
              subPage === 'search' ? '!border-[#1ed760] text-[#1ed760]' : 'text-[var(--text-primary)]'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>
        </div>

        {/* Full-Screen Now Playing Sheet */}
        {nowPlayingOpen && (
          <Suspense fallback={null}>
            <NowPlaying
          open={nowPlayingOpen}
          track={currentTrack}
          sourceLabel={nowPlayingSource}
          queue={queueTracks}
          currentTime={currentTime}
          isPlaying={isPlaying}
          isLiked={isLiked}
          shuffle={playerState.shuffle}
          repeat={playerState.repeat}
          settings={settings}
          onClose={() => setNowPlayingOpen(false)}
          onTogglePlay={togglePlay}
          onPrev={prevTrack}
          onNext={nextTrack}
          onToggleLove={() => toggleLove()}
          onToggleShuffle={() => {
            setPlayerState((prev) => ({ ...prev, shuffle: !prev.shuffle }));
            showToast(!playerState.shuffle ? 'Acak aktif' : 'Acak nonaktif');
          }}
          onCycleRepeat={() => {
            const order: PlayerState['repeat'][] = ['off', 'all', 'one'];
            const next = order[(order.indexOf(playerState.repeat) + 1) % order.length];
            setPlayerState((prev) => ({ ...prev, repeat: next }));
            showToast(
              next === 'one' ? 'Ulangi satu lagu' : next === 'all' ? 'Ulangi semua lagu' : 'Repeat mati'
            );
          }}
          onUpdateSettings={updateSettings}
          onSelectSoundStyle={handleSelectSoundStyle}
          onResetSound={handleResetSound}
          onSeek={(sec) => {
            setCurrentTime(sec);
            audioEngine.seekHtmlAudio(sec);
          }}
          onPlayTrack={(id) => playTrack(id)}
          onMoveQueueItem={moveQueueItem}
          onRemoveFromQueue={removeFromQueue}
          onClearQueue={clearQueue}
          onEditLyrics={openEditLyrics}
          onRefreshLyrics={(tr) => fetchLyricsForTrack(tr, true)}
          isLyricsLoading={lyricsLoading}
          isFullResolving={Boolean(currentTrack && resolvingTrackId === currentTrack.id)}
          loopA={loopA}
          loopB={loopB}
          onSetABLoop={(a, b) => {
            setLoopA(a);
            setLoopB(b);
          }}
          onCycleABLoop={() => {
            if (!currentTrack) return;
            if (loopA === null) {
              setLoopA(currentTime);
              setLoopB(null);
              showToast(`Titik A ditandai di ${formatTime(currentTime)}`);
            } else if (loopB === null) {
              if (currentTime > loopA + 1) {
                setLoopB(currentTime);
                showToast(`Loop A–B aktif (${formatTime(loopA)} – ${formatTime(currentTime)})`);
              } else {
                const autoB = Math.min(currentTrack.duration, loopA + 6);
                setLoopB(autoB);
                showToast(`Loop A–B aktif (${formatTime(loopA)} – ${formatTime(autoB)})`);
              }
            } else {
              setLoopA(null);
              setLoopB(null);
              showToast('Loop A–B dimatikan');
            }
          }}
          moments={moments}
          onAddMoment={(trackId, timeSec, note) => {
            const next: SavedMoment = {
              id: `mm-${Date.now()}`,
              trackId,
              timeSec,
              note,
              createdAt: Date.now(),
            };
            setMoments((prev) => [next, ...prev]);
            showToast(`Momen ${formatTime(timeSec)} tersimpan`);
          }}
          onDeleteMoment={(id) => {
            setMoments((prev) => prev.filter((m) => m.id !== id));
            showToast('Momen dihapus');
          }}
          onOpenMenu={() => {
            if (currentTrack) setSheet({ type: 'trackMenu', trackId: currentTrack.id });
          }}
          onShareTrack={handleShareTrack}
          onSkipRelative={handleSkipRelative}
          isOffline={Boolean(currentTrack && offlineIds.includes(currentTrack.id))}
          isDownloadingOffline={Boolean(currentTrack && downloadingIds.includes(currentTrack.id))}
          onDownloadOffline={handleDownloadOffline}
          customPresets={customPresets}
          onSavePreset={handleSavePreset}
          onApplyPreset={handleApplyPreset}
          onDeletePreset={handleDeletePreset}
          onOpenAi={() => setAiOpen(true)}
          onOpenStandby={() => setStandbyOpen(true)}
          onToast={showToast}
        />
          </Suspense>
        )}

        {/* Full-Screen Dengar Bersama (Ruang) & Obrolan Umum View */}
        {(sheet?.type === 'room' || sheet?.type === 'globalChat') && (
          <div className="absolute inset-0 z-[92] h-full w-full flex flex-col bg-[#06080d] overflow-hidden page-enter">
            <ListenRoomSheet
              roomCode={roomCode}
              initialTab={sheet.type === 'globalChat' ? 'globalChat' : 'room'}
              onTabChange={(nextTab) => {
                setSheet({ type: nextTab === 'globalChat' ? 'globalChat' : 'room' });
              }}
              onClose={() => setSheet(null)}
              onChangeRoomCode={(next, opts) => {
                const nextKey = (opts?.inviteKey || '').trim().slice(0, 64);
                setRoomError(null);
                setRoomInviteKey(nextKey);
                setRoomSnapshot((prev) => (prev?.code === next ? prev : null));
                setRoomCode(next);
                lastRoomTrackSyncedIdRef.current = null;
                listenRoomClient.join(next, settings.profileName || 'Pendengar Zynova', {
                  ...opts,
                  inviteKey: nextKey || undefined,
                  avatar: settings.profileAvatar || authUser?.photoURL || undefined,
                });
              }}
              snapshot={roomSnapshot}
              connStatus={roomConnStatus}
              roomError={roomError}
              onClearRoomError={() => setRoomError(null)}
              onUpdateRoomSettings={(patch) => listenRoomClient.updateSettings(patch)}
              autoSync={roomAutoSync}
              onToggleAutoSync={() => setRoomAutoSync((v) => !v)}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              currentTime={currentTime}
              profileName={settings.profileName || 'Pendengar Zynova'}
              profileAvatar={settings.profileAvatar || authUser?.photoURL || undefined}
              localTracks={tracks}
              onFollowRoomTrack={handleFollowRoomTrack}
              onToggleRoomPlayback={handleToggleRoomPlayback}
              onSelectAndBroadcastTrack={handleSelectAndBroadcastTrack}
              onBroadcastCurrentTrack={handleBroadcastCurrentTrack}
              onSendMessage={(text, kind) => listenRoomClient.sendMessage(text, kind)}
              onShareToGlobalChat={(sharePayload) => {
                globalChatClient.connect(
                  settings.profileName || 'Pendengar Zynova',
                  settings.profileAvatar || authUser?.photoURL || undefined
                );
                void globalChatClient
                  .sendMessage({
                    kind: 'room_share',
                    text: `Yuk gabung dengar bareng di "${sharePayload.roomName}"!`,
                    roomShare: sharePayload,
                  })
                  .then((res) => {
                    if (res.ok) {
                      setSheet({ type: 'globalChat' });
                      showToast('Undangan ruang dibagikan ke Obrolan Umum');
                    } else {
                      showToast(res.error || 'Gagal membagikan ruang');
                    }
                  });
              }}
              onToast={showToast}
            />
          </div>
        )}

        {/* Shared Bottom Sheet Modal Host */}
        {sheet && sheet.type !== 'room' && sheet.type !== 'globalChat' && (
          <div
            onClick={() => setSheet(null)}
            className="absolute inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end justify-center"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[84%] bg-[var(--bg-panel)] border-t border-[var(--border-glass)] rounded-t-[26px] px-4 pt-3 pb-7 overflow-y-auto no-scrollbar space-y-2"
            >
              <div className="w-10 h-1 rounded-full bg-[var(--text-secondary)]/30 mx-auto mb-3" />

              {sheet.type === 'confirmClearAll' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-red-400">
                    <Trash2 className="w-5 h-5" />
                    <h3 className="text-base font-extrabold">Hapus Semua Lagu &amp; Playlist?</h3>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Semua lagu lokal dan playlist (termasuk link Spotify yang disimpan) akan dihapus permanen dari aplikasi ini.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={clearAllData}
                      className="tap-press py-3 rounded-full bg-red-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Ya, Hapus Semua
                    </button>
                  </div>
                </div>
              )}

              {sheet.type === 'trackMenu' && (() => {
                const tr =
                  tracks.find((t) => t.id === sheet.trackId) ||
                  activeShelfTracks.find((t) => t.id === sheet.trackId) ||
                  recentTracks.find((t) => t.id === sheet.trackId) ||
                  (previewTrack && previewTrack.id === sheet.trackId ? previewTrack : undefined);
                if (!tr) return null;
                const liked = playerState.likes.includes(tr.id);
                const saved = tracks.some((t) => t.id === tr.id);
                return (
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                      {tr.title} · <span className="font-medium text-[var(--text-secondary)]">{tr.artist}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        playTrack(tr.id);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Putar sekarang
                    </button>
                    {!saved && (
                      <button
                        type="button"
                        onClick={() => {
                          saveOnlineTrack(tr);
                          setSheet(null);
                        }}
                        className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-[#1ed760] hover:bg-[#1ed760]/10 cursor-pointer"
                      >
                        Simpan ke Pustaka
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        handlePlayNext(tr.id);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer flex items-center gap-2.5"
                    >
                      <ListEnd className="w-4 h-4 text-[#1ed760]" />
                      Putar berikutnya
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerState((prev) => ({
                          ...prev,
                          queue: prev.queue.includes(tr.id) ? prev.queue : [...prev.queue, tr.id],
                        }));
                        setSheet(null);
                        showToast('Ditambahkan ke antrean');
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Tambahkan ke antrean
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        handleDownloadOffline(tr);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-sky-400 hover:bg-sky-500/10 cursor-pointer flex items-center gap-2.5"
                    >
                      <Download className="w-4 h-4" />
                      {offlineIds.includes(tr.id) ? 'Sudah Offline (Buka Kelola)' : 'Unduh untuk Offline'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditLyrics(tr.id)}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Edit Lirik (.LRC)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        toggleLove(tr.id);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      {liked ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
                    </button>
                    {saved && (
                      <button
                        type="button"
                        onClick={() => {
                          setSheet(null);
                          deleteTrack(tr.id);
                        }}
                        className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-red-400 hover:bg-red-500/10 cursor-pointer"
                      >
                        Hapus lagu ini
                      </button>
                    )}
                  </div>
                );
              })()}

              {sheet.type === 'editLyrics' && (() => {
                const tr =
                  tracks.find((t) => t.id === sheet.trackId) ||
                  activeShelfTracks.find((t) => t.id === sheet.trackId) ||
                  (previewTrack && previewTrack.id === sheet.trackId ? previewTrack : undefined);
                if (!tr) return null;
                return (
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        Edit Lirik Tersinkron (.LRC)
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                        Tempel lirik format <code className="text-[#1ed760]">[00:10] baris lirik</code> atau teks biasa — otomatis tersinkron saat diputar.
                      </p>
                    </div>
                    <textarea
                      value={lyricDraft}
                      onChange={(e) => setLyricDraft(e.target.value)}
                      rows={8}
                      placeholder={'[00:00] Baris pembuka\n[00:08] Baris berikutnya\n[00:16] Chorus...'}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-mono leading-relaxed text-[var(--text-primary)] outline-none focus:border-[#1ed760] resize-none"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSheet(null)}
                        className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseLrcText(lyricDraft, tr.duration);
                          if (parsed.length === 0) {
                            showToast('Isi minimal 1 baris lirik');
                            return;
                          }
                          applyLyricsToTrack(tr.id, parsed);
                          setSheet(null);
                          showToast(`Tersimpan ${parsed.length} baris lirik`);
                        }}
                        className="tap-press py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                      >
                        Simpan Lirik
                      </button>
                    </div>
                  </div>
                );
              })()}

              {sheet.type === 'addToPlaylist' && (() => {
                const targetTrack = allKnownTracks.find((t) => t.id === sheet.trackId);
                const editablePlaylists = playlists.filter(
                  (p) => !p.spotifyEmbedUrl || p.trackIds.length > 0
                );
                return (
                  <div className="space-y-3">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      Simpan ke Playlist
                    </h3>
                    {/* Inline quick create playlist and immediately add this song */}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newPlName}
                        onChange={(e) => setNewPlName(e.target.value)}
                        placeholder="Buat playlist baru..."
                        className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const name = newPlName.trim();
                          if (!name) {
                            showToast('Ketik nama playlist dulu');
                            return;
                          }
                          if (targetTrack && !tracks.some((t) => t.id === targetTrack.id)) {
                            setTracks((prev) => [targetTrack, ...prev]);
                          }
                          const newId = `pl-${Date.now()}`;
                          setPlaylists((prev) => [
                            {
                              id: newId,
                              name,
                              countDisplay: 1,
                              pinned: true,
                              trackIds: [sheet.trackId],
                              cover: targetTrack?.cover,
                            },
                            ...prev,
                          ]);
                          setNewPlName('');
                          setSheet(null);
                          showToast(`Disimpan ke playlist baru "${name}"!`);
                        }}
                        className="tap-press px-4 py-2.5 rounded-xl bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer shrink-0"
                      >
                        Buat &amp; Simpan
                      </button>
                    </div>
                    {editablePlaylists.length === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)] py-2">
                        Ketik nama di atas untuk langsung membuat &amp; menyimpan lagu ini ke playlist pertamamu.
                      </p>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto no-scrollbar space-y-1">
                        {editablePlaylists.map((p) => {
                          const alreadyIn = p.trackIds.includes(sheet.trackId);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                if (targetTrack && !tracks.some((t) => t.id === targetTrack.id)) {
                                  setTracks((prev) => [targetTrack, ...prev]);
                                }
                                setPlaylists((prev) =>
                                  prev.map((x) =>
                                    x.id === p.id && !x.trackIds.includes(sheet.trackId)
                                      ? {
                                          ...x,
                                          trackIds: [...x.trackIds, sheet.trackId],
                                          countDisplay: (x.countDisplay ?? x.trackIds.length) + 1,
                                        }
                                      : x
                                  )
                                );
                                setSheet(null);
                                showToast(alreadyIn ? `Sudah ada di ${p.name}` : `Masuk ke ${p.name}`);
                              }}
                              className="tap-press w-full flex items-center justify-between gap-2 text-left px-3 py-2.5 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                            >
                              <span className="truncate">{p.name}</span>
                              <span className="text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                                {alreadyIn ? 'Tersimpan ✓' : `${p.trackIds.length} lagu`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {sheet.type === 'playlistMenu' && (() => {
                const pl = playlists.find((p) => p.id === sheet.playlistId);
                if (!pl) return null;
                return (
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                      {pl.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        setSelectedPlaylistId(pl.id);
                        setSubPage('playlist');
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Buka playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        handlePlayPlaylistNext(pl);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Selipkan ke antrean
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        handleAddPlaylistToQueue(pl);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Tambah di akhir antrean
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameInput(pl.name);
                        setSheet({ type: 'renamePlaylist', playlistId: pl.id });
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Ganti nama playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheet({ type: 'djExport', playlistId: pl.id })}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-[#38bdf8] hover:bg-[#38bdf8]/10 cursor-pointer"
                    >
                      Export untuk Software DJ (.m3u / .json / .csv)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        handleSharePlaylist(pl);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Bagikan playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        void handleDownloadAllPlaylist(pl);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-[#1ed760] hover:bg-[#1ed760]/10 cursor-pointer"
                    >
                      Download semua lagu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylists((prev) =>
                          prev.map((x) => (x.id === pl.id ? { ...x, pinned: !x.pinned } : x))
                        );
                        setSheet(null);
                        showToast(pl.pinned ? 'Sematan dilepas' : 'Playlist disematkan');
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      {pl.pinned ? 'Lepas sematan' : 'Sematkan ke atas'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        deletePlaylist(pl.id);
                      }}
                      className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      Hapus playlist
                    </button>
                  </div>
                );
              })()}

              {sheet.type === 'djExport' && (() => {
                const pl = playlists.find((p) => p.id === sheet.playlistId);
                if (!pl) return null;
                const plTracks = pl.trackIds
                  .map((id) => allKnownTracks.find((t) => t.id === id))
                  .filter((t): t is Track => Boolean(t));
                const formats: Array<{
                  fmt: DjExportFormat;
                  title: string;
                  desc: string;
                  badge: string;
                }> = [
                  {
                    fmt: 'm3u8',
                    title: 'Extended Playlist (.m3u8)',
                    desc: 'UTF-8 universal untuk Rekordbox, Serato, VirtualDJ & Mixxx',
                    badge: 'Rekomen',
                  },
                  {
                    fmt: 'm3u',
                    title: 'Standard Playlist (.m3u)',
                    desc: 'Format klasik lintas software DJ & pemutar desktop',
                    badge: 'Klasik',
                  },
                  {
                    fmt: 'json',
                    title: 'DJ Metadata Lengkap (.json)',
                    desc: 'Judul, artis, durasi, BPM, Key & URL stream terstruktur',
                    badge: 'Metadata',
                  },
                  {
                    fmt: 'csv',
                    title: 'Spreadsheet DJ Set (.csv)',
                    desc: 'Bisa dibuka di Excel / Google Sheets & tool DJ cue list',
                    badge: 'Tabel',
                  },
                ];
                return (
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        Export untuk Software DJ
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {pl.name} · {plTracks.length} lagu (BPM &amp; Key otomatis disertakan jika tersedia)
                      </p>
                    </div>
                    {plTracks.length === 0 ? (
                      <div className="px-3 py-4 rounded-xl bg-[var(--bg-card)] text-xs text-[var(--text-secondary)] text-center">
                        Playlist ini masih kosong. Tambahkan lagu terlebih dahulu sebelum export.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {formats.map((item) => (
                          <button
                            key={item.fmt}
                            type="button"
                            onClick={() => {
                              void exportPlaylistForDj(pl, plTracks, item.fmt)
                                .then((res) => {
                                  setSheet(null);
                                  showToast(
                                    res.method === 'clipboard'
                                      ? `Disalin ke clipboard (${res.filename})`
                                      : `Berhasil export ${res.filename}`
                                  );
                                })
                                .catch(() => {
                                  showToast('Gagal mengekspor playlist DJ');
                                });
                            }}
                            className="tap-press w-full flex items-center justify-between gap-3 text-left px-3.5 py-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[#38bdf8]/50 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                {item.desc}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-[#38bdf8]/15 text-[#38bdf8] text-[10px] font-extrabold shrink-0">
                              {item.badge}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {sheet.type === 'renamePlaylist' && (() => {
                const pl = playlists.find((p) => p.id === sheet.playlistId);
                if (!pl) return null;
                return (
                  <div className="space-y-3">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      Ganti Nama Playlist
                    </h3>
                    <input
                      type="text"
                      value={renameInput}
                      onChange={(e) => setRenameInput(e.target.value)}
                      placeholder="Nama playlist baru..."
                      className="w-full auv-card rounded-xl px-3.5 py-3 text-sm text-[var(--text-primary)] outline-none border border-[var(--border-subtle)] focus:border-[#1ed760]"
                      autoFocus
                    />
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSheet(null)}
                        className="tap-press flex-1 py-2.5 rounded-full auv-card text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const clean = renameInput.trim();
                          if (!clean) {
                            showToast('Nama playlist tidak boleh kosong');
                            return;
                          }
                          setPlaylists((prev) =>
                            prev.map((x) => (x.id === pl.id ? { ...x, name: clean } : x))
                          );
                          setSheet(null);
                          showToast(`Playlist berganti nama menjadi "${clean}"`);
                        }}
                        className="tap-press flex-1 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer"
                      >
                        Simpan
                      </button>
                    </div>
                  </div>
                );
              })()}

              {sheet.type === 'libPlus' && (
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                    Tambah Musik atau Playlist
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSheet(null);
                      setAiPlaylistOpen(true);
                    }}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Sparkles className="w-5 h-5 text-[#38bdf8]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Buat Playlist Otomatis AI
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Tulis mood atau aktivitas, AI menyusun judul &amp; daftar lagunya
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'importLink' })}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Link2 className="w-5 h-5 text-[#1ed760]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Impor dari Link (YouTube Music / Spotify / URL)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Tempel link lagu, video, atau playlist dari mana saja
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSheet(null);
                      fileInputRef.current?.click();
                    }}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-[#3b82f6]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Impor dari File (MP3 / WAV / M4A / CSV)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Putar lagu langsung dari penyimpanan perangkatmu
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'newPlaylist' })}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Plus className="w-5 h-5 text-[var(--text-primary)]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">Buat playlist lokal</div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Kumpulkan lagu yang kamu tambahkan sendiri
                      </div>
                    </div>
                  </button>
                </div>
              )}

              {sheet.type === 'newPlaylist' && (
                <div className="space-y-3">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                    Buat Playlist Baru
                  </h3>
                  <input
                    type="text"
                    autoFocus
                    value={newPlName}
                    onChange={(e) => setNewPlName(e.target.value)}
                    placeholder="Nama playlist (mis. Vibe Malam)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const name = newPlName.trim() || 'Playlist Baru';
                      const seedIds = tracks.map((t) => t.id);
                      setPlaylists((prev) => [
                        { id: `pl-${Date.now()}`, name, countDisplay: seedIds.length, pinned: false, trackIds: seedIds },
                        ...prev,
                      ]);
                      setNewPlName('');
                      setSheet(null);
                      showToast(`Playlist "${name}" dibuat`);
                    }}
                    className="tap-press w-full py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-sm font-bold cursor-pointer"
                  >
                    Buat Playlist
                  </button>
                </div>
              )}

              {sheet.type === 'importMenu' && (
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                    Impor Lagu / Playlist
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'importLink' })}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Link2 className="w-5 h-5 text-[#1ed760]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Impor dari Link
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        YouTube Music, YouTube, Spotify, SoundCloud, atau link musik manapun
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSheet(null);
                      fileInputRef.current?.click();
                    }}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <FileText className="w-5 h-5 text-[#3b82f6]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Impor dari File (MP3/WAV/M4A/CSV/M3U)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Pilih file audio atau daftar lagu langsung dari perangkatmu
                      </div>
                    </div>
                  </button>
                </div>
              )}

              {sheet.type === 'importLink' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      Impor Musik dari Link
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      Tempel satu link dari YouTube Music, YouTube, Spotify, SoundCloud, atau tautan MP3/musik manapun. Otomatis terdeteksi!
                    </p>
                  </div>
                  <input
                    type="url"
                    autoFocus
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="Link Zynova (?zpl=...), YouTube Music, atau Spotify..."
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                  />
                  <input
                    type="text"
                    value={customPlTitle}
                    onChange={(e) => setCustomPlTitle(e.target.value)}
                    placeholder="Nama custom playlist (opsional — terisi otomatis)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                  />
                  <button
                    type="button"
                    disabled={importingSpotify}
                    onClick={handleImportUniversalLink}
                    className="tap-press w-full py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {importingSpotify ? 'Memuat & Mengekstrak Link...' : 'Impor & Putar Sekarang'}
                  </button>
                </div>
              )}

              {sheet.type === 'history' && (
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                    Riwayat Putar
                  </h3>
                  {playerState.history.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)] py-3">Belum ada riwayat putar.</p>
                  ) : (
                    playerState.history
                      .map((id) => allKnownTracks.find((t) => t.id === id))
                      .filter((t): t is Track => Boolean(t))
                      .map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSheet(null);
                            playTrack(t.id);
                          }}
                          className="tap-press w-full flex items-center gap-3 p-2 rounded-xl text-left hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <img
                            src={t.cover}
                            alt={t.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {t.title}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate">
                              {t.artist} · <span className="tabular-nums">{formatTime(t.duration)}</span>
                            </div>
                          </div>
                        </button>
                      ))
                  )}
                </div>
              )}



              {sheet.type === 'titik' && (() => {
                const moodCounts = new Map<string, number>();
                tracks.forEach((t) => {
                  const m = t.mood || 'Lainnya';
                  moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
                });
                const topMoods = Array.from(moodCounts.entries())
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4);
                const maxMood = topMoods[0]?.[1] || 1;
                return (
                  <div className="space-y-4">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      Statistik &amp; Ringkasan Kamu
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="auv-card rounded-2xl p-3">
                        <div className="text-[11px] text-[var(--text-secondary)]">Waktu dengar hari ini</div>
                        <div className="text-xl font-extrabold text-[#1ed760] tabular-nums mt-0.5">
                          {Math.floor(playerState.todayListenSec / 60)} mnt
                        </div>
                      </div>
                      <div className="auv-card rounded-2xl p-3">
                        <div className="text-[11px] text-[var(--text-secondary)]">Sesi Fokus selesai</div>
                        <div className="text-xl font-extrabold text-violet-400 tabular-nums mt-0.5">
                          {focusSessions}×
                        </div>
                      </div>
                      <div className="auv-card rounded-2xl p-3">
                        <div className="text-[11px] text-[var(--text-secondary)]">Momen tersimpan</div>
                        <div className="text-xl font-extrabold text-amber-400 tabular-nums mt-0.5">
                          {moments.length}
                        </div>
                      </div>
                      <div className="auv-card rounded-2xl p-3">
                        <div className="text-[11px] text-[var(--text-secondary)]">Rekor Tebak Lagu</div>
                        <div className="text-xl font-extrabold text-sky-400 tabular-nums mt-0.5">
                          {playerState.quizScore} poin
                        </div>
                      </div>
                    </div>

                    {topMoods.length > 0 ? (
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Genre / Mood Terbanyak
                        </div>
                        {topMoods.map(([mood, count]) => (
                          <div key={mood} className="space-y-1">
                            <div className="flex justify-between text-xs font-semibold">
                              <span className="text-[var(--text-primary)] truncate">{mood}</span>
                              <span className="text-[var(--text-secondary)] tabular-nums">{count} lagu</span>
                            </div>
                            <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#1ed760]"
                                style={{ width: `${(count / maxMood) * 100}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Simpan lagu dari Beranda atau Pencarian untuk melihat grafik genre favorit kamu.
                      </p>
                    )}
                  </div>
                );
              })()}

              {sheet.type === '2026' && (
                <div className="space-y-3">
                  <div>
                    <p className="text-[11.5px] font-semibold text-amber-400">2026 → 2027</p>
                    <h3 className="text-lg font-extrabold text-[var(--text-primary)] tracking-tight">
                      Kilas Balik 2026 Kamu
                    </h3>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="auv-card rounded-2xl p-3 text-center">
                      <div className="text-[18px] font-extrabold text-[#1ed760] tabular-nums">{tracks.length}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">Lagu</div>
                    </div>
                    <div className="auv-card rounded-2xl p-3 text-center">
                      <div className="text-[18px] font-extrabold text-[var(--text-primary)] tabular-nums">{playlists.length}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">Playlist</div>
                    </div>
                    <div className="auv-card rounded-2xl p-3 text-center">
                      <div className="text-[18px] font-extrabold text-amber-400 tabular-nums">{playerState.likes.length}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">Favorit</div>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Selamat tinggal 2026, selamat datang 2027! Terus nikmati setiap lagu bersama Zynova.
                  </p>
                </div>
              )}

              {sheet.type === 'profile' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    {(settings.profileAvatar || authUser?.photoURL) ? (
                      <img
                        src={settings.profileAvatar || authUser?.photoURL || ''}
                        alt={settings.profileName || 'Zynova User'}
                        className="w-12 h-12 rounded-2xl object-cover border border-[#1ed760]/35 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-[#1ed760]/18 border border-[#1ed760]/35 text-[#1ed760] flex items-center justify-center text-lg font-extrabold shrink-0">
                        {(settings.profileName || 'Z').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-extrabold text-[var(--text-primary)] truncate">
                        {settings.profileName || 'Zynova User'}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums truncate">
                        {settings.profileHandle || '@zynova'} · {tracks.length} lagu · {playlists.length} playlist
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileNameDraft(settings.profileName || 'Zynova User');
                      setProfileHandleDraft(settings.profileHandle || '@zynova');
                      setProfileAvatarDraft(settings.profileAvatar || '');
                      setSheet({ type: 'editProfile' });
                    }}
                    className="tap-press w-full py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPen className="w-4 h-4" />
                    Edit Profil &amp; Foto
                  </button>
                </div>
              )}

              {sheet.type === 'editProfile' && (
                <div className="space-y-3">
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      void compressImageFileToDataUrl(file, {
                        size: 256,
                        cropSquare: true,
                        quality: 0.82,
                      })
                        .then((dataUrl) => {
                          setProfileAvatarDraft(dataUrl);
                          showToast('Foto dipilih — tekan Simpan Profil');
                        })
                        .catch((err) => {
                          showToast(err instanceof Error ? err.message : 'Gagal memuat foto');
                        })
                        .finally(() => {
                          if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
                        });
                    }}
                  />
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                      <UserPen className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        Edit Profil &amp; Foto
                      </h3>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Foto disimpan lokal &amp; aman di perangkat kamu.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      className="tap-press relative w-16 h-16 rounded-full overflow-hidden shrink-0 border-2 border-[#1ed760]/50 cursor-pointer"
                      aria-label="Pilih foto profil dari galeri"
                    >
                      {(profileAvatarDraft || authUser?.photoURL) ? (
                        <img
                          src={profileAvatarDraft || authUser?.photoURL || ''}
                          alt="Foto profil"
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#1ed760] to-[#0f766e] text-[#04180b] text-xl font-extrabold flex items-center justify-center">
                          {(profileNameDraft || settings.profileName || 'Z').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="absolute inset-x-0 bottom-0 h-5 bg-black/55 flex items-center justify-center">
                        <Camera className="w-3 h-3 text-white" />
                      </span>
                    </button>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        Foto Profil
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => avatarFileInputRef.current?.click()}
                          className="tap-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                          <span>Pilih dari Galeri</span>
                        </button>
                        {profileAvatarDraft && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileAvatarDraft('');
                              showToast('Foto kustom dihapus');
                            }}
                            className="tap-press px-2.5 py-1.5 rounded-full bg-white/10 text-[var(--text-secondary)] text-[11px] font-semibold cursor-pointer"
                          >
                            Hapus Foto
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        Nama Tampilan
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={profileNameDraft}
                        onChange={(e) => setProfileNameDraft(e.target.value)}
                        placeholder="Zynova User"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        Handle / Username
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={profileHandleDraft}
                        onChange={(e) => setProfileHandleDraft(e.target.value)}
                        placeholder="@zynova"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanName = profileNameDraft.trim() || 'Zynova User';
                        let cleanHandle = profileHandleDraft.trim().replace(/\s+/g, '') || '@zynova';
                        if (!cleanHandle.startsWith('@')) cleanHandle = `@${cleanHandle}`;
                        updateSettings({
                          profileName: cleanName,
                          profileHandle: cleanHandle,
                          profileAvatar: profileAvatarDraft,
                        });
                        if (authUser && authUser.emailVerified) {
                          updateUserProfileInCloud(authUser, {
                            displayName: cleanName,
                            handle: cleanHandle,
                          }).catch(() => {});
                        }
                        setSheet(null);
                        showToast(authUser ? 'Profil & foto diperbarui' : 'Profil lokal & foto diperbarui');
                      }}
                      className="tap-press py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                    >
                      Simpan Profil
                    </button>
                  </div>
                </div>
              )}

              {sheet.type === 'pinSetup' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                      {settings.pinHash ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        {settings.pinHash ? 'Ganti PIN 4 Digit' : 'Atur Kunci PIN 4 Digit'}
                      </h3>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Terenkripsi lokal (SHA-256). Tanpa akun cloud.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        PIN Baru (4 angka)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoFocus
                        value={pinInput}
                        onChange={(e) => {
                          setPinError(null);
                          setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        }}
                        placeholder="••••"
                        className="w-full px-3.5 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-center text-lg tracking-[0.5em] font-bold text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        Konfirmasi PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinConfirm}
                        onChange={(e) => {
                          setPinError(null);
                          setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                        }}
                        placeholder="••••"
                        className="w-full px-3.5 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-center text-lg tracking-[0.5em] font-bold text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                      />
                    </div>
                    {pinError && (
                      <p className="text-xs font-semibold text-red-400 text-center">{pinError}</p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      className="tap-press py-3 rounded-full auv-card text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (pinInput.length !== 4) {
                          setPinError('PIN harus tepat 4 angka.');
                          return;
                        }
                        if (pinInput !== pinConfirm) {
                          setPinError('Konfirmasi PIN tidak cocok.');
                          return;
                        }
                        const hashed = await hashPin(pinInput);
                        updateSettings({ pinHash: hashed });
                        setPinInput('');
                        setPinConfirm('');
                        setPinError(null);
                        setSheet(null);
                        showToast('Kunci PIN 4 digit aktif');
                      }}
                      className="tap-press py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-bold cursor-pointer"
                    >
                      Simpan PIN
                    </button>
                  </div>
                </div>
              )}

              {sheet.type === 'help' && (
                <div className="space-y-2">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                    Bantuan Zynova
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    • Tekan <strong>Impor Spotify</strong> di Beranda atau Pustaka lalu tempel link playlist/album/lagu Spotify publik untuk memutar lagu asli langsung di dalam aplikasi.
                    <br />• Tekan <strong>Audio dari HP</strong> untuk memutar file MP3, WAV, atau M4A asli lengkap dengan Bass, Treble, Reverb, EQ 5-band, dan Visualisasi Live.
                    <br />• Kamu bisa menghapus lagu/playlist satu per satu atau memakai tombol <strong>Hapus Semua</strong> kapan saja.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Hidden File Input for Audio (MP3/WAV/M4A) & CSV / M3U Import */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.csv,.m3u,.m3u8,.txt"
          onChange={handleImportFile}
          className="hidden"
        />
        {/* Hidden File Input for JSON Backup Restore */}
        <input
          ref={jsonFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportJsonFile}
          className="hidden"
        />

        {/* Playable Tebak Lagu Live Mini-Game */}
        {quizOpen && (
          <Suspense fallback={null}>
            <MusicQuizModal
              open={quizOpen}
              libraryTracks={tracks}
              highScore={playerState.quizScore}
              onUpdateHighScore={(score) =>
                setPlayerState((prev) => ({ ...prev, quizScore: score }))
              }
              onPauseMainPlayer={() => {
                pauseTrack();
                setActiveSpotifyId(null);
              }}
              onClose={() => setQuizOpen(false)}
            />
          </Suspense>
        )}

        {/* Focus Timer (Pomodoro Musik) */}
        {focusOpen && (
          <Suspense fallback={null}>
            <FocusTimerSheet
              open={focusOpen}
              running={focusRunning}
              totalSec={focusTotalSec}
              remainingSec={focusRemainingSec}
              completedSessions={focusSessions}
              onSelectMode={(minutes) => {
                setFocusRunning(false);
                setFocusTotalSec(minutes * 60);
                setFocusRemainingSec(minutes * 60);
              }}
              onToggleRun={() => {
                if (!focusRunning && focusRemainingSec <= 0) {
                  setFocusRemainingSec(focusTotalSec);
                }
                if (!focusRunning) audioEngine.playTestChime();
                setFocusRunning((r) => !r);
              }}
              onReset={() => {
                setFocusRunning(false);
                setFocusRemainingSec(focusTotalSec);
              }}
              onClose={() => setFocusOpen(false)}
            />
          </Suspense>
        )}

        {/* Global Sound Sheet accessible directly from Pencarian / Sub-pages */}
        {suaraSheetGlobalOpen && (
          <Suspense fallback={null}>
            <SuaraSheet
              open={suaraSheetGlobalOpen}
              settings={settings}
              customPresets={customPresets}
              onClose={() => setSuaraSheetGlobalOpen(false)}
              onUpdateSettings={updateSettings}
              onSelectStyle={handleSelectSoundStyle}
              onResetSound={handleResetSound}
              onSavePreset={handleSavePreset}
              onApplyPreset={handleApplyPreset}
              onDeletePreset={handleDeletePreset}
              onOpenAi={() => {
                setSuaraSheetGlobalOpen(false);
                setAiOpen(true);
              }}
            />
          </Suspense>
        )}

        {/* Zynova AI Smart Assistant */}
        {aiOpen && (
          <Suspense fallback={null}>
            <AuralieysAiModal
              open={aiOpen}
              onClose={() => setAiOpen(false)}
              appContext={{
                currentTrack: currentTrack ? `${currentTrack.title} - ${currentTrack.artist}` : undefined,
                soundStyle: settings.soundStyle,
                volume: settings.volume,
                volumeBoost: settings.volumeBoost ?? 100,
                karaokeMode: Boolean(settings.karaokeMode),
                fxBypass: Boolean(settings.fxBypass),
                pbQuality: settings.pbQuality,
                libraryCount: tracks.length,
                offlineCount: offlineList.length,
                playlistCount: playlists.length,
              }}
              onRunAction={handleAiAction}
              onSetStyle={handleSelectSoundStyle}
            />
          </Suspense>
        )}

        {/* Studio Lagu AI (Create original songs via Gemini composition + WAV synth) */}
        {songStudioOpen && (
          <Suspense fallback={null}>
            <AiSongStudioModal
              open={songStudioOpen}
              artistName={settings.profileName || 'Zynova Studio'}
              onClose={() => setSongStudioOpen(false)}
              onPlayTrack={handlePlayGeneratedAiTrack}
              onSaveToLibrary={(track) => saveOnlineTrack(track)}
              onDownloadOffline={handleDownloadOffline}
              onToast={showToast}
            />
          </Suspense>
        )}

        {/* Pembuat Playlist AI (Prompt -> Title + Description + Curated Tracks) */}
        {aiPlaylistOpen && (
          <Suspense fallback={null}>
            <AiPlaylistModal
              open={aiPlaylistOpen}
              allKnownTracks={allKnownTracks}
              onClose={() => setAiPlaylistOpen(false)}
              onSavePlaylist={handleSaveAiPlaylist}
              onToast={showToast}
            />
          </Suspense>
        )}

        {/* Aesthetic Feature #1: Layar Ambien / Standby Clock Full-Screen */}
        {standbyOpen && (
          <Suspense fallback={null}>
            <StandbyOverlay
              open={standbyOpen}
              track={currentTrack}
              currentTime={currentTime}
              isPlaying={isPlaying}
              onTogglePlay={togglePlay}
              onPrev={prevTrack}
              onNext={nextTrack}
              onClose={() => setStandbyOpen(false)}
            />
          </Suspense>
        )}

        {/* Local SHA-256 4-Digit PIN Lock Screen */}
        {isLocked && Boolean(settings.pinHash) && (
          <Suspense fallback={null}>
            <LockScreen
              profileName={settings.profileName || 'Zynova'}
              pinHash={settings.pinHash}
              onUnlock={() => setIsLocked(false)}
              onResetPin={() => {
                updateSettings({ pinHash: '' });
                setIsLocked(false);
                showToast('Kunci PIN dimatikan');
              }}
            />
          </Suspense>
        )}
        {/* Native Android Dynamic Island permission prompt when playing without SYSTEM_ALERT_WINDOW */}
        {isNativeOverlaySupported() &&
          settings.diEnabled &&
          overlayPermissionMissing &&
          !overlayPromptDismissed &&
          isPlaying && (
            <div className="fixed top-[max(12px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-24px)] max-w-md rounded-2xl border border-amber-400/35 bg-[#121318]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)] flex items-center gap-2.5">
              <div className="flex-1 min-w-0">
                <div className="text-[12px] font-bold text-white leading-tight">
                  Dynamic Island belum diizinkan
                </div>
                <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                  Aktifkan &ldquo;Display over other apps&rdquo; agar kapsul musik tampil di luar aplikasi.
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await requestOverlayPermission();
                  setOverlayPermissionMissing(!ok);
                  showToast(
                    ok
                      ? 'Izin overlay aktif! Dynamic Island tampil saat keluar app.'
                      : 'Pilih Zynova lalu aktifkan izin "Tampil di atas aplikasi lain".'
                  );
                }}
                className="tap-press px-3 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold shrink-0 cursor-pointer"
              >
                Izinkan
              </button>
              <button
                type="button"
                aria-label="Tutup pengingat overlay"
                onClick={() => setOverlayPromptDismissed(true)}
                className="tap-press p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

        {/* Non-intrusive In-App Update Available Banner */}
        {isUpdateAvailable(remoteVersion) && !updateBannerDismissed && !updateModalOpen && (
          <div className="absolute top-[calc(env(safe-area-inset-top,0px)+12px)] left-3 right-3 z-[68] auv-card rounded-2xl border border-[#1ed760]/45 bg-[#09120d]/95 backdrop-blur-xl px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.55)]">
            <div className="w-8 h-8 rounded-xl bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-bold text-white truncate">
                Zynova v{remoteVersion?.version} tersedia
              </div>
              <div className="text-[10.5px] text-zinc-400 truncate">
                Ketuk Lihat untuk catatan perbaikan &amp; update
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUpdateModalOpen(true)}
              className="tap-press px-3 py-1 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold shrink-0 cursor-pointer"
            >
              Lihat
            </button>
            <button
              type="button"
              aria-label="Tutup banner pembaruan"
              onClick={() => setUpdateBannerDismissed(true)}
              className="tap-press p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Offline network state indicator */}
        <OfflineIndicator />
      </div>

      {/* In-app Update & Changelog Modal */}
      <UpdateModal
        open={updateModalOpen}
        remote={remoteVersion}
        checking={updateChecking}
        lastCheckedAt={updateLastCheckedAt}
        onClose={() => setUpdateModalOpen(false)}
        onCheckNow={() => void checkForAppUpdates(true)}
        onToast={showToast}
      />

      {/* Smooth GPU-composited APK Cover Intro Animation on launch */}
      {showIntroSplash && (
        <ZynovaIntroSplash
          smoothAnim={settings.pSmoothAnim}
          onDone={handleDoneIntroSplash}
        />
      )}
    </div>
  );
}
