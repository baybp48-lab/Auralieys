import { Playlist, PlayerState, SoundStyleId, StudioSettings, Track } from './types';

export const STORAGE_KEYS = {
  TRACKS: 'zynova_studio_tracks_v6',
  PLAYLISTS: 'zynova_studio_playlists_v6',
  SETTINGS: 'zynova_studio_settings_v6',
  STATE: 'zynova_studio_state_v6',
};

export const PRESET_COVER_MAP: Record<string, string> = {
  t1: '/src/assets/images/cover_jangan_salah_1798425615318.jpg',
  t2: '/src/assets/images/cover_kakalika_1798425617235.jpg',
  t3: '/src/assets/images/cover_sudirman_1798425617920.jpg',
  t4: '/src/assets/images/cover_lampu_kota_1798425618645.jpg',
  t5: '/src/assets/images/cover_push_rank_1798425617610.jpg',
  t6: '/src/assets/images/cover_angin_ubud_1798425619440.jpg',
};

export interface ParsedSpotify {
  type: 'playlist' | 'album' | 'track' | 'artist';
  id: string;
  url: string;
  embedUrl: string;
}

export function parseSpotifyUrl(input: string): ParsedSpotify | null {
  const raw = input.trim();
  if (!raw) return null;

  // Match spotify:playlist:ID format
  const uriMatch = raw.match(/^spotify:(playlist|album|track|artist):([a-zA-Z0-9]+)$/);
  if (uriMatch) {
    const type = uriMatch[1] as ParsedSpotify['type'];
    const id = uriMatch[2];
    return {
      type,
      id,
      url: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    };
  }

  // Match open.spotify.com/(intl-xx/)?(playlist|album|track|artist)/ID
  const urlMatch = raw.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist)\/([a-zA-Z0-9]+)/i
  );
  if (urlMatch) {
    const type = urlMatch[1].toLowerCase() as ParsedSpotify['type'];
    const id = urlMatch[2];
    return {
      type,
      id,
      url: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    };
  }

  return null;
}

export async function fetchSpotifyOEmbed(
  spotifyUrl: string
): Promise<{ title?: string; thumbnail_url?: string } | null> {
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`);
    if (!res.ok) return null;
    return (await res.json()) as { title?: string; thumbnail_url?: string };
  } catch {
    return null;
  }
}

export function createCoverDataUri(
  title: string,
  c1: string,
  c2: string,
  shape: 'wave' | 'circle' | 'rect' = 'wave'
): string {
  const motif =
    shape === 'circle'
      ? `<circle cx="96" cy="96" r="56" fill="rgba(255,255,255,0.14)"/><circle cx="30" cy="28" r="34" fill="rgba(255,255,255,0.1)"/>`
      : shape === 'rect'
      ? `<rect x="52" y="-18" width="90" height="90" rx="22" transform="rotate(24 52 -18)" fill="rgba(255,255,255,0.14)"/><circle cx="26" cy="100" r="38" fill="rgba(0,0,0,0.22)"/>`
      : `<path d="M0 72 Q32 42 64 72 T128 72 L128 128 L0 128 Z" fill="rgba(0,0,0,0.26)"/><circle cx="92" cy="34" r="26" fill="rgba(255,255,255,0.18)"/>`;
  const initial = (title || 'A').trim().charAt(0).toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 128 128">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="128" height="128" fill="url(#g)"/>
    ${motif}
    <text x="64" y="74" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="38" font-weight="700" fill="rgba(255,255,255,0.88)">${initial}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Clean start: no fake dummy tracks pretending to be real songs.
// Users import their real Spotify playlists or local MP3/WAV/M4A audio files.
export const DEFAULT_TRACKS: Track[] = [];

export const DEFAULT_PLAYLISTS: Playlist[] = [];

export const EQ_PRESETS: Record<string, number[]> = {
  Mati: [0, 0, 0, 0, 0],
  Konser: [5, 2, 1, 4, 6],
  'Bass Boost': [8, 5, 0, -1, 0],
  Vokal: [-2, 1, 6, 4, 1],
};

export const EQ_LABELS = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '14 kHz'];

export interface SoundStylePreset {
  id: SoundStyleId;
  label: string;
  desc: string;
  bass: number;
  treble: number;
  eqBands: number[];
  speed: number;
  pitch: number;
  octave: -1 | 0 | 1;
  spacePct: number;
  spatial?: boolean;
  lowpassHz?: number;
}

export const SOUND_STYLES: SoundStylePreset[] = [
  {
    id: 'asli',
    label: 'Asli',
    desc: 'Suara netral sesuai rekaman asli',
    bass: 0,
    treble: 0,
    eqBands: [0, 0, 0, 0, 0],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 0,
  },
  {
    id: 'bening_hd',
    label: 'Bening HD',
    desc: 'Vokal kristal, bass rapi & anti mendem',
    bass: 1,
    treble: 3,
    eqBands: [1, -2, 2, 3, 4],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 0,
  },
  {
    id: 'bass_tebal',
    label: 'Bass tebal',
    desc: 'Sub-bass dalam dan nendang',
    bass: 8,
    treble: 1,
    eqBands: [7, 5, 0, -1, 1],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 18,
  },
  {
    id: 'jernih',
    label: 'Jernih',
    desc: 'Vokal dan treble lebih bening',
    bass: -1,
    treble: 6,
    eqBands: [-1, 1, 4, 6, 5],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 15,
  },
  {
    id: 'lirih',
    label: 'Lirih',
    desc: 'Lembut, hangat, dan santai di telinga',
    bass: 2,
    treble: -4,
    eqBands: [2, 1, -2, -3, -5],
    speed: 0.96,
    pitch: 0,
    octave: 0,
    spacePct: 28,
    lowpassHz: 4200,
  },
  {
    id: 'konser',
    label: 'Konser',
    desc: 'Gema aula luas ala panggung live',
    bass: 4,
    treble: 4,
    eqBands: [5, 2, 0, 4, 6],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 75,
  },
  {
    id: 'keliling',
    label: 'Keliling',
    desc: 'Efek suara 8D berputar kiri–kanan',
    bass: 3,
    treble: 3,
    eqBands: [3, 1, 2, 3, 4],
    speed: 1,
    pitch: 0,
    octave: 0,
    spacePct: 55,
    spatial: true,
  },
  {
    id: 'lofi',
    label: 'Lo-fi',
    desc: 'Nuansa kaset hangat & nostalgia',
    bass: 3,
    treble: -6,
    eqBands: [3, 2, -1, -5, -8],
    speed: 0.93,
    pitch: -1,
    octave: 0,
    spacePct: 40,
    lowpassHz: 2400,
  },
  {
    id: 'pelan_gema',
    label: 'Pelan + gema',
    desc: 'Slowed & reverb yang syahdu',
    bass: 4,
    treble: -2,
    eqBands: [4, 2, 0, -2, -3],
    speed: 0.84,
    pitch: -2,
    octave: 0,
    spacePct: 82,
    lowpassHz: 5200,
  },
  {
    id: 'cepat',
    label: 'Cepat',
    desc: 'Tempo naik energik dan segar',
    bass: 2,
    treble: 3,
    eqBands: [2, 1, 2, 3, 3],
    speed: 1.18,
    pitch: 1,
    octave: 0,
    spacePct: 16,
  },
  {
    id: 'melesat',
    label: 'Melesat',
    desc: 'Nightcore cepat dan tinggi',
    bass: 3,
    treble: 5,
    eqBands: [3, 0, 2, 5, 6],
    speed: 1.35,
    pitch: 3,
    octave: 0,
    spacePct: 22,
  },
];

export interface AudioQualityInfo {
  id: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi';
  label: string;
  shortLabel: string;
  bitrateLabel: string;
  desc: string;
}

export const AUDIO_QUALITY_META: Record<
  'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi',
  AudioQualityInfo
> = {
  Hemat: {
    id: 'Hemat',
    label: 'Low / Hemat Kuota',
    shortLabel: 'Low',
    bitrateLabel: '96 kbps',
    desc: 'Hemat data & lancar di jaringan lambat',
  },
  Seimbang: {
    id: 'Seimbang',
    label: 'Normal',
    shortLabel: 'Normal',
    bitrateLabel: '160 kbps',
    desc: 'Kualitas seimbang untuk pemakaian harian',
  },
  Jernih: {
    id: 'Jernih',
    label: 'High',
    shortLabel: 'High',
    bitrateLabel: '320 kbps',
    desc: 'Detail tinggi & vokal tajam maksimal',
  },
  'Hi-Fi': {
    id: 'Hi-Fi',
    label: 'Lossless / Hi-Res',
    shortLabel: 'Lossless',
    bitrateLabel: 'Lossless / Hi-Res',
    desc: 'Khusus file lokal FLAC/WAV; streaming tetap adaptif HD',
  },
};

export function isTrackLosslessSource(track?: { audioUrl?: string; title?: string; isCustom?: boolean; isAiGenerated?: boolean } | null): boolean {
  if (!track) return false;
  const u = (track.audioUrl || '').toLowerCase();
  const title = (track.title || '').toLowerCase();
  if (track.isAiGenerated) return true; // WAV generated client-side
  if (u.startsWith('blob:') && (/\.(flac|wav|alac|aiff)/i.test(title) || /\.(flac|wav)/i.test(u))) {
    return true;
  }
  return /\.(flac|wav|alac|aiff)(\?|#|$)/i.test(u);
}

export const DEFAULT_SETTINGS: StudioSettings = {
  bass: 0,
  treble: 0,
  reverb: 24,
  volume: 92,
  eqPreset: 'Mati',
  eqBands: [0, 0, 0, 0, 0],
  visualizerStyle: 'bar',

  theme: 'dark',
  atmosphere: 'obsidian',
  appAutoTheme: false,
  appGlass: 'Bawaan',
  appAccent: 'Netral',
  appFont: 'SF Pro',
  appFontWeight: 'Biasa',
  appDisplaySize: 'Normal',
  appBoldText: true,
  appIcons: 'Halus',
  appPlayerStyle: 'Klasik Gelap',
  appNavStyle: 'Pill Kaca',
  appIosMotion: true,
  appStreakAnim: true,
  appNewYearDecor: true,

  pbQuality: 'Jernih',
  pbCustom: 'Kustom',
  pbCrossfade: '3 detik',
  autoMixEnabled: false,
  autoMixCrossfadeSec: 4,
  autoMixBassDip: true,
  pbGapless: true,
  pbQueueBehavior: 'Pindahkan',
  pbShuffleMode: 'Acak pintar',
  pbLoudness: 'Normalisasi (-14 LUFS)',
  pbBitDepth: '16-bit',
  pbUsbDac: false,
  pbOnOpen: 'Lanjutkan antrean',
  pbOnBt: 'Tunggu',
  pbMorningMusic: false,
  pbRoutine: false,
  pbEndQueue: 'Lanjut lagu sejenis',
  pbAudioFocus: 'Jeda',
  pbFullscreenStop: false,
  pbOnClose: 'Tetap putar',
  pbSleepTimer: 'Mati',
  pbSpeed: 1,
  soundStyle: 'asli',
  pbPitch: 0,
  pbOctave: 0,
  pbSpacePct: 0,
  volumeBoost: 100,
  karaokeMode: false,
  panBalance: 0,
  smoothPauseFade: true,
  fxBypass: false,
  ambientRain: 0,
  ambientVinyl: 0,
  ambientCafe: 0,
  playerLayout: 'kaca',
  playerBgMode: 'kabut',
  coverWordMode: 'sekarang',
  orientationMode: 'landscape',
  showInlineChords: true,
  coverVisualizer: 'bar',
  partyBeatGlow: true,
  glassTint: 'crystal',
  chordCapo: 4,

  lyrStyle: 'baris',
  lyrAlign: 'left',
  lyrDuet: false,
  lyrSize: 20,
  lyrFollow: true,
  lyrDim: true,
  lyrPauseDots: true,
  lyrTapSeek: true,
  lyrFullscreen: false,
  lyrCoverWord: 'Baris sekarang',
  lyrLockscreen: false,
  lyrOtherLang: 'Asli lagu',

  diEnabled: true,
  diPlain: 'Hitam',
  diGlass: 'Buram',
  diColorMode: 'Sampul',
  diStyle: 'senja',
  diGlow: 'Lembut',
  diCapsuleText: 'Judul',
  diCardMode: 'Kartu',
  diCoverShape: 'Lingkaran',
  diSize: 'Sedang',
  diTouch: 'Buka kartu',
  diOffsetY: 12,
  diOpacity: 96,
  diShowProgress: true,
  diShowBars: true,
  diAccentColor: '#1ed760',

  perfMode: 'Maksimal',
  pBlur: true,
  pLens: true,
  pLyricBlur: true,
  pMovingCover: true,
  pSmoothAnim: true,
  pHighFps: true,
  pImgQuality: 'Normal',
  pPreload: true,
  pVideoRes: '1080p',

  autoCacheOffline: true,
  profileName: 'Zynova User',
  profileHandle: '@zynova',
  profileAvatar: '',
  pinHash: '',
};

export const DEFAULT_PLAYER_STATE: PlayerState = {
  activeTab: 'beranda',
  currentTrackId: '',
  queue: [],
  likes: [],
  history: [],
  playCounts: {},
  shuffle: false,
  repeat: 'off',
  tasteSeg: 'akrab',
  eventDismissed: false,
  libSort: 'Nama',
  libGrid: false,
  todayListenSec: 0,
  streakDays: 9,
  lastBackup: 'Belum dicadangkan',
  quizSession: 1,
  quizScore: 0,
};

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatIndonesianDate(): string {
  const d = new Date();
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
}

export async function hashPin(pin: string): Promise<string> {
  const clean = `zynova-salt-v1:${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(clean);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback non-crypto deterministic hash for restricted contexts
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}`;
}
