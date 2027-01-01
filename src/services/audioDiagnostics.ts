export interface AudioDiagnosticEntry {
  id: string;
  at: number;
  trackTitle: string;
  stage: 'resolve' | 'stream' | 'fallback-preview' | 'audius-direct' | 'error';
  detail: string;
  status?: number;
  contentType?: string;
  host?: string;
}

const MAX_ENTRIES = 25;
const entries: AudioDiagnosticEntry[] = [];
const listeners = new Set<() => void>();

function safeHost(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    if (typeof window !== 'undefined') {
      return new URL(rawUrl, window.location.href).host;
    }
    return new URL(rawUrl).host;
  } catch {
    return undefined;
  }
}

export function logAudioDiagnostic(input: {
  trackTitle: string;
  stage: AudioDiagnosticEntry['stage'];
  detail: string;
  status?: number;
  contentType?: string;
  url?: string;
}): void {
  const entry: AudioDiagnosticEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    trackTitle: input.trackTitle || 'Tanpa Judul',
    stage: input.stage,
    detail: input.detail,
    status: input.status,
    contentType: input.contentType,
    host: safeHost(input.url),
  };
  entries.unshift(entry);
  if (entries.length > MAX_ENTRIES) {
    entries.length = MAX_ENTRIES;
  }
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(
      `[Zynova Audio:${entry.stage}] ${entry.trackTitle} — ${entry.detail}` +
        (entry.status ? ` (HTTP ${entry.status})` : '') +
        (entry.contentType ? ` [${entry.contentType}]` : '')
    );
  }
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

export function getAudioDiagnostics(): AudioDiagnosticEntry[] {
  return [...entries];
}

export function clearAudioDiagnostics(): void {
  entries.length = 0;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

export function subscribeAudioDiagnostics(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
