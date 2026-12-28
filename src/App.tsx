import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import { audioEngine } from './audioEngine';
import { AiSongStudioModal } from './components/AiSongStudioModal';
import { AudioFxTab } from './components/AudioFxTab';
import { AuralieysAiModal, AiAction } from './components/AuralieysAiModal';
import { FocusTimerSheet } from './components/FocusTimerSheet';
import { HomeTab } from './components/HomeTab';
import { LibraryTab } from './components/LibraryTab';
import { LockScreen } from './components/LockScreen';
import { MusicQuizModal } from './components/MusicQuizModal';
import { NowPlaying } from './components/NowPlaying';
import { SuaraSheet } from './components/PlayerSheets';
import { SettingsPages } from './components/SettingsPages';
import { StringLights, WaveformDots } from './components/SharedUI';
import { StandbyOverlay } from './components/StandbyOverlay';
import { OfflineIndicator } from './components/PwaInstallKit';
import { YouTab } from './components/YouTab';
import {
  createCoverDataUri,
  DEFAULT_PLAYLISTS,
  DEFAULT_PLAYER_STATE,
  DEFAULT_SETTINGS,
  DEFAULT_TRACKS,
  fetchSpotifyOEmbed,
  formatTime,
  hashPin,
  parseSpotifyUrl,
  PRESET_COVER_MAP,
  SOUND_STYLES,
  STORAGE_KEYS,
} from './data';
import {
  extractSpotifyPlaylist,
  fetchRealLyrics,
  parseLrcText,
  resolveFullTrackAudio,
} from './services/musicSearch';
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
      return saved.map((t) => ({
        ...t,
        audioUrl: t.audioUrl && t.audioUrl.startsWith('blob:') ? undefined : t.audioUrl,
        cover:
          PRESET_COVER_MAP[t.id] ||
          t.cover ||
          createCoverDataUri(t.title, t.c1 || '#1ed760', t.c2 || '#141416', t.shape || 'wave'),
      }));
    }
    return DEFAULT_TRACKS;
  });

  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const saved = loadJson<Playlist[] | null>(STORAGE_KEYS.PLAYLISTS, null);
    return Array.isArray(saved) ? saved : DEFAULT_PLAYLISTS;
  });

  const [settings, setSettings] = useState<StudioSettings>(() => {
    const saved = loadJson<Partial<StudioSettings>>(STORAGE_KEYS.SETTINGS, {});
    let migratedOrient = false;
    let migratedKaca = false;
    try {
      migratedOrient = Boolean(localStorage.getItem('auvalys_landscape_migrated_v1'));
      if (!migratedOrient) localStorage.setItem('auvalys_landscape_migrated_v1', '1');
      migratedKaca = Boolean(localStorage.getItem('auvalys_kaca_landscape_v2'));
      if (!migratedKaca) localStorage.setItem('auvalys_kaca_landscape_v2', '1');
    } catch {
      migratedOrient = true;
      migratedKaca = true;
    }
    const nextLayout = !migratedKaca && (!saved.playerLayout || saved.playerLayout === 'tegak')
      ? 'kaca'
      : (saved.playerLayout || DEFAULT_SETTINGS.playerLayout);
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      playerLayout: nextLayout,
      orientationMode: !migratedOrient ? 'landscape' : (saved.orientationMode || 'landscape'),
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
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
  const [upgradingSpotifyId, setUpgradingSpotifyId] = useState<string | null>(null);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);

  // New features: Saved Moments, A-B Loop, Tebak Lagu Live, Mode Fokus Pomodoro
  const [moments, setMoments] = useState<SavedMoment[]>(() =>
    loadJson<SavedMoment[]>('auvalys_studio_moments_v1', [])
  );
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [focusTotalSec, setFocusTotalSec] = useState(25 * 60);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusSessions, setFocusSessions] = useState<number>(() =>
    loadJson<number>('auvalys_studio_focus_v1', 0)
  );
  const [offlineList, setOfflineList] = useState<OfflineTrackMeta[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const [customPresets, setCustomPresets] = useState<CustomAudioPreset[]>(() =>
    loadJson<CustomAudioPreset[]>('auvalys_custom_presets_v1', [])
  );
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadJson<string[]>('auvalys_search_history_v1', [])
  );
  const [aiOpen, setAiOpen] = useState(false);
  const [songStudioOpen, setSongStudioOpen] = useState(false);
  const [standbyOpen, setStandbyOpen] = useState(false);
  const [suaraSheetGlobalOpen, setSuaraSheetGlobalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoLyricAttemptedRef = useRef<Set<string>>(new Set());
  const autoUpgradedSpotifyRef = useRef<Set<string>>(new Set());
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

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.TRACKS, JSON.stringify(tracks)); } catch { /* ignore */ }
  }, [tracks]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify(playlists)); } catch { /* ignore */ }
  }, [playlists]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(playerState)); } catch { /* ignore */ }
  }, [playerState]);

  useEffect(() => {
    try { localStorage.setItem('auvalys_studio_moments_v1', JSON.stringify(moments)); } catch { /* ignore */ }
  }, [moments]);

  useEffect(() => {
    try { localStorage.setItem('auvalys_studio_focus_v1', JSON.stringify(focusSessions)); } catch { /* ignore */ }
  }, [focusSessions]);

  useEffect(() => {
    try { localStorage.setItem('auvalys_custom_presets_v1', JSON.stringify(customPresets)); } catch { /* ignore */ }
  }, [customPresets]);

  useEffect(() => {
    try { localStorage.setItem('auvalys_search_history_v1', JSON.stringify(searchHistory)); } catch { /* ignore */ }
  }, [searchHistory]);

  useEffect(() => {
    listOfflineTracks().then(setOfflineList).catch(() => {});
  }, []);

  // Reset A-B Loop when changing track
  useEffect(() => {
    setLoopA(null);
    setLoopB(null);
  }, [playerState.currentTrackId]);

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
          ? 'rgba(12, 12, 16, 0.9)'
          : settings.appGlass === 'Bening'
          ? 'rgba(18, 18, 24, 0.42)'
          : 'rgba(18, 18, 22, 0.66)'
        : settings.appGlass === 'Pekat'
        ? 'rgba(255, 255, 255, 0.95)'
        : settings.appGlass === 'Bening'
        ? 'rgba(255, 255, 255, 0.56)'
        : 'rgba(255, 255, 255, 0.78)';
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
      spacePct: settings.pbSpacePct ?? settings.reverb ?? 18,
      spatial: style?.spatial,
      lowpassHz: style?.lowpassHz,
    });
  }, [settings.soundStyle, settings.pbPitch, settings.pbOctave, settings.pbSpacePct, settings.reverb]);

  useEffect(() => {
    audioEngine.setPowerOptions({
      volumeBoost: settings.volumeBoost ?? 145,
      karaokeMode: Boolean(settings.karaokeMode),
      panBalance: settings.panBalance ?? 0,
      smoothPauseFade: settings.smoothPauseFade ?? true,
    });
  }, [settings.volumeBoost, settings.karaokeMode, settings.panBalance, settings.smoothPauseFade]);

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

  const currentTrack: Track | undefined = useMemo(() => {
    const found = tracks.find((t) => t.id === playerState.currentTrackId);
    if (found) return found;
    const fromShelf = activeShelfTracks.find((t) => t.id === playerState.currentTrackId);
    if (fromShelf) return fromShelf;
    const fromRecent = recentTracks.find((t) => t.id === playerState.currentTrackId);
    if (fromRecent) return fromRecent;
    if (previewTrack && previewTrack.id === playerState.currentTrackId) return previewTrack;
    return tracks[0] || previewTrack || activeShelfTracks[0] || undefined;
  }, [tracks, activeShelfTracks, recentTracks, playerState.currentTrackId, previewTrack]);

  const queueTracks = useMemo(() => {
    if (
      activeShelfTracks.length > 0 &&
      activeShelfTracks.some((t) => t.id === playerState.currentTrackId)
    ) {
      return activeShelfTracks;
    }
    const list = playerState.queue
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    return list.length ? list : tracks;
  }, [activeShelfTracks, playerState.currentTrackId, playerState.queue, tracks]);

  const allKnownTracks = useMemo(() => {
    const seen = new Set(tracks.map((t) => t.id));
    return [...tracks, ...recentTracks.filter((r) => !seen.has(r.id))];
  }, [tracks, recentTracks]);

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

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const isLiked = currentTrack ? playerState.likes.includes(currentTrack.id) : false;

  const updateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const recordRecentTrack = useCallback((tr: Track) => {
    setRecentTracks((prev) => [tr, ...prev.filter((x) => x.id !== tr.id)].slice(0, 24));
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

  const pauseTrack = useCallback(() => {
    playTokenRef.current += 1;
    isPlayingRef.current = false;
    setResolvingTrackId(null);
    setIsPlaying(false);
    audioEngine.stop();
  }, []);

  const activateSpotify = useCallback(
    (playlistId: string) => {
      pauseTrack();
      setActiveSpotifyId(playlistId);
      showToast('Spotify aktif — lagu Auvalys otomatis dijeda');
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
      recordRecentTrack(target);
      playTokenRef.current += 1;
      const myToken = playTokenRef.current;
      activeTrackIdRef.current = target.id;
      isPlayingRef.current = true;

      audioEngine.start(target, resetPosition, seekSec);

      const prefetchNext = (curId: string) => {
        const list = queueTracksRef.current;
        const idx = list.findIndex((t) => t.id === curId);
        if (idx < 0 || list.length < 2) return;
        const nextCandidate = list[(idx + 1) % list.length];
        if (
          nextCandidate &&
          !nextCandidate.fullResolved &&
          !nextCandidate.audioUrl?.startsWith('blob:')
        ) {
          resolveFullTrackAudio(nextCandidate).then((nextRes) => {
            if (nextRes) applyFullAudioToTrack(nextCandidate.id, nextRes);
          });
        }
      };

      const needsOfflineOrFull =
        !target.audioUrl?.startsWith('blob:');

      if (needsOfflineOrFull) {
        getOfflineBlobUrl(target.id).then((offlineBlobUrl) => {
          if (offlineBlobUrl) {
            if (
              playTokenRef.current === myToken &&
              activeTrackIdRef.current === target.id &&
              isPlayingRef.current
            ) {
              setResolvingTrackId(null);
              const mediaTime = audioEngine.getHtmlAudioTime();
              const rawOffset = resetPosition
                ? mediaTime !== null
                  ? mediaTime
                  : currentTimeRef.current
                : seekSec;
              const offlineTrack: Track = {
                ...target,
                audioUrl: offlineBlobUrl,
                fullResolved: true,
                isPreviewOnly: false,
              };
              audioEngine.start(offlineTrack, true, rawOffset > 1 ? rawOffset : 0);
            }
            return;
          }

          const needsResolve =
            !target.fullResolved &&
            !target.audioUrl?.startsWith('/api/full-audio/');

          if (needsResolve) {
            setResolvingTrackId(target.id);
            resolveFullTrackAudio(target).then((res) => {
              setResolvingTrackId((prev) => (prev === target.id ? null : prev));
              if (res) {
                applyFullAudioToTrack(target.id, res);
                if (
                  playTokenRef.current === myToken &&
                  activeTrackIdRef.current === target.id &&
                  isPlayingRef.current
                ) {
                  const mediaTime = audioEngine.getHtmlAudioTime();
                  const rawOffset = resetPosition
                    ? mediaTime !== null
                      ? mediaTime
                      : currentTimeRef.current
                    : seekSec;
                  const targetDur = res.duration || target.duration;
                  const resumeAt =
                    rawOffset > 1.4 && rawOffset < Math.max(10, targetDur - 4) ? rawOffset : 0;
                  const upgradedTrack: Track = {
                    ...target,
                    audioUrl: res.streamUrl,
                    duration: targetDur,
                    fullResolved: true,
                    isPreviewOnly: false,
                  };
                  audioEngine.start(upgradedTrack, true, resumeAt);
                }
              }
              prefetchNext(target.id);
            });
          } else {
            setResolvingTrackId(null);
            prefetchNext(target.id);
          }
        });
      } else {
        setResolvingTrackId(null);
        prefetchNext(target.id);
      }
    },
    [applyFullAudioToTrack, recordRecentTrack]
  );

  const playTrack = useCallback(
    (trackId?: string, sourceLabel?: string) => {
      const target =
        (trackId &&
          (tracks.find((t) => t.id === trackId) ||
            activeShelfTracks.find((t) => t.id === trackId) ||
            recentTracks.find((t) => t.id === trackId) ||
            (previewTrack && previewTrack.id === trackId ? previewTrack : undefined))) ||
        currentTrack;
      if (!target) {
        showToast('Belum ada lagu — pilih lagu populer atau impor dulu');
        return;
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
              : [target.id, ...prev.queue]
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
    audioEngine.setMediaCallbacks({
      onDuration: (trackId, durSec) => {
        if (!isFinite(durSec) || durSec < 5) return;
        const rounded = Math.round(durSec);
        const updateDur = (tr: Track): Track =>
          tr.id === trackId && Math.abs(tr.duration - rounded) > 2
            ? { ...tr, duration: rounded, isPreviewOnly: rounded <= 35 ? tr.isPreviewOnly : false }
            : tr;
        setTracks((prev) => prev.map(updateDur));
        setActiveShelfTracks((prev) => prev.map(updateDur));
        setRecentTracks((prev) => prev.map(updateDur));
        setPreviewTrack((prev) => (prev && prev.id === trackId ? updateDur(prev) : prev));
      },
      onEnded: (trackId) => {
        if (activeTrackIdRef.current !== trackId || !isPlayingRef.current) return;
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
          if (nextTr && nextTr.audioUrl && audioEngine.crossfadeTo(nextTr, 0.03)) {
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
    });
  }, [pauseTrack, recordRecentTrack]);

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

  // Delete single playlist cleanly
  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) {
        setSelectedPlaylistId(null);
        setSubPage(null);
      }
      if (target) showToast(`Playlist "${target.name}" dihapus`);
    },
    [playlists, selectedPlaylistId, showToast]
  );

  const saveOnlineTrack = useCallback(
    (track: Track) => {
      setTracks((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      setPlayerState((prev) => ({
        ...prev,
        queue: prev.queue.includes(track.id) ? prev.queue : [track.id, ...prev.queue],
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
      pbSpacePct: 18,
      reverb: 18,
      volumeBoost: 145,
      karaokeMode: false,
      panBalance: 0,
      smoothPauseFade: true,
    });
    showToast('Pengaturan suara diatur ulang');
  }, [updateSettings, showToast]);

  const handleDownloadOffline = useCallback(
    async (track: Track) => {
      if (offlineIds.includes(track.id)) {
        setSubPage('offline');
        showToast('Lagu sudah tersedia di Musik Offline');
        return;
      }
      if (downloadingIds.includes(track.id)) return;
      setDownloadingIds((prev) => [...prev, track.id]);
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
        setDownloadingIds((prev) => prev.filter((id) => id !== track.id));
      }
    },
    [offlineIds, downloadingIds, showToast]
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
            { t: 8, text: 'Diputar dari Musik Offline Auralieys' },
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
        volumeBoost: settings.volumeBoost ?? 145,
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
            pbLoudness: 'Normalisasi (-14 LUFS)',
          });
          showToast('Power Amp 175% + Suara Besar aktif!');
          break;
        case 'toggle_karaoke':
          updateSettings({ karaokeMode: !settings.karaokeMode });
          showToast(!settings.karaokeMode ? 'Mode Karaoke aktif' : 'Mode Karaoke dimatikan');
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

  const fetchLyricsForTrack = useCallback(
    async (target: Track, manual = false) => {
      if (!target || !target.title) return;
      if (!manual && autoLyricAttemptedRef.current.has(target.id)) return;
      autoLyricAttemptedRef.current.add(target.id);
      setLyricsLoading(true);
      try {
        const res = await fetchRealLyrics(target.title, target.artist, target.duration);
        if (res.found && res.lines.length >= 2) {
          applyLyricsToTrack(target.id, res.lines);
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

  // Auto-fetch real synced lyrics whenever a track plays with only placeholder lyrics (<= 3 lines)
  useEffect(() => {
    if (!currentTrack) return;
    const isPlaceholder =
      currentTrack.lyrics.length <= 3 &&
      currentTrack.lyrics.some((l) => /pratinjau|edit untuk tempel|file audio asli|impor lokal/i.test(l.text));
    if (isPlaceholder) {
      fetchLyricsForTrack(currentTrack, false);
    }
  }, [currentTrack, fetchLyricsForTrack]);

  const handleShareTrack = useCallback(
    (track: Track) => {
      const text = `Sedang mendengarkan "${track.title}" — ${track.artist} di Auvalys Studio`;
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
        app: 'Auvalys Studio',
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
      a.download = `auvalys-backup-${new Date().toISOString().slice(0, 10)}.json`;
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

  // Safety nets: prevent Spotify iframe audio from ever colliding with Auvalys playback
  useEffect(() => {
    const onBlur = () => {
      const el = document.activeElement;
      if (el instanceof HTMLIFrameElement && el.getAttribute('data-spotify-embed') === 'true') {
        if (isPlaying) {
          pauseTrack();
          const spId = el.getAttribute('data-spotify-id');
          if (spId) setActiveSpotifyId(spId);
          showToast('Lagu Auvalys dijeda — Spotify sedang aktif');
        }
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== 'https://open.spotify.com') return;
      const data = e.data as { type?: string; payload?: { isPaused?: boolean } } | null;
      if (data?.type === 'playback_update' && data.payload?.isPaused === false && isPlaying) {
        pauseTrack();
        showToast('Lagu Auvalys dijeda — Spotify mulai diputar');
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('message', onMessage);
    };
  }, [isPlaying, pauseTrack, showToast]);

  // Real lock-screen / headset Media Session controls + keyboard shortcuts
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: 'Auvalys Studio',
        artwork: currentTrack.cover ? [{ src: currentTrack.cover, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        if (!isPlaying) togglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isPlaying) pauseTrack();
      });
      navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
      navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
    } catch {
      // ignore unsupported MediaSession actions
    }
  }, [currentTrack, isPlaying, togglePlay, pauseTrack, prevTrack, nextTrack]);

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
      const curTimeNow = mediaTime !== null ? mediaTime : currentTimeRef.current + dt;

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

          if (
            nextTr &&
            nextTr.audioUrl &&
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
            nextTr.audioUrl &&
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

      setCurrentTime((prev) => {
        const next = mediaTime !== null ? mediaTime : prev + dt;
        // Enforce A-B Loop cleanly
        if (loopA !== null && loopB !== null && loopB > loopA + 0.5 && next >= loopB) {
          audioEngine.seekHtmlAudio(loopA);
          return loopA;
        }
        // Real audio/HLS streams rely on native 'ended' callback; synth fallback advances here
        if (mediaTime === null && next >= currentTrack.duration) {
          if (playerState.repeat === 'one') {
            return 0;
          }
          if (
            playerState.repeat === 'off' &&
            !playerState.shuffle &&
            settings.pbEndQueue === 'Berhenti' &&
            queueTracks[queueTracks.length - 1]?.id === currentTrack.id
          ) {
            pauseTrack();
            return 0;
          }
          window.setTimeout(() => nextTrack(), 0);
          return 0;
        }
        return next;
      });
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

  // Full Spotify URL Import: extracts tracklist into native Auvalys tracks so EQ/FX/Lyrics/Full Audio work!
  const handleImportSpotify = async () => {
    const parsed = parseSpotifyUrl(importUrl);
    if (!parsed) {
      showToast('Link tidak valid! Contoh: open.spotify.com/playlist/...');
      return;
    }

    setImportingSpotify(true);
    const [extracted, oembed] = await Promise.all([
      extractSpotifyPlaylist(parsed.url),
      fetchSpotifyOEmbed(parsed.url),
    ]);
    setImportingSpotify(false);

    const name =
      customPlTitle.trim() ||
      extracted?.name?.trim() ||
      oembed?.title?.trim() ||
      `Spotify ${parsed.type.charAt(0).toUpperCase() + parsed.type.slice(1)}`;
    const cover = extracted?.cover || oembed?.thumbnail_url;
    const extractedTracks = extracted?.tracks || [];
    const newPlId = `sp-${Date.now()}`;

    if (extractedTracks.length > 0) {
      const preparedTracks = extractedTracks.map((tr) => ({
        ...tr,
        cover: tr.cover || cover || createCoverDataUri(tr.title, tr.c1, tr.c2, tr.shape),
      }));
      setTracks((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const fresh = preparedTracks.filter((t) => !existingIds.has(t.id));
        return [...fresh, ...prev];
      });
      const trackIds = preparedTracks.map((t) => t.id);
      const newPlaylist: Playlist = {
        id: newPlId,
        name,
        countDisplay: trackIds.length,
        pinned: true,
        trackIds,
        spotifyUrl: parsed.url,
        spotifyEmbedUrl: parsed.embedUrl,
        spotifyType: parsed.type,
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
      showToast(`"${name}" (${trackIds.length} lagu) siap diputar & diatur FX!`);
      return;
    }

    const newPlaylist: Playlist = {
      id: newPlId,
      name,
      pinned: true,
      trackIds: [],
      spotifyUrl: parsed.url,
      spotifyEmbedUrl: parsed.embedUrl,
      spotifyType: parsed.type,
      cover,
    };

    setPlaylists((prev) => [newPlaylist, ...prev]);
    setImportUrl('');
    setCustomPlTitle('');
    setSheet(null);
    setSelectedPlaylistId(newPlId);
    setSubPage('playlist');
    showToast(`Playlist "${name}" berhasil ditambahkan!`);
  };

  // Upgrade existing / legacy Spotify playlist into full native Auvalys tracks
  const handleUpgradeSpotifyPlaylist = useCallback(
    async (playlistId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl?.spotifyUrl) return;
      setUpgradingSpotifyId(playlistId);
      try {
        const extracted = await extractSpotifyPlaylist(pl.spotifyUrl);
        if (!extracted || extracted.tracks.length === 0) {
          showToast('Playlist belum bisa dimuat — pastikan playlist Spotify bersifat publik');
          return;
        }
        const preparedTracks = extracted.tracks.map((tr) => ({
          ...tr,
          cover: tr.cover || extracted.cover || pl.cover || createCoverDataUri(tr.title, tr.c1, tr.c2, tr.shape),
        }));
        const ids = preparedTracks.map((t) => t.id);
        setTracks((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const fresh = preparedTracks.filter((t) => !existingIds.has(t.id));
          return [...fresh, ...prev];
        });
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? {
                  ...p,
                  trackIds: ids,
                  countDisplay: ids.length,
                  cover: p.cover || extracted.cover,
                }
              : p
          )
        );
        showToast(`${ids.length} lagu Spotify siap disetting EQ, Lirik & Kecepatan!`);
      } finally {
        setUpgradingSpotifyId((prev) => (prev === playlistId ? null : prev));
      }
    },
    [playlists, showToast]
  );

  // Auto-upgrade legacy Spotify playlists the first time they are opened
  useEffect(() => {
    if (subPage !== 'playlist' || !selectedPlaylistId) return;
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl || !pl.spotifyUrl || pl.trackIds.length > 0) return;
    if (autoUpgradedSpotifyRef.current.has(pl.id)) return;
    autoUpgradedSpotifyRef.current.add(pl.id);
    handleUpgradeSpotifyPlaylist(pl.id);
  }, [subPage, selectedPlaylistId, playlists, handleUpgradeSpotifyPlaylist]);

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
              { t: 45, text: 'Trek hasil impor lokal Auvalys Studio' },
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

  const dynamicIslandCls =
    settings.diStyle === 'siang'
      ? 'bg-[#f4f4f6] text-[#09090b] border-black/15'
      : settings.diStyle === 'embun'
      ? 'bg-[#22d3ee]/25 text-white border-[#22d3ee]/40 backdrop-blur-md'
      : settings.diStyle === 'kristal'
      ? 'bg-white/15 text-white border-white/25 backdrop-blur-xl'
      : settings.diStyle === 'senja'
      ? 'bg-gradient-to-r from-[#27121b] to-[#141222] text-white border-[#ff6b35]/45'
      : 'bg-black text-white border-white/15';

  const activeSpotifyPlaylist = useMemo(
    () => (activeSpotifyId ? playlists.find((p) => p.id === activeSpotifyId) || null : null),
    [activeSpotifyId, playlists]
  );

  const ambientCover =
    (activeSpotifyPlaylist?.cover) || currentTrack?.cover || playlists.find((p) => p.cover)?.cover;

  return (
    <div className="relative w-full h-[100dvh] bg-[#040406] flex items-center justify-center overflow-hidden">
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
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] overflow-hidden z-0">
            <img
              src={ambientCover}
              alt=""
              aria-hidden="true"
              className={`w-full h-full object-cover blur-[72px] scale-125 opacity-22 dark:opacity-36 transition-all duration-700 ${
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

        {/* Decorative New Year String Lights */}
        <StringLights visible={settings.appNewYearDecor} />

        {/* Live Floating Dynamic Island Pill */}
        {settings.diEnabled && (
          <button
            type="button"
            onClick={() => {
              if (!currentTrack) {
                setSheet({ type: 'importLink' });
                return;
              }
              if (settings.diTouch === 'Jeda / Putar') togglePlay();
              else setNowPlayingOpen(true);
            }}
            className={`tap-press absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border cursor-pointer ${dynamicIslandCls} ${
              settings.diSize === 'Kecil'
                ? 'px-2 py-1 max-w-[165px]'
                : settings.diSize === 'Lebar'
                ? 'px-3.5 py-1.5 max-w-[260px]'
                : 'px-2.5 py-1.5 max-w-[208px]'
            } ${
              settings.diGlow === 'Cerah'
                ? 'shadow-[0_0_24px_rgba(255,107,53,0.48)]'
                : settings.diGlow === 'Mati'
                ? 'shadow-none'
                : 'shadow-lg'
            }`}
          >
            {currentTrack?.cover ? (
              <img
                src={currentTrack.cover}
                alt=""
                referrerPolicy="no-referrer"
                className={`w-[18px] h-[18px] object-cover shrink-0 ${
                  settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[5px]'
                }`}
              />
            ) : (
              <span
                className={`w-[18px] h-[18px] bg-[#1ed760]/25 text-[#1ed760] flex items-center justify-center shrink-0 ${
                  settings.diCoverShape === 'Lingkaran' ? 'rounded-full' : 'rounded-[5px]'
                }`}
              >
                <Music2 className="w-3 h-3" />
              </span>
            )}
            <span className="text-[11px] font-semibold truncate">
              {currentTrack
                ? settings.diCapsuleText === 'Artis'
                  ? currentTrack.artist
                  : currentTrack.title
                : 'Auvalys Studio'}
            </span>
            <WaveformDots active={isPlaying} color="#ff6b35" />
          </button>
        )}

        {/* Toast Notification */}
        {toastMsg && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-full bg-[#18181b] text-[#fafafa] border border-[#1ed760]/45 text-xs font-semibold shadow-xl max-w-[90%] text-center">
            {toastMsg}
          </div>
        )}

        {/* Main Scrollable Content */}
        <main
          className={`relative z-10 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar px-4 pt-11 ${
            currentTrack || activeSpotifyPlaylist ? 'pb-[158px]' : 'pb-[94px]'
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
              onClearAllPrompt={() => setSheet({ type: 'confirmClearAll' })}
            />
          )}

          {playerState.activeTab === 'pustaka' && (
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
              onOpenPlaylist={(playlistId) => {
                setSelectedPlaylistId(playlistId);
                setSubPage('playlist');
              }}
              onOpenPlaylistMenu={(playlistId) => setSheet({ type: 'playlistMenu', playlistId })}
              onDeletePlaylist={deletePlaylist}
              onDeleteTrack={deleteTrack}
              onPlayTrack={(id, src) => playTrack(id, src)}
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
          )}

          {playerState.activeTab === 'fx' && (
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
          )}

          {playerState.activeTab === 'kamu' && (
            <YouTab
              tracks={allKnownTracks}
              state={playerState}
              settings={settings}
              offlineCount={offlineList.length}
              focusRemainingSec={focusRunning ? focusRemainingSec : null}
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
                  setProfileNameDraft(settings.profileName || 'Auvalys User');
                  setProfileHandleDraft(settings.profileHandle || '@auvalys');
                  setSheet({ type: 'editProfile' });
                } else {
                  setSheet({ type });
                }
              }}
              onToast={showToast}
            />
          )}
        </main>

        {/* Sub-pages */}
        <SettingsPages
          subPage={subPage}
          tracks={tracks}
          allKnownTracks={allKnownTracks}
          playlists={playlists}
          selectedPlaylistId={selectedPlaylistId}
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
          onPlayOnlineTrack={playOnlineTrack}
          onSaveOnlineTrack={saveOnlineTrack}
          onPlayPlaylist={(pl, shuf) => {
            const ids = pl.trackIds.length ? pl.trackIds : tracks.map((t) => t.id);
            if (!ids.length) return;
            setPlayerState((prev) => ({ ...prev, queue: ids, shuffle: shuf }));
            const firstId = shuf ? ids[Math.floor(Math.random() * ids.length)] : ids[0];
            playTrack(firstId, pl.name);
          }}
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
            setProfileNameDraft(settings.profileName || 'Auvalys User');
            setProfileHandleDraft(settings.profileHandle || '@auvalys');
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
          onRemoveOffline={handleRemoveOffline}
          onExportOfflineFile={handleExportOfflineFile}
          onPlayOfflineTrack={handlePlayOfflineTrack}
          onPlayAllOffline={handlePlayAllOffline}
          onOpenSuaraSheet={() => setSuaraSheetGlobalOpen(true)}
          onSelectSoundStyle={handleSelectSoundStyle}
          onOpenAi={() => setAiOpen(true)}
          onOpenSongStudio={() => setSongStudioOpen(true)}
          onSaveSmartPlaylist={handleSaveSmartPlaylist}
          onToast={showToast}
        />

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
                    Spotify Aktif · Auvalys dijeda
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
            className="absolute left-3 right-3 bottom-[74px] z-30"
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
                    className="h-full bg-[#1ed760] transition-all duration-100"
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
        <div className="absolute left-3 right-3 bottom-3 z-30 flex items-center gap-2.5">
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
            className={`tap-press auv-glass-pill w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
              subPage === 'search' ? '!border-[#1ed760] text-[#1ed760]' : 'text-[var(--text-primary)]'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>
        </div>

        {/* Full-Screen Now Playing Sheet */}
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

        {/* Shared Bottom Sheet Modal Host */}
        {sheet && (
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

              {sheet.type === 'addToPlaylist' && (
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                    Pilih Playlist
                  </h3>
                  {playlists.filter((p) => !p.spotifyEmbedUrl).length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)] py-3">
                      Belum ada playlist lokal. Buat dulu lewat tombol + di Pustaka.
                    </p>
                  ) : (
                    playlists
                      .filter((p) => !p.spotifyEmbedUrl)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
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
                            showToast(`Masuk ke ${p.name}`);
                          }}
                          className="tap-press w-full text-left px-3 py-3 rounded-xl text-sm font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          {p.name}
                        </button>
                      ))
                  )}
                </div>
              )}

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

              {sheet.type === 'libPlus' && (
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] mb-2">
                    Tambah Musik atau Playlist
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSheet({ type: 'importLink' })}
                    className="tap-press w-full flex items-center gap-3 text-left px-3 py-3 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Link2 className="w-5 h-5 text-[#1ed760]" />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Impor Playlist Spotify
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Tempel link open.spotify.com/playlist/...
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
                        Impor Audio dari HP (MP3/WAV/M4A)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Putar lagu asli dari perangkat + efek EQ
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
                        Tautan Spotify (Playlist / Album / Lagu)
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Langsung tampil &amp; bisa diputar di aplikasi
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
                        File Audio (MP3/WAV/M4A) atau CSV / M3U
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        Pilih file langsung dari perangkatmu
                      </div>
                    </div>
                  </button>
                </div>
              )}

              {sheet.type === 'importLink' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      Masukkan Playlist Spotify
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      Tempel link publik playlist, album, atau lagu Spotify. Lagu aslinya akan langsung tampil dan bisa diputar di Auvalys.
                    </p>
                  </div>
                  <input
                    type="url"
                    autoFocus
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://open.spotify.com/playlist/..."
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                  />
                  <input
                    type="text"
                    value={customPlTitle}
                    onChange={(e) => setCustomPlTitle(e.target.value)}
                    placeholder="Nama custom (opsional — otomatis diambil dari Spotify)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
                  />
                  <button
                    type="button"
                    disabled={importingSpotify}
                    onClick={handleImportSpotify}
                    className="tap-press w-full py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {importingSpotify ? 'Memuat dari Spotify...' : 'Tambahkan & Putar Spotify'}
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

              {sheet.type === 'room' && (
                <div className="space-y-3">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                    Dengar Bersama
                  </h3>
                  <div className="flex items-center gap-3 p-3 rounded-2xl auv-card">
                    <div className="w-11 h-11 rounded-xl bg-[#1ed760]/20 text-[#1ed760] flex items-center justify-center shrink-0">
                      <Music2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                        Ruang: AUVALYS-2027
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] truncate">
                        {currentTrack ? currentTrack.title : 'Belum ada lagu diputar'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText('AUVALYS-2027').catch(() => {});
                      showToast('Kode AUVALYS-2027 disalin');
                    }}
                    className="tap-press w-full py-2.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                  >
                    Salin Kode Ruang
                  </button>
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
                <div className="space-y-2">
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">Statistik Kamu</h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed tabular-nums">
                    Lagu tersimpan: <strong className="text-[var(--text-primary)]">{tracks.length}</strong>
                    <br />
                    Playlist tersimpan: <strong className="text-[var(--text-primary)]">{playlists.length}</strong>
                    <br />
                    Favorit: <strong className="text-[var(--text-primary)]">{playerState.likes.length}</strong>
                  </p>
                </div>
              )}

              {sheet.type === 'profile' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#1ed760]/18 border border-[#1ed760]/35 text-[#1ed760] flex items-center justify-center text-lg font-extrabold shrink-0">
                      {(settings.profileName || 'A').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-extrabold text-[var(--text-primary)] truncate">
                        {settings.profileName || 'Auvalys User'}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums truncate">
                        {settings.profileHandle || '@auvalys'} · {tracks.length} lagu · {playlists.length} playlist
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileNameDraft(settings.profileName || 'Auvalys User');
                      setProfileHandleDraft(settings.profileHandle || '@auvalys');
                      setSheet({ type: 'editProfile' });
                    }}
                    className="tap-press w-full py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPen className="w-4 h-4" />
                    Edit Profil Lokal
                  </button>
                </div>
              )}

              {sheet.type === 'editProfile' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                      <UserPen className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        Edit Profil Lokal
                      </h3>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Disimpan aman hanya di perangkat kamu.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        Nama Tampilan
                      </label>
                      <input
                        type="text"
                        autoFocus
                        maxLength={32}
                        value={profileNameDraft}
                        onChange={(e) => setProfileNameDraft(e.target.value)}
                        placeholder="Auvalys User"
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
                        placeholder="@auvalys"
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
                        const cleanName = profileNameDraft.trim() || 'Auvalys User';
                        let cleanHandle = profileHandleDraft.trim().replace(/\s+/g, '') || '@auvalys';
                        if (!cleanHandle.startsWith('@')) cleanHandle = `@${cleanHandle}`;
                        updateSettings({ profileName: cleanName, profileHandle: cleanHandle });
                        setSheet(null);
                        showToast('Profil lokal diperbarui');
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
                    Bantuan Auvalys Studio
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

        {/* Focus Timer (Pomodoro Musik) */}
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

        {/* Global Sound Sheet accessible directly from Pencarian / Sub-pages */}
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

        {/* Auralieys AI Smart Assistant */}
        <AuralieysAiModal
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          appContext={{
            currentTrack: currentTrack ? `${currentTrack.title} - ${currentTrack.artist}` : undefined,
            soundStyle: settings.soundStyle,
            volume: settings.volume,
            volumeBoost: settings.volumeBoost ?? 145,
            karaokeMode: Boolean(settings.karaokeMode),
            libraryCount: tracks.length,
            offlineCount: offlineList.length,
            playlistCount: playlists.length,
          }}
          onRunAction={handleAiAction}
          onSetStyle={handleSelectSoundStyle}
        />

        {/* Studio Lagu AI (Create original songs via Gemini composition + WAV synth) */}
        <AiSongStudioModal
          open={songStudioOpen}
          artistName={settings.profileName || 'Auralieys Studio'}
          onClose={() => setSongStudioOpen(false)}
          onPlayTrack={handlePlayGeneratedAiTrack}
          onSaveToLibrary={(track) => saveOnlineTrack(track)}
          onDownloadOffline={handleDownloadOffline}
          onToast={showToast}
        />

        {/* Aesthetic Feature #1: Layar Ambien / Standby Clock Full-Screen */}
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

        {/* Local SHA-256 4-Digit PIN Lock Screen */}
        {isLocked && Boolean(settings.pinHash) && (
          <LockScreen
            profileName={settings.profileName || 'Auvalys Studio'}
            pinHash={settings.pinHash}
            onUnlock={() => setIsLocked(false)}
            onResetPin={() => {
              updateSettings({ pinHash: '' });
              setIsLocked(false);
              showToast('Kunci PIN dimatikan');
            }}
          />
        )}
        {/* Offline network state indicator */}
        <OfflineIndicator />
      </div>
    </div>
  );
}
