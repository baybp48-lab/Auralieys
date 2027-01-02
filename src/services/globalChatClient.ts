import { FALLBACK_NATIVE_API_BASE, getApiBaseUrl, isNativeCapacitorRuntime } from './apiConfig';
import { buildWsRoomUrl, getOrCreateRoomMemberId } from './listenRoomClient';

export interface GlobalChatRoomShare {
  code: string;
  roomName: string;
  isPrivate: boolean;
  inviteKey?: string;
  memberCount: number;
  trackTitle?: string;
  trackArtist?: string;
  trackCover?: string;
}

export interface GlobalChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  kind: 'text' | 'sticker' | 'image' | 'video' | 'room_share' | 'system';
  text: string;
  stickerId?: string;
  mediaUrl?: string;
  mediaMime?: string;
  roomShare?: GlobalChatRoomShare;
  createdAt: number;
  reportCount?: number;
}

export interface GlobalMuteStatus {
  muted: boolean;
  mutedUntilMs: number;
  strikes: number;
  reason: string;
}

export interface GlobalStickerDef {
  id: string;
  emoji: string;
  label: string;
  bg: string;
}

export const GLOBAL_STICKERS: GlobalStickerDef[] = [
  { id: 'stk_fire', emoji: '🔥', label: 'Gas Pol!', bg: 'from-orange-500/30 to-red-500/30' },
  { id: 'stk_bass', emoji: '🔊', label: 'Bass Nendang', bg: 'from-emerald-500/30 to-teal-500/30' },
  { id: 'stk_vibe', emoji: '🎧', label: 'Vibe 2027', bg: 'from-sky-500/30 to-indigo-500/30' },
  { id: 'stk_galau', emoji: '🥲', label: 'Galau Mode', bg: 'from-indigo-500/30 to-purple-500/30' },
  { id: 'stk_santuy', emoji: '☕', label: 'Santai Dulu', bg: 'from-amber-500/30 to-orange-500/30' },
  { id: 'stk_love', emoji: '💚', label: 'Lagu Favorit', bg: 'from-green-500/30 to-emerald-500/30' },
  { id: 'stk_party', emoji: '🪩', label: 'Auto Joget', bg: 'from-pink-500/30 to-violet-500/30' },
  { id: 'stk_mabar', emoji: '📻', label: 'Mabar Lagu', bg: 'from-cyan-500/30 to-blue-500/30' },
  { id: 'stk_clap', emoji: '👏', label: 'Keren Banget', bg: 'from-yellow-500/30 to-amber-500/30' },
  { id: 'stk_sleep', emoji: '🌙', label: 'Pengantar Tidur', bg: 'from-slate-500/30 to-indigo-500/30' },
  { id: 'stk_rewind', emoji: '⏪', label: 'Ulang Lagi!', bg: 'from-fuchsia-500/30 to-pink-500/30' },
  { id: 'stk_mantap', emoji: '✨', label: 'Mantap Jiwa', bg: 'from-emerald-500/30 to-cyan-500/30' },
];

export const GLOBAL_STICKER_MAP = new Map(GLOBAL_STICKERS.map((s) => [s.id, s]));

let resolvedChatOriginOverride: string | null = null;

function buildGlobalApiBaseForOrigin(origin: string): string {
  if (origin && /^https?:\/\//i.test(origin)) {
    return `${origin.replace(/\/+$/, '')}/api/global-chat`;
  }
  return '/api/global-chat';
}

function getCandidateApiBases(): string[] {
  const primaryOrigin = resolvedChatOriginOverride ?? getApiBaseUrl();
  const primary = buildGlobalApiBaseForOrigin(primaryOrigin);
  const candidates = [primary];
  if (isNativeCapacitorRuntime() && FALLBACK_NATIVE_API_BASE) {
    const fb = buildGlobalApiBaseForOrigin(FALLBACK_NATIVE_API_BASE);
    if (!candidates.includes(fb)) candidates.push(fb);
  }
  return candidates;
}

function getOriginFromApiBase(apiBase: string): string {
  const match = apiBase.match(/^(https?:\/\/[^/]+)/i);
  return match ? match[1] : '';
}

function isJsonResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

function getCredentialsForUrl(url: string): RequestCredentials {
  if (!/^https?:\/\//i.test(url) || typeof window === 'undefined') return 'same-origin';
  try {
    return new URL(url, window.location.href).origin === window.location.origin
      ? 'same-origin'
      : 'omit';
  } catch {
    return 'omit';
  }
}

export function resolveGlobalMediaUrl(raw?: string): string {
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = resolvedChatOriginOverride ?? getApiBaseUrl();
  if (raw.startsWith('/api/') && base && /^https?:\/\//i.test(base)) {
    return `${base.replace(/\/+$/, '')}${raw}`;
  }
  return raw;
}

export interface GlobalChatError {
  code: string;
  message: string;
  mutedUntilMs?: number;
  strikes?: number;
}

type MsgListener = (msgs: GlobalChatMessage[]) => void;
type OnlineListener = (count: number) => void;
type RulesListener = (rules: string[]) => void;
type MuteListener = (mute: GlobalMuteStatus) => void;
type ErrorListener = (err: GlobalChatError) => void;

class GlobalChatClient {
  private ws: WebSocket | null = null;
  private pollTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private active = false;
  private memberId = getOrCreateRoomMemberId();
  private name = 'Pendengar Zynova';
  private avatar = '';
  private messages: GlobalChatMessage[] = [];
  private msgListeners = new Set<MsgListener>();
  private onlineListeners = new Set<OnlineListener>();
  private rulesListeners = new Set<RulesListener>();
  private muteListeners = new Set<MuteListener>();
  private errListeners = new Set<ErrorListener>();
  private pendingWsSendWaiters = new Map<
    string,
    { resolve: (res: { ok: boolean; error?: string }) => void; timer: number }
  >();

  public getMemberId(): string {
    return this.memberId;
  }

  public onMessages(cb: MsgListener): () => void {
    this.msgListeners.add(cb);
    cb(this.messages);
    return () => {
      this.msgListeners.delete(cb);
    };
  }
  public onOnlineCount(cb: OnlineListener): () => void {
    this.onlineListeners.add(cb);
    return () => {
      this.onlineListeners.delete(cb);
    };
  }
  public onRules(cb: RulesListener): () => void {
    this.rulesListeners.add(cb);
    return () => {
      this.rulesListeners.delete(cb);
    };
  }
  public onMute(cb: MuteListener): () => void {
    this.muteListeners.add(cb);
    return () => {
      this.muteListeners.delete(cb);
    };
  }
  public onError(cb: ErrorListener): () => void {
    this.errListeners.add(cb);
    return () => {
      this.errListeners.delete(cb);
    };
  }

  private emitMessages(next: GlobalChatMessage[]) {
    this.messages = next;
    this.msgListeners.forEach((fn) => fn(next));
  }

  private appendMessage(msg: GlobalChatMessage) {
    if (this.messages.some((m) => m.id === msg.id)) return;
    this.emitMessages([...this.messages, msg].slice(-150));
  }

  public connect(name: string, avatar?: string): void {
    this.name = (name || 'Pendengar Zynova').trim().slice(0, 32) || 'Pendengar Zynova';
    this.avatar = (avatar || '').trim();
    if (this.active) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'global_join',
            memberId: this.memberId,
            name: this.name,
            avatar: this.avatar || undefined,
          })
        );
      }
      return;
    }
    this.active = true;
    void this.fetchSnapshot();
    this.openWs();
  }

  public disconnect(): void {
    this.active = false;
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.pendingWsSendWaiters.forEach((waiter) => {
      window.clearTimeout(waiter.timer);
      waiter.resolve({ ok: false, error: 'Koneksi obrolan terputus.' });
    });
    this.pendingWsSendWaiters.clear();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'global_leave' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private getWsUrl(): string {
    if (resolvedChatOriginOverride && /^https?:\/\//i.test(resolvedChatOriginOverride)) {
      const parsed = new URL(resolvedChatOriginOverride);
      const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${parsed.host}/ws/rooms`;
    }
    return buildWsRoomUrl();
  }

  private openWs(): void {
    if (!this.active || typeof WebSocket === 'undefined') {
      this.startPolling();
      return;
    }
    try {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;
      ws.onopen = () => {
        if (!this.active || this.ws !== ws) return;
        if (this.pollTimer !== null) {
          window.clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        ws.send(
          JSON.stringify({
            type: 'global_join',
            memberId: this.memberId,
            name: this.name,
            avatar: this.avatar || undefined,
          })
        );
      };
      ws.onmessage = (ev) => {
        if (!this.active || this.ws !== ws) return;
        try {
          const data = JSON.parse(String(ev.data || '{}'));
          if (data.type === 'global_init') {
            if (Array.isArray(data.messages)) this.emitMessages(data.messages);
            if (typeof data.onlineCount === 'number') {
              this.onlineListeners.forEach((fn) => fn(data.onlineCount));
            }
            if (Array.isArray(data.rules)) this.rulesListeners.forEach((fn) => fn(data.rules));
            if (data.muteStatus) this.muteListeners.forEach((fn) => fn(data.muteStatus));
          } else if (data.type === 'global_message' && data.message) {
            const msg = data.message as GlobalChatMessage;
            this.appendMessage(msg);
            const waiter = this.pendingWsSendWaiters.get(msg.id);
            if (waiter) {
              window.clearTimeout(waiter.timer);
              this.pendingWsSendWaiters.delete(msg.id);
              waiter.resolve({ ok: true });
            }
          } else if (data.type === 'global_message_deleted' && data.msgId) {
            this.emitMessages(this.messages.filter((m) => m.id !== data.msgId));
          } else if (data.type === 'global_presence' && typeof data.onlineCount === 'number') {
            this.onlineListeners.forEach((fn) => fn(data.onlineCount));
          } else if (data.type === 'global_error') {
            const err: GlobalChatError = {
              code: String(data.code || 'ERROR'),
              message: String(data.message || 'Pesan tidak dapat dikirim'),
              mutedUntilMs: typeof data.mutedUntilMs === 'number' ? data.mutedUntilMs : undefined,
              strikes: typeof data.strikes === 'number' ? data.strikes : undefined,
            };
            if (err.mutedUntilMs) {
              this.muteListeners.forEach((fn) =>
                fn({
                  muted: true,
                  mutedUntilMs: err.mutedUntilMs || 0,
                  strikes: err.strikes || 0,
                  reason: err.message,
                })
              );
            }
            if (this.pendingWsSendWaiters.size > 0) {
              const firstKey = this.pendingWsSendWaiters.keys().next().value;
              if (firstKey) {
                const waiter = this.pendingWsSendWaiters.get(firstKey);
                if (waiter) {
                  window.clearTimeout(waiter.timer);
                  this.pendingWsSendWaiters.delete(firstKey);
                  waiter.resolve({ ok: false, error: err.message });
                  return;
                }
              }
            }
            this.errListeners.forEach((fn) => fn(err));
          }
        } catch {
          // ignore
        }
      };
      const onClose = () => {
        if (!this.active || this.ws !== ws) return;
        this.ws = null;
        this.startPolling();
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          if (this.active) this.openWs();
        }, 3500);
      };
      ws.onclose = onClose;
      ws.onerror = onClose;
    } catch {
      this.startPolling();
    }
  }

  private startPolling(): void {
    if (this.pollTimer !== null) return;
    this.pollTimer = window.setInterval(() => {
      if (this.active) void this.fetchSnapshot();
    }, 3500);
  }

  private async fetchWithFallback(
    path: string,
    init?: RequestInit
  ): Promise<{ res: Response | null; base: string; htmlFallback: boolean }> {
    const bases = getCandidateApiBases();
    let lastRes: Response | null = null;
    let lastBase = bases[0];
    let sawHtmlFallback = false;

    for (const base of bases) {
      const url = `${base}${path}`;
      lastBase = base;
      try {
        const res = await fetch(url, {
          ...init,
          credentials: getCredentialsForUrl(url),
        });
        if (isJsonResponse(res)) {
          const workingOrigin = getOriginFromApiBase(base);
          if (workingOrigin) resolvedChatOriginOverride = workingOrigin;
          return { res, base, htmlFallback: false };
        }
        sawHtmlFallback = true;
        lastRes = res;
      } catch {
        // try next candidate base if available
      }
    }
    return { res: lastRes, base: lastBase, htmlFallback: sawHtmlFallback };
  }

  public async fetchSnapshot(): Promise<void> {
    try {
      const qs = new URLSearchParams({ memberId: this.memberId, name: this.name });
      const { res } = await this.fetchWithFallback(`?${qs.toString()}`, { cache: 'no-store' });
      if (!res || !res.ok || !isJsonResponse(res)) return;
      const data = await res.json();
      if (Array.isArray(data?.messages)) this.emitMessages(data.messages);
      if (typeof data?.onlineCount === 'number') {
        this.onlineListeners.forEach((fn) => fn(data.onlineCount));
      }
      if (Array.isArray(data?.rules)) this.rulesListeners.forEach((fn) => fn(data.rules));
      if (data?.muteStatus) this.muteListeners.forEach((fn) => fn(data.muteStatus));
    } catch {
      // ignore transient error
    }
  }

  public async uploadMedia(
    dataBase64: string,
    mime: string
  ): Promise<{ ok: boolean; mediaUrl?: string; mediaMime?: string; kind?: 'image' | 'video'; error?: string }> {
    try {
      const { res, htmlFallback } = await this.fetchWithFallback('/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: this.memberId, mime, dataBase64 }),
      });
      if (!res) {
        return { ok: false, error: 'Koneksi gagal saat mengunggah media.' };
      }
      if (htmlFallback || !isJsonResponse(res)) {
        return {
          ok: false,
          error:
            res.status === 413
              ? 'Ukuran file terlalu besar untuk dikirim.'
              : 'Layanan upload obrolan belum merespons (server perlu update/restart).',
        };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.mutedUntilMs) {
          this.muteListeners.forEach((fn) =>
            fn({
              muted: true,
              mutedUntilMs: Number(data.mutedUntilMs),
              strikes: Number(data.strikes) || 0,
              reason: String(data.error || 'Akun dibisukan sementara'),
            })
          );
        }
        return {
          ok: false,
          error: String(
            data?.error || (res.status === 413 ? 'Ukuran file terlalu besar.' : 'Gagal mengunggah media')
          ),
        };
      }
      return {
        ok: true,
        mediaUrl: String(data.mediaUrl || ''),
        mediaMime: String(data.mediaMime || mime),
        kind: data.kind === 'video' ? 'video' : 'image',
      };
    } catch {
      return { ok: false, error: 'Koneksi gagal saat mengunggah media.' };
    }
  }

  private sendViaOpenWebSocket(body: Record<string, unknown> & { id: string }): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        resolve({ ok: false, error: 'WebSocket belum terhubung.' });
        return;
      }
      const timer = window.setTimeout(() => {
        this.pendingWsSendWaiters.delete(body.id);
        resolve({ ok: false, error: 'Waktu kirim pesan habis.' });
      }, 3000);
      this.pendingWsSendWaiters.set(body.id, { resolve, timer });
      try {
        this.ws.send(JSON.stringify({ type: 'global_send', ...body }));
      } catch {
        window.clearTimeout(timer);
        this.pendingWsSendWaiters.delete(body.id);
        resolve({ ok: false, error: 'Gagal mengirim lewat WebSocket.' });
      }
    });
  }

  public async sendMessage(payload: {
    kind: 'text' | 'sticker' | 'image' | 'video' | 'room_share';
    text?: string;
    stickerId?: string;
    mediaUrl?: string;
    mediaMime?: string;
    roomShare?: GlobalChatRoomShare;
  }): Promise<{ ok: boolean; error?: string }> {
    const id = `gc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const body = {
      id,
      memberId: this.memberId,
      name: this.name,
      avatar: this.avatar || undefined,
      ...payload,
    };

    try {
      const { res, htmlFallback } = await this.fetchWithFallback('/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res && !htmlFallback && isJsonResponse(res)) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = String(data?.error || 'Pesan tidak dapat dikirim');
          if (data?.mutedUntilMs) {
            this.muteListeners.forEach((fn) =>
              fn({
                muted: true,
                mutedUntilMs: Number(data.mutedUntilMs),
                strikes: Number(data.strikes) || 0,
                reason: msg,
              })
            );
          }
          return { ok: false, error: msg };
        }
        if (data?.message) this.appendMessage(data.message as GlobalChatMessage);
        if (typeof data?.onlineCount === 'number') {
          this.onlineListeners.forEach((fn) => fn(data.onlineCount));
        }
        return { ok: true };
      }

      // Fallback over live WebSocket if REST returned HTML or could not connect
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const wsRes = await this.sendViaOpenWebSocket(body);
        if (wsRes.ok) return wsRes;
      }

      if (htmlFallback) {
        return {
          ok: false,
          error: 'Endpoint Obrolan Umum belum aktif di server tujuan — pastikan backend terbaru berjalan.',
        };
      }
      return { ok: false, error: 'Gagal mengirim pesan — cek koneksi internet.' };
    } catch {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        return this.sendViaOpenWebSocket(body);
      }
      return { ok: false, error: 'Gagal mengirim pesan — cek koneksi internet.' };
    }
  }

  public async deleteMessage(msgId: string): Promise<boolean> {
    try {
      const { res } = await this.fetchWithFallback(
        `/messages/${encodeURIComponent(msgId)}?memberId=${encodeURIComponent(this.memberId)}`,
        { method: 'DELETE' }
      );
      if (res && res.ok && isJsonResponse(res)) {
        this.emitMessages(this.messages.filter((m) => m.id !== msgId));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public async reportMessage(msgId: string): Promise<{ ok: boolean; deleted?: boolean }> {
    try {
      const { res } = await this.fetchWithFallback(
        `/messages/${encodeURIComponent(msgId)}/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: this.memberId }),
        }
      );
      if (!res || !isJsonResponse(res)) return { ok: false };
      const data = await res.json().catch(() => ({}));
      if (data?.deleted) {
        this.emitMessages(this.messages.filter((m) => m.id !== msgId));
      }
      return { ok: res.ok, deleted: Boolean(data?.deleted) };
    } catch {
      return { ok: false };
    }
  }
}

export const globalChatClient = new GlobalChatClient();
