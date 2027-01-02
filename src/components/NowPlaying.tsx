import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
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
  Compass,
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
  Share2,
  Shuffle,
  SlidersHorizontal,
  Speaker,
  Trash2,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { formatTime, SOUND_STYLES } from '../data';
import { useDominantCoverColor } from '../services/coverColor';
import { downloadLyricCardPng } from '../services/lyricCard';
import { CustomAudioPreset, LyricLine, RepeatMode, SavedMoment, SoundStyleId, StudioSettings, Track } from '../types';
import { CarModeOverlay } from './CarModeOverlay';
import { getTrackChordProgression, GuitarChordView } from './GuitarChordView';
import { DisplaySheet, SuaraSheet } from './PlayerSheets';
import { WaveformDots } from './SharedUI';

const LYRIC_OFFSET_STORAGE_KEY = 'zynova_lyric_offsets_v1';

function loadSavedLyricOffset(trackId?: string): number {
  if (!trackId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(LYRIC_OFFSET_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const v = map?.[trackId];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

function saveLyricOffset(trackId: string | undefined, offset: number): void {
  if (!trackId || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LYRIC_OFFSET_STORAGE_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    if (Math.abs(offset) < 0.05) {
      delete map[trackId];
    } else {
      map[trackId] = Math.round(offset * 10) / 10;
    }
    const keys = Object.keys(map);
    if (keys.length > 150) {
      keys.slice(0, keys.length - 150).forEach((k) => delete map[k]);
    }
    window.localStorage.setItem(LYRIC_OFFSET_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

interface KacaLyricsListProps {
  trackId: string;
  trackDuration: number;
  lyrics: LyricLine[];
  activeLyricIdx: number;
  fontSize: number;
  isPlaying: boolean;
  isLyricsLoading: boolean;
  lyricOffsetSec: number;
  chordProg: ReturnType<typeof getTrackChordProgression> | null;
  showInlineChords: boolean;
  activeLineRef: RefObject<HTMLButtonElement | null>;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  onSeek: (sec: number) => void;
  onTogglePlay: () => void;
  onRefreshLyrics: () => void;
  onUserScroll: () => void;
}

const KacaLyricsList = memo(function KacaLyricsList({
  trackId,
  trackDuration,
  lyrics,
  activeLyricIdx,
  fontSize,
  isPlaying,
  isLyricsLoading,
  lyricOffsetSec,
  chordProg,
  showInlineChords,
  activeLineRef,
  scrollContainerRef,
  onSeek,
  onTogglePlay,
  onRefreshLyrics,
  onUserScroll,
}: KacaLyricsListProps) {
  const prepared = useMemo(() => {
    const chordCount = chordProg?.transposed.length || 0;
    return lyrics.map((line, idx) => {
      const words = line.text.split(/\s+/).filter(Boolean);
      const lineChordCount =
        chordProg && showInlineChords && chordCount > 0
          ? Math.min(words.length, Math.max(2, Math.min(5, Math.ceil(words.length * 0.65))))
          : 0;
      const chordWordMap = new Map<number, string>();
      const chordOrderMap = new Map<number, number>();
      if (lineChordCount > 0 && chordProg) {
        for (let c = 0; c < lineChordCount; c++) {
          const wIdx = Math.min(words.length - 1, Math.round((c * words.length) / lineChordCount));
          if (!chordWordMap.has(wIdx)) {
            chordWordMap.set(wIdx, chordProg.transposed[(idx * 2 + c) % chordCount]);
            chordOrderMap.set(wIdx, c);
          }
        }
      }
      return { line, words, lineChordCount, chordWordMap, chordOrderMap };
    });
  }, [lyrics, chordProg, showInlineChords]);

  return (
    <div
      ref={scrollContainerRef}
      onTouchStart={onUserScroll}
      onWheel={onUserScroll}
      className="relative flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-4 py-5 pr-1 will-change-scroll"
      style={{ contain: 'layout style' }}
    >
      {prepared.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-2 text-white/80">
          <MessageSquareText className="w-5 h-5 opacity-75" />
          <p className="text-xs font-semibold">
            {isLyricsLoading ? 'Mencari lirik lagu...' : 'Lirik belum tersedia'}
          </p>
          {!isLyricsLoading && (
            <button
              type="button"
              onClick={onRefreshLyrics}
              className="tap-press px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer bg-white/18 text-white hover:bg-white/28 border border-white/25"
            >
              Cari lirik
            </button>
          )}
        </div>
      ) : (
        prepared.map(({ line, words, lineChordCount, chordWordMap, chordOrderMap }, idx) => {
          const active = idx === activeLyricIdx;
          const dist = Math.abs(idx - activeLyricIdx);
          const targetOpacity = active ? 1 : dist === 1 ? 0.6 : dist === 2 ? 0.35 : 0.2;
          return (
            <div key={`${trackId}-kl-${idx}`} data-klidx={idx}>
              <button
                ref={active ? activeLineRef : undefined}
                data-klbtn={idx}
                type="button"
                onClick={() => {
                  onSeek(Math.max(0, Math.min(trackDuration - 1, line.t - lyricOffsetSec)));
                  if (!isPlaying) onTogglePlay();
                }}
                style={{
                  fontSize: `${Math.max(15, Math.min(24, fontSize + 1))}px`,
                  opacity: targetOpacity,
                }}
                className={`block w-full text-left font-bold leading-snug origin-left transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer hover:!opacity-95 text-white ${
                  active ? 'scale-[1.015]' : ''
                }`}
              >
                <span className="inline-flex flex-wrap items-end gap-x-1.5 gap-y-2">
                  {words.map((word, wIdx) => {
                    const chordLabel = chordWordMap.get(wIdx);
                    const chordOrder = chordOrderMap.get(wIdx);
                    return (
                      <span key={`${idx}-${wIdx}`} className="inline-flex flex-col items-start leading-tight">
                        {chordLabel ? (
                          <span
                            data-cslot={active && chordOrder !== undefined ? chordOrder : undefined}
                            className={
                              active && chordOrder === 0
                                ? 'mb-0.5 text-[11px] font-bold leading-none tracking-tight px-1.5 py-[2px] rounded-full border border-white/85 text-white bg-white/14 shadow-[0_0_8px_rgba(255,255,255,0.28)] transition-colors duration-200'
                                : 'mb-0.5 text-[11px] font-bold leading-none tracking-tight text-sky-200/80 transition-colors duration-200'
                            }
                          >
                            {chordLabel}
                          </span>
                        ) : lineChordCount > 0 ? (
                          <span aria-hidden="true" className="mb-0.5 h-[13px]" />
                        ) : null}
                        {active ? (
                          <span className="relative inline-block">
                            <span className="text-white/40" aria-hidden="true">
                              {word}
                            </span>
                            <span
                              data-wclip={wIdx}
                              className="absolute inset-0 overflow-hidden pointer-events-none will-change-transform"
                              style={{ transform: isPlaying ? 'translate3d(-100%, 0, 0)' : 'translate3d(0%, 0, 0)' }}
                            >
                              <span
                                data-wtxt={wIdx}
                                className="inline-block text-white whitespace-nowrap will-change-transform"
                                style={{
                                  transform: isPlaying ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                                  textShadow: '0 0 14px rgba(255,255,255,0.34)',
                                }}
                              >
                                {word}
                              </span>
                            </span>
                          </span>
                        ) : (
                          <span
                            className="inline-block"
                            style={{ textShadow: '0 1px 10px rgba(0,0,0,0.26)' }}
                          >
                            {word}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </span>
              </button>
            </div>
          );
        })
      )}
    </div>
  );
});

interface DrawerLyricsListProps {
  trackId: string;
  trackDuration: number;
  lyrics: LyricLine[];
  activeLyricIdx: number;
  fontSize: number;
  isPlaying: boolean;
  isLyricsLoading: boolean;
  lyricOffsetSec: number;
  lyrStyle: StudioSettings['lyrStyle'];
  lyrAlign: StudioSettings['lyrAlign'];
  lyrDuet: boolean;
  lyrDim: boolean;
  lyrPauseDots: boolean;
  lyrTapSeek: boolean;
  activeLineRef: RefObject<HTMLButtonElement | null>;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  onSeek: (sec: number) => void;
  onTogglePlay: () => void;
  onUserScroll: () => void;
}

const DrawerLyricsList = memo(function DrawerLyricsList({
  trackId,
  trackDuration,
  lyrics,
  activeLyricIdx,
  fontSize,
  isPlaying,
  isLyricsLoading,
  lyricOffsetSec,
  lyrStyle,
  lyrAlign,
  lyrDuet,
  lyrDim,
  lyrPauseDots,
  lyrTapSeek,
  activeLineRef,
  scrollContainerRef,
  onSeek,
  onTogglePlay,
  onUserScroll,
}: DrawerLyricsListProps) {
  const preparedWords = useMemo(
    () => lyrics.map((line) => line.text.split(/\s+/).filter(Boolean)),
    [lyrics]
  );

  return (
    <div
      ref={scrollContainerRef}
      onTouchStart={onUserScroll}
      onWheel={onUserScroll}
      className="relative flex-1 overflow-y-auto no-scrollbar space-y-3 py-2 px-1 will-change-scroll"
      style={{ textAlign: lyrAlign, contain: 'layout style' }}
    >
      {isLyricsLoading && lyrics.length <= 3 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-white/60">
          <Loader2 className="w-6 h-6 animate-spin text-[#1ed760]" />
          <span className="text-xs font-semibold">Mengambil lirik tersinkron otomatis...</span>
        </div>
      ) : (
        <>
          {!isPlaying && lyrPauseDots && (
            <div className="flex items-center justify-center gap-1.5 pb-1 opacity-75">
              <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
              <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
              <span className="w-1.5 h-1.5 rounded-full bg-white/70" />
            </div>
          )}
          {lyrics.map((line, idx) => {
            const active = idx === activeLyricIdx;
            const dist = Math.abs(idx - activeLyricIdx);
            const isChat = lyrStyle === 'chat';
            const duetAlign = lyrDuet ? (idx % 2 === 0 ? 'left' : 'right') : lyrAlign;
            const words = preparedWords[idx] || [];
            return (
              <div key={`${trackId}-lyr-${idx}`} style={{ textAlign: duetAlign }}>
                <button
                  ref={active ? activeLineRef : undefined}
                  data-lidx={idx}
                  type="button"
                  onClick={() => {
                    if (lyrTapSeek) {
                      const seekTarget = Math.max(0, Math.min(trackDuration - 1, line.t - lyricOffsetSec));
                      onSeek(seekTarget);
                      if (!isPlaying) onTogglePlay();
                    }
                  }}
                  style={{
                    fontSize: `${Math.max(15, fontSize - 1)}px`,
                    textAlign: duetAlign,
                  }}
                  className={`transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer leading-snug font-bold ${
                    isChat
                      ? `inline-block px-3.5 py-1.5 rounded-2xl max-w-[88%] ${
                          active ? 'bg-[#1ed760] text-[#051b0c] scale-[1.02]' : 'bg-white/10 text-white'
                        }`
                      : `block w-full ${
                          duetAlign === 'center' ? 'origin-center' : duetAlign === 'right' ? 'origin-right' : 'origin-left'
                        } ${active ? 'text-white scale-[1.02]' : 'text-white/55'}`
                  } ${!active && lyrDim ? (dist === 1 ? 'opacity-58' : 'opacity-30') : 'opacity-100'}`}
                >
                  {!isChat ? (
                    <span className="inline-flex flex-wrap gap-x-1.5 gap-y-0.5">
                      {words.map((word, wIdx) =>
                        active ? (
                          <span key={`${idx}-${wIdx}`} className="relative inline-block">
                            <span className="text-white/40" aria-hidden="true">
                              {word}
                            </span>
                            <span
                              data-wclip={wIdx}
                              className="absolute inset-0 overflow-hidden pointer-events-none will-change-transform"
                              style={{ transform: isPlaying ? 'translate3d(-100%, 0, 0)' : 'translate3d(0%, 0, 0)' }}
                            >
                              <span
                                data-wtxt={wIdx}
                                className="inline-block text-white whitespace-nowrap will-change-transform"
                                style={{
                                  transform: isPlaying ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                                  textShadow: '0 0 12px rgba(255,255,255,0.34)',
                                }}
                              >
                                {word}
                              </span>
                            </span>
                          </span>
                        ) : (
                          <span key={`${idx}-${wIdx}`} className="inline-block">
                            {word}
                          </span>
                        )
                      )}
                    </span>
                  ) : (
                    line.text
                  )}
                </button>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
});

function getCompassHeading(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  if (norm >= 337.5 || norm < 22.5) return 'U';
  if (norm < 67.5) return 'TL';
  if (norm < 112.5) return 'T';
  if (norm < 157.5) return 'TG';
  if (norm < 202.5) return 'S';
  if (norm < 247.5) return 'BD';
  if (norm < 292.5) return 'B';
  return 'BL';
}

const STAR_FIELD = [
  { x: 4, y: 18, s: 2, o: 0.65 },
  { x: 12, y: 72, s: 3, o: 0.8 },
  { x: 19, y: 34, s: 1.5, o: 0.5 },
  { x: 28, y: 85, s: 2.5, o: 0.9 },
  { x: 37, y: 22, s: 2, o: 0.6 },
  { x: 44, y: 64, s: 3, o: 0.75 },
  { x: 53, y: 41, s: 1.8, o: 0.55 },
  { x: 61, y: 88, s: 2.2, o: 0.85 },
  { x: 69, y: 16, s: 3, o: 0.9 },
  { x: 77, y: 55, s: 1.5, o: 0.5 },
  { x: 86, y: 31, s: 2.5, o: 0.7 },
  { x: 94, y: 78, s: 2, o: 0.8 },
  { x: 106, y: 24, s: 3, o: 0.85 },
  { x: 115, y: 68, s: 1.8, o: 0.6 },
  { x: 124, y: 44, s: 2.4, o: 0.75 },
  { x: 133, y: 82, s: 2, o: 0.7 },
  { x: 142, y: 19, s: 3, o: 0.9 },
  { x: 151, y: 60, s: 1.6, o: 0.55 },
  { x: 162, y: 38, s: 2.8, o: 0.8 },
  { x: 173, y: 76, s: 2, o: 0.7 },
  { x: 184, y: 28, s: 3, o: 0.85 },
  { x: 193, y: 86, s: 1.5, o: 0.5 },
  { x: 204, y: 50, s: 2.6, o: 0.8 },
  { x: 215, y: 15, s: 2, o: 0.65 },
  { x: 226, y: 70, s: 3, o: 0.9 },
  { x: 238, y: 35, s: 1.8, o: 0.6 },
  { x: 249, y: 80, s: 2.2, o: 0.75 },
  { x: 260, y: 25, s: 3, o: 0.85 },
];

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
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'lyrics' | 'moments' | 'queue'>('lyrics');
  const [lyricOffsetSec, setLyricOffsetSecState] = useState<number>(() => loadSavedLyricOffset(track?.id));
  const [landscapeSyncOpen, setLandscapeSyncOpen] = useState(false);
  const setLyricOffsetSec = useCallback(
    (next: number | ((prev: number) => number)) => {
      setLyricOffsetSecState((prev) => {
        const val = typeof next === 'function' ? next(prev) : next;
        const clamped = Math.round(Math.max(-15, Math.min(180, val)) * 10) / 10;
        saveLyricOffset(track?.id, clamped);
        return clamped;
      });
    },
    [track?.id]
  );
  const [momentNote, setMomentNote] = useState('');
  const [containerSize, setContainerSize] = useState({ width: 412, height: 860 });
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 412,
    height: typeof window !== 'undefined' ? window.innerHeight : 860,
  }));
  const [holdingCover, setHoldingCover] = useState(false);
  const [kacaRightTab, setKacaRightTab] = useState<'lyrics' | 'queue'>('lyrics');
  // Pure GPU DOM refs for spectrum bars & beat glow (eliminates 13+ full-component re-renders/sec!)
  const beatPulseRef = useRef<HTMLDivElement | null>(null);
  const glowScaleRef = useRef<HTMLDivElement | null>(null);
  const ringScaleRef = useRef<HTMLDivElement | null>(null);
  const kacaBarsRef = useRef<HTMLDivElement | null>(null);
  const klasikBarsRef = useRef<HTMLDivElement | null>(null);
  const portraitBarsRef = useRef<HTMLDivElement | null>(null);
  const [floatingVibes, setFloatingVibes] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [mediaMode, setMediaMode] = useState<'video' | 'image'>('video');
  const [ytMuted, setYtMuted] = useState<boolean>(true);
  const [carModeOpen, setCarModeOpen] = useState(false);
  const rimGlowColor = useDominantCoverColor(track?.cover, track?.c1 || '#1ed760');

  // Expressive 4-Way Gyroscope (Zero React re-renders — pure GPU DOM transforms at 60–120fps!)
  const [gyroEnabled, setGyroEnabled] = useState(true);
  const gyroBgRef = useRef<HTMLDivElement | null>(null);
  const gyroLeftCardRef = useRef<HTMLDivElement | null>(null);
  const gyroCenterCardRef = useRef<HTMLDivElement | null>(null);
  const gyroRightPanelRef = useRef<HTMLDivElement | null>(null);
  const gyroLeftSheenRef = useRef<HTMLDivElement | null>(null);
  const gyroCenterSheenRef = useRef<HTMLDivElement | null>(null);
  const gyroRightSheenRef = useRef<HTMLDivElement | null>(null);
  const gyroCompassRef = useRef<SVGSVGElement | null>(null);
  const gyroDegRef = useRef<HTMLSpanElement | null>(null);
  const lastGyroHudRef = useRef<{ deg: number; heading: number }>({ deg: -1, heading: -1 });
  const rawFilteredGyroRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const targetGyroXRef = useRef(0);
  const targetGyroYRef = useRef(0);
  const currentGyroXRef = useRef(0);
  const currentGyroYRef = useRef(0);
  const baseBetaRef = useRef<number | null>(null);
  const baseGammaRef = useRef<number | null>(null);
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartAnglesRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panVelocityRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastDragTimeRef = useRef(0);
  const lastDragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // 4-Way Gyroscope & Smooth RAF Loop for Landscape Mode (0 React re-renders!)
  const landscapeActive =
    open &&
    (settings.playerLayout === 'klasik' || settings.playerLayout === 'kaca') &&
    ((settings.orientationMode || 'landscape') === 'landscape' ||
      ((settings.orientationMode || 'landscape') !== 'portrait' &&
        containerSize.width >= 540 &&
        containerSize.width > containerSize.height * 1.08));

  const gyroOrientationSetting = settings.orientationMode || 'landscape';

  const applyGyroToDom = useCallback((gx: number, gy: number) => {
    // Pure 2D GPU translation on the pre-blurred backdrop wrapper (ZERO re-blur / 3D warp per frame!)
    if (gyroBgRef.current) {
      gyroBgRef.current.style.transform = `translate3d(calc(-50% + ${(gx * -9.5).toFixed(2)}%), calc(-50% + ${(gy * -7.5).toFixed(2)}%), 0)`;
    }
    if (gyroLeftCardRef.current) {
      gyroLeftCardRef.current.style.transform = `perspective(1100px) translate3d(${(gx * 8.5).toFixed(2)}px, ${(gy * 6.5).toFixed(2)}px, 0) rotateX(${(-gy * 4.2).toFixed(2)}deg) rotateY(${(5.5 + gx * 5.0).toFixed(2)}deg)`;
    }
    if (gyroCenterCardRef.current) {
      gyroCenterCardRef.current.style.transform = `perspective(1100px) translate3d(${(gx * 12).toFixed(2)}px, ${(gy * 9).toFixed(2)}px, 0) rotateX(${(-gy * 5.2).toFixed(2)}deg) rotateY(${(gx * 5.8).toFixed(2)}deg)`;
    }
    if (gyroRightPanelRef.current) {
      gyroRightPanelRef.current.style.transform = `perspective(1100px) translate3d(${(gx * 8.5).toFixed(2)}px, ${(gy * 6.5).toFixed(2)}px, 0) rotateX(${(-gy * 4.2).toFixed(2)}deg) rotateY(${(-8.0 + gx * 5.0).toFixed(2)}deg)`;
    }
    // Pure GPU translate3d spotlight sheen (ZERO gradient string repaints per frame!)
    const sx = (-gx * 24).toFixed(1);
    const sy = (-10 - gy * 20).toFixed(1);
    if (gyroLeftSheenRef.current) {
      gyroLeftSheenRef.current.style.transform = `translate3d(${sx}%, ${sy}%, 0)`;
    }
    if (gyroCenterSheenRef.current) {
      gyroCenterSheenRef.current.style.transform = `translate3d(${sx}%, ${sy}%, 0)`;
    }
    if (gyroRightSheenRef.current) {
      gyroRightSheenRef.current.style.transform = `translate3d(${sx}%, ${sy}%, 0)`;
    }
    const mag = Math.min(1.0, Math.hypot(gx, gy));
    const tiltDeg = Math.round(mag * 24);
    const heading = tiltDeg > 0 ? Math.round(((Math.atan2(gx, -gy) * 180) / Math.PI + 360) % 360) : 0;
    if (tiltDeg !== lastGyroHudRef.current.deg || Math.abs(heading - lastGyroHudRef.current.heading) >= 2) {
      lastGyroHudRef.current = { deg: tiltDeg, heading };
      if (gyroCompassRef.current) {
        gyroCompassRef.current.style.transform = `rotate(${heading}deg)`;
      }
      if (gyroDegRef.current) {
        gyroDegRef.current.textContent = `${tiltDeg}° ${tiltDeg > 0 ? getCompassHeading(heading) : 'C'}`;
      }
    }
  }, []);

  useEffect(() => {
    if (!landscapeActive) return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (!gyroEnabled) return;
      if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;

      // Skip dummy initial (0,0) event emitted by some Android WebViews before real sensor data
      if (baseBetaRef.current === null || baseGammaRef.current === null) {
        if (Math.abs(e.beta) < 0.001 && Math.abs(e.gamma) < 0.001) return;
        baseBetaRef.current = e.beta;
        baseGammaRef.current = e.gamma;
      }

      const dBeta = e.beta - baseBetaRef.current;
      const dGamma = e.gamma - baseGammaRef.current;

      const winW = typeof window !== 'undefined' ? window.innerWidth : 0;
      const winH = typeof window !== 'undefined' ? window.innerHeight : 0;
      const screenAngle =
        typeof window !== 'undefined' && window.screen?.orientation
          ? window.screen.orientation.angle
          : typeof window !== 'undefined' && typeof (window as unknown as { orientation?: number }).orientation === 'number'
          ? ((window as unknown as { orientation: number }).orientation + 360) % 360
          : 0;
      const cssRotated90 = gyroOrientationSetting === 'landscape' && winW < 768 && winH > winW * 1.05;

      let screenX = dGamma;
      let screenY = dBeta;
      if (cssRotated90 || screenAngle === 90) {
        screenX = dBeta;
        screenY = -dGamma;
      } else if (screenAngle === 270 || screenAngle === -90) {
        screenX = -dBeta;
        screenY = dGamma;
      }

      // Low-pass EMA filter kills noisy MEMS accelerometer spikes before lerping
      const deadzone = (v: number) => (Math.abs(v) < 0.008 ? 0 : v);
      const rawX = deadzone(Math.max(-1.0, Math.min(1.0, screenX / 22)));
      const rawY = deadzone(Math.max(-1.0, Math.min(1.0, screenY / 22)));
      rawFilteredGyroRef.current.x += (rawX - rawFilteredGyroRef.current.x) * 0.28;
      rawFilteredGyroRef.current.y += (rawY - rawFilteredGyroRef.current.y) * 0.28;
      targetGyroXRef.current = rawFilteredGyroRef.current.x;
      targetGyroYRef.current = rawFilteredGyroRef.current.y;
    };

    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      window.addEventListener('deviceorientation', handleOrientation, true);
    }

    let rafId = 0;
    let prevNow = performance.now();
    let lastAppliedX = Number.NaN;
    let lastAppliedY = Number.NaN;

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;

      if (!dragStartPosRef.current) {
        const dragDecay = Math.pow(0.89, dt * 60);
        if (Math.abs(panVelocityRef.current.x) > 0.001) {
          targetGyroXRef.current = Math.max(-1.0, Math.min(1.0, targetGyroXRef.current + panVelocityRef.current.x * dt * 60));
          panVelocityRef.current.x *= dragDecay;
        } else {
          panVelocityRef.current.x = 0;
        }
        if (Math.abs(panVelocityRef.current.y) > 0.001) {
          targetGyroYRef.current = Math.max(-1.0, Math.min(1.0, targetGyroYRef.current + panVelocityRef.current.y * dt * 60));
          panVelocityRef.current.y *= dragDecay;
        } else {
          panVelocityRef.current.y = 0;
        }
      }

      // Frame-rate-independent velvety smooth lerp (identical feel across 60/90/120Hz)
      const alpha = 1 - Math.exp(-dt * 9.0);
      currentGyroXRef.current += (targetGyroXRef.current - currentGyroXRef.current) * alpha;
      currentGyroYRef.current += (targetGyroYRef.current - currentGyroYRef.current) * alpha;

      const gx = currentGyroXRef.current;
      const gy = currentGyroYRef.current;
      if (Number.isNaN(lastAppliedX) || Math.abs(gx - lastAppliedX) > 0.0005 || Math.abs(gy - lastAppliedY) > 0.0005) {
        lastAppliedX = gx;
        lastAppliedY = gy;
        applyGyroToDom(gx, gy);
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('deviceorientation', handleOrientation, true);
      }
      window.cancelAnimationFrame(rafId);
    };
  }, [landscapeActive, gyroEnabled, gyroOrientationSetting, applyGyroToDom]);

  const recalibrateGyro = useCallback(() => {
    targetGyroXRef.current = 0;
    targetGyroYRef.current = 0;
    panVelocityRef.current = { x: 0, y: 0 };
    baseBetaRef.current = null;
    baseGammaRef.current = null;
    onToast('Sudut Gyro 4 arah dipusatkan');
  }, [onToast]);

  const requestGyroToggle = useCallback(async () => {
    if (!gyroEnabled) {
      const DOE =
        typeof window !== 'undefined'
          ? (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
              .DeviceOrientationEvent
          : undefined;
      if (DOE && typeof DOE.requestPermission === 'function') {
        try {
          const res = await DOE.requestPermission();
          if (res !== 'granted') {
            onToast('Izin sensor gerak ditolak — geser layar ke segala arah');
            return;
          }
        } catch {
          // Proceed and let listener fallback gracefully
        }
      }
      baseBetaRef.current = null;
      baseGammaRef.current = null;
      setGyroEnabled(true);
      onToast('Sensor Gyro 4 Arah Aktif');
    } else {
      setGyroEnabled(false);
      onToast('Mode Geser Manual Aktif');
    }
  }, [gyroEnabled, onToast]);

  const handleBgPointerDown = useCallback((e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement)?.closest('button, input, a, iframe, .tap-press, [role="slider"]')) {
      return;
    }
    dragStartPosRef.current = { x: e.clientX, y: e.clientY };
    lastDragPosRef.current = { x: e.clientX, y: e.clientY };
    dragStartAnglesRef.current = { x: targetGyroXRef.current, y: targetGyroYRef.current };
    lastDragTimeRef.current = performance.now();
    panVelocityRef.current = { x: 0, y: 0 };
  }, []);

  const handleBgPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (!dragStartPosRef.current) return;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 800;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 600;
    const cssRotated90 = gyroOrientationSetting === 'landscape' && winW < 768 && winH > winW * 1.05;

    const rawDx = e.clientX - dragStartPosRef.current.x;
    const rawDy = e.clientY - dragStartPosRef.current.y;
    const stepRawDx = e.clientX - lastDragPosRef.current.x;
    const stepRawDy = e.clientY - lastDragPosRef.current.y;
    lastDragPosRef.current = { x: e.clientX, y: e.clientY };

    const dx = cssRotated90 ? rawDy : rawDx;
    const dy = cssRotated90 ? -rawDx : rawDy;
    const stepX = cssRotated90 ? stepRawDy : stepRawDx;
    const stepY = cssRotated90 ? -stepRawDx : stepRawDy;

    const now = performance.now();
    const dt = Math.max(12, now - lastDragTimeRef.current);
    lastDragTimeRef.current = now;

    targetGyroXRef.current = Math.max(-1.0, Math.min(1.0, dragStartAnglesRef.current.x + dx / 185));
    targetGyroYRef.current = Math.max(-1.0, Math.min(1.0, dragStartAnglesRef.current.y + dy / 145));

    panVelocityRef.current = {
      x: Math.max(-0.04, Math.min(0.04, (stepX / dt) * 0.045)),
      y: Math.max(-0.04, Math.min(0.04, (stepY / dt) * 0.045)),
    };
  }, [gyroOrientationSetting]);

  const handleBgPointerUp = useCallback(() => {
    dragStartPosRef.current = null;
  }, []);

  // Zero-Stutter 60–120fps Synced Lyrics Clock & GPU Scroller (ONLY re-renders React when the active line changes!)
  const [activeLyricIdxState, setActiveLyricIdxState] = useState(0);
  const activeLyricIdxRef = useRef(0);
  const interpTimeRef = useRef(currentTime);
  const propTimeRef = useRef(currentTime);
  const trackLyricsRef = useRef(track?.lyrics || []);
  const lyricOffsetRef = useRef(lyricOffsetSec);
  const activeKacaLineRef = useRef<HTMLButtonElement | null>(null);
  const activeKlasikLineRef = useRef<HTMLButtonElement | null>(null);
  const activeDrawerLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricScrollTargetRef = useRef<{ kaca: number | null; drawer: number | null }>({ kaca: null, drawer: null });
  const lyricScrollPosRef = useRef<{ kaca: number | null; drawer: number | null }>({ kaca: null, drawer: null });
  const lyricUserScrollUntilRef = useRef<{ kaca: number; drawer: number }>({ kaca: 0, drawer: 0 });
  const lyricFollowRef = useRef(settings.lyrFollow);
  const pbSpeedRef = useRef(settings.pbSpeed || 1);
  const kacaRightTabRef = useRef(kacaRightTab);
  const drawerOpenLyricsRef = useRef(drawerOpen && drawerTab === 'lyrics');

  propTimeRef.current = currentTime;
  trackLyricsRef.current = track?.lyrics || [];
  lyricOffsetRef.current = lyricOffsetSec;
  lyricFollowRef.current = settings.lyrFollow;
  pbSpeedRef.current = settings.pbSpeed || 1;
  kacaRightTabRef.current = kacaRightTab;
  drawerOpenLyricsRef.current = drawerOpen && drawerTab === 'lyrics';

  const findActiveLine = useCallback((t: number) => {
    const lines = trackLyricsRef.current;
    if (!lines.length) return 0;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (t >= lines[i].t) idx = i;
      else break;
    }
    return idx;
  }, []);

  // Sync immediately when paused, track changes, offset changes, or user seeks sharply (>0.65s)
  useEffect(() => {
    if (!isPlaying || Math.abs(currentTime - interpTimeRef.current) > 0.65) {
      interpTimeRef.current = currentTime;
    }
    const idx = findActiveLine(Math.max(0, (isPlaying ? interpTimeRef.current : currentTime) + lyricOffsetSec));
    if (idx !== activeLyricIdxRef.current) {
      activeLyricIdxRef.current = idx;
      setActiveLyricIdxState(idx);
    }
  }, [currentTime, isPlaying, track?.id, track?.lyrics?.length, lyricOffsetSec, findActiveLine]);

  useEffect(() => {
    activeLyricIdxRef.current = 0;
    setActiveLyricIdxState(0);
    interpTimeRef.current = currentTime;
    lyricScrollTargetRef.current = { kaca: null, drawer: null };
    lyricScrollPosRef.current = { kaca: null, drawer: null };
    setLyricOffsetSecState(loadSavedLyricOffset(track?.id));
    setLandscapeSyncOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id]);

  const smoothLyricsNeeded = open && isPlaying && (landscapeActive || (drawerOpen && drawerTab === 'lyrics'));
  useEffect(() => {
    if (!smoothLyricsNeeded) return;
    let rafId = 0;
    let prevNow = performance.now();
    let cachedLineIdx = -1;
    let cachedText = '';
    let prevSlot = -1;
    let smoothedProg = 0;
    let lastMediaRaw = -1;
    let lastMediaAt = prevNow;

    type CachedWord = { clip: HTMLElement; txt: HTMLElement; start: number; end: number; prevFill: number };
    type CachedContainer = { el: HTMLElement; words: CachedWord[]; chords: HTMLElement[] };
    const caches: { kaca: CachedContainer | null; klasik: CachedContainer | null; drawer: CachedContainer | null } = {
      kaca: null,
      klasik: null,
      drawer: null,
    };

    const buildCache = (el: HTMLElement | null, lineText: string): CachedContainer | null => {
      if (!el) return null;
      const clips = el.querySelectorAll<HTMLElement>('[data-wclip]');
      const txts = el.querySelectorAll<HTMLElement>('[data-wtxt]');
      const chords = Array.from(el.querySelectorAll<HTMLElement>('[data-cslot]'));
      const count = Math.min(clips.length, txts.length);
      const words: CachedWord[] = [];
      if (count > 0) {
        const rawWords = lineText.split(/\s+/).filter(Boolean);
        let totalWeight = 0;
        const weights = new Array<number>(count);
        for (let i = 0; i < count; i++) {
          const cleanLen = (rawWords[i] || txts[i].textContent || '').replace(/[^\p{L}\p{N}]/gu, '').length;
          const w = Math.max(1.8, cleanLen + 0.65);
          weights[i] = w;
          totalWeight += w;
        }
        let cursor = 0;
        for (let i = 0; i < count; i++) {
          const start = cursor / totalWeight;
          cursor += weights[i];
          const end = cursor / totalWeight;
          words.push({ clip: clips[i], txt: txts[i], start, end, prevFill: -1 });
        }
      }
      return { el, words, chords };
    };

    const paintCached = (cache: CachedContainer | null, prog: number, updateChords: boolean) => {
      if (!cache) return;
      const words = cache.words;
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const span = Math.max(0.001, w.end - w.start);
        const raw = (prog - w.start) / span;
        const fill = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
        if (Math.abs(fill - w.prevFill) >= 0.0015) {
          w.prevFill = fill;
          const pct = (1 - fill) * 100;
          if (pct <= 0.08) {
            w.clip.style.transform = 'translate3d(0%, 0, 0)';
            w.txt.style.transform = 'translate3d(0%, 0, 0)';
          } else {
            const pStr = pct.toFixed(2);
            w.clip.style.transform = `translate3d(-${pStr}%, 0, 0)`;
            w.txt.style.transform = `translate3d(${pStr}%, 0, 0)`;
          }
        }
      }
      if (updateChords && cache.chords.length > 0) {
        const chordCount = cache.chords.length;
        const activeSlot = Math.min(chordCount - 1, Math.floor(prog * chordCount));
        if (activeSlot !== prevSlot) {
          prevSlot = activeSlot;
          for (let c = 0; c < chordCount; c++) {
            cache.chords[c].className =
              c === activeSlot
                ? 'mb-0.5 text-[11px] font-bold leading-none tracking-tight px-1.5 py-[2px] rounded-full border border-white/85 text-white bg-white/14 shadow-[0_0_8px_rgba(255,255,255,0.28)] transition-colors duration-200'
                : 'mb-0.5 text-[11px] font-bold leading-none tracking-tight text-sky-200/80 transition-colors duration-200';
          }
        }
      }
    };

    const tickScroll = (
      el: HTMLElement | null,
      target: number | null,
      posKey: 'kaca' | 'drawer',
      userUntil: number,
      now: number,
      dt: number
    ): number | null => {
      if (!el || target === null || now < userUntil) {
        if (el) lyricScrollPosRef.current[posKey] = el.scrollTop;
        return target;
      }
      let curPos = lyricScrollPosRef.current[posKey];
      if (curPos === null || Math.abs(el.scrollTop - curPos) > 4) {
        curPos = el.scrollTop;
      }
      const diff = target - curPos;
      if (Math.abs(diff) < 0.45) {
        el.scrollTop = target;
        lyricScrollPosRef.current[posKey] = target;
        return null;
      }
      const alpha = 1 - Math.exp(-dt * 9.0);
      curPos += diff * alpha;
      lyricScrollPosRef.current[posKey] = curPos;
      el.scrollTop = curPos;
      return target;
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;

      // 1. Continuous monotonic audio clock compensated against 4Hz HTML5 currentTime quantization
      const effRate = audioEngine.getEffectivePlaybackRate() || pbSpeedRef.current || 1;
      const audioDt = dt * effRate;
      const htmlTime = audioEngine.getHtmlAudioTime();
      if (htmlTime !== null && Number.isFinite(htmlTime)) {
        const expected = lastMediaRaw >= 0 ? lastMediaRaw + ((now - lastMediaAt) / 1000) * effRate : -1;
        if (lastMediaRaw < 0 || Math.abs(htmlTime - lastMediaRaw) > 0.004 || Math.abs(htmlTime - expected) > 0.42) {
          lastMediaRaw = htmlTime;
          lastMediaAt = now;
        }
        const sinceTickSec = Math.min(0.45, Math.max(0, (now - lastMediaAt) / 1000));
        const continuousMediaTime = lastMediaRaw + sinceTickSec * effRate;
        const drift = continuousMediaTime - interpTimeRef.current;
        if (Math.abs(drift) > 0.35) {
          interpTimeRef.current = continuousMediaTime;
        } else {
          const blend = Math.abs(drift) > 0.03 ? drift * Math.min(0.45, dt * 4.5) : 0;
          const nextInterp = interpTimeRef.current + audioDt + blend;
          interpTimeRef.current = Math.max(interpTimeRef.current, nextInterp);
        }
      } else {
        lastMediaRaw = -1;
        interpTimeRef.current += audioDt;
        const propDrift = propTimeRef.current - interpTimeRef.current;
        if (Math.abs(propDrift) > 0.65) {
          interpTimeRef.current = propTimeRef.current;
        } else if (Math.abs(propDrift) > 0.08) {
          const nextInterp = interpTimeRef.current + propDrift * Math.min(0.45, dt * 2.2);
          interpTimeRef.current = Math.max(interpTimeRef.current, nextInterp);
        }
      }

      const effectiveT = Math.max(0, interpTimeRef.current + lyricOffsetRef.current);
      const lines = trackLyricsRef.current;
      if (lines.length > 0) {
        const nextIdx = findActiveLine(effectiveT);
        if (nextIdx !== activeLyricIdxRef.current) {
          activeLyricIdxRef.current = nextIdx;
          prevSlot = -1;
          smoothedProg = 0;
          setActiveLyricIdxState(nextIdx);
        }

        const curLine = lines[nextIdx];
        const nextLine = lines[nextIdx + 1];
        if (curLine) {
          // Rebuild DOM/weight cache ONLY when line changes or ref swaps after React commit
          const lineChanged = nextIdx !== cachedLineIdx || curLine.text !== cachedText;
          if (lineChanged) {
            cachedLineIdx = nextIdx;
            cachedText = curLine.text;
            prevSlot = -1;
            smoothedProg = 0;
            caches.kaca = null;
            caches.klasik = null;
            caches.drawer = null;
          }
          const idxStr = String(nextIdx);
          if (
            activeKacaLineRef.current &&
            activeKacaLineRef.current.dataset.klbtn === idxStr &&
            (!caches.kaca || caches.kaca.el !== activeKacaLineRef.current)
          ) {
            caches.kaca = buildCache(activeKacaLineRef.current, curLine.text);
          }
          if (
            activeKlasikLineRef.current &&
            activeKlasikLineRef.current.dataset.klsbtn === idxStr &&
            (!caches.klasik || caches.klasik.el !== activeKlasikLineRef.current)
          ) {
            caches.klasik = buildCache(activeKlasikLineRef.current, curLine.text);
          }
          if (
            activeDrawerLineRef.current &&
            activeDrawerLineRef.current.dataset.lidx === idxStr &&
            (!caches.drawer || caches.drawer.el !== activeDrawerLineRef.current)
          ) {
            caches.drawer = buildCache(activeDrawerLineRef.current, curLine.text);
          }

          const rawSpan = nextLine ? Math.max(0.85, nextLine.t - curLine.t) : 4.2;
          const charLen = curLine.text.length;
          const naturalSpan = Math.min(
            rawSpan * 0.95,
            Math.max(1.35, rawSpan <= 4.5 ? Math.max(rawSpan * 0.88, charLen * 0.14 + 0.7) : charLen * 0.14 + 0.9)
          );
          const targetProg = Math.min(1, Math.max(0, (effectiveT - curLine.t) / naturalSpan));

          if (targetProg < smoothedProg - 0.18 || Math.abs(targetProg - smoothedProg) > 0.35) {
            smoothedProg = targetProg;
          } else {
            smoothedProg += (targetProg - smoothedProg) * (1 - Math.exp(-dt * 28));
          }

          paintCached(caches.kaca, smoothedProg, true);
          paintCached(caches.klasik, smoothedProg, false);
          paintCached(caches.drawer, smoothedProg, false);
        }
      }

      // 2. Float-integrated exponential auto-scroll (zero 1px stairstep stall!)
      if (lyricFollowRef.current) {
        if (kacaRightTabRef.current === 'lyrics') {
          lyricScrollTargetRef.current.kaca = tickScroll(
            kacaLyricScrollRef.current,
            lyricScrollTargetRef.current.kaca,
            'kaca',
            lyricUserScrollUntilRef.current.kaca,
            now,
            dt
          );
        }
        if (drawerOpenLyricsRef.current) {
          lyricScrollTargetRef.current.drawer = tickScroll(
            lyricScrollRef.current,
            lyricScrollTargetRef.current.drawer,
            'drawer',
            lyricUserScrollUntilRef.current.drawer,
            now,
            dt
          );
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [smoothLyricsNeeded, findActiveLine]);

  const lyricScrollRef = useRef<HTMLDivElement | null>(null);
  const kacaLyricScrollRef = useRef<HTMLDivElement | null>(null);
  const onSeekRef = useRef(onSeek);
  const onTogglePlayRef = useRef(onTogglePlay);
  const onRefreshLyricsRef = useRef(onRefreshLyrics);
  const trackRef = useRef(track);
  onSeekRef.current = onSeek;
  onTogglePlayRef.current = onTogglePlay;
  onRefreshLyricsRef.current = onRefreshLyrics;
  trackRef.current = track;

  const stableOnSeek = useCallback((sec: number) => {
    interpTimeRef.current = sec;
    onSeekRef.current(sec);
  }, []);
  const stableOnTogglePlay = useCallback(() => {
    onTogglePlayRef.current();
  }, []);
  const handleKacaUserScroll = useCallback(() => {
    lyricUserScrollUntilRef.current.kaca = performance.now() + 2600;
  }, []);
  const handleDrawerUserScroll = useCallback(() => {
    lyricUserScrollUntilRef.current.drawer = performance.now() + 2600;
  }, []);
  const handleKacaRefreshLyrics = useCallback(() => {
    if (trackRef.current) onRefreshLyricsRef.current(trackRef.current);
  }, []);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number>(0);
  const holdTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  // Zero-re-render GPU spectrum bars & beat glow pulse loop (eliminates 13.3 React re-renders/sec!)
  useEffect(() => {
    const vizMode = settings.coverVisualizer || 'bar';
    const beatGlow = settings.partyBeatGlow ?? true;

    const resetVisuals = () => {
      const resetBars = (el: HTMLElement | null) => {
        if (!el) return;
        const nodes = el.children;
        for (let i = 0; i < nodes.length; i++) {
          (nodes[i] as HTMLElement).style.transform = 'scaleY(0.18)';
        }
      };
      resetBars(kacaBarsRef.current);
      resetBars(klasikBarsRef.current);
      resetBars(portraitBarsRef.current);
      if (beatPulseRef.current) beatPulseRef.current.style.opacity = '0.08';
      if (glowScaleRef.current) {
        glowScaleRef.current.style.transform = 'scale(1)';
        glowScaleRef.current.style.opacity = '0.58';
      }
      if (ringScaleRef.current) ringScaleRef.current.style.transform = 'scale(1.02)';
    };

    if (!open || !isPlaying || (vizMode === 'off' && !beatGlow)) {
      resetVisuals();
      return;
    }

    let rafId = 0;
    let lastTick = 0;
    const tick = (now: number) => {
      if (now - lastTick >= 60) {
        lastTick = now;
        const m = audioEngine.getSpectrumMetrics(20);
        const applyBars = (el: HTMLElement | null, count: number) => {
          if (!el) return;
          const nodes = el.children;
          const n = Math.min(count, nodes.length, m.bars.length);
          for (let i = 0; i < n; i++) {
            const v = Math.max(0.14, Math.min(1, m.bars[i]));
            (nodes[i] as HTMLElement).style.transform = `scaleY(${v.toFixed(2)})`;
          }
        };
        applyBars(kacaBarsRef.current, 20);
        applyBars(klasikBarsRef.current, 20);
        applyBars(portraitBarsRef.current, 16);

        const bass = Math.max(0, Math.min(1, m.bass));
        if (beatPulseRef.current) {
          beatPulseRef.current.style.opacity = (0.08 + bass * 0.22).toFixed(2);
        }
        if (glowScaleRef.current) {
          glowScaleRef.current.style.transform = `scale(${(1 + bass * 0.032).toFixed(3)})`;
          glowScaleRef.current.style.opacity = (0.56 + bass * 0.30).toFixed(2);
        }
        if (ringScaleRef.current) {
          ringScaleRef.current.style.transform = `scale(${(1.02 + bass * 0.042).toFixed(3)})`;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      resetVisuals();
    };
  }, [open, isPlaying, settings.coverVisualizer, settings.partyBeatGlow]);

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

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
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
  const activeLyricIdx = activeLyricIdxState;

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

  // Dynamic codec badge text matching quality setting (honest Lossless/Hi-Res status)
  const codecBadge = (() => {
    const styleLabel = SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label;
    const u = (track?.audioUrl || '').toLowerCase();
    const tName = (track?.title || '').toLowerCase();
    const isLosslessLocal =
      Boolean(track?.isAiGenerated) ||
      /\.(flac|wav|alac|aiff)(\?|#|$)/i.test(u) ||
      (u.startsWith('blob:') && /\.(flac|wav|alac|aiff)/i.test(tName));

    const base =
      settings.pbQuality === 'Hi-Fi'
        ? isLosslessLocal
          ? 'Lossless · Hi-Res'
          : 'Stream HD · 320 kbps max'
        : settings.pbQuality === 'Jernih'
        ? 'High · 320 kbps'
        : settings.pbQuality === 'Seimbang'
        ? 'Normal · 160 kbps'
        : 'Low · 96 kbps';
    const rateBit = base.split(' · ')[1] || base;
    return settings.soundStyle !== 'asli' && styleLabel ? `${styleLabel} · ${rateBit}` : base;
  })();

  useEffect(() => {
    if (!open || !track || !drawerOpen || drawerTab !== 'lyrics' || !settings.lyrFollow || !lyricScrollRef.current) return;
    const container = lyricScrollRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-lidx="${activeLyricIdx}"]`);
    if (activeEl) {
      const top = Math.max(0, activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2);
      lyricScrollTargetRef.current.drawer = top;
      if (!isPlaying) container.scrollTo({ top, behavior: 'smooth' });
    }
  }, [activeLyricIdx, open, track, drawerOpen, drawerTab, settings.lyrFollow, isPlaying]);

  // Auto-scroll right-column lyrics inside Kartu Kaca Landscape (Auvalys eye-line ~42%)
  useEffect(() => {
    if (!open || !track || kacaRightTab !== 'lyrics' || !settings.lyrFollow || !kacaLyricScrollRef.current) return;
    const container = kacaLyricScrollRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-klidx="${activeLyricIdx}"]`);
    if (activeEl) {
      const top = Math.max(0, activeEl.offsetTop - container.clientHeight * 0.42 + activeEl.clientHeight / 2);
      lyricScrollTargetRef.current.kaca = top;
      if (!isPlaying) container.scrollTo({ top, behavior: 'smooth' });
    }
  }, [activeLyricIdx, open, track, kacaRightTab, settings.lyrFollow, isPlaying]);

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
    isLandscape &&
    orientationSetting === 'landscape' &&
    viewportSize.width < 768 &&
    viewportSize.height > viewportSize.width * 1.05;

  // True logical landscape dimensions (fixes vw/vh mismatch when rotated 90° on portrait phones!)
  const landW = shouldRotate90
    ? Math.max(560, viewportSize.height)
    : Math.max(containerSize.width, viewportSize.width > viewportSize.height ? Math.min(viewportSize.width, 1060) : 640);
  const landH = shouldRotate90
    ? Math.max(320, viewportSize.width)
    : Math.max(containerSize.height, 340);
  const kacaCoverSize = Math.round(Math.min(landH * 0.78, landW * 0.33, 380));
  const kacaVideoW = Math.round(Math.min(landW * 0.39, landH * 0.70 * (16 / 9), 468));
  const klasikCoverSize = Math.round(Math.min(landH * 0.78, landW * 0.38, 384));
  const klasikVideoW = Math.round(Math.min(landW * 0.48, landH * 0.70 * (16 / 9), 516));
  const klasikVinylSize = Math.round(Math.min(landH * 0.74, landW * 0.35, 336));

  const isTegak = settings.playerLayout === 'tegak' && !chordMode;
  const isKaca = settings.playerLayout === 'kaca' && !chordMode;
  const isVinyl = settings.playerLayout === 'vinyl' && !chordMode;
  const isKaset = settings.playerLayout === 'kaset' && !chordMode;
  const useBlurBg = settings.playerBgMode === 'kabut';
  const glassTint = settings.glassTint || 'crystal';
  const lightKacaUi = false;
  const vizMode = settings.coverVisualizer || 'bar';
  const beatGlow = settings.partyBeatGlow ?? true;
  const showInlineChords = settings.showInlineChords ?? true;
  // Static initial GPU transform styles with subtle inward 3D cinema angle (updated directly inside RAF — 0 React re-renders!)
  const leftCardGyroStyle = {
    transform: 'perspective(1150px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(5.5deg)',
    transformOrigin: 'center center' as const,
    willChange: 'transform' as const,
  };
  const centerCardGyroStyle = {
    transform: 'perspective(1150px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(0deg)',
    transformOrigin: 'center center' as const,
    willChange: 'transform' as const,
  };
  const rightPanelGyroStyle = {
    transform: 'perspective(1150px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(-8deg)',
    transformOrigin: 'center center' as const,
    willChange: 'transform' as const,
  };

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
        <div className="inline-flex items-center p-0.5 rounded-full bg-black/52 border border-white/24 shadow-[0_6px_18px_rgba(0,0,0,0.36)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (mediaMode !== 'image') {
                setMediaMode('image');
                onToast('Mode Audio Aktif');
              }
            }}
            className={`tap-press px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              mediaMode === 'image'
                ? 'bg-white/22 text-white border border-white/28 shadow-sm'
                : 'text-white/75 hover:text-white border border-transparent'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" />
            <span>Audio</span>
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
            className={`tap-press px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              mediaMode === 'video'
                ? 'bg-white/22 text-white border border-white/28 shadow-sm'
                : 'text-white/75 hover:text-white border border-transparent'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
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
            className="tap-press px-2.5 py-1 rounded-full bg-black/42 border border-white/[0.16] text-[10.5px] font-semibold text-white/88 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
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
      className="w-full h-full relative flex items-center justify-center overflow-hidden rounded-[inherit]"
      style={{
        background: `radial-gradient(circle at center, ${track.c1 || '#1e293b'}35 0%, ${track.c2 || '#090b10'} 100%)`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Ambient glow backdrop matching cover/accent colors */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 opacity-40 filter blur-[28px] transition-all duration-700"
        style={{
          background: `conic-gradient(from 0deg at 50% 50%, ${track.c1 || '#1ed760'} 0deg, ${track.c2 || '#3b82f6'} 120deg, ${track.c1 || '#1ed760'} 240deg, ${track.c2 || '#3b82f6'} 360deg)`,
        }}
      />
      <iframe
        key={`${track.id}-${ytMuted ? 'muted' : 'sound'}`}
        src={ytEmbedSrc}
        title={track.title}
        className="w-full h-full border-none pointer-events-auto relative z-[1] rounded-[inherit]"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
      {/* Subtle cinematic inner edge blend */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] rounded-[inherit]"
        style={{
          boxShadow: 'inset 0 0 28px 6px rgba(6, 8, 12, 0.5)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-8 z-[2] bg-gradient-to-b from-black/35 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-8 z-[2] bg-gradient-to-t from-black/35 to-transparent"
      />
    </div>
  );

  const currentLyric = track.lyrics[activeLyricIdx]?.text || '';
  const nextLyric = track.lyrics[activeLyricIdx + 1]?.text || '';

  const sectionMarkers = [0.16, 0.22, 0.44, 0.49, 0.71, 0.76, 0.89];

  const renderMorePopover = (_alignClass?: string) => null;

  const renderMoreModal = () =>
    moreOpen ? (
      <div
        onClick={(e) => {
          e.stopPropagation();
          setMoreOpen(false);
        }}
        className="absolute inset-0 z-[78] bg-black/50 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-[476px] max-h-[92%] overflow-hidden rounded-[30px] border border-white/28 text-white"
          style={{
            boxShadow: `0 30px 80px rgba(0,0,0,0.68), 0 0 56px -18px ${rimGlowColor}68, inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -1px 0 rgba(255,255,255,0.12)`,
          }}
        >
          {/* Aesthetic Song-Matched Blurred Cover Backdrop inside Menu */}
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-[32px] saturate-[1.5] opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(160deg, rgba(16,19,28,0.56) 0%, rgba(10,12,18,0.72) 55%, rgba(7,9,14,0.82) 100%)',
            }}
          />

          <div className="relative z-[1] max-h-[86vh] overflow-y-auto no-scrollbar p-4 sm:p-5 space-y-3.5">
            {/* Header: Rounded Cover + Title/Artist + Codec + Circular Crystal Actions */}
            <div className="flex items-center gap-3 pb-1">
              <img
                src={track.cover}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-[14px] object-cover border border-white/25 shadow-[0_8px_20px_rgba(0,0,0,0.4)] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[14.5px] font-bold truncate leading-tight text-white">{track.title}</div>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  <span className="text-[11.5px] font-medium truncate text-white/70">{track.artist}</span>
                  <span className="w-1 h-1 rounded-full bg-white/30 shrink-0" />
                  <span className="text-[10px] font-semibold text-white/60 truncate shrink-0">{codecBadge.split(' · ')[0]}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleLove}
                aria-label={isLiked ? 'Hapus favorit' : 'Tambah favorit'}
                className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer border backdrop-blur-md transition-colors ${
                  isLiked
                    ? 'bg-white text-[#12151a] border-white shadow-[0_4px_14px_rgba(255,255,255,0.28)]'
                    : 'bg-white/[0.1] text-white/90 border-white/20 hover:bg-white/[0.2]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                disabled={isDownloadingOffline}
                onClick={() => onDownloadOffline(track)}
                aria-label={isOffline ? 'Tersimpan offline' : 'Unduh offline'}
                title={isOffline ? 'Tersimpan Offline' : 'Unduh Offline'}
                className={`tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer border backdrop-blur-md transition-colors disabled:opacity-60 ${
                  isOffline
                    ? 'bg-[#1ed760]/25 text-[#1ed760] border-[#1ed760]/50'
                    : 'bg-white/[0.1] text-white/90 border-white/20 hover:bg-white/[0.2]'
                }`}
              >
                {isDownloadingOffline ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isOffline ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu"
                className="tap-press w-8 h-8 rounded-full bg-white/[0.1] border border-white/20 backdrop-blur-md flex items-center justify-center text-white/85 hover:bg-white/[0.2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Quick Playback Strip */}
            <div className="grid grid-cols-5 gap-1 p-1 rounded-[18px] bg-white/[0.06] border border-white/14 backdrop-blur-md">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`tap-press flex flex-col items-center justify-center gap-0.5 py-2 rounded-[13px] text-[10px] font-bold cursor-pointer transition-all ${
                  shuffle
                    ? 'bg-white text-[#12151a] shadow-[0_4px_12px_rgba(255,255,255,0.22)]'
                    : 'text-white/82 hover:bg-white/[0.1]'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Acak</span>
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                className={`tap-press flex flex-col items-center justify-center gap-0.5 py-2 rounded-[13px] text-[10px] font-bold cursor-pointer transition-all ${
                  repeat !== 'off'
                    ? 'bg-white text-[#12151a] shadow-[0_4px_12px_rgba(255,255,255,0.22)]'
                    : 'text-white/82 hover:bg-white/[0.1]'
                }`}
              >
                {repeat === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                <span>{repeat === 'one' ? 'Ulang 1' : repeat === 'all' ? 'Semua' : 'Ulang'}</span>
              </button>
              <button
                type="button"
                onClick={onCycleABLoop}
                className={`tap-press flex flex-col items-center justify-center gap-0.5 py-2 rounded-[13px] text-[10px] font-bold cursor-pointer transition-all ${
                  loopA !== null && loopB !== null
                    ? 'bg-amber-300 text-[#1c1300]'
                    : loopA !== null
                    ? 'bg-amber-400/25 text-amber-200 border border-amber-300/45'
                    : 'text-white/82 hover:bg-white/[0.1]'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>{loopA !== null && loopB !== null ? 'A-B ON' : loopA !== null ? 'Set B' : 'A-B'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSkipRelative(-15)}
                className="tap-press flex flex-col items-center justify-center gap-0.5 py-2 rounded-[13px] text-white/82 hover:bg-white/[0.1] text-[10px] font-bold cursor-pointer tabular-nums"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>-15d</span>
              </button>
              <button
                type="button"
                onClick={() => onSkipRelative(15)}
                className="tap-press flex flex-col items-center justify-center gap-0.5 py-2 rounded-[13px] text-white/82 hover:bg-white/[0.1] text-[10px] font-bold cursor-pointer tabular-nums"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>+15d</span>
              </button>
            </div>

            {/* Clean Studio Actions Grid with Glowing Circular Icon Badges */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {[
                {
                  key: 'display',
                  label: 'Tampilan',
                  icon: <LayoutGrid className="w-4 h-4 text-[#4ade80]" />,
                  tint: 'bg-emerald-400/15 border-emerald-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); setDisplayOpen(true); },
                },
                {
                  key: 'eq',
                  label: 'Suara & EQ',
                  icon: <SlidersHorizontal className="w-4 h-4 text-sky-300" />,
                  tint: 'bg-sky-400/15 border-sky-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); setSuaraOpen(true); },
                },
                {
                  key: 'orient',
                  label: isLandscape ? 'Potret' : 'Lanskap',
                  icon: <RotateCw className="w-4 h-4 text-cyan-300" />,
                  tint: 'bg-cyan-400/15 border-cyan-300/25',
                  active: false,
                  onClick: () => {
                    if (allowsLandscape) {
                      const nextOrient = isLandscape ? 'portrait' : 'landscape';
                      onUpdateSettings({ orientationMode: nextOrient });
                      onToast(nextOrient === 'landscape' ? 'Mode Lanskap Aktif' : 'Mode Potret Aktif');
                    } else {
                      onUpdateSettings({ playerLayout: 'kaca', orientationMode: 'landscape' });
                      onToast('Kartu Kaca Lanskap aktif!');
                    }
                    setMoreOpen(false);
                  },
                },
                {
                  key: 'chord',
                  label: 'Chord',
                  icon: <Guitar className="w-4 h-4 text-sky-300" />,
                  tint: showInlineChords ? 'bg-sky-400/28 border-sky-300/55' : 'bg-sky-400/15 border-sky-300/25',
                  active: showInlineChords,
                  onClick: () => {
                    const next = !showInlineChords;
                    onUpdateSettings({ showInlineChords: next });
                    onToast(next ? 'Chord lirik ditampilkan' : 'Chord lirik disembunyikan');
                    setMoreOpen(false);
                  },
                },
                {
                  key: 'standby',
                  label: 'Ambien',
                  icon: <Maximize2 className="w-4 h-4 text-violet-300" />,
                  tint: 'bg-violet-400/15 border-violet-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); onOpenStandby(); },
                },
                {
                  key: 'card',
                  label: 'Kartu Lirik',
                  icon: <ImageDown className="w-4 h-4 text-emerald-300" />,
                  tint: 'bg-emerald-400/15 border-emerald-300/25',
                  active: false,
                  onClick: async () => {
                    setMoreOpen(false);
                    const snippet = track.lyrics.slice(activeLyricIdx, activeLyricIdx + 4).map((l) => l.text);
                    const styleLabel = SOUND_STYLES.find((s) => s.id === settings.soundStyle)?.label || 'Asli';
                    const ok = await downloadLyricCardPng(track, snippet, styleLabel);
                    if (ok) onToast('Kartu Kutipan Lirik PNG diunduh!');
                    else onShareTrack(track);
                  },
                },
                {
                  key: 'sync',
                  label: 'Sinkron',
                  icon: <RefreshCw className="w-4 h-4 text-teal-300" />,
                  tint: 'bg-teal-400/15 border-teal-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); onRefreshLyrics(track); onToast('Menyinkronkan ulang lirik...'); },
                },
                {
                  key: 'lrc',
                  label: 'Edit LRC',
                  icon: <FileEdit className="w-4 h-4 text-amber-300" />,
                  tint: 'bg-amber-400/15 border-amber-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); onEditLyrics(track.id); },
                },
                {
                  key: 'moment',
                  label: 'Momen',
                  icon: <Bookmark className="w-4 h-4 text-rose-300" />,
                  tint: 'bg-rose-400/15 border-rose-300/25',
                  active: false,
                  onClick: () => {
                    setMoreOpen(false);
                    onAddMoment(track.id, Math.round(currentTime), `Momen ${formatTime(currentTime)}`);
                    onToast(`Momen disimpan di ${formatTime(currentTime)}`);
                  },
                },
                {
                  key: 'car',
                  label: 'Berkendara',
                  icon: <CarFront className="w-4 h-4 text-lime-300" />,
                  tint: 'bg-lime-400/15 border-lime-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); setCarModeOpen(true); onToast('Mode Berkendara aktif'); },
                },
                {
                  key: 'ai',
                  label: 'Zynova AI',
                  icon: <Bot className="w-4 h-4 text-indigo-300" />,
                  tint: 'bg-indigo-400/15 border-indigo-300/25',
                  active: false,
                  onClick: () => { setMoreOpen(false); onOpenAi(); },
                },
                {
                  key: 'more',
                  label: 'Lainnya',
                  icon: <Share2 className="w-4 h-4 text-white/90" />,
                  tint: 'bg-white/12 border-white/22',
                  active: false,
                  onClick: () => { setMoreOpen(false); onOpenMenu(); },
                },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className={`tap-press flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-[18px] border transition-colors cursor-pointer ${
                    item.active
                      ? 'bg-white/[0.14] border-sky-300/45 text-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/12 text-white/92'
                  }`}
                >
                  <span className={`w-8 h-8 rounded-full border flex items-center justify-center ${item.tint}`}>
                    {item.icon}
                  </span>
                  <span className="text-[10.5px] font-semibold truncate max-w-full leading-none">{item.label}</span>
                </button>
              ))}
            </div>

            {/* Frosted Footer Capsules: Tempo & Sleep Timer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/12">
              <div className="rounded-[18px] bg-white/[0.05] border border-white/12 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-semibold text-white/68 px-1">
                  <span>Kecepatan</span>
                  <span className="text-white tabular-nums">{settings.pbSpeed.toFixed(2).replace(/\.00$/, '')}×</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[0.75, 1, 1.25, 1.5].map((spd) => {
                    const active = Math.abs(settings.pbSpeed - spd) < 0.05;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ pbSpeed: spd });
                          onToast(`Kecepatan: ${spd}×`);
                        }}
                        className={`tap-press py-1 rounded-full text-[10px] font-bold cursor-pointer tabular-nums transition-colors ${
                          active ? 'bg-white text-[#12151a]' : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.16]'
                        }`}
                      >
                        {spd}×
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-[18px] bg-white/[0.05] border border-white/12 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-semibold text-white/68 px-1">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-300" />
                    <span>Jam Tidur</span>
                  </span>
                  <span className="text-white">{settings.pbSleepTimer}</span>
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
                        }}
                        className={`tap-press py-1 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                          active ? 'bg-white text-[#12151a]' : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.16]'
                        }`}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <section
      ref={sheetRef}
      onClick={() => {
        if (moreOpen) setMoreOpen(false);
      }}
      onPointerDown={isLandscape ? handleBgPointerDown : undefined}
      onPointerMove={isLandscape ? handleBgPointerMove : undefined}
      onPointerUp={isLandscape ? handleBgPointerUp : undefined}
      onPointerCancel={isLandscape ? handleBgPointerUp : undefined}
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
      {/* Clean Full-Frame Softly Blurred Song Cover Backdrop with Noticeable 4-Way Gyro */}
      {isLandscape ? (() => {
        return (
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden select-none bg-[#0a0c10]"
            style={{ touchAction: 'none' }}
          >
            {/* Full Song Cover Art isolated on a static blurred layer — outer wrapper uses pure 2D GPU translate3d */}
            <div
              ref={gyroBgRef}
              className="absolute left-1/2 top-1/2 w-[134%] h-[134%] will-change-transform"
              style={{
                transform: 'translate3d(-50%, -50%, 0)',
                backfaceVisibility: 'hidden',
              }}
            >
              <img
                src={track.cover}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover pointer-events-none ${
                  isKaca
                    ? 'blur-[18px] sm:blur-[22px] saturate-[1.18] brightness-[0.82]'
                    : 'blur-[22px] sm:blur-[28px] saturate-[1.2] brightness-[0.68]'
                }`}
                style={{
                  transform: 'translateZ(0)',
                  backfaceVisibility: 'hidden',
                }}
              />
            </div>

            {/* Subtle Beat-Reactive Ambient Pulse (GPU opacity-only) */}
            {beatGlow && isPlaying && (
              <div
                ref={beatPulseRef}
                className="absolute inset-0 pointer-events-none transition-opacity duration-150 will-change-[opacity]"
                style={{
                  opacity: 0.1,
                  background: `radial-gradient(ellipse 56% 58% at 50% 50%, ${rimGlowColor}55, transparent 72%)`,
                }}
              />
            )}

            {/* Light Natural Film Veil — preserves full cover visibility while keeping white glass & lyrics crisp */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  isKaca
                    ? 'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.28) 70%, rgba(0,0,0,0.44) 100%)'
                    : 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.44) 70%, rgba(0,0,0,0.72) 100%)',
              }}
            />
          </div>
        );
      })() : useBlurBg ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={track.cover}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover scale-125 transition-all duration-700 blur-[72px] opacity-60 saturate-125 ambient-drift"
          />
          {glassTint === 'aurora' ? (
            <div className="absolute inset-0 bg-gradient-to-b from-[#170f2e]/62 via-[#091826]/74 to-[#05080a]/96" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-[#070d10]/68 to-[#05080a]/96" />
          )}
          {beatGlow && isPlaying && (
            <div
              ref={beatPulseRef}
              className="absolute inset-0 transition-opacity duration-150 will-change-[opacity]"
              style={{
                opacity: 0.2,
                background: `radial-gradient(circle at 50% 46%, ${rimGlowColor}72, transparent 66%)`,
              }}
            />
          )}
        </div>
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(to bottom, #0b0e11, #050608)' }}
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
          /* LANDSCAPE KARTU KACA — Liquid Glass 3-Column Gyro Spatial View */
          <div className="relative z-10 flex-1 flex flex-col justify-between px-4 sm:px-6 lg:px-8 pt-2 pb-3 overflow-hidden select-none text-white">
            {/* Minimal Sleek Top Bar: Edge Controls + Centered Grab Handle Pill */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center shrink-0 h-7">
              <div className="justify-self-start flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pemutar"
                  className="tap-press inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/[0.12] hover:bg-white/[0.22] border border-white/22 text-white/90 cursor-pointer transition-colors"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemutar"
                className="tap-press group px-4 py-2 flex items-center justify-center cursor-pointer"
              >
                <span className="block w-11 h-[4px] rounded-full bg-white/50 group-hover:bg-white/80 transition-colors shadow-[0_1px_6px_rgba(0,0,0,0.3)]" />
              </button>

              <div className="justify-self-end flex items-center gap-1.5">
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.12] border border-white/24 text-[10px] font-semibold text-white/90">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void requestGyroToggle();
                    }}
                    className="tap-press inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    title={gyroEnabled ? 'Matikan Sensor Gyro' : 'Aktifkan Sensor Gyro'}
                  >
                    <Compass
                      ref={gyroCompassRef}
                      className="w-3 h-3 will-change-transform"
                      style={{
                        color: gyroEnabled ? '#ffffff' : 'rgba(255,255,255,0.55)',
                        transform: 'rotate(0deg)',
                      }}
                    />
                    <span className="hidden sm:inline">{gyroEnabled ? 'Gyro' : 'Geser'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      recalibrateGyro();
                    }}
                    className="tap-press text-[9px] px-1.5 py-0.5 rounded-full bg-white/12 hover:bg-white/24 text-white/85 cursor-pointer font-bold"
                    title="Pusatkan sudut pandang 4 arah"
                  >
                    0°
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ orientationMode: 'portrait' });
                    onToast('Mode Potret Aktif');
                  }}
                  aria-label="Kembali ke mode potret"
                  title="Ubah ke Mode Potret"
                  className="tap-press inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/[0.12] hover:bg-white/[0.22] border border-white/22 text-white/90 cursor-pointer transition-colors"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Main Responsive 3-Column Floating 3D Liquid Glass Stage (curved cinema arc facing center) */}
            <div className="flex-1 min-h-0 grid grid-cols-[minmax(196px,0.78fr)_auto_minmax(240px,1.22fr)] items-center gap-3 sm:gap-4 lg:gap-6 py-1">
              {/* COLUMN 1: Left Floating Crystal-Clear Living Glass Mini-Player Card */}
              <div
                ref={gyroLeftCardRef}
                className="relative w-full max-w-[244px] min-w-0 justify-self-end rounded-[26px] px-3 py-2.5 sm:px-3.5 sm:py-3 lg:px-4 lg:py-3.5 border border-white/36 space-y-2 sm:space-y-2.5 overflow-visible"
                style={{
                  ...leftCardGyroStyle,
                  background: `linear-gradient(145deg, rgba(255,255,255,0.16) 0%, ${rimGlowColor}28 48%, rgba(10,12,18,0.22) 100%)`,
                  boxShadow: `0 20px 44px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.72), inset 1px 0 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(255,255,255,0.18)`,
                }}
              >
                {/* Pure GPU Translating Specular Glass Sheen (0 gradient repaint per frame!) */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden">
                  <div
                    ref={gyroLeftSheenRef}
                    className="absolute -inset-[60%] will-change-transform"
                    style={{
                      background: `radial-gradient(circle at 50% 50%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 30%, rgba(255,255,255,0) 58%)`,
                      transform: 'translate3d(0%, -10%, 0)',
                    }}
                  />
                </div>

                {/* Header: Title/Artist + 3 clean icons [AudioLines, Heart, Circled More] */}
                <div className="relative z-[1] flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2
                      className="text-[15.5px] sm:text-[17px] font-bold tracking-[-0.02em] truncate leading-tight text-white"
                      style={{ textShadow: '0 1px 10px rgba(0,0,0,0.24)' }}
                    >
                      {track.title}
                    </h2>
                    <p
                      className="text-[12.5px] sm:text-[13px] font-medium truncate mt-0.5 text-white/82"
                      style={{ textShadow: '0 1px 8px rgba(0,0,0,0.22)' }}
                    >
                      {track.artist}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSuaraOpen(true)}
                      aria-label="Pengaturan suara"
                      title="Suara & Efek"
                      className="tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-white/95 hover:bg-white/15 transition-colors"
                      style={settings.soundStyle !== 'asli' ? { color: rimGlowColor } : undefined}
                    >
                      <AudioLines className="w-[18px] h-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLove}
                      aria-label={isLiked ? 'Hapus favorit' : 'Tambah favorit'}
                      className="tap-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-white/95 hover:bg-white/15 transition-colors"
                    >
                      <Heart className={`w-[18px] h-[18px] ${isLiked ? 'fill-white text-white' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMoreOpen((v) => !v);
                      }}
                      aria-label="Opsi pemutar"
                      className="tap-press w-7 h-7 rounded-full border-[1.75px] border-white/88 flex items-center justify-center cursor-pointer text-white hover:bg-white/15 transition-colors"
                    >
                      <MoreHorizontal className="w-[14px] h-[14px]" />
                    </button>
                  </div>
                </div>

                {renderMorePopover('right-2 top-12')}

                {/* Clean Liquid Glass Pill Scrubber */}
                <div className="relative z-[1] space-y-1.5">
                  <div className="relative h-5 flex items-center">
                    <div className="relative w-full h-[6px] rounded-full overflow-hidden bg-white/26">
                      <div
                        className="h-full rounded-full transition-[width] duration-75"
                        style={{
                          width: `${pct}%`,
                          background: `linear-gradient(90deg, ${rimGlowColor}dd 0%, #ffffff 78%)`,
                          boxShadow: `0 0 12px ${rimGlowColor}88, 0 0 6px rgba(255,255,255,0.58)`,
                        }}
                      />
                    </div>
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
                  <div className="flex items-center justify-between text-[11.5px] font-semibold tabular-nums text-white/85">
                    <span>{formatTime(currentTime)}</span>
                    <span>-{formatTime(remaining)}</span>
                  </div>
                </div>

                {/* Clean Airy Centered Transport Controls */}
                <div className="relative z-[1] flex items-center justify-center gap-5 sm:gap-7 py-0.5">
                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Lagu sebelumnya"
                    className="tap-press w-10 h-10 rounded-full flex items-center justify-center cursor-pointer text-white hover:bg-white/14 transition-colors"
                  >
                    <Rewind className="w-[26px] h-[26px] fill-current drop-shadow-[0_2px_8px_rgba(0,0,0,0.28)]" />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? 'Jeda' : 'Putar'}
                    className="tap-press w-12 h-12 rounded-full flex items-center justify-center cursor-pointer text-white hover:bg-white/14 transition-colors"
                  >
                    {isPlaying ? (
                      <Pause className="w-[34px] h-[34px] fill-current drop-shadow-[0_2px_10px_rgba(0,0,0,0.3)]" />
                    ) : (
                      <Play className="w-[34px] h-[34px] fill-current ml-0.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.3)]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Lagu berikutnya"
                    className="tap-press w-10 h-10 rounded-full flex items-center justify-center cursor-pointer text-white hover:bg-white/14 transition-colors"
                  >
                    <FastForward className="w-[26px] h-[26px] fill-current drop-shadow-[0_2px_8px_rgba(0,0,0,0.28)]" />
                  </button>
                </div>

                {/* Sleek Pure White Volume Pill Bar */}
                <div className="relative z-[1] flex items-center gap-2.5 pt-0.5">
                  <Volume1 className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="relative flex-1 h-4 flex items-center">
                    <div className="w-full h-[5px] rounded-full overflow-hidden bg-white/25">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${settings.volume}%`,
                          background: `linear-gradient(90deg, rgba(255,255,255,0.92), #ffffff)`,
                          boxShadow: `0 0 10px ${rimGlowColor}66, 0 0 6px rgba(255,255,255,0.45)`,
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
                  <Volume2 className="w-4 h-4 shrink-0 text-white/80" />
                </div>
              </div>

              {/* COLUMN 2: Center Floating Cover / Video with Exact-Fit Glow & Gyro Parallax */}
              <div
                ref={gyroCenterCardRef}
                className="relative flex flex-col items-center justify-center gap-2 shrink-0 px-1"
                style={centerCardGyroStyle}
              >
                {/* Tight Media Frame Wrapper — Back-glow & ring match exact video (16:9) or photo (1:1) size */}
                <div
                  className="relative transition-all duration-300 rounded-[22px]"
                  style={
                    showYtVideo
                      ? { width: `${kacaVideoW}px`, aspectRatio: '16 / 9' }
                      : { width: `${kacaCoverSize}px`, height: `${kacaCoverSize}px` }
                  }
                >
                  {/* Atmospheric Back-Glow snug to media shape (static blur, GPU scale/opacity only) */}
                  <div
                    ref={glowScaleRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-4 -z-10 rounded-[inherit] transition-[transform,opacity] duration-150 will-change-[transform,opacity]"
                    style={{
                      background: `radial-gradient(ellipse at 50% 50%, ${rimGlowColor}68 0%, ${track.c2 || rimGlowColor}30 55%, transparent 78%)`,
                      filter: 'blur(26px)',
                      opacity: 0.6,
                      transform: 'scale(1)',
                    }}
                  />

                  {/* Beat-Reactive Rim Ring matching exact video (16:9) or photo (1:1) geometry */}
                  {(vizMode === 'ring' || beatGlow) && isPlaying && (
                    <div
                      ref={ringScaleRef}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 -z-[1] rounded-[inherit] transition-transform duration-150 will-change-transform"
                      style={{
                        transform: 'scale(1.02)',
                        boxShadow: `0 0 28px ${rimGlowColor}62`,
                        border: vizMode === 'ring' ? `2px solid ${rimGlowColor}99` : 'none',
                      }}
                    />
                  )}

                  <div
                    {...makeCoverHoldHandlers()}
                    title="Tahan gambar sampul untuk ganti tampilan pemutar"
                    className={`relative w-full h-full rounded-[inherit] overflow-hidden border ring-1 ring-white/20 transition-all duration-300 cursor-pointer ${
                      holdingCover
                        ? 'scale-[0.96] ring-4 ring-white border-white shadow-[0_0_38px_rgba(255,255,255,0.45)]'
                        : 'border-white/30 hover:scale-[1.01]'
                    }`}
                    style={{
                      boxShadow: `0 30px 68px rgba(0,0,0,0.60), 0 10px 24px rgba(0,0,0,0.38), 0 22px 48px -16px ${rimGlowColor}52, inset 0 1.5px 1px rgba(255,255,255,0.42)`,
                    }}
                  >
                    {showYtVideo ? (
                      renderYtVideoIframe()
                    ) : (
                      <>
                        <img
                          src={track.cover}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover pointer-events-none ${
                            isPlaying && settings.pMovingCover ? 'cover-breath' : ''
                          }`}
                        />
                        {/* Pure GPU Translating 3D Glass Reflection across Artwork */}
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                          <div
                            ref={gyroCenterSheenRef}
                            className="absolute -inset-[60%] will-change-transform"
                            style={{
                              background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.04) 30%, rgba(255,255,255,0) 56%)',
                              transform: 'translate3d(0%, -10%, 0)',
                            }}
                          />
                        </div>
                      </>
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

                    {/* Clean Floating Audio / Video Glass Pill matching screenshot */}
                    {isYtTrack && (
                      <div className="absolute bottom-2.5 inset-x-0 flex justify-center pointer-events-auto">
                        {renderYtControls()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Subtle Live Audio Spectrum (GPU scaleY only — 0 React re-renders) */}
                {vizMode === 'bar' && isYtTrack && (
                  <div ref={kacaBarsRef} className="flex items-end justify-center gap-[3px] h-4 px-2" aria-hidden="true">
                    {Array.from({ length: 20 }, (_, i) => (
                      <span
                        key={i}
                        className="w-[2.5px] h-3.5 rounded-full origin-bottom bg-white/85 transition-transform duration-75 will-change-transform"
                        style={{
                          transform: 'scaleY(0.18)',
                          opacity: isPlaying ? 0.82 : 0.3,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* COLUMN 3: Wide, Lower-Profile Ultra-Clear Optical Glass Lyrics Panel (NO backdrop-blur fighting rotateY!) */}
              <div
                ref={gyroRightPanelRef}
                className="relative w-full max-w-[500px] h-[84%] max-h-[340px] flex flex-col justify-between gap-1.5 min-h-0 min-w-0 justify-self-start rounded-[26px] px-3.5 py-2.5 sm:px-4 sm:py-3 border border-white/24 overflow-hidden"
                style={{
                  ...rightPanelGyroStyle,
                  background: `linear-gradient(150deg, rgba(255,255,255,0.08) 0%, ${rimGlowColor}16 52%, rgba(0,0,0,0.10) 100%)`,
                  boxShadow:
                    '0 18px 42px rgba(0,0,0,0.24), inset 0 1px 0 rgba(255,255,255,0.38), inset 1px 0 0 rgba(255,255,255,0.16)',
                }}
              >
                {/* Pure GPU Translating Background-Matched Glass Sheen */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden">
                  <div
                    ref={gyroRightSheenRef}
                    className="absolute -inset-[60%] will-change-transform"
                    style={{
                      background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 30%, rgba(255,255,255,0) 58%)',
                      transform: 'translate3d(0%, -10%, 0)',
                    }}
                  />
                </div>
                {/* Top Liquid Glass Capsule [ Lirik | Berikutnya ] + Crisp AA */}
                <div className="relative z-[1] flex items-center justify-between gap-2 shrink-0">
                  <div
                    className="grid grid-cols-2 p-0.5 rounded-full border border-white/24"
                    style={{
                      background: 'linear-gradient(145deg, rgba(255,255,255,0.10), rgba(255,255,255,0.03))',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.32), 0 6px 16px rgba(0,0,0,0.14)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setKacaRightTab('lyrics')}
                      className={`tap-press px-4 sm:px-5 py-1 rounded-full text-[12px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                        kacaRightTab === 'lyrics'
                          ? 'bg-white text-[#12151a] shadow-[0_4px_14px_rgba(0,0,0,0.2)]'
                          : 'text-white/90 hover:text-white'
                      }`}
                    >
                      Lirik
                    </button>
                    <button
                      type="button"
                      onClick={() => setKacaRightTab('queue')}
                      className={`tap-press px-4 py-1.5 rounded-full text-[12.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                        kacaRightTab === 'queue'
                          ? 'bg-white text-[#12151a] shadow-[0_4px_14px_rgba(0,0,0,0.2)]'
                          : 'text-white/90 hover:text-white'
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
                    className="tap-press px-2.5 py-1.5 rounded-full font-bold tracking-tight cursor-pointer flex items-baseline gap-0.5 text-white/95 hover:bg-white/14 transition-colors"
                  >
                    <span className="text-[12px]">A</span>
                    <span className="text-[16px]">A</span>
                  </button>
                </div>

                {kacaRightTab === 'lyrics' ? (
                    <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                      {(chordProg || track.lyrics.length > 3) && (
                        <div className="flex items-center justify-end gap-1.5 shrink-0 pr-0.5">
                          {track.lyrics.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setLandscapeSyncOpen((v) => !v)}
                              title="Sesuaikan ketepatan waktu lirik"
                              className={`tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10.5px] font-bold cursor-pointer transition-colors ${
                                lyricOffsetSec !== 0 || landscapeSyncOpen
                                  ? 'border-[#1ed760]/55 text-[#1ed760] bg-[#1ed760]/12'
                                  : 'border-white/24 text-white/88 hover:bg-white/14 bg-white/[0.08]'
                              }`}
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              <span className="tabular-nums">
                                {lyricOffsetSec > 0
                                  ? `+${lyricOffsetSec.toFixed(1).replace(/\.0$/, '')}d`
                                  : lyricOffsetSec < 0
                                  ? `${lyricOffsetSec.toFixed(1).replace(/\.0$/, '')}d`
                                  : 'Sinkron'}
                              </span>
                            </button>
                          )}
                          {chordProg && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextCapo = ((settings.chordCapo ?? 4) + 1) % 8;
                                onUpdateSettings({ chordCapo: nextCapo, showInlineChords: true });
                                onToast(`Capo ${nextCapo} · Kunci dasar ${getTrackChordProgression(track.title, nextCapo).baseKey}`);
                              }}
                              className="tap-press inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border border-white/24 text-[10.5px] font-semibold cursor-pointer text-white/95 truncate hover:bg-white/14 transition-colors"
                              style={{
                                background: 'rgba(255,255,255,0.08)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.30)',
                              }}
                            >
                              <Guitar className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                              <span className="truncate tabular-nums">
                                {(settings.chordCapo ?? 4) === 0
                                  ? `Versi asli · Kunci dasar: ${chordProg.baseKey}`
                                  : `Versi mudah · Capo ${settings.chordCapo ?? 4} · Kunci dasar: ${chordProg.baseKey}`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {landscapeSyncOpen && track.lyrics.length > 3 && (() => {
                        const isShortPreview = track.duration <= 45;
                        return (
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-black/35 border border-white/18 shrink-0">
                            <button
                              type="button"
                              onClick={() => setLyricOffsetSec((v) => v - 0.5)}
                              className="tap-press px-2 py-0.5 rounded-full bg-white/12 hover:bg-white/22 text-[10.5px] font-bold text-white cursor-pointer tabular-nums"
                            >
                              -0.5d
                            </button>
                            <input
                              type="range"
                              min={isShortPreview ? 0 : -15}
                              max={isShortPreview ? 180 : 15}
                              step={isShortPreview ? 2 : 0.5}
                              value={isShortPreview ? Math.max(0, lyricOffsetSec) : Math.max(-15, Math.min(15, lyricOffsetSec))}
                              onChange={(e) => setLyricOffsetSec(Number(e.target.value))}
                              aria-label="Geser sinkronisasi waktu lirik"
                              className="auv-range flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => setLyricOffsetSec((v) => v + 0.5)}
                              className="tap-press px-2 py-0.5 rounded-full bg-white/12 hover:bg-white/22 text-[10.5px] font-bold text-white cursor-pointer tabular-nums"
                            >
                              +0.5d
                            </button>
                            <button
                              type="button"
                              onClick={() => setLyricOffsetSec(0)}
                              title="Reset ke 0 detik"
                              className="tap-press text-[10.5px] font-bold text-[#1ed760] tabular-nums px-1.5 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        );
                      })()}

                      <KacaLyricsList
                        trackId={track.id}
                        trackDuration={track.duration}
                        lyrics={track.lyrics}
                        activeLyricIdx={activeLyricIdx}
                        fontSize={settings.lyrSize}
                        isPlaying={isPlaying}
                        isLyricsLoading={isLyricsLoading}
                        lyricOffsetSec={lyricOffsetSec}
                        chordProg={chordProg}
                        showInlineChords={showInlineChords}
                        activeLineRef={activeKacaLineRef}
                        scrollContainerRef={kacaLyricScrollRef}
                        onSeek={stableOnSeek}
                        onTogglePlay={stableOnTogglePlay}
                        onRefreshLyrics={handleKacaRefreshLyrics}
                        onUserScroll={handleKacaUserScroll}
                      />
                    </div>
                  ) : (
                  /* Berikutnya / Queue Tab */
                  <div className="flex-1 min-h-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[11px] font-bold px-0.5 shrink-0">
                      <span className="text-white/75">Antrean ({queue.length})</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={onToggleShuffle}
                          className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-bold cursor-pointer border ${
                            shuffle
                              ? 'bg-white text-[#12151a] border-white'
                              : 'bg-white/12 text-white/80 border-white/20 hover:bg-white/20'
                          }`}
                        >
                          Acak
                        </button>
                        <button
                          type="button"
                          onClick={onCycleRepeat}
                          className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-bold cursor-pointer border ${
                            repeat !== 'off'
                              ? 'bg-white text-[#12151a] border-white'
                              : 'bg-white/12 text-white/80 border-white/20 hover:bg-white/20'
                          }`}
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
                            className={`tap-press w-full flex items-center gap-2.5 p-1.5 rounded-[16px] text-left cursor-pointer border transition-colors ${
                              active
                                ? 'bg-white/20 border-white/35'
                                : 'border-transparent hover:bg-white/10'
                            }`}
                          >
                            <img
                              src={qt.cover}
                              alt={qt.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-[10px] object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[12.5px] font-bold truncate text-white">{qt.title}</div>
                              <div className="text-[11px] truncate text-white/70">{qt.artist}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Bottom Clean 5-Icon Liquid Glass Dock */}
                <div className="relative z-[1] flex items-center justify-between px-1.5 pt-0.5 shrink-0">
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
                    className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      settings.pbSleepTimer !== 'Mati'
                        ? 'bg-white/24 text-white'
                        : 'text-white/90 hover:bg-white/14'
                    }`}
                  >
                    <Moon className="w-[19px] h-[19px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSuaraOpen(true)}
                    aria-label="Pengaturan suara & equalizer"
                    title="Suara & Equalizer"
                    className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      settings.soundStyle !== 'asli'
                        ? 'bg-white/24 text-white'
                        : 'text-white/90 hover:bg-white/14'
                    }`}
                  >
                    <Headphones className="w-[19px] h-[19px]" />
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
                    className={`tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      (settings.volumeBoost ?? 100) >= 175
                        ? 'bg-white/24 text-white'
                        : 'text-white/90 hover:bg-white/14'
                    }`}
                  >
                    <Speaker className="w-[19px] h-[19px]" />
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
                    className="tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer text-white/90 hover:bg-white/14 transition-colors"
                  >
                    <Share2 className="w-[19px] h-[19px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    aria-label="Buka panel lirik, momen & antrean"
                    title="Lirik Penuh, Momen & Antrean"
                    className="tap-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer text-white/90 hover:bg-white/14 transition-colors"
                  >
                    <ListMusic className="w-[19px] h-[19px]" />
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

              {/* Gyro 360° Live Status & Quick Center Pill */}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.10] border border-white/18 text-[10.5px] font-semibold text-white/90 shadow-sm">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void requestGyroToggle();
                  }}
                  className="tap-press inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                  title={gyroEnabled ? 'Matikan Sensor Gyro' : 'Aktifkan Sensor Gyro'}
                >
                  <Compass
                    ref={gyroCompassRef}
                    className="w-3.5 h-3.5 text-[#1ed760] will-change-transform"
                    style={{ transform: 'rotate(0deg)' }}
                  />
                  <span>{gyroEnabled ? 'Gyro 4D' : 'Geser'}</span>
                  <span ref={gyroDegRef} className="font-mono text-[9px] opacity-75">
                    0° C
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    recalibrateGyro();
                  }}
                  className="tap-press text-[9px] px-1.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80 transition-colors cursor-pointer font-bold"
                  title="Pusatkan sudut pandang ke 0°"
                >
                  Pusat
                </button>
              </div>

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

            <div className="flex-1 min-h-0 flex items-center justify-center gap-5 sm:gap-7 lg:gap-9 py-1">
              {/* LEFT: Artwork / Vinyl / Kaset / Video Clip with Song-Matched Glow */}
              <div
                ref={gyroCenterCardRef}
                className="shrink-0 flex items-center justify-center"
                style={centerCardGyroStyle}
              >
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
                  <div className="relative flex flex-col items-center gap-2.5">
                    <div
                      className="relative rounded-[22px]"
                      style={{ width: `${klasikVideoW}px`, aspectRatio: '16 / 9' }}
                    >
                      {/* Atmospheric Back-glow snug strictly to the 16:9 video frame (GPU scale/opacity only) */}
                      <div
                        ref={glowScaleRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-4 -z-10 rounded-[inherit] transition-[transform,opacity] duration-150 will-change-[transform,opacity]"
                        style={{
                          background: `radial-gradient(ellipse at 50% 50%, ${rimGlowColor}78 0%, ${track.c2 || rimGlowColor}36 55%, transparent 78%)`,
                          filter: 'blur(28px)',
                          opacity: 0.68,
                          transform: 'scale(1)',
                        }}
                      />
                      {(vizMode === 'ring' || beatGlow) && isPlaying && (
                        <div
                          ref={ringScaleRef}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 -z-[1] rounded-[inherit] transition-transform duration-150 will-change-transform"
                          style={{
                            transform: 'scale(1.02)',
                            boxShadow: `0 0 32px ${rimGlowColor}72`,
                            border: vizMode === 'ring' ? `2px solid ${rimGlowColor}aa` : 'none',
                          }}
                        />
                      )}
                      <div
                        className="relative w-full h-full rounded-[inherit] overflow-hidden border border-white/22 shadow-2xl"
                        style={{
                          boxShadow: `0 24px 62px rgba(0,0,0,0.62), 0 0 42px ${rimGlowColor}42, inset 0 1px 1px rgba(255,255,255,0.28)`,
                        }}
                      >
                        {renderYtVideoIframe()}
                      </div>
                    </div>
                    {renderYtControls()}
                  </div>
                ) : isVinyl ? (
                  <div className="relative flex flex-col items-center gap-2">
                    {renderYtControls()}
                    <div
                      {...makeCoverHoldHandlers(onTogglePlay)}
                      className={`relative flex items-center justify-center cursor-pointer transition-transform ${
                        holdingCover ? 'scale-[0.96]' : ''
                      }`}
                      style={{ width: `${klasikVinylSize}px`, height: `${klasikVinylSize}px` }}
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
                    <div
                      className="relative rounded-[26px]"
                      style={{ width: `${klasikCoverSize}px`, height: `${klasikCoverSize}px` }}
                    >
                      {/* Atmospheric Back-glow snug strictly to the 1:1 photo frame (GPU scale/opacity only) */}
                      <div
                        ref={glowScaleRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-4 -z-10 rounded-[inherit] transition-[transform,opacity] duration-150 will-change-[transform,opacity]"
                        style={{
                          background: `radial-gradient(circle at 50% 50%, ${rimGlowColor}80 0%, ${track.c2 || rimGlowColor}38 55%, transparent 76%)`,
                          filter: 'blur(30px)',
                          opacity: 0.66,
                          transform: 'scale(1)',
                        }}
                      />
                      {(vizMode === 'ring' || beatGlow) && isPlaying && (
                        <div
                          ref={ringScaleRef}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 -z-[1] rounded-[inherit] transition-transform duration-150 will-change-transform"
                          style={{
                            transform: 'scale(1.025)',
                            boxShadow: `0 0 34px ${rimGlowColor}75`,
                            border: vizMode === 'ring' ? `2px solid ${rimGlowColor}aa` : 'none',
                          }}
                        />
                      )}
                      <div
                        {...makeCoverHoldHandlers()}
                        title="Tahan gambar sampul untuk ganti tampilan pemutar"
                        className={`relative w-full h-full rounded-[inherit] overflow-hidden border transition-all duration-300 cursor-pointer ${
                          holdingCover
                            ? 'scale-[0.96] ring-4 ring-white border-white shadow-[0_0_38px_rgba(255,255,255,0.4)]'
                            : 'border-white/25 hover:scale-[1.01]'
                        }`}
                        style={{
                          boxShadow: `0 26px 64px rgba(0,0,0,0.62), 0 0 28px ${rimGlowColor}52, inset 0 1px 1px rgba(255,255,255,0.32)`,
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
                        {/* Acrylic glass sheen overlay */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/6 to-white/20"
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
                    </div>
                    {renderYtControls()}
                    {vizMode === 'bar' && (
                      <div ref={klasikBarsRef} className="flex items-end justify-center gap-[3px] h-4" aria-hidden="true">
                        {Array.from({ length: 20 }, (_, i) => (
                          <span
                            key={i}
                            className="w-[3px] h-4 rounded-full origin-bottom transition-transform duration-75 will-change-transform"
                            style={{
                              transform: 'scaleY(0.18)',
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

              {/* RIGHT: Wide Low-Profile Ultra-Clear Optical Glass Controls Card (NO backdrop-blur fighting rotateY!) */}
              <div
                ref={gyroRightPanelRef}
                className="relative flex-1 min-w-0 max-w-[560px] rounded-[26px] px-5 py-2.5 sm:px-6 sm:py-3 border border-white/26 space-y-2 sm:space-y-2.5 overflow-visible"
                style={{
                  ...rightPanelGyroStyle,
                  background: `linear-gradient(150deg, rgba(255,255,255,0.09) 0%, ${rimGlowColor}1c 55%, rgba(0,0,0,0.10) 100%)`,
                  boxShadow:
                    '0 18px 42px rgba(0,0,0,0.24), inset 0 1px 0 rgba(255,255,255,0.42), inset 1px 0 0 rgba(255,255,255,0.18), inset 0 -1px 0 rgba(255,255,255,0.10)',
                }}
              >
                {/* Pure GPU Translating Specular Glass Sheen */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden">
                  <div
                    ref={gyroRightSheenRef}
                    className="absolute -inset-[60%] will-change-transform"
                    style={{
                      background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 30%, rgba(255,255,255,0) 58%)',
                      transform: 'translate3d(0%, -10%, 0)',
                    }}
                  />
                </div>
                {/* Title/Artist + Heart + Floating 3-Icon Capsule */}
                <div className="relative z-[2] flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <h2
                      className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-white truncate leading-tight"
                      style={{ textShadow: '0 2px 12px rgba(0,0,0,0.34)' }}
                    >
                      {track.title}
                    </h2>
                    <p
                      className="text-[13.5px] sm:text-[14.5px] font-medium text-white/86 truncate mt-0.5"
                      style={{ textShadow: '0 1px 8px rgba(0,0,0,0.3)' }}
                    >
                      {track.artist}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">

                    <button
                      type="button"
                      onClick={onToggleLove}
                      aria-label={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                      className="tap-press w-9 h-9 rounded-full bg-white/[0.11] border border-white/18 flex items-center justify-center cursor-pointer"
                      style={{ color: isLiked ? rimGlowColor : 'rgba(255,255,255,0.9)' }}
                    >
                      <Heart className={`w-[17px] h-[17px] ${isLiked ? 'fill-current' : ''}`} />
                    </button>

                    <div className="flex items-center rounded-full bg-white/[0.11] border border-white/18 p-0.5 gap-0.5">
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

                {/* Live Synced Lyric Line Snippet with Left-to-Right Karaoke Word Sweep */}
                {currentLyric && (
                  <button
                    ref={activeKlasikLineRef}
                    data-klsbtn={activeLyricIdx}
                    type="button"
                    onClick={() => {
                      setDrawerTab('lyrics');
                      setDrawerOpen(true);
                    }}
                    className="relative z-[1] tap-press w-full text-left px-3 py-1.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/16 cursor-pointer transition-colors"
                  >
                    <p className="text-[12.5px] font-bold leading-snug line-clamp-1">
                      <span className="inline-flex flex-wrap gap-x-1">
                        {currentLyric.split(/\s+/).filter(Boolean).map((w, wi) => (
                          <span key={`klw-${activeLyricIdx}-${wi}`} className="relative inline-block">
                            <span className="text-white/40" aria-hidden="true">
                              {w}
                            </span>
                            <span
                              data-wclip={wi}
                              className="absolute inset-0 overflow-hidden pointer-events-none will-change-transform"
                              style={{ transform: isPlaying ? 'translate3d(-100%, 0, 0)' : 'translate3d(0%, 0, 0)' }}
                            >
                              <span
                                data-wtxt={wi}
                                className="inline-block text-white whitespace-nowrap will-change-transform"
                                style={{
                                  transform: isPlaying ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                                  textShadow: `0 0 12px ${rimGlowColor}aa, 0 1px 6px rgba(0,0,0,0.28)`,
                                }}
                              >
                                {w}
                              </span>
                            </span>
                          </span>
                        ))}
                      </span>
                    </p>
                    {nextLyric && (
                      <p className="text-[10.5px] font-medium text-white/58 truncate">{nextLyric}</p>
                    )}
                  </button>
                )}

                {/* Song-Matched Progress Scrubber with Ticks */}
                <div className="relative z-[1] space-y-1">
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
                <div className="relative z-[1] flex items-center justify-between px-1">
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
                    className="tap-press w-12 h-12 rounded-full bg-white text-[#080a0e] flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.04]"
                    style={{
                      boxShadow: `0 10px 26px ${rimGlowColor}62`,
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
                <div className="relative z-[1] flex items-center gap-2.5">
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
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-[20px] bg-white/[0.09] border shrink-0"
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
                  <div ref={portraitBarsRef} className="flex items-end justify-start gap-[3px] h-4 mb-2" aria-hidden="true">
                    {Array.from({ length: 16 }, (_, i) => (
                      <span
                        key={i}
                        className="w-[3px] h-4 rounded-full origin-bottom bg-white/80 transition-transform duration-75 will-change-transform"
                        style={{ transform: 'scaleY(0.18)' }}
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
              title="Suara, Power Amp & Equalizer"
              className={`tap-press w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                settings.soundStyle !== 'asli' || settings.pbPitch !== 0 || settings.pbOctave !== 0 || settings.pbSpeed !== 1
                  ? 'bg-white/22 text-[#1ed760] border border-[#1ed760]/40'
                  : 'bg-white/10 text-white/90 border border-white/12'
              }`}
            >
              <SlidersHorizontal className="w-[19px] h-[19px]" />
            </button>
          </div>

          {/* Quick Studio Actions: -15s, Unduh, +15s */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => onSkipRelative(-15)}
              aria-label="Mundur 15 detik"
              className="tap-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/12 text-[11px] font-bold text-white/85 hover:text-white cursor-pointer tabular-nums"
            >
              <RotateCcw className="w-3 h-3" />
              <span>-15d</span>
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

      {renderMoreModal()}

      {/* Suara Bottom Sheet (Gaya suara, Kecepatan, Nada, Oktaf, Ruang, Power Amp, Equalizer) */}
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

                {/* Sync Offset slider: bidirectional fine-tune on full songs, chorus jump on 30s previews */}
                {track.lyrics.length > 3 && (() => {
                  const isShortPreview = track.duration <= 45;
                  return (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 shrink-0">
                      <span className="text-[10.5px] font-bold text-white/60 whitespace-nowrap">
                        {isShortPreview ? 'Geser Reff' : 'Sinkron'}
                      </span>
                      {!isShortPreview && (
                        <button
                          type="button"
                          onClick={() => setLyricOffsetSec((v) => v - 0.5)}
                          className="tap-press px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer tabular-nums"
                        >
                          -0.5
                        </button>
                      )}
                      <input
                        type="range"
                        min={isShortPreview ? 0 : -15}
                        max={isShortPreview ? 180 : 15}
                        step={isShortPreview ? 2 : 0.5}
                        value={isShortPreview ? Math.max(0, lyricOffsetSec) : Math.max(-15, Math.min(15, lyricOffsetSec))}
                        onChange={(e) => setLyricOffsetSec(Number(e.target.value))}
                        aria-label="Geser sinkronisasi waktu lirik"
                        className="auv-range flex-1"
                      />
                      {!isShortPreview && (
                        <button
                          type="button"
                          onClick={() => setLyricOffsetSec((v) => v + 0.5)}
                          className="tap-press px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer tabular-nums"
                        >
                          +0.5
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLyricOffsetSec(0)}
                        title="Reset ke 0 detik"
                        className="text-[10.5px] font-bold text-[#1ed760] tabular-nums w-11 text-right cursor-pointer"
                      >
                        {lyricOffsetSec > 0
                          ? `+${lyricOffsetSec.toFixed(1).replace(/\.0$/, '')}d`
                          : lyricOffsetSec < 0
                          ? `${lyricOffsetSec.toFixed(1).replace(/\.0$/, '')}d`
                          : '0d'}
                      </button>
                    </div>
                  );
                })()}

                <DrawerLyricsList
                  trackId={track.id}
                  trackDuration={track.duration}
                  lyrics={track.lyrics}
                  activeLyricIdx={activeLyricIdx}
                  fontSize={settings.lyrSize}
                  isPlaying={isPlaying}
                  isLyricsLoading={isLyricsLoading}
                  lyricOffsetSec={lyricOffsetSec}
                  lyrStyle={settings.lyrStyle}
                  lyrAlign={settings.lyrAlign}
                  lyrDuet={settings.lyrDuet}
                  lyrDim={settings.lyrDim}
                  lyrPauseDots={settings.lyrPauseDots}
                  lyrTapSeek={settings.lyrTapSeek}
                  activeLineRef={activeDrawerLineRef}
                  scrollContainerRef={lyricScrollRef}
                  onSeek={stableOnSeek}
                  onTogglePlay={stableOnTogglePlay}
                  onUserScroll={handleDrawerUserScroll}
                />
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
