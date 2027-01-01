export const DEFAULT_NATIVE_API_BASE = 'https://zynova-music.ai.studio';
export const FALLBACK_NATIVE_API_BASE =
  'https://ais-pre-i3fk3nhowpftwmyy4sk7y2-409187286390.asia-east1.run.app';
const API_BASE_STORAGE_KEY = 'zynova_api_base_url';
const DEAD_HOSTS = ['zynova-studio.ai.studio', 'auvalys-studio.ai.studio'];

function normalizeBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function isDeadHost(url: string): boolean {
  const lower = url.toLowerCase();
  return DEAD_HOSTS.some((h) => lower.includes(h));
}

export function isNativeCapacitorRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'ionic:' || protocol === 'file:') {
    return true;
  }
  const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) {
    return true;
  }
  // Capacitor Android serves bundled assets from https://localhost (no port)
  if (hostname === 'localhost' && (!port || port === '80' || port === '443')) {
    return true;
  }
  return false;
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const { hostname, protocol } = window.location;
      if (
        hostname &&
        !hostname.includes('localhost') &&
        hostname !== '127.0.0.1' &&
        protocol !== 'capacitor:' &&
        protocol !== 'ionic:' &&
        protocol !== 'file:'
      ) {
        return '';
      }

      const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY);
      if (saved && isDeadHost(saved)) {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      } else if (saved && /^https?:\/\//i.test(saved.trim())) {
        return normalizeBase(saved);
      }
    } catch {
      // ignore storage restrictions
    }
  }

  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (envBase && /^https?:\/\//i.test(envBase) && !isDeadHost(envBase)) {
    return normalizeBase(envBase);
  }

  if (isNativeCapacitorRuntime() && DEFAULT_NATIVE_API_BASE) {
    return DEFAULT_NATIVE_API_BASE;
  }

  return '';
}

export function setApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeBase(url);
    if (!clean || isDeadHost(clean)) {
      window.localStorage.removeItem(API_BASE_STORAGE_KEY);
    } else if (/^https?:\/\//i.test(clean)) {
      window.localStorage.setItem(API_BASE_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function resolveStreamUrl(streamUrl: string): string {
  if (!streamUrl) return streamUrl;
  if (streamUrl.startsWith('/api/')) {
    return apiUrl(streamUrl);
  }
  if (/^https?:\/\//i.test(streamUrl)) {
    try {
      const parsed = new URL(streamUrl);
      if (isDeadHost(parsed.hostname) && parsed.pathname.startsWith('/api/')) {
        return apiUrl(`${parsed.pathname}${parsed.search}`);
      }
    } catch {
      // keep raw URL
    }
  }
  return streamUrl;
}

export function isPreviewAudioUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('audio-ssl.itunes.apple.com') ||
    lower.includes('/audiopreview') ||
    lower.includes('p.scdn.co/mp3-preview') ||
    lower.includes('cdns-preview-')
  );
}

export function isFullAudioUrl(url?: string): boolean {
  if (!url || isPreviewAudioUrl(url)) return false;
  return (
    url.startsWith('blob:') ||
    url.includes('/api/full-audio/stream/') ||
    url.includes('/api/full-audio/prog/') ||
    url.includes('/api/full-audio/audius/') ||
    url.includes('/api/full-audio/hls/') ||
    url.includes('/api/full-audio/soundfreely/') ||
    (url.includes('audius') && url.includes('/stream'))
  );
}

export function normalizeFullStreamUrl(url?: string): string | undefined {
  if (!url) return url;
  const hlsMatch = url.match(/\/api\/full-audio\/hls\/([0-9]+)\/playlist\.m3u8/);
  if (hlsMatch?.[1]) {
    return `/api/full-audio/stream/${hlsMatch[1]}`;
  }
  const progMatch = url.match(/\/api\/full-audio\/prog\/([0-9]+)/);
  if (progMatch?.[1]) {
    return `/api/full-audio/stream/${progMatch[1]}`;
  }
  return url;
}

export function isSameOriginStreamUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const resolved = resolveStreamUrl(rawUrl);
  if (resolved.startsWith('blob:')) return true;
  if (typeof window === 'undefined') return !/^https?:\/\//i.test(resolved);
  try {
    return new URL(resolved, window.location.href).origin === window.location.origin;
  } catch {
    return resolved.startsWith('/');
  }
}

