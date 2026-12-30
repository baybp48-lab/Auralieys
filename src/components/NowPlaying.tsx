import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Bookmark,
  Bot,
  CarFront,
  Check,
  ChevronDown,
  Clock,
  Disc3,
  Download,
  FastForward,
  FileEdit,
  Flame,
  Guitar,
  Headphones,
  Heart,
  Image as ImageIcon,
  ImageDown,
  LayoutGrid,
  ListMusic,
  Loader2,
  Maximize2,
  MessageSquareText,
  MicOff,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Rewind,
  RotateCcw,
  RotateCw,
  Scissors,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Speaker,
  Trash2,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { formatTime, SOUND_STYLES } from '../data';
import { useDominantCoverColor } from '../services/coverColor';
import { downloadLyricCardPng } from '../services/lyricCard';
import { CustomAudioPreset, RepeatMode, SavedMoment, SoundStyleId, StudioSettings, Track } from '../types';
import { CarModeOverlay } from './CarModeOverlay';
import { getTrackChordProgression, GuitarChordView } from './GuitarChordView';
import { DisplaySheet, SuaraSheet } from './PlayerSheets';
import { WaveformDots } from './SharedUI';

interface NowPlayingProps {
  open: boolean;
  track?: Track;
  sourceLabel: string;
  queue: Track[];
  currentTime: number;
  isPlaying: boolean;
  isLiked: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  settings: StudioSettings;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLove: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onSelectSoundStyle: (id: SoundStyleId) => void;
  onResetSound: () => void;
  onSeek: (sec: number) => void;
  onPlayTrack: (trackId: string) => void;
  onMoveQueueItem: (index: number, dir: -1 | 1) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onClearQueue: () => void;
  onEditLyrics: (trackId: string) => void;
  onRefreshLyrics: (track: Track) => void;
  isLyricsLoading?: boolean;
  isFullResolving?: boolean;
  loopA: number | null;
  loopB: number | null;
  onSetABLoop?: (a: number | null, b: number | null) => void;
  onCycleABLoop: () => void;
  moments: SavedMoment[];
  onAddMoment: (trackId: string, timeSec: number, note: string) => void;
  onDeleteMoment: (id: string) => void;
  onOpenMenu: () => void;
  onShareTrack: (track: Track) => void;
  onSkipRelative: (deltaSec: number) => void;
  isOffline: boolean;
  isDownloadingOffline: boolean;
  onDownloadOffline: (track: Track) => void;
  customPresets: CustomAudioPreset[];
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: CustomAudioPreset) => void;
  onDeletePreset: (id: string) => void;
  onOpenAi: () => void;
  onOpenStandby: () => void;
  onToast: (msg: string) => void;
}

export function NowPlaying({
  open,
  track,
  sourceLabel,
  queue,
  currentTime,
  isPlaying,
  isLiked,
  shuffle,
  repeat,
  settings,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleLove,
  onToggleShuffle,
  onCycleRepeat,
  onUpdateSettings,
  onSelectSoundStyle,
  onResetSound,
  onSeek,
  onPlayTrack,
  onMoveQueueItem,
  onRemoveFromQueue,
  onClearQueue,
  onEditLyrics,
  onRefreshLyrics,
  isLyricsLoading = false,
  isFullResolving = false,
  loopA,
  loopB,
  onSetABLoop,
  onCycleABLoop,
  moments,
  onAddMoment,
  onDeleteMoment,
  onOpenMenu,
  onShareTrack,
  onSkipRelative,
  isOffline,
  isDownloadingOffline,
  onDownloadOffline,
  customPresets,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onOpenAi,
  onOpenStandby,
  onToast,
}: NowPlayingProps) {
  const [chordMode, setChordMode] = useState(false);
  const [suaraOpen, setSuaraOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [djOpen, setDjOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'lyrics' | 'moments' | 'queue'>('lyrics');
  const [lyricOffsetSec, setLyricOffsetSec] = useState(0);
  const [momentNote, setMomentNote] = useState('');
  const [containerSize, setContainerSize] = useState({ width: 412, height: 860 });
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 412,
    height: typeof window !== 'undefined' ? window.innerHeight : 860,
  }));
  const [holdingCover, setHoldingCover] = useState(false);
  const [kacaRightTab, setKacaRightTab] = useState<'lyrics' | 'queue'>('lyrics');
  const [spectrumBars, setSpectrumBars] = useState<number[]>(() => Array(20).fill(0.1));
  const [beatBass, setBeatBass] = useState(0);
  const [floatingVibes, setFloatingVibes] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [mediaMode, setMediaMode] = useState<'video' | 'image'>('video');
  const [ytMuted, setYtMuted] = useState<boolean>(true);
  const [carModeOpen, setCarModeOpen] = useState(false);
  const rimGlowColor = useDominantCoverColor(track?.cover, track?.c1 || '#1ed760');

  const lyricScrollRef = useRef<HTMLDivElement | null>(null);
  const kacaLyricScrollRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number>(0);
  const holdTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  // Live audio frequency spectrum & beat energy loop for visualizer & Beat Glow
  useEffect(() => {
    const vizMode = settings.coverVisualizer || 'bar';
    const beatGlow = settings.partyBeatGlow ?? true;
    if (!open || !isPlaying || (vizMode === 'off' && !beatGlow)) {
      setSpectrumBars(Array(20).fill(0.08));
      setBeatBass(0);
      return;
    }

    let rafId = 0;
    let lastTick = 0;
    const tick = (now: number) => {
      if (now - lastTick >= 44) {
        lastTick = now;
        const m = audioEngine.getSpectrumMetrics(20);
        setSpectrumBars(m.bars);
        setBeatBass(m.bass);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, isPlaying, settings.coverVisualizer, settings.partyBeatGlow]);

  const triggerVibeStamp = useCallback(
    (emoji: string, label: string) => {
      if (!track) return;
      const id = Date.now() + Math.random();
      const x = 18 + Math.random() * 64;
      setFloatingVibes((prev) => [...prev.slice(-6), { id, emoji, x }]);
      window.setTimeout(() => {
        setFloatingVibes((prev) => prev.filter((item) => item.id !== id));
      }, 1250);
      onAddMoment(track.id, Math.round(currentTime), `${emoji} ${label}`);
    },
    [track, currentTime, onAddMoment]
  );

  const handleToggle15sLoop = useCallback(() => {
    if (!track) return;
    if (loopA !== null && loopB !== null) {
      if (onSetABLoop) {
        onSetABLoop(null, null);
        onToast('Loop Reff 15d dimatikan');
      } else {
        onCycleABLoop();
      }
      return;
    }
    const start = Math.max(0, Math.floor(currentTime));
    const end = Math.min(Math.max(start + 4, track.duration), start + 15);
    if (onSetABLoop) {
      onSetABLoop(start, end);
      onToast(`Loop Reff 15d aktif (${formatTime(start)} – ${formatTime(end)})`);
    } else {
      onCycleABLoop();
    }
  }, [track, loopA, loopB, currentTime, onSetABLoop, onCycleABLoop, onToast]);

  useEffect(() => {
    setLyricOffsetSec(0);
    setMediaMode(track?.mediaViewMode === 'image' ? 'image' : 'video');
    setYtMuted(true);
  }, [track?.id, track?.mediaViewMode]);

  // Track real browser/phone viewport & container dimensions for Landscape rotation / wide expansion
  useEffect(() => {
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingCover(false);
  }, []);

  const makeCoverHoldHandlers = useCallback(
    (onQuickTap?: () => void) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button === 2) return;
        longPressFiredRef.current = false;
        setHoldingCover(true);
        if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = window.setTimeout(() => {
          longPressFiredRef.current = true;
          setHoldingCover(false);
          try {
            navigator.vibrate?.(18);
          } catch {
            // ignore
          }
          setMoreOpen(false);
          setDisplayOpen(true);
        }, 420);
      },
      onPointerUp: () => {
        clearHoldTimer();
      },
      onPointerLeave: () => {
        clearHoldTimer();
      },
      onPointerCancel: () => {
        clearHoldTimer();
      },
      onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
        e.preventDefault();
        clearHoldTimer();
        longPressFiredRef.current = true;
        setMoreOpen(false);
        setDisplayOpen(true);
      },
      onClick: () => {
        if (longPressFiredRef.current) {
          longPressFiredRef.current = false;
          return;
        }
        onQuickTap?.();
      },
    }),
    [clearHoldTimer]
  );

  const pct = track ? Math.min(100, Math.max(0, (currentTime / Math.max(1, track.duration)) * 100)) : 0;
  const remaining = track ? Math.max(0, track.duration - currentTime) : 0;
  const effectiveLyricTime = Math.max(0, currentTime + lyricOffsetSec);

  let activeLyricIdx = 0;
  if (track && track.lyrics.length > 0) {
    track.lyrics.forEach((line, idx) => {
      if (effectiveLyricTime >= line.t) activeLyricIdx = idx;
    });
  }

  // Per-word fill progress across the currently active lyric line (for "per kata" feel)
  const activeLineProgress = useMemo(() => {
    if (!track || track.lyrics.length === 0) return 0;
    const curLine = track.lyrics[activeLyricIdx];
    const nextLine = track.lyrics[activeLyricIdx + 1];
    if (!curLine) return 0;
    const endT = nextLine ? Math.max(curLine.t + 1.2, nextLine.t) : curLine.t + 4;
    return Math.min(1, Math.max(0, (effectiveLyricTime - curLine.t) / (endT - curLine.t)));
  }, [track, activeLyricIdx, effectiveLyricTime]);

  const chordProg = useMemo(
    () => (track ? getTrackChordProgression(track.title, settings.chordCapo ?? 4) : null),
    [track, settings.chordCapo]
  );

  // Next track for "Setelah ini" card
  const curQueueIdx = track ? queue.findIndex((q) => q.id === track.id) : -1;
  const nextUpTrack =
    queue.length > 1
      ? queue[(curQueueIdx + 1 + queue.length) % queue.length]
      : track;

  // Track-specific saved moments for progress bar markers
  const trackMoments = useMemo(
    () => (track ? moments.filter((m) => m.trackId === track.id) : []),
    [moments, track]
  );

  // Dynamic codec badge text matching quality setting
  const codecBadge = (() => {
    const styleLabel = SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label;
    const base =
      settings.pbQuality === 'Hi-Fi'
        ? 'FLAC · 960 kbps'
        : settings.pbQuality === 'Jernih'
        ? 'Opus · 256 kbps'
        : settings.pbQuality === 'Seimbang'
        ? 'Opus · 134 kbps'
        : 'AAC · 96 kbps';
    return settings.soundStyle !== 'asli' && styleLabel ? `${styleLabel} · ${base.split(' · ')[1]}` : base;
  })();

  useEffect(() => {
    if (!open || !track || !drawerOpen || drawerTab !== 'lyrics' || !settings.lyrFollow || !lyricScrollRef.current) return;
    const container = lyricScrollRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-lidx="${activeLyricIdx}"]`);
    if (activeEl) {
      const top = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, [activeLyricIdx, open, track, drawerOpen, drawerTab, settings.lyrFollow]);

  // Auto-scroll right-column lyrics inside Kartu Kaca Landscape
  useEffect(() => {
    if (!open || !track || kacaRightTab !== 'lyrics' || !settings.lyrFollow || !kacaLyricScrollRef.current) return;
    const container = kacaLyricScrollRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-klidx="${activeLyricIdx}"]`);
    if (activeEl) {
      const top = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, [activeLyricIdx, open, track, kacaRightTab, settings.lyrFollow]);

  if (!open || !track) return null;

  // HANYA Klasik dan Kartu Kaca yang masuk Mode Lanskap! Tegak (dan Vinyl/Kaset) selalu tegak vertikal.
  const allowsLandscape = settings.playerLayout === 'klasik' || settings.playerLayout === 'kaca';
  const orientationSetting = settings.orientationMode || 'landscape';
  const isLandscape =
    allowsLandscape &&
    (orientationSetting === 'landscape'
      ? true
      : orientationSetting === 'portrait'
      ? false
      : containerSize.width >= 540 && containerSize.width > containerSize.height * 1.08);

  const shouldRotate90 =
    isLandscape && viewportSize.width < 560 && viewportSize.height > viewportSize.width;

  const isTegak = settings.playerLayout === 'tegak' && !chordMode;
  const isKaca = settings.playerLayout === 'kaca' && !chordMode;
  const isVinyl = settings.playerLayout === 'vinyl' && !chordMode;
  const isKaset = settings.playerLayout === 'kaset' && !chordMode;
  const useBlurBg = settings.playerBgMode === 'kabut';
  const glassTint = settings.glassTint || 'crystal';
  const lightKacaUi = isLandscape && isKaca && useBlurBg && glassTint === 'crystal';
  const vizMode = settings.coverVisualizer || 'bar';
  const beatGlow = settings.partyBeatGlow ?? true;
  const showInlineChords = settings.showInlineChords ?? true;

  // Video klip hanya aktif untuk lagu yang berasal dari YouTube Music
  const ytVideoId = (() => {
    const candidates = [track.videoUrl || '', track.embedUrl || ''];
    for (const url of candidates) {
      const m = url.match(/(?:embed\/|watch\?(?:.*&)?v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{10,14})/i);
      if (m?.[1]) return m[1];
    }
    return null;
  })();
  const isYtTrack = Boolean(
    (track.isYouTubeMusic || track.id.startsWith('yt-') || track.id.startsWith('ytm-')) &&
      (ytVideoId || track.embedUrl)
  );
  const showYtVideo = isYtTrack && mediaMode === 'video';
  const ytEmbedSrc = ytVideoId
    ? `https://www.youtube.com/embed/${ytVideoId}?autoplay=1&mute=${ytMuted ? 1 : 0}&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`
    : track.embedUrl || '';

  const renderYtControls = (extraCls = '') => {
    if (!isYtTrack) return null;
    return (
      <div
        className={`z-30 flex items-center justify-center gap-2 ${extraCls}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/[0.12]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (mediaMode !== 'image') {
                setMediaMode('image');
                onToast('Mode Gambar Sampul Aktif');
              }
            }}
            className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer ${
              mediaMode === 'image'
                ? 'bg-white/90 text-[#0c0e12] shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3 h-3" />
            <span>Gambar</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (mediaMode !== 'video') {
                setMediaMode('video');
                onToast('Mode Video Klip YouTube Aktif');
              }
            }}
            className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer ${
              mediaMode === 'video'
                ? 'bg-white/90 text-[#0c0e12] shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Video className={`w-3 h-3 ${mediaMode === 'video' ? 'text-red-600' : ''}`} />
            <span>Video</span>
          </button>
        </div>
        {showYtVideo && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setYtMuted((m) => !m);
              onToast(ytMuted ? 'Suara video YouTube aktif' : 'Audio EQ Zynova aktif (video hening)');
            }}
            title={ytMuted ? 'Aktifkan suara asli video' : 'Bisukan suara video'}
            className="tap-press px-2.5 py-1 rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/[0.12] text-[10.5px] font-semibold text-white/85 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            {ytMuted ? (
              <>
                <VolumeX className="w-3 h-3 text-white/70" />
                <span>Audio EQ</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3 h-3 text-[#1ed760]" />
                <span>Suara Video</span>
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  const renderYtVideoIframe = () => (
    <div
      className="w-full h-full relative flex items-center justify-center overflow-hidden"
      style={{
        background: `linear-gradient(135deg, ${track.c2 || '#101319'} 0%, #090b10 100%)`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <iframe
        key={`${track.id}-${ytMuted ? 'muted' : 'sound'}`}
        src={ytEmbedSrc}
        title={track.title}
        className="w-full h-full border-none pointer-events-auto relative z-[1]"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
      {/* Subtle edge vignette so video blends smoothly into the ambient player canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          boxShadow: 'inset 0 0 28px 6px rgba(8, 10, 14, 0.52)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-6 z-[2] bg-gradient-to-b from-black/35 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6 z-[2] bg-gradient-to-t from-black/35 to-transparent"
      />
    </div>
  );

  const currentLyric = track.lyrics[activeLyricIdx]?.text || '';
  const nextLyric = track.lyrics[activeLyricIdx + 1]?.text || '';

  const sectionMarkers = [0.16, 0.22, 0.44, 0.49, 0.71, 0.76, 0.89];

  const renderMorePopover = (alignClass = 'right-0 top-12') =>
    moreOpen ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute ${alignClass} z-50 w-[228px] rounded-[22px] bg-[#1b2027]/95 backdrop-blur-2xl border border-white/18 shadow-[0_24px_60px_rgba(0,0,0,0.82)] py-1.5 text-white`}
      >
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setDisplayOpen(true);
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <LayoutGrid className="w-4 h-4 text-[#1ed760]" />
          <span>Tampilan pemutar</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setDjOpen(true);
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <Zap className="w-4 h-4 text-amber-400" />
          <span>Meja DJ FX &amp; Vibe</span>
        </button>
        {allowsLandscape ? (
          <button
            type="button"
            onClick={() => {
              const nextOrient = isLandscape ? 'portrait' : 'landscape';
              onUpdateSettings({ orientationMode: nextOrient });
              onToast(nextOrient === 'landscape' ? 'Mode Lanskap Aktif' : 'Mode Potret Aktif');
              setMoreOpen(false);
            }}
            className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            <RotateCw className="w-4 h-4 text-sky-400" />
            <span>{isLandscape ? 'Ubah ke Mode Potret' : 'Ubah ke Mode Lanskap'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onUpdateSettings({ playerLayout: 'kaca', orientationMode: 'landscape' });
              onToast('Kartu Kaca Lanskap aktif!');
              setMoreOpen(false);
            }}
            className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            <RotateCw className="w-4 h-4 text-sky-400" />
            <span>Buka Kartu Kaca Lanskap</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setSuaraOpen(true);
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#60a5fa]" />
          <span>Suara &amp; Equalizer</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            onOpenStandby();
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <Maximize2 className="w-4 h-4 text-violet-300" />
          <span>Layar Ambien Standby</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            onEditLyrics(track.id);
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <FileEdit className="w-4 h-4 text-amber-400" />
          <span>Edit Lirik (.LRC)</span>
        </button>
        <div className="px-4 py-2 border-t border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-white/60">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Jam Tidur</span>
            </span>
            <span className="text-[#1ed760]">{settings.pbSleepTimer}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(['Mati', '15 menit', '30 menit', '60 menit'] as const).map((opt) => {
              const active = settings.pbSleepTimer === opt;
              const short = opt === 'Mati' ? 'Off' : opt.replace(' menit', 'm');
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ pbSleepTimer: opt });
                    onToast(opt === 'Mati' ? 'Jam tidur dimatikan' : `Jam tidur: ${opt}`);
                    setMoreOpen(false);
                  }}
                  className={`tap-press py-1 rounded-full text-[10.5px] font-bold cursor-pointer ${
                    active
                      ? 'bg-[#1ed760] text-[#051b0c]'
                      : 'bg-white/10 text-white/75 hover:bg-white/15'
                  }`}
                >
                  {short}
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            onDownloadOffline(track);
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          {isOffline ? (
            <Check className="w-4 h-4 text-[#1ed760]" />
          ) : (
            <Download className="w-4 h-4 text-[#1ed760]" />
          )}
          <span>{isOffline ? 'Tersimpan Offline' : 'Unduh Offline'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setCarModeOpen(true);
            onToast('Mode Berkendara aktif — tombol ekstra besar');
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <CarFront className="w-4 h-4 text-[#1ed760]" />
          <span>Mode Berkendara</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            onOpenAi();
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          <Bot className="w-4 h-4 text-sky-400" />
          <span>Tanya Zynova AI</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            onOpenMenu();
          }}
          className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-semibold text-white/80 hover:bg-white/10 cursor-pointer border-t border-white/10"
        >
          <MoreHorizontal className="w-4 h-4 text-white/70" />
          <span>Opsi lagu lainnya</span>
        </button>
      </div>
    ) : null;

  return (
    <section
      ref={sheetRef}
      onClick={() => {
        if (moreOpen) setMoreOpen(false);
      }}
      onTouchStart={(e) => {
        touchStartY.current = shouldRotate90 ? e.touches[0].clientX : e.touches[0].clientY;
      }}
      onTouchEnd={(e) => {
        if (suaraOpen || displayOpen || drawerOpen) return;
        const el = sheetRef.current;
        const delta = shouldRotate90
          ? touchStartY.current - e.changedTouches[0].clientX
          : e.changedTouches[0].clientY - touchStartY.current;
        if (el && el.scrollTop <= 6 && delta > 85) {
          onClose();
        }
      }}
      className={`${
        shouldRotate90
          ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100dvh] h-[100vw]'
          : 'absolute inset-0'
      } z-50 flex flex-col overflow-hidden bg-[#06090b] text-white`}
    >
      {/* Background Atmosphere (Kabut sampul + GlassTint + Song-Matched Dual Spotlight + Beat Glow) */}
      {useBlurBg ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            className={`w-full h-full object-cover scale-125 transition-all duration-700 ${
              isLandscape && isKaca
                ? glassTint === 'crystal'
                  ? 'blur-[62px] opacity-90 saturate-125 brightness-105'
                  : 'blur-[68px] opacity-70 saturate-125'
                : 'blur-[72px] opacity-60 saturate-125 ambient-drift'
            }`}
          />
          {isLandscape && isKaca ? (
            glassTint === 'aurora' ? (
              <div
                className="absolute inset-0 backdrop-blur-[12px]"
                style={{
                  background: `radial-gradient(circle at 22% 38%, ${rimGlowColor}38, transparent 52%), radial-gradient(circle at 78% 60%, ${track.c2 || '#38bdf8'}33, transparent 55%), linear-gradient(135deg, rgba(16,12,38,0.72), rgba(10,28,44,0.62), rgba(32,14,48,0.72))`,
                }}
              />
            ) : glassTint === 'dark' ? (
              <div
                className="absolute inset-0 backdrop-blur-[10px]"
                style={{
                  background: `radial-gradient(circle at 46% 48%, ${rimGlowColor}30, transparent 56%), radial-gradient(circle at 82% 24%, ${track.c2 || rimGlowColor}26, transparent 52%), linear-gradient(135deg, rgba(8,10,15,0.78), rgba(12,15,22,0.64), rgba(6,8,12,0.84))`,
                }}
              />
            ) : (
              <div
                className="absolute inset-0 backdrop-blur-[10px]"
                style={{
                  background: `radial-gradient(circle at 46% 48%, ${rimGlowColor}36, transparent 56%), linear-gradient(135deg, rgba(255,255,255,0.46), rgba(255,255,255,0.24), rgba(255,255,255,0.4))`,
                }}
              />
            )
          ) : isLandscape ? (
            <div
              className="absolute inset-0 backdrop-blur-[10px]"
              style={{
                background: `radial-gradient(circle at 28% 50%, ${rimGlowColor}42, transparent 52%), radial-gradient(circle at 78% 22%, ${track.c2 || rimGlowColor}30, transparent 50%), linear-gradient(145deg, rgba(6,8,12,0.62), rgba(7,10,15,0.74), rgba(4,6,9,0.9))`,
              }}
            />
          ) : glassTint === 'aurora' ? (
            <div className="absolute inset-0 bg-gradient-to-b from-[#170f2e]/62 via-[#091826]/74 to-[#05080a]/96" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-[#070d10]/68 to-[#05080a]/96" />
          )}

          {/* Live Bass-Driven Beat Glow Stage Aura */}
          {beatGlow && isPlaying && (
            <div
              className="absolute inset-0 transition-opacity duration-150"
              style={{
                opacity: 0.16 + beatBass * 0.36,
                background:
                  glassTint === 'aurora'
                    ? `radial-gradient(circle at 48% 46%, ${rimGlowColor}66, rgba(168,85,247,0.34) 42%, transparent 72%)`
                    : `radial-gradient(circle at ${isLandscape && !isKaca ? '30% 50%' : '50% 46%'}, ${rimGlowColor}72, transparent 66%)`,
              }}
            />
          )}
        </div>
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isLandscape
              ? `radial-gradient(circle at 30% 50%, ${rimGlowColor}26, transparent 52%), linear-gradient(145deg, #0b0e11, #050608)`
              : 'linear-gradient(to bottom, #0b0e11, #050608)',
          }}
        />
      )}

      {/* Full-bleed hero artwork backdrop when Portrait + "Tegak" */}
      {!isLandscape && isTegak && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[59%] overflow-hidden">
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-transform duration-700 ${
              holdingCover ? 'scale-[0.985]' : isPlaying && settings.pMovingCover ? 'cover-breath' : ''
            }`}
          />
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 via-black/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-[#06090b] via-[#06090b]/75 to-transparent" />
        </div>
      )}

      {/* ===================== LANDSCAPE VIEW (Hanya Klasik & Kartu Kaca) ===================== */}
      {isLandscape ? (
        isKaca ? (
          /* LANDSCAPE KARTU KACA — 3-Column Song-Matched Studio View */
          <div
            className={`relative z-10 flex-1 flex flex-col justify-between px-4 sm:px-5 lg:px-7 pt-2 pb-2.5 overflow-hidden select-none ${
              lightKacaUi ? 'text-[#12151a]' : 'text-white'
            }`}
          >
            {/* Top Bar: Subtle Close Chevron + Center Grab Pill + Quick Portrait Toggle */}
            <div className="flex items-center justify-between gap-2 shrink-0 h-7">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemutar"
                className={`tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                  lightKacaUi
                    ? 'bg-white/50 text-[#12151a]/80 hover:bg-white/75'
                    : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                }`}
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span className="truncate max-w-[140px]">{sourceLabel || 'Sedang diputar'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Geser turun untuk menutup"
                className={`tap-press w-12 h-1.5 rounded-full cursor-pointer transition-colors ${
                  lightKacaUi ? 'bg-black/25 hover:bg-black/40' : 'bg-white/30 hover:bg-white/50'
                }`}
              />

              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ orientationMode: 'portrait' });
                  onToast('Mode Potret Aktif');
                }}
                aria-label="Kembali ke mode potret"
                title="Ubah ke Mode Potret"
                className={`tap-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                  lightKacaUi
                    ? 'bg-white/50 text-[#12151a]/80 hover:bg-white/75'
                    : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: rimGlowColor, boxShadow: `0 0 8px ${rimGlowColor}` }}
                />
                <span>{isFullResolving ? 'Memuat...' : codecBadge}</span>
                <RotateCw className="w-3 h-3 opacity-75" />
              </button>
            </div>

            {/* Main Responsive 3-Column Stage */}
            <div className="flex-1 min-h-0 grid grid-cols-[minmax(200px,1fr)_auto_minmax(210px,1.2fr)] items-center gap-3.5 sm:gap-5 lg:gap-7 py-1.5">
              {/* COLUMN 1: Left Frosted Glass Mini Player Card (Song-Matched Rim Glow) */}
              <div
                className={`relative w-full max-w-[300px] justify-self-end rounded-[24px] p-3.5 sm:p-4 backdrop-blur-2xl border space-y-2.5 sm:space-y-3 transition-all ${
                  lightKacaUi
                    ? 'bg-white/72 border-white/85 text-[#12151a]'
                    : glassTint === 'aurora'
                    ? 'bg-[#171230]/68 border-white/20 text-white'
                    : 'bg-[#0e121a]/74 border-white/16 text-white'
                }`}
                style={{
                  boxShadow: lightKacaUi
                    ? `0 20px 46px rgba(0,0,0,0.16), 0 0 34px ${rimGlowColor}26, inset 0 1px 0 rgba(255,255,255,0.95)`
                    : `0 22px 54px rgba(0,0,0,0.56), 0 0 36px ${rimGlowColor}28, inset 0 1px 0 rgba(255,255,255,0.18)`,
                }}
              >
                {/* Header: Title/Artist + 3 icons [AudioLines, Heart, More] */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] sm:text-[16px] font-extrabold tracking-[-0.02em] truncate leading-tight">
                      {track.title}
                    </h2>
                    <p
                      className={`text-[12px] sm:text-[12.5px] font-medium truncate mt-0.5 ${
                        lightKacaUi ? 'text-[#12151a]/65' : 'text-white/65'
                      }`}
                    >
                      {track.artist}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                    <button
                      type="button"
                      onClick={() => setSuaraOpen(true)}
                      aria-label="Pengaturan suara"
                      title="Suara & Efek"
                      className={`tap-press w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer ${
                        settings.soundStyle !== 'asli'
                          ? ''
                          : lightKacaUi
                          ? 'text-[#12151a]/80 hover:bg-black/10'
                          : 'text-white/85 hover:bg-white/10'
                      }`}
                      style={settings.soundStyle !== 'asli' ? { color: rimGlowColor } : undefined}
                    >
                      <AudioLines className="w-[16px] h-[16px]" />
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLove}
                      aria-label={isLiked ? 'Hapus favorit' : 'Tambah favorit'}
                      className={`tap-press w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer ${
                        isLiked
                          ? ''
                          : lightKacaUi
                          ? 'text-[#12151a]/80 hover:bg-black/10'
                          : 'text-white/85 hover:bg-white/10'
                      }`}
                      style={isLiked ? { color: rimGlowColor } : undefined}
                    >
                      <Heart className={`w-[16px] h-[16px] ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMoreOpen((v) => !v);
                      }}
                      aria-label="Opsi pemutar"
                      className={`tap-press w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer ${
                        lightKacaUi ? 'text-[#12151a]/80 hover:bg-black/10' : 'text-white/85 hover:bg-white/10'
                      }`}
                    >
                      <MoreHorizontal className="w-[17px] h-[17px]" />
                    </button>
                  </div>
                </div>

                {renderMorePopover('right-2 top-12')}

                {/* Song-Matched Ticked Scrubber Bar */}
                <div className="space-y-1">
                  <div className="relative h-5 flex items-center">
                    <div
                      className={`relative w-full h-[5px] rounded-full overflow-hidden ${
                        lightKacaUi ? 'bg-black/15' : 'bg-white/18'
                      }`}
                    >
                      {sectionMarkers.map((mark, idx) => (
                        <span
                          key={idx}
                          className={`pointer-events-none absolute top-0 bottom-0 w-[2px] ${
                            lightKacaUi ? 'bg-black/20' : 'bg-white/28'
                          }`}
                          style={{ left: `${mark * 100}%` }}
                        />
                      ))}
                      {track.duration > 0 &&
                        trackMoments.map((m) => (
                          <span
                            key={m.id}
                            className="pointer-events-none absolute top-0 bottom-0 w-[3px] bg-amber-400"
                            style={{ left: `${Math.min(98, (m.timeSec / track.duration) * 100)}%` }}
                          />
                        ))}
                      <div
                        className="h-full rounded-full transition-[width] duration-75"
                        style={{
                          width: `${pct}%`,
                          background: lightKacaUi
                            ? `linear-gradient(90deg, ${rimGlowColor}, #14171c)`
                            : `linear-gradient(90deg, ${rimGlowColor}, #ffffff)`,
                        }}
                      />
                    </div>
                    <span
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full transition-[left] duration-75"
                      style={{
                        left: `${pct}%`,
                        background: lightKacaUi ? '#14171c' : '#ffffff',
                        boxShadow: `0 0 12px ${rimGlowColor}`,
                      }}
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.1}
                      value={pct}
                      aria-label="Posisi lagu"
                      onChange={(e) => onSeek((Number(e.target.value) / 100) * track.duration)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <div
                    className={`flex items-center justify-between text-[11px] font-bold tabular-nums ${
                      lightKacaUi ? 'text-[#12151a]/72' : 'text-white/75'
                    }`}
                  >
                    <span>{formatTime(currentTime)}</span>
                    <span>-{formatTime(remaining)}</span>
                  </div>
                </div>

                {/* Transport Controls with Shuffle / Repeat + Song-Accented Play */}
                <div className="flex items-center justify-between gap-1 py-0.5">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    aria-label="Acak urutan"
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                      shuffle
                        ? ''
                        : lightKacaUi
                        ? 'text-[#12151a]/55 hover:text-[#12151a]'
                        : 'text-white/55 hover:text-white'
                    }`}
                    style={shuffle ? { color: rimGlowColor } : undefined}
                  >
                    <Shuffle className="w-[15px] h-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Lagu sebelumnya"
                    className="tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer hover:opacity-80"
                  >
                    <Rewind className="w-5 h-5 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? 'Jeda' : 'Putar'}
                    className="tap-press w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-transform"
                    style={{
                      background: lightKacaUi ? '#12151a' : '#ffffff',
                      color: lightKacaUi ? '#ffffff' : '#090b10',
                      boxShadow: `0 10px 26px ${rimGlowColor}4d`,
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-6 h-6 fill-current" />
                    ) : (
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Lagu berikutnya"
                    className="tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer hover:opacity-80"
                  >
                    <FastForward className="w-5 h-5 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onCycleRepeat}
                    aria-label="Ulangi lagu"
                    className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                      repeat !== 'off'
                        ? ''
                        : lightKacaUi
                        ? 'text-[#12151a]/55 hover:text-[#12151a]'
                        : 'text-white/55 hover:text-white'
                    }`}
                    style={repeat !== 'off' ? { color: rimGlowColor } : undefined}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="w-[15px] h-[15px]" />
                    ) : (
                      <Repeat className="w-[15px] h-[15px]" />
                    )}
                  </button>
                </div>

                {/* Live Volume Bar */}
                <div className="flex items-center gap-2">
                  <Volume1 className={`w-3.5 h-3.5 shrink-0 ${lightKacaUi ? 'text-[#12151a]/60' : 'text-white/55'}`} />
                  <div className="relative flex-1 h-4 flex items-center">
                    <div
                      className={`w-full h-[5px] rounded-full overflow-hidden ${
                        lightKacaUi ? 'bg-black/16' : 'bg-white/20'
                      }`}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${settings.volume}%`,
                          background: lightKacaUi ? '#14171c' : rimGlowColor,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={settings.volume}
                      aria-label="Volume"
                      onChange={(e) => onUpdateSettings({ volume: Number(e.target.value) })}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <Volume2 className={`w-3.5 h-3.5 shrink-0 ${lightKacaUi ? 'text-[#12151a]/60' : 'text-white/55'}`} />
                </div>
              </div>

              {/* COLUMN 2: Center Square Album Artwork + Song-Matched Halo / Liquid Spectrum */}
              <div className="relative flex flex-col items-center justify-center gap-2 shrink-0 px-1">
                {(vizMode === 'ring' || beatGlow) && isPlaying && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[min(64vh,268px)] aspect-square rounded-[30px] transition-transform duration-100"
                    style={{
                      transform: `scale(${1.02 + beatBass * 0.1})`,
                      boxShadow: `0 0 ${28 + beatBass * 48}px ${rimGlowColor}78`,
                      border:
                        vizMode === 'ring'
                          ? `2px solid ${rimGlowColor}aa`
                          : 'none',
                    }}
                  />
                )}

                <div
                  {...makeCoverHoldHandlers()}
                  title="Tahan gambar sampul untuk ganti tampilan pemutar"
                  className={`relative rounded-[24px] overflow-hidden border transition-all duration-300 cursor-pointer ${
                    showYtVideo
                      ? 'h-[min(52vh,228px)] aspect-video'
                      : 'h-[min(60vh,262px)] aspect-square'
                  } ${
                    holdingCover
                      ? 'scale-[0.96] ring-4 ring-white border-white shadow-[0_0_38px_rgba(255,255,255,0.45)]'
                      : showYtVideo
                      ? 'border-white/[0.1]'
                      : 'border-white/25 hover:scale-[1.01]'
                  }`}
                  style={{
                    boxShadow: `0 26px 64px rgba(0,0,0,0.44), 0 0 42px ${rimGlowColor}38`,
                  }}
                >
                  {showYtVideo ? (
                    renderYtVideoIframe()
                  ) : (
                    <img
                      src={track.cover}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover pointer-events-none ${
                        isPlaying && settings.pMovingCover ? 'cover-breath' : ''
                      }`}
                    />
                  )}

                  {floatingVibes.map((fv) => (
                    <span
                      key={fv.id}
                      style={{ left: `${fv.x}%` }}
                      className="pointer-events-none absolute bottom-4 text-2xl animate-bounce drop-shadow-lg"
                    >
                      {fv.emoji}
                    </span>
                  ))}

                  {holdingCover && (
                    <div className="absolute inset-0 bg-black/35 backdrop-blur-[2px] flex items-center justify-center">
                      <span className="px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-extrabold shadow-lg">
                        Membuka Tampilan...
                      </span>
                    </div>
                  )}
                </div>
                {renderYtControls()}

                {/* Live 20-bar Audio Spectrum colored to match the song */}
                {vizMode === 'bar' && (
                  <div className="flex items-end justify-center gap-[3px] h-5 px-2" aria-hidden="true">
                    {spectrumBars.map((val, i) => (
                      <span
                        key={i}
                        className="w-[3px] rounded-full transition-[height] duration-75"
                        style={{
                          height: `${Math.max(3, Math.round(val * 20))}px`,
                          background: lightKacaUi
                            ? `linear-gradient(to top, ${rimGlowColor}, #14171c)`
                            : `linear-gradient(to top, ${rimGlowColor}, #ffffff)`,
                          opacity: isPlaying ? 0.92 : 0.4,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* COLUMN 3: Right Synced Lyrics / Chords & Queue Panel */}
              <div className="w-full max-w-[380px] h-full flex flex-col justify-between gap-2 min-h-0">
                {/* Top Pill Switcher [ Lirik | Berikutnya ] + AA Font Sizer */}
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div
                    className={`grid grid-cols-2 p-1 rounded-full border backdrop-blur-xl ${
                      lightKacaUi
                        ? 'bg-white/40 border-black/10'
                        : 'bg-white/[0.1] border-white/14'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setKacaRightTab('lyrics')}
                      className={`tap-press px-4 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
                        kacaRightTab === 'lyrics'
                          ? lightKacaUi
                            ? 'bg-white text-[#12151a] shadow-sm'
                            : 'bg-white/24 text-white shadow-sm'
                          : lightKacaUi
                          ? 'text-[#12151a]/70'
                          : 'text-white/65'
                      }`}
                    >
                      Lirik
                    </button>
                    <button
                      type="button"
                      onClick={() => setKacaRightTab('queue')}
                      className={`tap-press px-3.5 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
                        kacaRightTab === 'queue'
                          ? lightKacaUi
                            ? 'bg-white text-[#12151a] shadow-sm'
                            : 'bg-white/24 text-white shadow-sm'
                          : lightKacaUi
                          ? 'text-[#12151a]/70'
                          : 'text-white/65'
                      }`}
                    >
                      Berikutnya
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const sizes = [15, 18, 22, 26];
                      const next = sizes[(sizes.findIndex((s) => s >= settings.lyrSize) + 1) % sizes.length] || 18;
                      onUpdateSettings({ lyrSize: next });
                      onToast(`Ukuran lirik: ${next}px`);
                    }}
                    aria-label="Ubah ukuran teks lirik"
                    className={`tap-press px-2.5 py-1.5 rounded-full font-extrabold tracking-tight cursor-pointer flex items-baseline gap-0.5 ${
                      lightKacaUi ? 'text-[#12151a]/85 hover:bg-black/10' : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-[11px]">A</span>
                    <span className="text-[15px]">A</span>
                  </button>
                </div>

                {kacaRightTab === 'lyrics' ? (
                  <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                    {chordProg && (
                      <div className="flex items-center justify-between gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const nextCapo = ((settings.chordCapo ?? 4) + 1) % 8;
                            onUpdateSettings({ chordCapo: nextCapo, showInlineChords: true });
                            onToast(`Capo ${nextCapo} · Kunci dasar ${getTrackChordProgression(track.title, nextCapo).baseKey}`);
                          }}
                          className={`tap-press flex-1 flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border text-[10.5px] font-semibold cursor-pointer truncate ${
                            lightKacaUi
                              ? 'bg-white/65 border-black/12 text-[#12151a] shadow-sm'
                              : 'bg-white/[0.08] border-white/14 text-white/90'
                          }`}
                        >
                          <Guitar className="w-3.5 h-3.5 shrink-0" style={{ color: rimGlowColor }} />
                          <span className="truncate tabular-nums">
                            Capo {settings.chordCapo ?? 4} · Kunci {chordProg.baseKey}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ showInlineChords: !showInlineChords })}
                          title="Tampilkan / sembunyikan chord di atas lirik"
                          className={`tap-press px-2.5 py-1 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 ${
                            showInlineChords
                              ? 'text-[#051018] border-transparent'
                              : lightKacaUi
                              ? 'bg-white/50 text-[#12151a]/65 border-black/10'
                              : 'bg-white/10 text-white/65 border-white/12'
                          }`}
                          style={showInlineChords ? { background: rimGlowColor } : undefined}
                        >
                          Chord
                        </button>
                      </div>
                    )}

                    <div
                      className={`flex items-center justify-between text-[10.5px] font-semibold px-0.5 shrink-0 ${
                        lightKacaUi ? 'text-[#12151a]/60' : 'text-white/55'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <AudioLines className="w-3 h-3" style={{ color: rimGlowColor }} />
                        <span>{isLyricsLoading ? 'Mengambil lirik...' : 'Lirik tersinkron'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRefreshLyrics(track)}
                        className="hover:underline cursor-pointer"
                      >
                        Sinkron ulang
                      </button>
                    </div>

                    <div
                      ref={kacaLyricScrollRef}
                      className="flex-1 overflow-y-auto no-scrollbar space-y-2.5 py-1 pr-1"
                    >
                      {track.lyrics.length === 0 ? (
                        <div
                          className={`h-full flex flex-col items-center justify-center text-center px-4 gap-2 ${
                            lightKacaUi ? 'text-[#12151a]/60' : 'text-white/55'
                          }`}
                        >
                          <MessageSquareText className="w-6 h-6 opacity-60" />
                          <p className="text-xs font-semibold">
                            {isLyricsLoading ? 'Mencari lirik lagu...' : 'Lirik belum tersedia'}
                          </p>
                          {!isLyricsLoading && (
                            <button
                              type="button"
                              onClick={() => onRefreshLyrics(track)}
                              className="tap-press px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer"
                              style={{ background: `${rimGlowColor}28`, color: lightKacaUi ? '#12151a' : '#fff' }}
                            >
                              Cari lirik
                            </button>
                          )}
                        </div>
                      ) : (
                        track.lyrics.map((line, idx) => {
                          const active = idx === activeLyricIdx;
                          const words = line.text.split(/\s+/).filter(Boolean);
                          const lineChord =
                            chordProg ? chordProg.transposed[idx % chordProg.transposed.length] : 'Am';
                          return (
                            <div key={`${track.id}-kl-${idx}`} data-klidx={idx} className="space-y-0.5">
                              {showInlineChords && (
                                <div>
                                  <span
                                    className="inline-block px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border"
                                    style={
                                      active
                                        ? {
                                            background: `${rimGlowColor}2e`,
                                            borderColor: `${rimGlowColor}70`,
                                            color: lightKacaUi ? '#12151a' : '#ffffff',
                                          }
                                        : {
                                            background: lightKacaUi ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                                            borderColor: 'transparent',
                                            color: lightKacaUi ? 'rgba(18,21,26,0.58)' : 'rgba(255,255,255,0.55)',
                                          }
                                    }
                                  >
                                    {lineChord}
                                  </span>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onSeek(Math.max(0, Math.min(track.duration - 1, line.t - lyricOffsetSec)));
                                  if (!isPlaying) onTogglePlay();
                                }}
                                style={{ fontSize: `${Math.max(15, Math.min(23, settings.lyrSize))}px` }}
                                className={`block w-full text-left font-extrabold leading-snug transition-all cursor-pointer ${
                                  active
                                    ? 'scale-[1.01] origin-left'
                                    : lightKacaUi
                                    ? 'text-[#12151a]/42 hover:text-[#12151a]/75'
                                    : 'text-white/42 hover:text-white/75'
                                }`}
                              >
                                {active ? (
                                  <span className="inline-flex flex-wrap gap-x-1.5">
                                    {words.map((word, wIdx) => {
                                      const wordPos = (wIdx + 0.35) / Math.max(1, words.length);
                                      const lit = activeLineProgress >= wordPos - 0.12;
                                      return (
                                        <span
                                          key={`${idx}-${wIdx}`}
                                          className="transition-colors duration-150"
                                          style={{
                                            color: lit
                                              ? lightKacaUi
                                                ? '#0b0d11'
                                                : '#ffffff'
                                              : lightKacaUi
                                              ? 'rgba(18,21,26,0.38)'
                                              : 'rgba(255,255,255,0.42)',
                                            textShadow:
                                              lit && !lightKacaUi ? `0 0 14px ${rimGlowColor}aa` : undefined,
                                          }}
                                        >
                                          {word}
                                        </span>
                                      );
                                    })}
                                  </span>
                                ) : (
                                  line.text
                                )}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  /* Berikutnya / Queue Tab */
                  <div className="flex-1 min-h-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[11px] font-bold px-0.5 shrink-0">
                      <span className={lightKacaUi ? 'text-[#12151a]/65' : 'text-white/65'}>
                        Antrean ({queue.length})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={onToggleShuffle}
                          className={`tap-press px-2 py-1 rounded-full text-[10.5px] font-bold cursor-pointer ${
                            shuffle
                              ? 'text-[#051018]'
                              : lightKacaUi
                              ? 'bg-black/10 text-[#12151a]/70'
                              : 'bg-white/10 text-white/75'
                          }`}
                          style={shuffle ? { background: rimGlowColor } : undefined}
                        >
                          Acak
                        </button>
                        <button
                          type="button"
                          onClick={onCycleRepeat}
                          className={`tap-press px-2 py-1 rounded-full text-[10.5px] font-bold cursor-pointer ${
                            repeat !== 'off'
                              ? 'text-[#051018]'
                              : lightKacaUi
                              ? 'bg-black/10 text-[#12151a]/70'
                              : 'bg-white/10 text-white/75'
                          }`}
                          style={repeat !== 'off' ? { background: rimGlowColor } : undefined}
                        >
                          {repeat === 'one' ? 'Ulang 1' : repeat === 'all' ? 'Ulang Semua' : 'Ulang'}
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5 pr-1">
                      {queue.map((qt, idx) => {
                        const active = qt.id === track.id;
                        return (
                          <button
                            key={`${qt.id}-k-${idx}`}
                            type="button"
                            onClick={() => onPlayTrack(qt.id)}
                            className={`tap-press w-full flex items-center gap-2.5 p-1.5 rounded-[14px] text-left cursor-pointer border ${
                              active
                                ? lightKacaUi
                                  ? 'bg-white/78 shadow-sm'
                                  : 'bg-white/15'
                                : lightKacaUi
                                ? 'border-transparent hover:bg-white/40'
                                : 'border-transparent hover:bg-white/[0.06]'
                            }`}
                            style={active ? { borderColor: `${rimGlowColor}66` } : undefined}
                          >
                            <img
                              src={qt.cover}
                              alt={qt.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-[9px] object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                className="text-[12.5px] font-bold truncate"
                                style={active ? { color: lightKacaUi ? '#0b0d11' : rimGlowColor } : undefined}
                              >
                                {qt.title}
                              </div>
                              <div
                                className={`text-[11px] truncate ${
                                  lightKacaUi ? 'text-[#12151a]/60' : 'text-white/55'
                                }`}
                              >
                                {qt.artist}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Bottom 6-Icon Studio Utility Dock */}
                <div className="flex items-center justify-between pt-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDjOpen(true)}
                    aria-label="Meja DJ FX dan Vibe"
                    title="Meja DJ Live FX & Vibe"
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      djOpen
                        ? 'bg-amber-400 text-[#1c1200]'
                        : lightKacaUi
                        ? 'text-amber-700 bg-amber-500/18 hover:bg-amber-500/28'
                        : 'text-amber-300 bg-amber-400/15 hover:bg-amber-400/25'
                    }`}
                  >
                    <Zap className="w-[16px] h-[16px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const opts = ['Mati', '15 menit', '30 menit', '60 menit'] as const;
                      const idx = opts.indexOf(settings.pbSleepTimer as typeof opts[number]);
                      const next = opts[(idx + 1) % opts.length];
                      onUpdateSettings({ pbSleepTimer: next });
                      onToast(next === 'Mati' ? 'Jam tidur dimatikan' : `Jam tidur: ${next}`);
                    }}
                    aria-label="Jam tidur"
                    title={`Jam Tidur: ${settings.pbSleepTimer}`}
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      settings.pbSleepTimer !== 'Mati'
                        ? 'bg-[#2563eb]/20 text-[#2563eb]'
                        : lightKacaUi
                        ? 'text-[#12151a]/75 hover:bg-black/10'
                        : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Moon className="w-[17px] h-[17px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSuaraOpen(true)}
                    aria-label="Pengaturan suara & equalizer"
                    title="Suara, Equalizer & Karaoke"
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      settings.soundStyle !== 'asli'
                        ? ''
                        : lightKacaUi
                        ? 'text-[#12151a]/75 hover:bg-black/10'
                        : 'text-white/80 hover:bg-white/10'
                    }`}
                    style={
                      settings.soundStyle !== 'asli'
                        ? { background: `${rimGlowColor}28`, color: lightKacaUi ? '#12151a' : rimGlowColor }
                        : undefined
                    }
                  >
                    <Headphones className="w-[17px] h-[17px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextBoost = (settings.volumeBoost ?? 100) >= 175 ? 100 : 180;
                      onUpdateSettings({ volumeBoost: nextBoost, volume: Math.max(settings.volume, 90) });
                      onToast(nextBoost >= 175 ? 'Power Amp Suara Besar Aktif!' : 'Suara Jernih Normal (100%)');
                    }}
                    aria-label="Penguat suara"
                    title="Power Amp Booster"
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      (settings.volumeBoost ?? 100) >= 175
                        ? ''
                        : lightKacaUi
                        ? 'text-[#12151a]/75 hover:bg-black/10'
                        : 'text-white/80 hover:bg-white/10'
                    }`}
                    style={
                      (settings.volumeBoost ?? 100) >= 175
                        ? { background: `${rimGlowColor}28`, color: lightKacaUi ? '#12151a' : rimGlowColor }
                        : undefined
                    }
                  >
                    <Speaker className="w-[17px] h-[17px]" />
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const snippet = track.lyrics.slice(activeLyricIdx, activeLyricIdx + 4).map((l) => l.text);
                      const styleLabel = SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label || 'Asli';
                      const ok = await downloadLyricCardPng(track, snippet, styleLabel);
                      if (ok) onToast('Kartu Kutipan Lirik PNG diunduh!');
                      else onShareTrack(track);
                    }}
                    aria-label="Bagikan & Kartu Lirik"
                    title="Unduh Kartu Kutipan Lirik PNG"
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      lightKacaUi ? 'text-[#12151a]/75 hover:bg-black/10' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Share2 className="w-[17px] h-[17px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    aria-label="Buka panel lirik, momen & antrean"
                    title="Lirik Penuh, Momen & Antrean"
                    className={`tap-press w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer ${
                      lightKacaUi ? 'text-[#12151a]/75 hover:bg-black/10' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <ListMusic className="w-[17px] h-[17px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* LANDSCAPE KLASIK / VINYL / KASET — 2-Column Song-Matched Cinema View */
          <div className="relative z-10 flex-1 flex flex-col justify-between px-5 sm:px-7 lg:px-10 pt-2.5 pb-3 overflow-hidden select-none">
            {/* Compact Top Cinema Header */}
            <div className="flex items-center justify-between gap-2 shrink-0 h-8">
              <button
                type="button"
                onClick={onClose}
                className="tap-press inline-flex items-center gap-1.5 min-w-0 text-left cursor-pointer group px-2 py-1 rounded-full hover:bg-white/10 transition-colors"
              >
                <ChevronDown className="w-4 h-4 text-white/75 group-hover:text-white shrink-0" />
                <span className="text-[11.5px] font-bold text-white/80 truncate">
                  {sourceLabel || 'Lagu sekarang'}
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSuaraOpen(true)}
                  className="tap-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-[10.5px] font-bold text-white/85 hover:text-white cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: rimGlowColor, boxShadow: `0 0 8px ${rimGlowColor}` }}
                  />
                  <span>{isFullResolving ? 'Memuat Full...' : codecBadge}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ orientationMode: 'portrait' });
                    onToast('Mode Potret Aktif');
                  }}
                  title="Ubah ke Mode Potret"
                  aria-label="Ubah ke mode potret"
                  className="tap-press w-7 h-7 rounded-full bg-white/[0.08] border border-white/12 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex items-center justify-center gap-6 sm:gap-8 lg:gap-12 py-1">
              {/* LEFT: Artwork / Vinyl / Kaset / Video Clip with Song-Matched Glow */}
              <div className="shrink-0 flex items-center justify-center">
                {chordMode ? (
                  <div className="w-[290px] sm:w-[325px] max-h-[78vh] overflow-y-auto no-scrollbar">
                    <GuitarChordView
                      track={track}
                      currentTime={currentTime}
                      capo={settings.chordCapo ?? 4}
                      onChangeCapo={(c) => onUpdateSettings({ chordCapo: c })}
                      onToast={onToast}
                    />
                  </div>
                ) : showYtVideo ? (
                  <div className="relative flex flex-col items-center gap-2">
                    <div
                      className="relative w-[min(46vw,380px)] aspect-video rounded-[24px] overflow-hidden border border-white/[0.1]"
                      style={{
                        boxShadow: `0 24px 64px rgba(0,0,0,0.52), 0 0 54px ${rimGlowColor}42`,
                      }}
                    >
                      {renderYtVideoIframe()}
                    </div>
                    {renderYtControls()}
                  </div>
                ) : isVinyl ? (
                  <div className="relative flex flex-col items-center gap-2">
                    {renderYtControls()}
                    <div
                      {...makeCoverHoldHandlers(onTogglePlay)}
                      className={`relative w-[min(56vh,236px)] h-[min(56vh,236px)] flex items-center justify-center cursor-pointer transition-transform ${
                        holdingCover ? 'scale-[0.96]' : ''
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-2 rounded-full blur-[42px]"
                        style={{ background: rimGlowColor, opacity: isPlaying ? 0.42 : 0.16 }}
                      />
                      <div
                        className={`relative w-full h-full rounded-full vinyl-grooves border border-white/15 shadow-2xl flex items-center justify-center vinyl-spin ${
                          isPlaying ? '' : 'spin-paused'
                        }`}
                      >
                        <div className="w-[42%] h-[42%] rounded-full overflow-hidden border-[3px] border-black/80">
                          <img
                            src={track.cover}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover pointer-events-none"
                          />
                        </div>
                        <span className="absolute w-3 h-3 rounded-full bg-[#090b0d] border border-white/40" />
                      </div>
                    </div>
                  </div>
                ) : isKaset ? (
                  <div className="relative flex flex-col items-center gap-2">
                    {renderYtControls()}
                    <div
                      {...makeCoverHoldHandlers(onTogglePlay)}
                      className={`w-[286px] rounded-[22px] bg-gradient-to-b from-[#23272f] to-[#12151a] border-2 border-white/18 p-3.5 shadow-2xl space-y-2.5 cursor-pointer transition-transform ${
                        holdingCover ? 'scale-[0.96] ring-2 ring-white' : ''
                      }`}
                      style={{ boxShadow: `0 24px 58px rgba(0,0,0,0.6), 0 0 38px ${rimGlowColor}33` }}
                    >
                      <div className="flex items-center justify-between text-[8.5px] font-black tracking-[0.14em] text-white/40 uppercase">
                        <span>⊕ SIDE A</span>
                        <span>ZYNOVA HI-BIAS</span>
                        <span>90M ⊕</span>
                      </div>
                      <div
                        className="rounded-[12px] p-2.5 flex items-center gap-2.5"
                        style={{ background: `linear-gradient(135deg, ${rimGlowColor}, ${track.c2 || '#0f172a'})` }}
                      >
                        <img
                          src={track.cover}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-white/30 shrink-0 pointer-events-none"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{track.title}</div>
                          <div className="text-[10.5px] font-semibold text-white/85 truncate">{track.artist}</div>
                        </div>
                      </div>
                      <div className="rounded-[12px] bg-[#0a0c10] border border-white/15 px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className={`w-10 h-10 rounded-full border-2 border-white/75 reel-spin ${isPlaying ? '' : 'spin-paused'}`} />
                        <div className="flex-1 h-6 rounded bg-[#161210] border border-white/10 overflow-hidden flex items-center justify-center">
                          <span className="text-[8.5px] font-mono font-bold text-white/50">
                            {isPlaying ? '▶ PLAY' : '❚❚ PAUSE'}
                          </span>
                        </div>
                        <div className={`w-10 h-10 rounded-full border-2 border-white/75 reel-spin ${isPlaying ? '' : 'spin-paused'}`} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative flex flex-col items-center gap-2.5">
                    {beatGlow && isPlaying && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-3 rounded-[30px] blur-[28px] transition-opacity duration-150"
                        style={{
                          background: rimGlowColor,
                          opacity: 0.2 + beatBass * 0.34,
                        }}
                      />
                    )}
                    <div
                      {...makeCoverHoldHandlers()}
                      title="Tahan gambar sampul untuk ganti tampilan pemutar"
                      className={`relative h-[min(56vh,252px)] aspect-square rounded-[26px] overflow-hidden border transition-all duration-300 cursor-pointer ${
                        holdingCover
                          ? 'scale-[0.96] ring-4 ring-white border-white shadow-[0_0_38px_rgba(255,255,255,0.4)]'
                          : 'border-white/20'
                      }`}
                      style={{
                        boxShadow: `0 26px 64px rgba(0,0,0,0.62), 0 0 ${18 + beatBass * 36}px ${rimGlowColor}55`,
                      }}
                    >
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover pointer-events-none ${
                          isPlaying && settings.pMovingCover ? 'cover-breath' : ''
                        }`}
                      />
                      {floatingVibes.map((fv) => (
                        <span
                          key={fv.id}
                          style={{ left: `${fv.x}%` }}
                          className="pointer-events-none absolute bottom-4 text-2xl animate-bounce drop-shadow-lg"
                        >
                          {fv.emoji}
                        </span>
                      ))}
                      {holdingCover && (
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center">
                          <span className="px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-extrabold shadow-lg">
                            Tampilan Pemutar...
                          </span>
                        </div>
                      )}
                    </div>
                    {renderYtControls()}
                    {vizMode === 'bar' && (
                      <div className="flex items-end justify-center gap-[3px] h-4" aria-hidden="true">
                        {spectrumBars.map((val, i) => (
                          <span
                            key={i}
                            className="w-[3px] rounded-full transition-[height] duration-75"
                            style={{
                              height: `${Math.max(3, Math.round(val * 16))}px`,
                              background: `linear-gradient(to top, ${rimGlowColor}, #ffffff)`,
                              opacity: isPlaying ? 0.92 : 0.4,
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* RIGHT: Controls Column with Song-Matched Lyric Preview & Accents */}
              <div className="flex-1 min-w-0 max-w-[460px] space-y-3 sm:space-y-3.5">
                {/* Title/Artist + DJ FX + Heart + Floating 3-Icon Capsule */}
                <div className="relative flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-white truncate leading-tight">
                      {track.title}
                    </h2>
                    <p className="text-[13.5px] sm:text-[14.5px] font-medium text-white/68 truncate mt-0.5">
                      {track.artist}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDjOpen(true)}
                      aria-label="Buka Meja DJ FX & Vibe"
                      title="Meja DJ FX & Vibe"
                      className="tap-press w-9 h-9 rounded-full bg-amber-400/18 backdrop-blur-xl border border-amber-300/35 flex items-center justify-center text-amber-300 cursor-pointer"
                    >
                      <Zap className="w-[16px] h-[16px]" />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleLove}
                      aria-label={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                      className="tap-press w-9 h-9 rounded-full bg-white/[0.1] backdrop-blur-xl border border-white/14 flex items-center justify-center cursor-pointer"
                      style={{ color: isLiked ? rimGlowColor : 'rgba(255,255,255,0.9)' }}
                    >
                      <Heart className={`w-[17px] h-[17px] ${isLiked ? 'fill-current' : ''}`} />
                    </button>

                    <div className="flex items-center rounded-full bg-white/[0.1] backdrop-blur-xl border border-white/14 p-0.5 gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setChordMode((v) => !v);
                          onToast(!chordMode ? 'Mode Kunci Gitar aktif' : 'Kembali ke sampul lagu');
                        }}
                        aria-label="Kunci Gitar"
                        className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                          chordMode ? 'text-[#041322]' : 'text-white/90 hover:bg-white/10'
                        }`}
                        style={chordMode ? { background: rimGlowColor } : undefined}
                      >
                        <Radio className="w-[15px] h-[15px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareTrack(track)}
                        aria-label="Bagikan lagu"
                        className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:bg-white/10 cursor-pointer"
                      >
                        <Share2 className="w-[15px] h-[15px]" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMoreOpen((v) => !v);
                        }}
                        aria-label="Opsi pemutar"
                        className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                          moreOpen ? 'bg-white/22 text-white' : 'text-white/90 hover:bg-white/10'
                        }`}
                      >
                        <MoreHorizontal className="w-[16px] h-[16px]" />
                      </button>
                    </div>
                  </div>
                  {renderMorePopover('right-0 top-12')}
                </div>

                {/* Live Synced Lyric Line Snippet matched to song */}
                {currentLyric && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press w-full text-left px-3 py-1.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 cursor-pointer transition-colors"
                  >
                    <p
                      className="text-[12.5px] font-bold truncate"
                      style={{ color: '#ffffff', textShadow: `0 0 12px ${rimGlowColor}99` }}
                    >
                      {currentLyric}
                    </p>
                    {nextLyric && (
                      <p className="text-[11px] font-medium text-white/48 truncate">{nextLyric}</p>
                    )}
                  </button>
                )}

                {/* Song-Matched Progress Scrubber with Ticks */}
                <div className="space-y-1">
                  <div className="relative h-5 flex items-center">
                    <div className="relative w-full h-[6px] rounded-full bg-white/18 overflow-hidden">
                      {sectionMarkers.map((mark, idx) => (
                        <span
                          key={idx}
                          className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white/28"
                          style={{ left: `${mark * 100}%` }}
                        />
                      ))}
                      {track.duration > 0 &&
                        trackMoments.map((m) => (
                          <span
                            key={m.id}
                            className="pointer-events-none absolute top-0 bottom-0 w-[3px] bg-amber-400"
                            style={{ left: `${Math.min(98, (m.timeSec / track.duration) * 100)}%` }}
                          />
                        ))}
                      <div
                        className="h-full rounded-full transition-[width] duration-75"
                        style={{
                          width: `${pct}%`,
                          background: `linear-gradient(90deg, ${rimGlowColor}, #ffffff)`,
                        }}
                      />
                    </div>
                    <span
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white transition-[left] duration-75"
                      style={{
                        left: `${pct}%`,
                        boxShadow: `0 0 14px ${rimGlowColor}`,
                      }}
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.1}
                      value={pct}
                      aria-label="Posisi lagu"
                      onChange={(e) => onSeek((Number(e.target.value) / 100) * track.duration)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                    <span className="text-white/82">{formatTime(currentTime)}</span>
                    <span className="text-white/62">-{formatTime(remaining)}</span>
                  </div>
                </div>

                {/* 5-Icon Transport Row with Prominent Luminous Play Button */}
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    aria-label="Buka lirik"
                    className="tap-press w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <MessageSquareText className="w-[20px] h-[20px]" />
                  </button>
                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Lagu sebelumnya"
                    className="tap-press w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Rewind className="w-6 h-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? 'Jeda' : 'Putar'}
                    className="tap-press w-14 h-14 rounded-full bg-white text-[#080a0e] flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.04]"
                    style={{
                      boxShadow: `0 12px 30px ${rimGlowColor}66`,
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-current" />
                    ) : (
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Lagu berikutnya"
                    className="tap-press w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
                  >
                    <FastForward className="w-6 h-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuaraOpen(true)}
                    aria-label="Buka pengaturan suara"
                    className="tap-press w-10 h-10 rounded-full flex items-center justify-center cursor-pointer border"
                    style={
                      settings.soundStyle !== 'asli'
                        ? {
                            background: `${rimGlowColor}26`,
                            borderColor: `${rimGlowColor}66`,
                            color: rimGlowColor,
                          }
                        : {
                            background: 'rgba(255,255,255,0.12)',
                            borderColor: 'rgba(255,255,255,0.16)',
                            color: '#ffffff',
                          }
                    }
                  >
                    <SlidersHorizontal className="w-[18px] h-[18px]" />
                  </button>
                </div>

                {/* Live Volume Slider */}
                <div className="flex items-center gap-2.5">
                  <Volume1 className="w-4 h-4 text-white/55 shrink-0" />
                  <div className="relative flex-1 h-4 flex items-center">
                    <div className="w-full h-[5px] rounded-full bg-white/18 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${settings.volume}%`,
                          background: `linear-gradient(90deg, ${rimGlowColor}, rgba(255,255,255,0.92))`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={settings.volume}
                      aria-label="Volume"
                      onChange={(e) => onUpdateSettings({ volume: Number(e.target.value) })}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <Volume2 className="w-4 h-4 text-white/55 shrink-0" />
                </div>
              </div>
            </div>

            {/* Full-Width Bottom "Setelah ini" Capsule with Song-Matched Border */}
            <div
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-[20px] bg-white/[0.08] backdrop-blur-2xl border shrink-0"
              style={{
                borderColor: `${rimGlowColor}38`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 8px 24px rgba(0,0,0,0.32)`,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setDrawerTab('queue');
                  setDrawerOpen(true);
                }}
                className="tap-press flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
              >
                <img
                  src={nextUpTrack?.cover || track.cover}
                  alt={nextUpTrack?.title || track.title}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-[8px] object-cover shrink-0 border border-white/12"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/50 leading-tight">
                    Setelah ini
                  </div>
                  <div className="text-[12.5px] font-bold text-white truncate leading-tight">
                    {nextUpTrack ? `${nextUpTrack.title} · ${nextUpTrack.artist}` : 'Antrean kosong'}
                  </div>
                </div>
              </button>
              <div className="w-[1px] h-6 bg-white/14 shrink-0" />
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Acak urutan"
                  className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                    shuffle ? '' : 'text-white/75 hover:text-white'
                  }`}
                  style={shuffle ? { color: rimGlowColor, background: `${rimGlowColor}24` } : undefined}
                >
                  <Shuffle className="w-[15px] h-[15px]" />
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label="Ulangi lagu"
                  className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                    repeat !== 'off' ? '' : 'text-white/75 hover:text-white'
                  }`}
                  style={repeat !== 'off' ? { color: rimGlowColor, background: `${rimGlowColor}24` } : undefined}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="w-[15px] h-[15px]" />
                  ) : (
                    <Repeat className="w-[15px] h-[15px]" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )
      ) : (
        /* ===================== PORTRAIT VIEW (Original Mobile Vertical View + Tahan Sampul) ===================== */
        <div className="relative z-10 flex-1 flex flex-col justify-between px-5 pt-3 pb-5 overflow-hidden">
          {/* Top Grab Handle + Header */}
          <div className="shrink-0">
            <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-3" />

            <div className="relative flex items-center justify-between gap-2">
              {/* Left: Lagu sekarang / Source */}
              <button
                type="button"
                onClick={onClose}
                className="tap-press flex items-center gap-2 min-w-0 text-left cursor-pointer group"
              >
                <ChevronDown className="w-5 h-5 text-white/75 group-hover:text-white shrink-0 -ml-1" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-white/70 leading-tight">
                    Lagu sekarang
                  </div>
                  <div className="text-[15px] font-extrabold text-white truncate leading-tight">
                    {sourceLabel || 'Lagu kamu'}
                  </div>
                </div>
              </button>

              {/* Right: Floating glass capsule (Chord / Share / More) */}
              <div className="flex items-center rounded-full bg-black/32 backdrop-blur-xl border border-white/14 p-1 gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setChordMode((v) => !v);
                    onToast(!chordMode ? 'Mode Kunci Gitar aktif' : 'Kembali ke sampul lagu');
                  }}
                  aria-label="Tampilkan Kunci Gitar"
                  title="Kunci Gitar & Capo"
                  className={`tap-press w-9 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    chordMode ? 'bg-[#60a5fa] text-[#041322]' : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Radio className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => onShareTrack(track)}
                  aria-label="Bagikan lagu"
                  title="Bagikan lagu"
                  className="tap-press w-9 h-8 rounded-full flex items-center justify-center text-white/90 hover:bg-white/10 cursor-pointer"
                >
                  <Share2 className="w-[16px] h-[16px]" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMoreOpen((v) => !v);
                  }}
                  aria-label="Opsi pemutar"
                  title="Opsi pemutar"
                  className={`tap-press w-9 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    moreOpen ? 'bg-white/20 text-white' : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <MoreHorizontal className="w-[18px] h-[18px]" />
                </button>
              </div>

              {renderMorePopover('right-0 top-12')}
            </div>
          </div>

          {/* Center Stage: Guitar Chords OR Tegak Spacer (Long-Press Cover!) OR Klasik Square OR Kartu Kaca */}
          <div className="flex-1 flex flex-col justify-center min-h-0 py-2">
            {chordMode ? (
              <GuitarChordView
                track={track}
                currentTime={currentTime}
                capo={settings.chordCapo ?? 4}
                onChangeCapo={(c) => onUpdateSettings({ chordCapo: c })}
                onToast={onToast}
              />
            ) : isTegak ? (
              <div
                {...makeCoverHoldHandlers()}
                title="Tahan gambar sampul untuk ganti tampilan pemutar"
                className={`relative flex-1 flex flex-col ${
                  showYtVideo ? 'justify-between pt-2' : 'justify-end'
                } pb-1 cursor-pointer select-none`}
              >
                {isYtTrack && (
                  showYtVideo ? (
                    <div className="my-auto w-full flex flex-col items-center gap-2.5">
                      <div
                        className="relative w-full aspect-video rounded-[24px] overflow-hidden border border-white/[0.08]"
                        style={{
                          boxShadow: `0 22px 58px rgba(0,0,0,0.5), 0 0 56px ${rimGlowColor}38`,
                        }}
                      >
                        {renderYtVideoIframe()}
                      </div>
                      {renderYtControls()}
                    </div>
                  ) : (
                    <div className="flex justify-center mb-auto pt-1">
                      {renderYtControls()}
                    </div>
                  )
                )}
                {floatingVibes.map((fv) => (
                  <span
                    key={fv.id}
                    style={{ left: `${fv.x}%` }}
                    className="pointer-events-none absolute bottom-10 text-2xl animate-bounce drop-shadow-lg"
                  >
                    {fv.emoji}
                  </span>
                ))}
                {holdingCover && (
                  <div className="mx-auto mb-auto mt-10 px-3.5 py-1.5 rounded-full bg-white/90 text-[#111318] text-xs font-extrabold shadow-lg backdrop-blur-md">
                    Membuka Tampilan Pemutar...
                  </div>
                )}
                {vizMode === 'bar' && (
                  <div className="flex items-end justify-start gap-[3px] h-4 mb-2" aria-hidden="true">
                    {spectrumBars.slice(0, 16).map((val, i) => (
                      <span
                        key={i}
                        className="w-[3px] rounded-full bg-white/80 transition-[height] duration-75"
                        style={{ height: `${Math.max(3, Math.round(val * 16))}px` }}
                      />
                    ))}
                  </div>
                )}
                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press text-left space-y-0.5 mb-1 max-w-full cursor-pointer"
                  >
                    <div className="text-[13.5px] font-bold text-white/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] truncate">
                      {currentLyric}
                    </div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[12px] font-medium text-white/55 truncate">
                        {nextLyric}
                      </div>
                    )}
                  </button>
                )}
              </div>
            ) : showYtVideo && (isVinyl || isKaset) ? (
              <div className="flex flex-col items-center justify-center gap-3 my-auto w-full select-none">
                <div
                  className="relative w-full aspect-video rounded-[24px] overflow-hidden border border-white/[0.08]"
                  style={{
                    boxShadow: `0 24px 60px rgba(0,0,0,0.52), 0 0 56px ${rimGlowColor}3a`,
                  }}
                >
                  {renderYtVideoIframe()}
                </div>
                {renderYtControls()}
                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press max-w-[300px] text-center space-y-0.5 cursor-pointer"
                  >
                    <div className="text-[13px] font-bold text-white/90 truncate">{currentLyric}</div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[11.5px] font-medium text-white/50 truncate">{nextLyric}</div>
                    )}
                  </button>
                )}
              </div>
            ) : isVinyl ? (
              /* Estetik Fitur 2: Piringan Vinyl Berputar + Jarum Gramofon */
              <div className="flex flex-col items-center justify-center gap-3 my-auto select-none">
                {renderYtControls()}
                <div className="relative w-[274px] h-[274px] flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-4 rounded-full blur-[44px] transition-opacity duration-500"
                    style={{
                      background: rimGlowColor,
                      opacity: isPlaying ? 0.36 : 0.14,
                    }}
                  />
                  <div
                    {...makeCoverHoldHandlers(onTogglePlay)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onTogglePlay();
                    }}
                    aria-label="Ketuk vinyl untuk putar/jeda, tahan untuk ubah tampilan"
                    className={`relative w-[248px] h-[248px] rounded-full vinyl-grooves border shadow-[0_24px_64px_rgba(0,0,0,0.75)] flex items-center justify-center cursor-pointer vinyl-spin transition-transform ${
                      holdingCover ? 'scale-[0.96] border-white ring-2 ring-white' : 'border-white/15'
                    } ${isPlaying ? '' : 'spin-paused'}`}
                  >
                    <div className="w-[104px] h-[104px] rounded-full overflow-hidden border-[3px] border-black/80 shadow-inner relative">
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    </div>
                    <span className="absolute w-3.5 h-3.5 rounded-full bg-[#090b0d] border border-white/40 shadow-inner" />
                  </div>

                  {/* Pivoting Metallic Tonearm Needle */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute -top-1 right-2 origin-[14px_14px] transition-transform duration-700 ease-out ${
                      isPlaying ? 'rotate-[22deg]' : '-rotate-[6deg]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-zinc-300 to-zinc-600 border border-white/40 shadow-xl flex items-center justify-center">
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
                    </div>
                    <div className="w-[4px] h-[108px] mx-auto -mt-1 rounded-full bg-gradient-to-b from-zinc-200 via-zinc-400 to-zinc-500 shadow-lg" />
                    <div className="w-3.5 h-5 mx-auto -mt-1 rounded-sm bg-zinc-200 border border-white/40 shadow-md" />
                  </div>
                </div>

                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press max-w-[290px] text-center space-y-0.5 cursor-pointer"
                  >
                    <div className="text-[13px] font-bold text-white/90 truncate">{currentLyric}</div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[11.5px] font-medium text-white/50 truncate">{nextLyric}</div>
                    )}
                  </button>
                )}
              </div>
            ) : isKaset ? (
              /* Estetik Fitur 3: Pemutar Kaset Retro Analog */
              <div className="flex flex-col items-center justify-center gap-4 my-auto w-full px-1 select-none">
                {renderYtControls()}
                <div className="relative w-full max-w-[326px]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-[30px] blur-[40px] transition-opacity duration-500"
                    style={{
                      background: rimGlowColor,
                      opacity: isPlaying ? 0.28 : 0.1,
                    }}
                  />
                  <div
                    {...makeCoverHoldHandlers(onTogglePlay)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onTogglePlay();
                    }}
                    aria-label="Ketuk kaset untuk putar/jeda, tahan untuk ubah tampilan"
                    className={`relative rounded-[24px] bg-gradient-to-b from-[#23272f] to-[#12151a] border-2 p-4 shadow-[0_28px_68px_rgba(0,0,0,0.7)] space-y-3 cursor-pointer transition-transform ${
                      holdingCover ? 'scale-[0.96] border-white ring-2 ring-white' : 'border-white/18'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1 text-[9px] font-black tracking-[0.16em] text-white/40 uppercase">
                      <span>⊕ SIDE A</span>
                      <span>ZYNOVA HI-BIAS C90</span>
                      <span>90 MIN ⊕</span>
                    </div>

                    <div
                      className="rounded-[14px] p-3 border border-black/25 flex items-center gap-3 shadow-inner"
                      style={{
                        background: `linear-gradient(135deg, ${track.c1 || '#1ed760'}, ${track.c2 || '#0f172a'})`,
                      }}
                    >
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover border border-white/30 shrink-0 shadow pointer-events-none"
                      />
                      <div className="min-w-0 flex-1 text-left">
                        <div className="text-[13.5px] font-black text-white truncate drop-shadow">
                          {track.title}
                        </div>
                        <div className="text-[11px] font-semibold text-white/85 truncate">
                          {track.artist}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[14px] bg-[#0a0c10] border border-white/15 px-5 py-3 flex items-center justify-between gap-3 shadow-inner">
                      <div
                        className={`w-12 h-12 rounded-full border-[3px] border-white/75 flex items-center justify-center bg-[#181b22] reel-spin ${
                          isPlaying ? '' : 'spin-paused'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white/85" />
                        <span className="absolute w-7 h-[2px] bg-white/45" />
                        <span className="absolute h-7 w-[2px] bg-white/45" />
                      </div>

                      <div className="flex-1 h-8 rounded-lg bg-[#161210] border border-white/10 relative overflow-hidden flex items-center justify-center">
                        <div
                          className="h-5 bg-gradient-to-r from-[#5c2c16] via-[#7c3f1d] to-[#5c2c16] rounded-sm opacity-90 transition-all duration-300"
                          style={{ width: `${Math.max(24, Math.min(92, pct))}%` }}
                        />
                        <span className="absolute text-[9px] font-mono font-bold text-white/45 tracking-widest">
                          {isPlaying ? '▶ PLAY' : '❚❚ PAUSE'}
                        </span>
                      </div>

                      <div
                        className={`w-12 h-12 rounded-full border-[3px] border-white/75 flex items-center justify-center bg-[#181b22] reel-spin ${
                          isPlaying ? '' : 'spin-paused'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white/85" />
                        <span className="absolute w-7 h-[2px] bg-white/45" />
                        <span className="absolute h-7 w-[2px] bg-white/45" />
                      </div>
                    </div>
                  </div>
                </div>

                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press max-w-[300px] text-center space-y-0.5 cursor-pointer"
                  >
                    <div className="text-[13px] font-bold text-white/90 truncate">{currentLyric}</div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[11.5px] font-medium text-white/50 truncate">{nextLyric}</div>
                    )}
                  </button>
                )}
              </div>
            ) : isKaca ? (
              <div
                {...makeCoverHoldHandlers()}
                title="Tahan gambar sampul untuk ganti tampilan pemutar"
                className={`mx-auto w-full max-w-[330px] rounded-[30px] bg-white/[0.08] backdrop-blur-2xl border p-4 space-y-3 transition-all duration-300 cursor-pointer select-none ${
                  holdingCover ? 'scale-[0.97] ring-2 ring-white border-white' : 'border-white/16'
                }`}
                style={{
                  boxShadow: `0 24px 66px rgba(0,0,0,0.58), 0 0 ${isPlaying ? 38 : 16}px ${rimGlowColor}33, inset 0 1px 0 rgba(255,255,255,0.2)`,
                }}
              >
                <div
                  className={`relative w-full ${
                    showYtVideo ? 'aspect-video rounded-[20px]' : 'aspect-square rounded-[22px]'
                  } overflow-hidden border ${showYtVideo ? 'border-white/[0.08]' : 'border-white/12'} bg-black/20`}
                >
                  {showYtVideo ? (
                    renderYtVideoIframe()
                  ) : (
                    <img
                      src={track.cover}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover pointer-events-none ${
                        isPlaying && settings.pMovingCover ? 'cover-breath' : ''
                      }`}
                    />
                  )}
                  {holdingCover && (
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <span className="px-3 py-1.5 rounded-full bg-white text-[#111318] text-xs font-extrabold">
                        Tampilan Pemutar...
                      </span>
                    </div>
                  )}
                </div>
                {renderYtControls()}
                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press w-full text-center space-y-0.5 cursor-pointer"
                  >
                    <div className="text-[12.5px] font-bold text-white/90 truncate">{currentLyric}</div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[11px] font-medium text-white/50 truncate">{nextLyric}</div>
                    )}
                  </button>
                )}
              </div>
            ) : (
              /* Klasik layout with Adaptive Rim Glow + Tahan Sampul */
              <div className="flex flex-col items-center justify-center gap-3 my-auto select-none">
                <div
                  {...makeCoverHoldHandlers()}
                  title="Tahan gambar sampul untuk ganti tampilan pemutar"
                  className={`relative w-full ${
                    showYtVideo ? 'max-w-[356px] aspect-video' : 'max-w-[290px] aspect-square'
                  } rounded-[24px] overflow-hidden border bg-white/5 transition-all duration-300 cursor-pointer ${
                    holdingCover
                      ? 'scale-[0.96] ring-4 ring-white border-white'
                      : showYtVideo
                      ? 'border-white/[0.08]'
                      : 'border-white/15'
                  }`}
                  style={{
                    boxShadow: showYtVideo
                      ? `0 24px 62px rgba(0,0,0,0.52), 0 0 ${isPlaying ? 58 : 26}px ${rimGlowColor}3d`
                      : `0 26px 64px rgba(0,0,0,0.68), 0 0 ${isPlaying ? 42 : 14}px ${rimGlowColor}38`,
                  }}
                >
                  {showYtVideo ? (
                    renderYtVideoIframe()
                  ) : (
                    <img
                      src={track.cover}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover pointer-events-none ${
                        isPlaying && settings.pMovingCover ? 'cover-breath' : ''
                      }`}
                    />
                  )}
                  {holdingCover && (
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <span className="px-3 py-1.5 rounded-full bg-white text-[#111318] text-xs font-extrabold">
                        Tampilan Pemutar...
                      </span>
                    </div>
                  )}
                </div>
                {renderYtControls()}
                {settings.coverWordMode !== 'sembunyi' && currentLyric && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="tap-press max-w-[290px] text-center space-y-0.5 cursor-pointer"
                  >
                    <div className="text-[13px] font-bold text-white/88 truncate">{currentLyric}</div>
                    {settings.coverWordMode === 'dua' && nextLyric && (
                      <div className="text-[11.5px] font-medium text-white/50 truncate">{nextLyric}</div>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

        {/* Bottom Controls Block */}
        <div className="shrink-0 space-y-4">
          {/* Title, Artist & Love button */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[22px] font-extrabold tracking-[-0.025em] text-white truncate leading-tight">
                {track.title}
              </h2>
              <p className="text-[14.5px] font-medium text-white/65 truncate mt-0.5">
                {track.artist}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleLove}
              aria-label={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
              className={`tap-press w-11 h-11 rounded-full bg-white/[0.1] backdrop-blur-xl border border-white/14 flex items-center justify-center shrink-0 cursor-pointer ${
                isLiked ? 'text-[#1ed760]' : 'text-white/90'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-[#1ed760]' : ''}`} />
            </button>
          </div>

          {/* Progress Scrubber + Timestamps + Codec pill */}
          <div className="space-y-2">
            <div className="relative h-6 flex items-center">
              <div className="relative w-full h-[5px] rounded-full bg-white/18 overflow-hidden">
                {sectionMarkers.map((mark, idx) => (
                  <span
                    key={idx}
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white/25"
                    style={{ left: `${mark * 100}%` }}
                  />
                ))}
                {track.duration > 0 &&
                  trackMoments.map((m) => (
                    <span
                      key={m.id}
                      className="pointer-events-none absolute top-0 bottom-0 w-[3px] bg-amber-400"
                      style={{ left: `${Math.min(98, (m.timeSec / track.duration) * 100)}%` }}
                    />
                  ))}
                {loopA !== null && loopB !== null && track.duration > 0 && (
                  <div
                    className="absolute top-0 bottom-0 bg-amber-400/55"
                    style={{
                      left: `${Math.min(100, (loopA / track.duration) * 100)}%`,
                      width: `${Math.max(1, ((loopB - loopA) / track.duration) * 100)}%`,
                    }}
                  />
                )}
                <div
                  className="h-full bg-white rounded-full transition-[width] duration-75"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {loopA !== null && track.duration > 0 && (
                <span
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-3.5 rounded-sm bg-amber-400 shadow-sm"
                  style={{ left: `${(loopA / track.duration) * 100}%` }}
                />
              )}
              {loopB !== null && track.duration > 0 && (
                <span
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-3.5 rounded-sm bg-amber-400 shadow-sm"
                  style={{ left: `${(loopB / track.duration) * 100}%` }}
                />
              )}
              <span
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.65)] transition-[left] duration-75"
                style={{ left: `${pct}%` }}
              />
              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={pct}
                aria-label="Posisi lagu"
                onChange={(e) => onSeek((Number(e.target.value) / 100) * track.duration)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px] font-bold tabular-nums">
              <span className="text-white/85 w-10">{formatTime(currentTime)}</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSuaraOpen(true)}
                  className={`tap-press inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10.5px] font-bold cursor-pointer transition-colors truncate ${
                    settings.soundStyle !== 'asli'
                      ? 'bg-[#1ed760]/18 border-[#1ed760]/40 text-[#1ed760]'
                      : 'bg-white/12 border-white/12 text-white/85 hover:text-white'
                  }`}
                >
                  {isFullResolving ? (
                    <Loader2 className="w-3 h-3 animate-spin text-[#1ed760] shrink-0" />
                  ) : settings.soundStyle !== 'asli' ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760] animate-pulse shrink-0" />
                  ) : null}
                  <span className="truncate">{isFullResolving ? 'Memuat Full Lagu...' : codecBadge}</span>
                </button>
                <button
                  type="button"
                  onClick={onCycleABLoop}
                  aria-label="Loop bagian A-B"
                  title="Tandai A-B untuk ulangi bagian favorit"
                  className={`tap-press px-2 py-0.5 rounded-full border text-[10px] font-extrabold cursor-pointer transition-colors shrink-0 ${
                    loopA !== null && loopB !== null
                      ? 'bg-amber-400 text-[#1c1300] border-amber-300'
                      : loopA !== null
                      ? 'bg-amber-400/20 text-amber-300 border-amber-400/45'
                      : 'bg-white/10 text-white/70 border-white/12 hover:text-white'
                  }`}
                >
                  {loopA !== null && loopB !== null
                    ? 'A–B ●'
                    : loopA !== null
                    ? 'A → ?'
                    : 'A–B'}
                </button>
              </div>
              <span className="text-white/65 w-10 text-right">-{formatTime(remaining)}</span>
            </div>
          </div>

          {/* 5-Icon Transport Controls Row */}
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => {
                setDrawerTab('lyrics');
                setDrawerOpen(true);
              }}
              aria-label="Buka lirik tersinkron"
              title="Lirik Tersinkron"
              className="tap-press w-11 h-11 rounded-full flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
            >
              <MessageSquareText className="w-[22px] h-[22px]" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Lagu sebelumnya"
              className="tap-press w-12 h-12 rounded-full flex items-center justify-center text-white cursor-pointer"
            >
              <Rewind className="w-8 h-8 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="tap-press w-14 h-14 rounded-full flex items-center justify-center text-white cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-10 h-10 fill-current" />
              ) : (
                <Play className="w-10 h-10 fill-current ml-1" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Lagu berikutnya"
              className="tap-press w-12 h-12 rounded-full flex items-center justify-center text-white cursor-pointer"
            >
              <FastForward className="w-8 h-8 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => setSuaraOpen(true)}
              aria-label="Buka pengaturan suara"
              title="Suara, Power Amp, Karaoke, Equalizer"
              className={`tap-press w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                settings.soundStyle !== 'asli' || settings.pbPitch !== 0 || settings.pbOctave !== 0 || settings.pbSpeed !== 1 || settings.karaokeMode
                  ? 'bg-white/22 text-[#1ed760] border border-[#1ed760]/40'
                  : 'bg-white/10 text-white/90 border border-white/12'
              }`}
            >
              <SlidersHorizontal className="w-[19px] h-[19px]" />
            </button>
          </div>

          {/* Quick Studio Actions: -15s, DJ FX, Karaoke, Unduh, +15s */}
          <div className="flex items-center justify-between gap-1 px-1">
            <button
              type="button"
              onClick={() => onSkipRelative(-15)}
              aria-label="Mundur 15 detik"
              className="tap-press inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] border border-white/12 text-[10.5px] font-bold text-white/80 hover:text-white cursor-pointer tabular-nums"
            >
              <RotateCcw className="w-3 h-3" />
              <span>-15d</span>
            </button>

            <button
              type="button"
              onClick={() => setDjOpen(true)}
              className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10.5px] font-extrabold text-amber-300 cursor-pointer"
            >
              <Zap className="w-3 h-3" />
              <span>DJ FX</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !settings.karaokeMode;
                onUpdateSettings({ karaokeMode: next });
                onToast(next ? 'Mode Karaoke aktif' : 'Mode Karaoke mati');
              }}
              className={`tap-press inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[10.5px] font-bold cursor-pointer ${
                settings.karaokeMode
                  ? 'bg-[#1ed760]/22 border-[#1ed760]/45 text-[#1ed760]'
                  : 'bg-white/[0.08] border-white/12 text-white/80'
              }`}
            >
              <MicOff className="w-3 h-3" />
              <span>Karaoke</span>
            </button>

            <button
              type="button"
              disabled={isDownloadingOffline}
              onClick={() => onDownloadOffline(track)}
              className={`tap-press inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[10.5px] font-bold cursor-pointer disabled:opacity-60 ${
                isOffline
                  ? 'bg-[#1ed760]/22 border-[#1ed760]/45 text-[#1ed760]'
                  : 'bg-white/[0.08] border-white/12 text-white/85 hover:text-white'
              }`}
            >
              {isDownloadingOffline ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#1ed760]" />
              ) : isOffline ? (
                <Check className="w-3 h-3" />
              ) : (
                <Download className="w-3 h-3" />
              )}
              <span>{isDownloadingOffline ? '...' : isOffline ? 'Offline' : 'Unduh'}</span>
            </button>

            <button
              type="button"
              onClick={() => onSkipRelative(15)}
              aria-label="Maju 15 detik"
              className="tap-press inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] border border-white/12 text-[10.5px] font-bold text-white/80 hover:text-white cursor-pointer tabular-nums"
            >
              <span>+15d</span>
              <RotateCw className="w-3 h-3" />
            </button>
          </div>

          {/* Live Volume Slider */}
          <div className="flex items-center gap-2.5 px-1">
            <Volume1 className="w-4 h-4 text-white/55 shrink-0" />
            <div className="relative flex-1 h-5 flex items-center">
              <div className="w-full h-[5px] rounded-full bg-white/18 overflow-hidden">
                <div
                  className="h-full bg-white/90 rounded-full"
                  style={{ width: `${settings.volume}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.volume}
                aria-label="Volume"
                onChange={(e) => onUpdateSettings({ volume: Number(e.target.value) })}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <Volume2 className="w-4 h-4 text-white/55 shrink-0" />
          </div>

          {/* Bottom "Setelah ini" (Up Next) Glass Card */}
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-[20px] bg-white/[0.08] backdrop-blur-2xl border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <button
              type="button"
              onClick={() => {
                setDrawerTab('queue');
                setDrawerOpen(true);
              }}
              className="tap-press flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
            >
              <img
                src={nextUpTrack?.cover || track.cover}
                alt={nextUpTrack?.title || track.title}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-[9px] object-cover shrink-0 border border-white/12"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-medium text-white/55 leading-tight">
                  Setelah ini
                </div>
                <div className="text-[12.5px] font-bold text-white truncate leading-tight mt-0.5">
                  {nextUpTrack ? nextUpTrack.title : 'Antrean kosong'}
                </div>
              </div>
            </button>

            <div className="w-[1px] h-7 bg-white/14 shrink-0" />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Acak urutan"
                className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  shuffle ? 'text-[#1ed760] bg-[#1ed760]/15' : 'text-white/75 hover:text-white'
                }`}
              >
                <Shuffle className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label="Ulangi lagu"
                className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  repeat !== 'off' ? 'text-[#1ed760] bg-[#1ed760]/15' : 'text-white/75 hover:text-white'
                }`}
              >
                {repeat === 'one' ? (
                  <Repeat1 className="w-[17px] h-[17px]" />
                ) : (
                  <Repeat className="w-[17px] h-[17px]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Meja DJ FX Live, Loop Reff 15d & Stempel Reaksi Vibe */}
      {djOpen && (
        <div
          onClick={() => setDjOpen(false)}
          className="absolute inset-0 z-[72] bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] mx-auto bg-gradient-to-b from-[#2f3542]/92 via-[#1d222b]/95 to-[#14171d]/98 backdrop-blur-3xl border-t border-x border-white/22 rounded-t-[32px] px-5 pt-3 pb-7 shadow-[0_-24px_60px_rgba(0,0,0,0.7)] text-white space-y-4 max-h-[85%] overflow-y-auto no-scrollbar"
          >
            <div className="w-9 h-1 rounded-full bg-white/30 mx-auto" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center">
                  <Zap className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-[19px] font-extrabold leading-tight">Meja DJ FX &amp; Vibe</h3>
                  <p className="text-[11px] text-white/55">Efek panggung real-time &amp; reaksi musik</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDjOpen(false)}
                aria-label="Tutup meja DJ"
                className="tap-press w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Stage Audio FX */}
            <div className="space-y-2">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-white/50">
                Efek Transisi Lagu
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.triggerVinylBrake();
                    onToast('Vinyl Brake!');
                  }}
                  className="tap-press flex flex-col items-center gap-1.5 py-3 px-2 rounded-[18px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/14 cursor-pointer"
                >
                  <Disc3 className="w-5 h-5 text-amber-300" />
                  <span className="text-[11.5px] font-bold">Vinyl Brake</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.triggerFilterSweep();
                    onToast('Filter Sweep Naik!');
                  }}
                  className="tap-press flex flex-col items-center gap-1.5 py-3 px-2 rounded-[18px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/14 cursor-pointer"
                >
                  <Sparkles className="w-5 h-5 text-sky-300" />
                  <span className="text-[11.5px] font-bold">Filter Sweep</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !settings.karaokeMode;
                    onUpdateSettings({ karaokeMode: next });
                    onToast(next ? 'Karaoke Vocal Cut Aktif!' : 'Vokal Normal');
                  }}
                  className={`tap-press flex flex-col items-center gap-1.5 py-3 px-2 rounded-[18px] border cursor-pointer ${
                    settings.karaokeMode
                      ? 'bg-[#1ed760]/25 border-[#1ed760]/60 text-[#1ed760]'
                      : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/14'
                  }`}
                >
                  <MicOff className="w-5 h-5" />
                  <span className="text-[11.5px] font-bold">Karaoke Cut</span>
                </button>
              </div>
            </div>

            {/* Live DJ Sound Pads */}
            <div className="space-y-2">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-white/50">
                Pad Suara Panggung
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'scratch', label: 'Vinyl Scratch', sub: 'Chirp SFX', tone: 'text-fuchsia-300' },
                    { id: 'drop', label: 'Bass Drop', sub: 'Sub Punch', tone: 'text-[#1ed760]' },
                    { id: 'horn', label: 'Airhorn', sub: 'Hype Riser', tone: 'text-amber-300' },
                  ] as const
                ).map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    onClick={() => audioEngine.triggerDjSfx(pad.id)}
                    className="tap-press py-2.5 px-2 rounded-[18px] bg-gradient-to-b from-white/[0.13] to-white/[0.05] hover:from-white/[0.18] border border-white/16 text-center cursor-pointer active:scale-95"
                  >
                    <div className={`text-[12.5px] font-extrabold ${pad.tone}`}>{pad.label}</div>
                    <div className="text-[10px] text-white/50 mt-0.5">{pad.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Loop Reff 15 Detik & Stempel Reaksi Vibe */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/12">
              <button
                type="button"
                onClick={() => {
                  handleToggle15sLoop();
                  setDjOpen(false);
                }}
                className={`tap-press flex items-center justify-center gap-2 py-2.5 px-3 rounded-[16px] border text-[12px] font-extrabold cursor-pointer ${
                  loopA !== null && loopB !== null
                    ? 'bg-amber-400 text-[#1c1300] border-amber-300'
                    : 'bg-white/[0.08] border-white/14 text-white hover:bg-white/[0.14]'
                }`}
              >
                <Scissors className="w-4 h-4" />
                <span>{loopA !== null && loopB !== null ? 'Matikan Loop 15d' : 'Loop Reff 15 Detik'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const order: ('bar' | 'ring' | 'off')[] = ['bar', 'ring', 'off'];
                  const next = order[(order.indexOf(vizMode) + 1) % order.length];
                  onUpdateSettings({ coverVisualizer: next });
                  onToast(
                    next === 'bar'
                      ? 'Spektrum: Bar Irama'
                      : next === 'ring'
                      ? 'Spektrum: Cincin Beat'
                      : 'Spektrum dimatikan'
                  );
                }}
                className="tap-press flex items-center justify-center gap-2 py-2.5 px-3 rounded-[16px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/14 text-[12px] font-extrabold cursor-pointer"
              >
                <Flame className="w-4 h-4 text-rose-400" />
                <span>
                  Spektrum: {vizMode === 'bar' ? 'Bar' : vizMode === 'ring' ? 'Ring' : 'Off'}
                </span>
              </button>
            </div>

            {/* Stempel Reaksi Vibe ke Timeline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-white/55">
                <span>Stempel Reaksi ke Detik {formatTime(currentTime)}</span>
                <span>Tersimpan di Timeline</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { emoji: '🔥', label: 'Hype' },
                  { emoji: '💜', label: 'Galau' },
                  { emoji: '⚡', label: 'Drop' },
                  { emoji: '🌙', label: 'Chill' },
                ].map((v) => (
                  <button
                    key={v.label}
                    type="button"
                    onClick={() => triggerVibeStamp(v.emoji, v.label)}
                    className="tap-press py-2 rounded-[14px] bg-white/[0.08] hover:bg-white/[0.16] border border-white/14 text-[12px] font-bold cursor-pointer flex items-center justify-center gap-1"
                  >
                    <span>{v.emoji}</span>
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Suara Bottom Sheet (Gaya suara, Kecepatan, Nada, Oktaf, Ruang, Power Amp, Karaoke, Equalizer) */}
      <SuaraSheet
        open={suaraOpen}
        settings={settings}
        customPresets={customPresets}
        onClose={() => setSuaraOpen(false)}
        onUpdateSettings={onUpdateSettings}
        onSelectStyle={onSelectSoundStyle}
        onResetSound={onResetSound}
        onSavePreset={onSavePreset}
        onApplyPreset={onApplyPreset}
        onDeletePreset={onDeletePreset}
        onOpenAi={onOpenAi}
      />

      {/* Tampilan Pemutar Bottom Sheet (Tegak / Klasik / Kartu Kaca, Latar, Kata di sampul) */}
      <DisplaySheet
        open={displayOpen}
        cover={track.cover}
        settings={settings}
        onClose={() => setDisplayOpen(false)}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Slide-up Frosted Lyrics / Queue Drawer */}
      {drawerOpen && (
        <div
          onClick={() => setDrawerOpen(false)}
          className="absolute inset-0 z-[65] bg-black/55 backdrop-blur-sm flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[78%] bg-[#111619]/96 backdrop-blur-2xl border-t border-white/15 rounded-t-[30px] px-4 pt-3 pb-7 flex flex-col gap-3 text-white shadow-[0_-24px_60px_rgba(0,0,0,0.75)]"
          >
            <div className="w-10 h-1 rounded-full bg-white/25 mx-auto shrink-0" />

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex flex-1 bg-white/[0.08] border border-white/10 rounded-full p-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab('lyrics')}
                  className={`tap-press flex-1 py-1.5 rounded-full text-[11.5px] font-bold cursor-pointer ${
                    drawerTab === 'lyrics' ? 'bg-white/20 text-white' : 'text-white/55'
                  }`}
                >
                  Lirik
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('moments')}
                  className={`tap-press flex-1 py-1.5 rounded-full text-[11.5px] font-bold cursor-pointer tabular-nums ${
                    drawerTab === 'moments' ? 'bg-white/20 text-white' : 'text-white/55'
                  }`}
                >
                  Momen ({moments.filter((m) => m.trackId === track.id).length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('queue')}
                  className={`tap-press flex-1 py-1.5 rounded-full text-[11.5px] font-bold cursor-pointer tabular-nums ${
                    drawerTab === 'queue' ? 'bg-white/20 text-white' : 'text-white/55'
                  }`}
                >
                  Antrean ({queue.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup panel"
                className="tap-press w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawerTab === 'moments' ? (
              <div className="flex-1 min-h-0 flex flex-col gap-3">
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={momentNote}
                    onChange={(e) => setMomentNote(e.target.value)}
                    placeholder={`Catatan di ${formatTime(currentTime)} (mis. Drop enak!)`}
                    className="flex-1 px-3.5 py-2.5 rounded-full bg-white/[0.08] border border-white/12 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#1ed760]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const note = momentNote.trim() || currentLyric || 'Momen favorit';
                      onAddMoment(track.id, Math.round(currentTime), note);
                      setMomentNote('');
                    }}
                    className="tap-press px-3.5 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Simpan</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto no-scrollbar space-y-2">
                  {moments.filter((m) => m.trackId === track.id).length === 0 ? (
                    <div className="text-center py-8 space-y-1.5">
                      <Bookmark className="w-7 h-7 text-white/30 mx-auto" />
                      <p className="text-xs font-semibold text-white/55">Belum ada momen tersimpan</p>
                      <p className="text-[11px] text-white/35">
                        Simpan detik favorit seperti reff, drop, atau solo gitar.
                      </p>
                    </div>
                  ) : (
                    moments
                      .filter((m) => m.trackId === track.id)
                      .sort((a, b) => a.timeSec - b.timeSec)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-white/[0.06] border border-white/10"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSeek(Math.min(track.duration - 0.5, m.timeSec));
                              if (!isPlaying) onTogglePlay();
                            }}
                            className="tap-press flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                          >
                            <span className="px-2.5 py-1 rounded-full bg-[#1ed760]/18 text-[#1ed760] text-[11px] font-extrabold tabular-nums shrink-0">
                              {formatTime(m.timeSec)}
                            </span>
                            <span className="text-xs font-semibold text-white truncate">
                              {m.note}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMoment(m.id)}
                            aria-label="Hapus momen"
                            className="tap-press w-8 h-8 rounded-full flex items-center justify-center text-red-400/75 hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </div>
            ) : drawerTab === 'lyrics' ? (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 px-1 shrink-0">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/45 truncate">
                    {isLyricsLoading ? 'Mencari lirik asli...' : 'Ketuk baris untuk lompat'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const snippet = track.lyrics
                          .slice(activeLyricIdx, activeLyricIdx + 4)
                          .map((l) => l.text);
                        const styleLabel =
                          SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label || 'Asli';
                        const ok = await downloadLyricCardPng(track, snippet, styleLabel);
                        onToast(ok ? 'Kartu Lirik PNG diunduh!' : 'Gagal membuat kartu lirik');
                      }}
                      aria-label="Buat Kartu Kutipan Lirik PNG"
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/14 text-[10.5px] font-bold text-sky-300 cursor-pointer"
                    >
                      <ImageDown className="w-3 h-3" />
                      <span>Kartu PNG</span>
                    </button>
                    <button
                      type="button"
                      disabled={isLyricsLoading}
                      onClick={() => onRefreshLyrics(track)}
                      aria-label="Cari ulang lirik"
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/14 text-[10.5px] font-bold text-white/85 hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      {isLyricsLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>Auto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditLyrics(track.id)}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/14 text-[10.5px] font-bold text-[#1ed760] cursor-pointer"
                    >
                      <FileEdit className="w-3 h-3" />
                      <span>Edit LRC</span>
                    </button>
                  </div>
                </div>

                {/* Sync Offset slider so 30s previews can align straight to chorus/reff */}
                {track.lyrics.length > 3 && (
                  <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 shrink-0">
                    <span className="text-[10.5px] font-bold text-white/60 whitespace-nowrap">
                      Geser Reff
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={2}
                      value={lyricOffsetSec}
                      onChange={(e) => setLyricOffsetSec(Number(e.target.value))}
                      aria-label="Geser waktu lirik"
                      className="auv-range flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setLyricOffsetSec(0)}
                      className="text-[10.5px] font-bold text-[#1ed760] tabular-nums w-11 text-right cursor-pointer"
                    >
                      {lyricOffsetSec > 0 ? `+${lyricOffsetSec}d` : '0d'}
                    </button>
                  </div>
                )}

                <div
                  ref={lyricScrollRef}
                  className="flex-1 overflow-y-auto no-scrollbar space-y-3 py-2 px-1"
                  style={{ textAlign: settings.lyrAlign }}
                >
                  {isLyricsLoading && track.lyrics.length <= 3 ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-10 text-white/60">
                      <Loader2 className="w-6 h-6 animate-spin text-[#1ed760]" />
                      <span className="text-xs font-semibold">Mengambil lirik tersinkron otomatis...</span>
                    </div>
                  ) : (
                    <>
                      {!isPlaying && settings.lyrPauseDots && (
                        <div className="flex items-center justify-center gap-1.5 pb-1 opacity-75">
                          <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
                          <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
                          <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
                        </div>
                      )}
                      {track.lyrics.map((line, idx) => {
                        const active = idx === activeLyricIdx;
                        const isChat = settings.lyrStyle === 'chat';
                        const duetAlign = settings.lyrDuet ? (idx % 2 === 0 ? 'left' : 'right') : settings.lyrAlign;
                        return (
                          <div key={`${track.id}-lyr-${idx}`} style={{ textAlign: duetAlign }}>
                            <button
                              data-lidx={idx}
                              type="button"
                              onClick={() => {
                                if (settings.lyrTapSeek) {
                                  const seekTarget = Math.max(0, Math.min(track.duration - 1, line.t - lyricOffsetSec));
                                  onSeek(seekTarget);
                                  if (!isPlaying) onTogglePlay();
                                }
                              }}
                              style={{ fontSize: `${Math.max(15, settings.lyrSize - 1)}px`, textAlign: duetAlign }}
                              className={`transition-all duration-300 cursor-pointer leading-snug font-bold ${
                                isChat
                                  ? `inline-block px-3.5 py-1.5 rounded-2xl max-w-[88%] ${
                                      active ? 'bg-[#1ed760] text-[#051b0c]' : 'bg-white/10 text-white'
                                    }`
                                  : `block w-full ${
                                      active
                                        ? 'text-white drop-shadow-[0_0_18px_rgba(255,255,255,0.4)] scale-[1.01] origin-left'
                                        : 'text-white/55'
                                    }`
                              } ${!active && settings.lyrDim ? 'opacity-38' : 'opacity-100'}`}
                            >
                              {line.text}
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col gap-2">
                {queue.length > 0 && (
                  <div className="flex items-center justify-between px-1 shrink-0">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/45">
                      Urutkan atau hapus
                    </span>
                    <button
                      type="button"
                      onClick={onClearQueue}
                      className="tap-press inline-flex items-center gap-1 text-[10.5px] font-bold text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Kosongkan</span>
                    </button>
                  </div>
                )}
                <div className="flex-1 overflow-y-auto no-scrollbar space-y-1">
                  {queue.length === 0 ? (
                    <p className="text-center text-xs text-white/50 py-8">Antrean kosong.</p>
                  ) : (
                    queue.map((qt, idx) => {
                      const active = qt.id === track.id;
                      return (
                        <div
                          key={`${qt.id}-${idx}`}
                          className={`flex items-center gap-2 p-1.5 rounded-[14px] ${
                            active ? 'bg-white/12' : 'hover:bg-white/5'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onPlayTrack(qt.id)}
                            className="tap-press flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                          >
                            <div className="relative w-10 h-10 rounded-[10px] overflow-hidden shrink-0 border border-white/10">
                              <img
                                src={qt.cover}
                                alt={qt.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              {active && (
                                <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                                  <WaveformDots active={isPlaying} color="#1ed760" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-[13px] font-semibold truncate ${
                                  active ? 'text-[#1ed760]' : 'text-white'
                                }`}
                              >
                                {qt.title}
                              </div>
                              <div className="text-[11px] text-white/55 truncate">{qt.artist}</div>
                            </div>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveQueueItem(idx, -1)}
                              aria-label="Naikkan urutan"
                              className="tap-press w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === queue.length - 1}
                              onClick={() => onMoveQueueItem(idx, 1)}
                              aria-label="Turunkan urutan"
                              className="tap-press w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(qt.id)}
                              aria-label={`Hapus ${qt.title} dari antrean`}
                              className="tap-press w-7 h-7 rounded-full flex items-center justify-center text-red-400/75 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <CarModeOverlay
        open={carModeOpen}
        track={track}
        isPlaying={isPlaying}
        liked={isLiked}
        shuffle={shuffle}
        repeat={repeat}
        currentTime={currentTime}
        accentColor={rimGlowColor}
        onClose={() => setCarModeOpen(false)}
        onTogglePlay={onTogglePlay}
        onPrev={onPrev}
        onNext={onNext}
        onToggleLike={onToggleLove}
        onToggleShuffle={onToggleShuffle}
        onCycleRepeat={onCycleRepeat}
        onSeek={onSeek}
      />
    </section>
  );
}
