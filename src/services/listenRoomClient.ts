import { Track } from '../types';
import { getApiBaseUrl } from './apiConfig';

export interface RoomMember {
  id: string;
  name: string;
  avatar?: string;
  isHost: boolean;
  joinedAt: number;
}

export interface RoomTrackSnapshot {
  id: string;
  title: string;
  artist: string;
  cover: string;
  duration: number;
  audioUrl?: string;
  c1?: string;
  c2?: string;
}

export interface RoomPlaybackState {
  track: RoomTrackSnapshot | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtServerMs: number;
  updatedBy: string;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  kind: 'chat' | 'system' | 'reaction';
  createdAt: number;
}

export interface RoomSongRequest {
  id: string;
  track: RoomTrackSnapshot;
  requestedById: string;
  requestedByName: string;
  createdAt: number;
}

export interface RoomSnapshot {
  code: string;
  roomName?: string;
  hostId: string;
  isPrivate?: boolean;
  showInPublicLobby?: boolean;
  allowEveryoneControl?: boolean;
  allowMemberRequests?: boolean;
  inviteKey?: string;
  members: RoomMember[];
  playback: RoomPlaybackState;
  requests?: RoomSongRequest[];
  messages: RoomChatMessage[];
  serverTimeMs: number;
}

export interface PublicRoomSummary {
  code: string;
  roomName?: string;
  memberCount: number;
  hostName: string;
  allowEveryoneControl?: boolean;
  allowMemberRequests?: boolean;
  track: {
    id: string;
    title: string;
    artist: string;
    cover: string;
    isPlaying: boolean;
  } | null;
  updatedAtMs: number;
}

export interface RoomErrorEvent {
  code: string;
  message: string;
  roomCode?: string;
  mutedUntilMs?: number;
  strikes?: number;
}

export interface RoomJoinOptions {
  inviteKey?: string;
  isPrivate?: boolean;
  roomName?: string;
  showInPublicLobby?: boolean;
  allowEveryoneControl?: boolean;
  allowMemberRequests?: boolean;
  avatar?: string;
}

export interface RoomSettingsPatch {
  roomName?: string;
  isPrivate?: boolean;
  showInPublicLobby?: boolean;
  allowEveryoneControl?: boolean;
  allowMemberRequests?: boolean;
}

type SnapshotListener = (snapshot: RoomSnapshot) => void;
type StatusListener = (status: 'connecting' | 'connected' | 'fallback' | 'disconnected') => void;
type ErrorListener = (err: RoomErrorEvent) => void;
type LobbyListener = () => void;

const MEMBER_ID_KEY = 'zynova_room_member_id_v1';

export function getOrCreateRoomMemberId(): string {
  try {
    const existing = localStorage.getItem(MEMBER_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const next = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(MEMBER_ID_KEY, next);
    return next;
  } catch {
    return `u_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function normalizeRoomCode(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 18);
}

export function parseRoomInviteInput(raw: string): { code: string; inviteKey: string } | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('room=')) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://zynova-music.ai.studio/${trimmed.startsWith('?') ? trimmed : `?${trimmed}`}`;
      const u = new URL(normalized);
      const r = normalizeRoomCode(u.searchParams.get('room') || '');
      const k = (u.searchParams.get('key') || '').trim().slice(0, 64);
      if (r) return { code: r, inviteKey: k };
    } catch {
      // fall through
    }
  }
  const clean = normalizeRoomCode(trimmed);
  return clean ? { code: clean, inviteKey: '' } : null;
}

export function generateRandomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ZYN-${suffix}`;
}

export function toRoomTrackSnapshot(track?: Track | null): RoomTrackSnapshot | null {
  if (!track) return null;
  const safeAudio =
    track.audioUrl && !track.audioUrl.startsWith('blob:') ? track.audioUrl : undefined;
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    cover: track.cover || '',
    duration: Math.max(10, Math.round(track.duration || 180)),
    audioUrl: safeAudio,
    c1: track.c1,
    c2: track.c2,
  };
}

export function computeLiveRoomPosition(pb: RoomPlaybackState, serverOffsetMs = 0): number {
  if (!pb.track) return 0;
  if (!pb.isPlaying) return Math.max(0, Math.min(pb.track.duration || 9999, pb.positionSec || 0));
  const estNowServer = Date.now() + serverOffsetMs;
  const elapsed = Math.max(0, (estNowServer - (pb.updatedAtServerMs || estNowServer)) / 1000);
  return Math.max(0, Math.min(pb.track.duration || 9999, (pb.positionSec || 0) + elapsed));
}

export function buildWsRoomUrl(): string {
  const base = getApiBaseUrl();
  if (base && /^https?:\/\//i.test(base)) {
    return `${base.replace(/^http/i, 'ws').replace(/\/+$/, '')}/ws/rooms`;
  }
  if (typeof window !== 'undefined' && window.location?.host) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/rooms`;
  }
  return 'wss://zynova-music.ai.studio/ws/rooms';
}

function buildHttpRoomBase(): string {
  const base = getApiBaseUrl();
  if (base && /^https?:\/\//i.test(base)) {
    return `${base.replace(/\/+$/, '')}/api/rooms`;
  }
  return '/api/rooms';
}

export class ListenRoomClient {
  private ws: WebSocket | null = null;
  private pollTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private code = '';
  private inviteKey = '';
  private createOpts: RoomJoinOptions = {};
  private memberId = getOrCreateRoomMemberId();
  private memberName = 'Pendengar Zynova';
  private memberAvatar = '';
  private active = false;
  private joinSeq = 0;
  private reconnectAttempts = 0;
  private snapshotListeners = new Set<SnapshotListener>();
  private statusListeners = new Set<StatusListener>();
  private errorListeners = new Set<ErrorListener>();
  private lobbyListeners = new Set<LobbyListener>();
  private status: 'connecting' | 'connected' | 'fallback' | 'disconnected' = 'disconnected';
  public serverOffsetMs = 0;

  public onSnapshot(cb: SnapshotListener): () => void {
    this.snapshotListeners.add(cb);
    return () => {
      this.snapshotListeners.delete(cb);
    };
  }

  public onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  public onError(cb: ErrorListener): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  public onLobbyChange(cb: LobbyListener): () => void {
    this.lobbyListeners.add(cb);
    return () => {
      this.lobbyListeners.delete(cb);
    };
  }

  private emitError(err: RoomErrorEvent): void {
    this.errorListeners.forEach((fn) => fn(err));
  }

  private setStatus(next: 'connecting' | 'connected' | 'fallback' | 'disconnected'): void {
    if (this.status === next) return;
    this.status = next;
    this.statusListeners.forEach((fn) => fn(next));
  }

  private emitSnapshot(snap: RoomSnapshot): void {
    if (typeof snap.serverTimeMs === 'number') {
      this.serverOffsetMs = snap.serverTimeMs - Date.now();
    }
    if (snap.inviteKey) {
      this.inviteKey = snap.inviteKey;
    } else if (snap.isPrivate === false) {
      this.inviteKey = '';
    }
    this.snapshotListeners.forEach((fn) => fn(snap));
  }

  public join(code: string, name: string, opts?: RoomJoinOptions): void {
    const cleanCode = normalizeRoomCode(code) || 'ZYNOVA-2027';
    const cleanName = (name || 'Pendengar Zynova').trim().slice(0, 32) || 'Pendengar Zynova';
    const cleanKey = (opts?.inviteKey || '').trim().slice(0, 64);
    const cleanAvatar = (opts?.avatar || '').trim();
    if (
      this.active &&
      this.code === cleanCode &&
      this.memberName === cleanName &&
      (!cleanKey || this.inviteKey === cleanKey) &&
      (!cleanAvatar || this.memberAvatar === cleanAvatar) &&
      !opts?.roomName &&
      opts?.isPrivate === undefined &&
      opts?.showInPublicLobby === undefined &&
      opts?.allowEveryoneControl === undefined &&
      opts?.allowMemberRequests === undefined
    ) {
      return;
    }
    this.leave();
    this.joinSeq += 1;
    this.active = true;
    this.code = cleanCode;
    this.inviteKey = cleanKey;
    this.createOpts = {
      isPrivate: opts?.isPrivate,
      roomName: opts?.roomName,
      showInPublicLobby: opts?.showInPublicLobby,
      allowEveryoneControl: opts?.allowEveryoneControl,
      allowMemberRequests: opts?.allowMemberRequests,
    };
    this.memberName = cleanName;
    if (cleanAvatar) this.memberAvatar = cleanAvatar;
    this.reconnectAttempts = 0;
    this.setStatus('connecting');
    this.connectWs();
    void this.fetchRestSnapshot();
  }

  public leave(): void {
    this.joinSeq += 1;
    this.active = false;
    this.code = '';
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopFallbackPolling();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private connectWs(): void {
    if (!this.active || !this.code || typeof WebSocket === 'undefined') {
      this.startFallbackPolling();
      return;
    }
    try {
      const ws = new WebSocket(buildWsRoomUrl());
      this.ws = ws;

      ws.onopen = () => {
        if (!this.active || this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.stopFallbackPolling();
        this.setStatus('connected');
        ws.send(
          JSON.stringify({
            type: 'join',
            code: this.code,
            memberId: this.memberId,
            name: this.memberName,
            avatar: this.memberAvatar || undefined,
            inviteKey: this.inviteKey || undefined,
            isPrivate: this.createOpts.isPrivate,
            roomName: this.createOpts.roomName,
            showInPublicLobby: this.createOpts.showInPublicLobby,
            allowEveryoneControl: this.createOpts.allowEveryoneControl,
            allowMemberRequests: this.createOpts.allowMemberRequests,
          })
        );
      };

      ws.onmessage = (ev) => {
        if (!this.active || this.ws !== ws) return;
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg.type === 'snapshot' && msg.room) {
            const incoming = msg.room as RoomSnapshot;
            if (normalizeRoomCode(incoming.code) !== this.code) return;
            this.emitSnapshot(incoming);
          } else if (msg.type === 'lobby_changed') {
            this.lobbyListeners.forEach((fn) => fn());
          } else if (msg.type === 'error') {
            if (msg.roomCode && normalizeRoomCode(String(msg.roomCode)) !== this.code) return;
            this.emitError({
              code: String(msg.code || 'ERROR'),
              message: String(msg.message || 'Gagal terhubung ke ruang'),
              roomCode: typeof msg.roomCode === 'string' ? msg.roomCode : undefined,
              mutedUntilMs: typeof msg.mutedUntilMs === 'number' ? msg.mutedUntilMs : undefined,
              strikes: typeof msg.strikes === 'number' ? msg.strikes : undefined,
            });
          }
        } catch {
          // ignore
        }
      };

      const scheduleFallback = () => {
        if (!this.active || this.ws !== ws) return;
        this.ws = null;
        this.setStatus('fallback');
        this.startFallbackPolling();
        const delay = Math.min(12000, 1800 * Math.pow(1.6, this.reconnectAttempts++));
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          if (this.active) this.connectWs();
        }, delay);
      };

      ws.onclose = scheduleFallback;
      ws.onerror = scheduleFallback;
    } catch {
      this.setStatus('fallback');
      this.startFallbackPolling();
    }
  }

  private startFallbackPolling(): void {
    if (this.pollTimer !== null) return;
    void this.fetchRestSnapshot();
    this.pollTimer = window.setInterval(() => {
      if (this.active) void this.fetchRestSnapshot();
    }, 3000);
  }

  private stopFallbackPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public async fetchPublicRooms(): Promise<PublicRoomSummary[]> {
    try {
      const res = await fetch(`${buildHttpRoomBase()}/public`, {
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.rooms) ? (data.rooms as PublicRoomSummary[]) : [];
    } catch {
      return [];
    }
  }

  public async updateSettings(patch: RoomSettingsPatch): Promise<boolean> {
    if (!this.code) return false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'updateSettings', ...patch }));
      return true;
    }
    try {
      const res = await fetch(`${buildHttpRoomBase()}/${encodeURIComponent(this.code)}/settings`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: this.memberId,
          inviteKey: this.inviteKey || undefined,
          ...patch,
        }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.room) this.emitSnapshot(data.room as RoomSnapshot);
      return true;
    } catch {
      return false;
    }
  }

  public async setPrivacy(isPrivate: boolean): Promise<boolean> {
    return this.updateSettings({ isPrivate });
  }

  public async requestTrack(track: Track | RoomTrackSnapshot): Promise<boolean> {
    if (!this.code) return false;
    const trackSnap = 'synth' in track ? toRoomTrackSnapshot(track) : track;
    if (!trackSnap) return false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'requestTrack',
          code: this.code,
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          track: trackSnap,
        })
      );
      return true;
    }
    try {
      const res = await fetch(`${buildHttpRoomBase()}/${encodeURIComponent(this.code)}/requests`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          inviteKey: this.inviteKey || undefined,
          track: trackSnap,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        this.emitError({
          code: String(err?.code || 'REQUEST_FAILED'),
          message: String(err?.error || 'Gagal mengirim permintaan lagu'),
          roomCode: this.code,
        });
        return false;
      }
      const data = await res.json();
      if (data?.room) this.emitSnapshot(data.room as RoomSnapshot);
      return true;
    } catch {
      return false;
    }
  }

  public async resolveRequest(reqId: string, action: 'accept' | 'reject'): Promise<boolean> {
    if (!this.code || !reqId) return false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'resolveRequest',
          reqId,
          action,
          name: this.memberName,
        })
      );
      return true;
    }
    try {
      const res = await fetch(
        `${buildHttpRoomBase()}/${encodeURIComponent(this.code)}/requests/${encodeURIComponent(reqId)}/resolve`,
        {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId: this.memberId,
            name: this.memberName,
            inviteKey: this.inviteKey || undefined,
            action,
          }),
        }
      );
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.room) this.emitSnapshot(data.room as RoomSnapshot);
      return true;
    } catch {
      return false;
    }
  }

  private async fetchRestSnapshot(): Promise<void> {
    if (!this.code) return;
    const seq = this.joinSeq;
    const targetCode = this.code;
    try {
      const params = new URLSearchParams({
        memberId: this.memberId,
        name: this.memberName,
      });
      if (this.inviteKey) params.set('key', this.inviteKey);
      if (this.createOpts.isPrivate) params.set('isPrivate', '1');
      if (this.createOpts.roomName) params.set('roomName', this.createOpts.roomName);
      if (this.createOpts.showInPublicLobby === false) params.set('showInPublicLobby', '0');
      if (this.createOpts.allowEveryoneControl === false) params.set('allowEveryoneControl', '0');
      if (this.createOpts.allowMemberRequests === false) params.set('allowMemberRequests', '0');
      const url = `${buildHttpRoomBase()}/${encodeURIComponent(targetCode)}?${params.toString()}`;
      const res = await fetch(url, { credentials: 'omit', cache: 'no-store' });
      if (seq !== this.joinSeq || !this.active || this.code !== targetCode) return;
      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        if (seq !== this.joinSeq || !this.active || this.code !== targetCode) return;
        this.emitError({
          code: String(errData?.code || 'PRIVATE_ROOM'),
          message: String(errData?.error || 'Ruang ini privat. Masuk menggunakan tautan undangan atau QR.'),
          roomCode: targetCode,
        });
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (seq !== this.joinSeq || !this.active || this.code !== targetCode) return;
      if (data?.room && normalizeRoomCode(String(data.room.code || '')) === targetCode) {
        this.emitSnapshot(data.room as RoomSnapshot);
      }
    } catch {
      // ignore transient network failure
    }
  }

  public async sendMessage(text: string, kind: 'chat' | 'reaction' = 'chat'): Promise<boolean> {
    const clean = (text || '').trim().slice(0, 280);
    if (!clean || !this.code) return false;
    const msgId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'chat',
          id: msgId,
          code: this.code,
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          inviteKey: this.inviteKey || undefined,
          text: clean,
          kind,
        })
      );
      return true;
    }

    try {
      const res = await fetch(`${buildHttpRoomBase()}/${encodeURIComponent(this.code)}/messages`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgId,
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          inviteKey: this.inviteKey || undefined,
          text: clean,
          kind,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err?.error) {
          this.emitError({
            code: String(err?.code || 'MODERATION'),
            message: String(err.error),
            roomCode: this.code,
            mutedUntilMs: typeof err?.mutedUntilMs === 'number' ? err.mutedUntilMs : undefined,
            strikes: typeof err?.strikes === 'number' ? err.strikes : undefined,
          });
        }
        return false;
      }
      const data = await res.json();
      if (data?.room) this.emitSnapshot(data.room as RoomSnapshot);
      return true;
    } catch {
      return false;
    }
  }

  public async syncPlayback(payload: {
    track?: Track | RoomTrackSnapshot | null;
    isPlaying: boolean;
    positionSec: number;
  }): Promise<boolean> {
    if (!this.code) return false;
    const trackSnap =
      payload.track && 'synth' in payload.track
        ? toRoomTrackSnapshot(payload.track)
        : (payload.track as RoomTrackSnapshot | null) || null;
    const safePos = Math.max(0, Number(payload.positionSec) || 0);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'sync',
          code: this.code,
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          inviteKey: this.inviteKey || undefined,
          track: trackSnap,
          isPlaying: Boolean(payload.isPlaying),
          positionSec: safePos,
        })
      );
      return true;
    }

    try {
      const res = await fetch(`${buildHttpRoomBase()}/${encodeURIComponent(this.code)}/sync`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: this.memberId,
          name: this.memberName,
          avatar: this.memberAvatar || undefined,
          inviteKey: this.inviteKey || undefined,
          track: trackSnap,
          isPlaying: Boolean(payload.isPlaying),
          positionSec: safePos,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err?.error) {
          this.emitError({
            code: String(err?.code || 'SYNC_DENIED'),
            message: String(err.error),
            roomCode: this.code,
          });
        }
        return false;
      }
      const data = await res.json();
      if (data?.room) this.emitSnapshot(data.room as RoomSnapshot);
      return true;
    } catch {
      return false;
    }
  }

  public getMemberId(): string {
    return this.memberId;
  }

  public getCurrentCode(): string {
    return this.code;
  }

  public getInviteKey(): string {
    return this.inviteKey;
  }

  public isCurrentRoom(code: string): boolean {
    return this.active && this.code === normalizeRoomCode(code);
  }
}

export const listenRoomClient = new ListenRoomClient();
