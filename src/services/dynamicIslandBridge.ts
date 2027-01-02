import { Track } from '../types';

export type DynamicIslandAction = 'prev' | 'toggle' | 'next' | 'play' | 'pause' | `seek:${number}` | string;

type ListenerHandle =
  | { remove?: () => void | Promise<void> }
  | Promise<{ remove?: () => void | Promise<void> }>
  | void;

interface NativeDynamicIslandPlugin {
  canDrawOverlays: () => Promise<{ granted: boolean }>;
  requestOverlayPermission: () => Promise<{ granted: boolean }>;
  updateState: (opts: {
    enabled: boolean;
    hasTrack?: boolean;
    title: string;
    artist: string;
    album?: string;
    isPlaying: boolean;
    size?: string;
    style?: string;
    plain?: string;
    glass?: string;
    colorMode?: string;
    glow?: string;
    cardMode?: string;
    coverShape?: string;
    touchAction?: string;
    offsetY?: number;
    opacity?: number;
    showProgress?: boolean;
    showBars?: boolean;
    accentColor?: string;
    artworkUrl?: string;
    durationMs?: number;
    positionMs?: number;
    playbackRate?: number;
  }) => Promise<{ ok: boolean; reason?: string; overlayGranted?: boolean }>;
  openExternalUrl?: (opts: { url: string }) => Promise<{ ok: boolean }>;
  hide: () => Promise<{ ok: boolean }>;
  addListener?: (
    event: string,
    cb: (data: Record<string, unknown>) => void
  ) => ListenerHandle;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      DynamicIsland?: NativeDynamicIslandPlugin;
    };
  };
}

function getNativePlugin(): NativeDynamicIslandPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.DynamicIsland || null;
}

export function isNativeOverlaySupported(): boolean {
  return Boolean(getNativePlugin());
}

export async function openExternalUrlNative(url: string): Promise<boolean> {
  const plugin = getNativePlugin();
  if (plugin && typeof plugin.openExternalUrl === 'function') {
    try {
      await plugin.openExternalUrl({ url });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function checkOverlayPermission(): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.canDrawOverlays();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function requestOverlayPermission(): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.requestOverlayPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function syncNativeDynamicIsland(opts: {
  enabled: boolean;
  track?: Track;
  isPlaying: boolean;
  capsuleText: string;
  size: string;
  style: string;
  plain?: string;
  glass?: string;
  colorMode?: string;
  glow?: string;
  cardMode?: string;
  coverShape?: string;
  touchAction?: string;
  offsetY?: number;
  opacity?: number;
  showProgress?: boolean;
  showBars?: boolean;
  accentColor?: string;
  positionSec?: number;
  playbackRate?: number;
}): Promise<{ ok: boolean; overlayGranted?: boolean; reason?: string } | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    const hasTrack = Boolean(opts.track);
    if (!hasTrack && !opts.isPlaying) {
      await plugin.hide();
      return { ok: true };
    }
    const title = opts.track
      ? opts.capsuleText === 'Artis'
        ? opts.track.artist
        : opts.track.title
      : 'Zynova';
    const artist = opts.track ? opts.track.artist : 'Siap memutar musik';
    const artworkUrl =
      opts.track?.cover && /^https?:\/\//i.test(opts.track.cover)
        ? opts.track.cover
        : '';
    const durationMs = Math.max(1000, Math.round((opts.track?.duration || 180) * 1000));
    const positionMs = Math.max(0, Math.round((opts.positionSec || 0) * 1000));
    const res = await plugin.updateState({
      enabled: opts.enabled,
      hasTrack,
      title,
      artist,
      album: 'Zynova',
      isPlaying: opts.isPlaying,
      size: opts.size,
      style: opts.style,
      plain: opts.plain || 'Hitam',
      glass: opts.glass || 'Buram',
      colorMode: opts.colorMode || 'Sampul',
      glow: opts.glow || 'Lembut',
      cardMode: opts.cardMode || 'Kartu',
      coverShape: opts.coverShape || 'Lingkaran',
      touchAction: opts.touchAction || 'Buka kartu',
      offsetY: opts.offsetY ?? 12,
      opacity: opts.opacity ?? 96,
      showProgress: opts.showProgress ?? true,
      showBars: opts.showBars ?? true,
      accentColor: opts.accentColor || '#1ed760',
      artworkUrl,
      durationMs,
      positionMs,
      playbackRate: opts.playbackRate || 1,
    });
    return res || { ok: true };
  } catch {
    return null;
  }
}

function subscribePluginEvent(
  eventName: string,
  handler: (data: Record<string, unknown>) => void
): () => void {
  const plugin = getNativePlugin();
  if (!plugin || typeof plugin.addListener !== 'function') return () => {};
  let removeFn: (() => void) | null = null;
  let cancelled = false;

  const safeAttach = (handle: { remove?: () => void | Promise<void> } | null | undefined) => {
    if (!handle || typeof handle.remove !== 'function') return;
    const boundRemove = () => {
      try {
        const res = handle.remove?.();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
      } catch {
        // ignore listener cleanup errors
      }
    };
    if (cancelled) {
      boundRemove();
    } else {
      removeFn = boundRemove;
    }
  };

  try {
    const ret = plugin.addListener(eventName, handler);
    if (ret && typeof (ret as PromiseLike<{ remove?: () => void }>).then === 'function') {
      (ret as Promise<{ remove?: () => void | Promise<void> }>)
        .then(safeAttach)
        .catch(() => {});
    } else if (ret && typeof ret === 'object') {
      safeAttach(ret as { remove?: () => void | Promise<void> });
    }
  } catch {
    // ignore gracefully if Capacitor plugin bridge does not support listeners
  }

  return () => {
    cancelled = true;
    removeFn?.();
  };
}

export function subscribeNativeDynamicIslandActions(
  onAction: (action: DynamicIslandAction) => void
): () => void {
  return subscribePluginEvent('action', (data) => {
    if (typeof data?.action === 'string' && data.action) {
      onAction(data.action as DynamicIslandAction);
    }
  });
}

export function subscribeNativeOverlayPermissionChange(
  onChanged: (granted: boolean) => void
): () => void {
  return subscribePluginEvent('overlayPermissionChanged', (data) => {
    onChanged(Boolean(data?.granted));
  });
}

// ---------- Web / PWA Floating Mini Dynamic Island (Picture-in-Picture Canvas) ----------
let pipCanvas: HTMLCanvasElement | null = null;
let pipVideo: HTMLVideoElement | null = null;
let pipTimer: number | null = null;
let pipState = {
  title: 'Zynova',
  artist: 'Siap memutar',
  isPlaying: false,
  progress: 0,
  coverColor: '#1ed760',
  tick: 0,
};

function drawPipFrame(): void {
  if (!pipCanvas) return;
  const ctx = pipCanvas.getContext('2d');
  if (!ctx) return;

  const w = pipCanvas.width;
  const h = pipCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // Deep obsidian backdrop
  ctx.fillStyle = '#030305';
  ctx.fillRect(0, 0, w, h);

  const px = 14;
  const py = 14;
  const pw = w - 28;
  const ph = h - 28;
  const r = ph / 2;
  const accent = pipState.coverColor || '#1ed760';

  const drawPillPath = () => {
    ctx.beginPath();
    ctx.moveTo(px + r, py);
    ctx.lineTo(px + pw - r, py);
    ctx.arc(px + pw - r, py + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(px + r, py + ph);
    ctx.arc(px + r, py + r, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
  };

  // Glossy iPhone obsidian capsule
  drawPillPath();
  const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  grad.addColorStop(0, '#14151c');
  grad.addColorStop(0.5, '#0b0c10');
  grad.addColorStop(1, '#060609');
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip inside pill for ambient glow & top specular sheen
  ctx.save();
  drawPillPath();
  ctx.clip();

  const aura = ctx.createRadialGradient(px + r, py + r, 6, px + r, py + r, 120);
  aura.addColorStop(0, `${accent}55`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(px, py, pw, ph);

  const sheen = ctx.createLinearGradient(px, py, px, py + 24);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(px, py, pw, 24);
  ctx.restore();

  // Subtle glowing rim border
  drawPillPath();
  ctx.strokeStyle = pipState.isPlaying ? `${accent}99` : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Album badge with ring glow
  ctx.beginPath();
  ctx.arc(px + r, py + r, 26, 0, Math.PI * 2);
  ctx.fillStyle = `${accent}44`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px + r, py + r, 22, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#051b0c';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♪', px + r, py + r + 1);

  // Title & Artist
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  const maxChars = 18;
  const displayTitle =
    pipState.title.length > maxChars ? `${pipState.title.slice(0, maxChars - 1)}…` : pipState.title;
  ctx.fillText(displayTitle, px + r + 38, py + r - 5);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '500 15px system-ui, -apple-system, sans-serif';
  const displayArtist =
    pipState.artist.length > 25 ? `${pipState.artist.slice(0, 24)}…` : pipState.artist;
  ctx.fillText(displayArtist, px + r + 38, py + r + 17);

  // Smooth rounded waveform bars on the right
  const barX = px + pw - 74;
  const barMidY = py + r;
  for (let i = 0; i < 5; i++) {
    const wave = pipState.isPlaying
      ? 0.3 + 0.7 * Math.abs(Math.sin(pipState.tick * 0.28 + i * 1.1))
      : 0.24;
    const bh = Math.max(8, Math.round(wave * 34));
    const bx = barX + i * 10;
    const by = barMidY - bh / 2;
    ctx.fillStyle = pipState.isPlaying ? accent : 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.roundRect(bx, by, 5, bh, 3);
    ctx.fill();
  }

  // Sleek rounded progress bar + glowing thumb dot
  const trackX = px + r + 38;
  const trackW = pw - (r + 38) - 88;
  const trackY = py + ph - 14;
  const fillW = Math.max(4, trackW * Math.min(1, Math.max(0, pipState.progress)));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(trackX, trackY, trackW, 4, 2);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(trackX, trackY, fillW, 4, 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(trackX + fillW, trackY + 2, 4, 0, Math.PI * 2);
  ctx.fill();

  pipState.tick++;
}

export function isFloatingPipSupported(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.pictureInPictureEnabled && HTMLVideoElement.prototype.requestPictureInPicture);
}

export function isFloatingPipActive(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.pictureInPictureElement);
}

export function updateFloatingPipState(next: {
  title: string;
  artist: string;
  isPlaying: boolean;
  progress: number;
  coverColor?: string;
}): void {
  pipState = {
    ...pipState,
    title: next.title || 'Zynova',
    artist: next.artist || 'Siap memutar',
    isPlaying: next.isPlaying,
    progress: next.progress,
    coverColor: next.coverColor || pipState.coverColor,
  };
  if (isFloatingPipActive()) {
    drawPipFrame();
  }
}

export async function toggleFloatingPipIsland(): Promise<'opened' | 'closed' | 'unsupported'> {
  if (!isFloatingPipSupported()) return 'unsupported';
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      if (pipTimer !== null) {
        window.clearInterval(pipTimer);
        pipTimer = null;
      }
      return 'closed';
    }
    if (!pipCanvas) {
      pipCanvas = document.createElement('canvas');
      pipCanvas.width = 460;
      pipCanvas.height = 128;
    }
    drawPipFrame();
    if (!pipVideo) {
      pipVideo = document.createElement('video');
      pipVideo.muted = true;
      pipVideo.playsInline = true;
      pipVideo.srcObject = pipCanvas.captureStream(15);
    }
    await pipVideo.play();
    await pipVideo.requestPictureInPicture();

    if (pipTimer !== null) window.clearInterval(pipTimer);
    pipTimer = window.setInterval(drawPipFrame, 200);
    pipVideo.onleavepictureinpicture = () => {
      if (pipTimer !== null) {
        window.clearInterval(pipTimer);
        pipTimer = null;
      }
    };
    return 'opened';
  } catch {
    return 'unsupported';
  }
}
