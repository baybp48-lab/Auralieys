export type VisualizerStyle = 'bar' | 'wave' | 'circle';

export type MainTab = 'beranda' | 'pustaka' | 'fx' | 'kamu';

export type SubPage =
  | null
  | 'settings'
  | 'playback'
  | 'lyrics'
  | 'appearance'
  | 'island'
  | 'performance'
  | 'security'
  | 'search'
  | 'playlist'
  | 'offline';

export type RepeatMode = 'off' | 'all' | 'one';

export type TasteSegment = 'akrab' | 'campur' | 'baru';

export type SoundStyleId =
  | 'asli'
  | 'bening_hd'
  | 'bass_tebal'
  | 'jernih'
  | 'lirih'
  | 'konser'
  | 'keliling'
  | 'lofi'
  | 'pelan_gema'
  | 'cepat'
  | 'melesat';

export interface SavedMoment {
  id: string;
  trackId: string;
  timeSec: number;
  note: string;
  createdAt: number;
}

export interface CustomAudioPreset {
  id: string;
  name: string;
  bass: number;
  treble: number;
  reverb: number;
  eqBands: number[];
  volumeBoost: number;
  pbSpeed: number;
  soundStyle: SoundStyleId;
  karaokeMode: boolean;
  panBalance: number;
}

export type PlayerLayout = 'tegak' | 'klasik' | 'kaca' | 'vinyl' | 'kaset';

export type AtmosphereTheme = 'obsidian' | 'aurora' | 'velvet' | 'emerald';

export type PlayerBgMode = 'kabut' | 'polos';

export type CoverWordMode = 'sekarang' | 'dua' | 'sembunyi';

export interface LyricLine {
  t: number;
  text: string;
}

export interface SynthProfile {
  bpm: number;
  root: number;
  scale: number[];
  wave: OscillatorType;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  mood: string;
  duration: number;
  c1: string;
  c2: string;
  shape: 'wave' | 'circle' | 'rect';
  cover: string;
  tag: TasteSegment;
  synth: SynthProfile;
  lyrics: LyricLine[];
  audioUrl?: string;
  previewUrl?: string;
  videoUrl?: string;
  embedUrl?: string;
  mediaViewMode?: 'image' | 'video';
  isPreviewOnly?: boolean;
  fullResolved?: boolean;
  isCustom?: boolean;
  isAiGenerated?: boolean;
  isYouTubeMusic?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  countDisplay?: number;
  pinned: boolean;
  isFav?: boolean;
  trackIds: string[];
  seedQuery?: string;
  seedQueries?: string[];
  targetCount?: number;
  // Real Spotify / External link integration
  spotifyUrl?: string;
  spotifyEmbedUrl?: string;
  spotifyType?: 'playlist' | 'album' | 'track' | 'artist';
  cover?: string;
  author?: string;
  subtitle?: string;
}

export interface AudioFxSettings {
  bass: number; // -12 to +12 dB
  treble: number; // -12 to +12 dB
  reverb: number; // 0 to 100 %
  volume: number; // 0 to 100 %
  eqPreset: string;
  eqBands: number[]; // 5 bands -10 to +10 dB
  visualizerStyle: VisualizerStyle;
}

export interface StudioSettings extends AudioFxSettings {
  theme: 'dark' | 'light';
  atmosphere: AtmosphereTheme;
  appAutoTheme: boolean;
  appGlass: string;
  appAccent: string;
  appFont: string;
  appFontWeight: string;
  appDisplaySize: string;
  appBoldText: boolean;
  appIcons: string;
  appPlayerStyle: string;
  appNavStyle: string;
  appIosMotion: boolean;
  appStreakAnim: boolean;
  appNewYearDecor: boolean;

  pbQuality: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi';
  pbCustom: string;
  pbCrossfade: string;
  autoMixEnabled?: boolean;
  autoMixCrossfadeSec?: number;
  autoMixBassDip?: boolean;
  pbGapless: boolean;
  pbQueueBehavior: string;
  pbShuffleMode: string;
  pbLoudness: string;
  pbBitDepth: string;
  pbUsbDac: boolean;
  pbOnOpen: string;
  pbOnBt: string;
  pbMorningMusic: boolean;
  pbRoutine: boolean;
  pbEndQueue: string;
  pbAudioFocus: string;
  pbFullscreenStop: boolean;
  pbOnClose: string;
  pbSleepTimer: string;
  pbSpeed: number;
  soundStyle: SoundStyleId;
  pbPitch: number; // -6 to +6 semitones
  pbOctave: -1 | 0 | 1;
  pbSpacePct: number; // 0 to 100 % reverb space
  volumeBoost: number; // 100 to 200 % Power Amp loudness booster
  karaokeMode: boolean; // Center-channel vocal reducer
  panBalance: number; // -1 to 1 stereo L/R balance
  smoothPauseFade: boolean;
  fxBypass?: boolean; // True DSP bypass: disconnects EQ/reverb/filters/karaoke nodes
  ambientRain: number; // 0 to 100
  ambientVinyl: number; // 0 to 100
  ambientCafe: number; // 0 to 100
  playerLayout: PlayerLayout;
  playerBgMode: PlayerBgMode;
  coverWordMode: CoverWordMode;
  orientationMode?: 'auto' | 'portrait' | 'landscape';
  showInlineChords?: boolean;
  coverVisualizer?: 'bar' | 'ring' | 'off';
  partyBeatGlow?: boolean;
  glassTint?: 'crystal' | 'dark' | 'aurora';
  chordCapo: number; // 0 to 7

  lyrStyle: 'baris' | 'chat';
  lyrAlign: 'left' | 'center' | 'right';
  lyrDuet: boolean;
  lyrSize: number;
  lyrFollow: boolean;
  lyrDim: boolean;
  lyrPauseDots: boolean;
  lyrTapSeek: boolean;
  lyrFullscreen: boolean;
  lyrCoverWord: string;
  lyrLockscreen: boolean;
  lyrOtherLang: string;

  diEnabled: boolean;
  diPlain: string;
  diGlass: string;
  diColorMode: string;
  diStyle: 'malam' | 'siang' | 'embun' | 'kristal' | 'senja';
  diGlow: string;
  diCapsuleText: string;
  diCardMode: string;
  diCoverShape: string;
  diSize: string;
  diTouch: string;
  diOffsetY?: number;
  diOpacity?: number;
  diShowProgress?: boolean;
  diShowBars?: boolean;
  diAccentColor?: string;

  perfMode: 'Maksimal' | 'Seimbang' | 'Hemat' | 'Kustom';
  pBlur: boolean;
  pLens: boolean;
  pLyricBlur: boolean;
  pMovingCover: boolean;
  pSmoothAnim: boolean;
  pHighFps: boolean;
  pImgQuality: string;
  pPreload: boolean;
  pVideoRes: string;

  autoCacheOffline?: boolean;
  profileName: string;
  profileHandle: string;
  profileAvatar?: string;
  pinHash: string;
}

export interface PlayerState {
  activeTab: MainTab;
  currentTrackId: string;
  queue: string[];
  likes: string[];
  history: string[];
  playCounts: Record<string, number>;
  shuffle: boolean;
  repeat: RepeatMode;
  tasteSeg: TasteSegment;
  eventDismissed: boolean;
  libSort: 'Nama' | 'Jumlah' | 'Asli';
  libGrid: boolean;
  todayListenSec: number;
  streakDays: number;
  lastBackup: string;
  quizSession: number;
  quizScore: number;
}
