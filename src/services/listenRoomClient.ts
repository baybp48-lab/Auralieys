import { Track } from '../types';
import { getApiBaseUrl } from './apiConfig';

export interface RoomMember {
  id: string;
  name: string;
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
  text: string;
  kind: 'chat' | 'system' | 'reaction';
  createdAt: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  members: RoomMember[];
  playback: RoomPlaybackState;
  messages: RoomChatMessage[];
  serverTimeMs: number;
}

type SnapshotListener = (snapshot: RoomSnapshot) => void;
type StatusListener = (status: 'connecting' | 'connected' | 'fallback' | 'disconnected') => void;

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
  // Don't broadcast ephemeral blob URLs across devices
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

function buildWsRoomUrl(): string {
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
  private memberId = getOrCreateRoomMemberId();
  private memberName = 'Pendengar Zynova';
  private active = false;
  private reconnectAttempts = 0;
  private snapshotListeners = new Set<SnapshotListener>();
  private statusListeners = new Set<StatusListener>();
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

  private setStatus(next: 'connecting' | 'connected' | 'fallback' | 'disconnected'): void {
    if (this.status === next) return;
    this.status = next;
    this.statusListeners.forEach((fn) => fn(next));
  }

  private emitSnapshot(snap: RoomSnapshot): void {
    if (typeof snap.serverTimeMs === 'number') {
      this.serverOffsetMs = snap.serverTimeMs - Date.now();
    }
    this.snapshotListeners.forEach((fn) => fn(snap));
  }

  public join(code: string, name: string): void {
    const cleanCode = normalizeRoomCode(code) || 'ZYNOVA-2027';
    const cleanName = (name || 'Pendengar Zynova').trim().slice(0, 32) || 'Pendengar Zynova';
    if (this.active && this.code === cleanCode && this.memberName === cleanName) {
      return;
    }
    this.leave();
    this.active = true;
    this.code = cleanCode;
    this.memberName = cleanName;
    this.reconnectAttempts = 0;
    this.setStatus('connecting');
    this.connectWs();
    // Load initial snapshot quickly over HTTP so UI populates instantly even while WS handshakes
    void this.fetchRestSnapshot();
  }

  public leave(): void {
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
          })
        );
      };

      ws.onmessage = (ev) => {
        if (!this.active || this.ws !== ws) return;
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg.type === 'snapshot' && msg.room) {
            this.emitSnapshot(msg.room as RoomSnapshot);
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        if (!this.active || this.ws !== ws) return;
        this.startFallbackPolling();
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (!this.active) return;
        this.startFallbackPolling();
        this.reconnectAttempts = Math.min(6, this.reconnectAttempts + 1);
        const delayMs = Math.min(12000, 1500 * this.reconnectAttempts);
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          if (this.active) this.connectWs();
        }, delayMs);
      };
    } catch {
      this.startFallbackPolling();
    }
  }

  private startFallbackPolling(): void {
    if (!this.active) return;
    if (this.status !== 'connected') this.setStatus('fallback');
    if (this.pollTimer !== null) return;
    this.pollTimer = window.setInterval(() => {
      if (!this.active || !this.code) return;
      void this.fetchRestSnapshot();
    }, 3000);
  }

  private stopFallbackPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async fetchRestSnapshot(): Promise<void> {
    if (!this.code) return;
    try {
      const url = `${buildHttpRoomBase()}/${encodeURIComponent(this.code)}?memberId=${encodeURIComponent(
        this.memberId
      )}&name=${encodeURIComponent(this.memberName)}`;
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.room && this.active) {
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
          text: clean,
          kind,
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
          track: trackSnap,
          isPlaying: Boolean(payload.isPlaying),
          positionSec: safePos,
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

  public getMemberId(): string {
    return this.memberId;
  }

  public getCurrentCode(): string {
    return this.code;
  }
}

export const listenRoomClient = new ListenRoomClient();
