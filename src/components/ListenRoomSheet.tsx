import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Music2,
  Pause,
  Play,
  Radio,
  Send,
  Share2,
  Users,
} from 'lucide-react';
import { formatTime } from '../data';
import {
  computeLiveRoomPosition,
  generateRandomRoomCode,
  listenRoomClient,
  normalizeRoomCode,
  RoomSnapshot,
  RoomTrackSnapshot,
} from '../services/listenRoomClient';
import { ZYNOVA_SHARED_APP_ORIGIN } from '../services/playlistShare';
import { Track } from '../types';

interface ListenRoomSheetProps {
  roomCode: string;
  onChangeRoomCode: (nextCode: string) => void;
  snapshot: RoomSnapshot | null;
  connStatus: 'connecting' | 'connected' | 'fallback' | 'disconnected';
  autoSync: boolean;
  onToggleAutoSync: () => void;
  currentTrack?: Track;
  isPlaying: boolean;
  currentTime: number;
  profileName: string;
  onFollowRoomTrack: (track: RoomTrackSnapshot, posSec: number, isPlaying: boolean) => void;
  onBroadcastCurrentTrack: () => void;
  onSendMessage: (text: string, kind?: 'chat' | 'reaction') => Promise<boolean>;
  onToast: (msg: string) => void;
}

const QUICK_REACTIONS = ['🔥', '❤️', '🎵', '👏', '✨'];

export function ListenRoomSheet({
  roomCode,
  onChangeRoomCode,
  snapshot,
  connStatus,
  autoSync,
  onToggleAutoSync,
  currentTrack,
  isPlaying,
  currentTime,
  profileName,
  onFollowRoomTrack,
  onBroadcastCurrentTrack,
  onSendMessage,
  onToast,
}: ListenRoomSheetProps) {
  const [codeInput, setCodeInput] = useState(roomCode);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [livePosSec, setLivePosSec] = useState(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const myId = listenRoomClient.getMemberId();

  useEffect(() => {
    setCodeInput(roomCode);
  }, [roomCode]);

  useEffect(() => {
    const tick = () => {
      if (!snapshot?.playback?.track) {
        setLivePosSec(0);
        return;
      }
      setLivePosSec(computeLiveRoomPosition(snapshot.playback, listenRoomClient.serverOffsetMs));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [snapshot?.playback]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [snapshot?.messages?.length]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRoomCode(codeInput);
    if (!clean) {
      onToast('Masukkan kode ruang yang valid');
      return;
    }
    onChangeRoomCode(clean);
    onToast(`Bergabung ke ruang ${clean}`);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sending) return;
    setSending(true);
    setChatInput('');
    const ok = await onSendMessage(text, 'chat');
    if (!ok) {
      setChatInput(text);
      onToast('Gagal mengirim pesan — cek koneksi server');
    }
    setSending(false);
  };

  const handleShare = () => {
    const link = `${ZYNOVA_SHARED_APP_ORIGIN}/?room=${encodeURIComponent(roomCode)}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    onToast(`Tautan ruang ${roomCode} disalin`);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const roomTrack = snapshot?.playback?.track || null;
  const members = snapshot?.members || [];
  const messages = snapshot?.messages || [];

  const statusText =
    connStatus === 'connected'
      ? 'Terhubung live'
      : connStatus === 'fallback'
      ? 'Mode sinkron HTTP'
      : connStatus === 'connecting'
      ? 'Menghubungkan...'
      : 'Terputus';

  return (
    <div className="space-y-3.5 max-h-[76vh] flex flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-[var(--text-primary)] leading-tight">
            Dengar Bersama
          </h3>
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {statusText} · {members.length || 1} pendengar · {profileName}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleShare}
            className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--text-primary)] cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-[#1ed760]" /> : <Share2 className="w-3 h-3" />}
            <span>Bagikan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(roomCode).catch(() => {});
              onToast(`Kode ${roomCode} disalin`);
            }}
            aria-label="Salin kode ruang"
            className="tap-press w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Room Code Switcher / Create */}
      <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          placeholder="KODE RUANG"
          maxLength={18}
          className="flex-1 min-w-0 bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs font-bold tracking-wider text-[var(--text-primary)] uppercase outline-none focus:border-[#1ed760]"
        />
        <button
          type="submit"
          className="tap-press px-3 py-2 rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          Gabung
        </button>
        <button
          type="button"
          onClick={() => {
            const next = generateRandomRoomCode();
            onChangeRoomCode(next);
            onToast(`Ruang baru dibuat: ${next}`);
          }}
          className="tap-press px-3 py-2 rounded-xl bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer whitespace-nowrap"
        >
          Baru
        </button>
      </form>

      {/* Active Listeners Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[var(--text-secondary)] shrink-0 mr-1">
          <Users className="w-3 h-3" />
          <span>Aktif:</span>
        </span>
        {members.length === 0 ? (
          <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[10.5px] font-semibold text-[var(--text-primary)] shrink-0">
            {profileName} (Kamu)
          </span>
        ) : (
          members.map((m) => (
            <span
              key={m.id}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-semibold shrink-0 border ${
                m.id === myId
                  ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/35'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]'
              }`}
            >
              {m.isHost && <Crown className="w-2.5 h-2.5 text-amber-400" />}
              <span className="truncate max-w-[110px]">
                {m.name}
                {m.id === myId ? ' (Kamu)' : ''}
              </span>
            </span>
          ))
        )}
      </div>

      {/* Synced Now Playing Card */}
      <div className="rounded-2xl p-3 bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-2.5">
        <div className="flex items-center gap-3">
          {roomTrack?.cover ? (
            <img
              src={roomTrack.cover}
              alt={roomTrack.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
              <Music2 className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#1ed760]">
              {roomTrack ? 'Diputar di Ruang' : 'Belum Ada Lagu di Ruang'}
            </div>
            <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
              {roomTrack ? roomTrack.title : currentTrack ? currentTrack.title : 'Pilih lagu untuk mulai'}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
              {roomTrack
                ? `${roomTrack.artist} · ${formatTime(livePosSec)} / ${formatTime(roomTrack.duration)}`
                : currentTrack
                ? `${currentTrack.artist} · ${formatTime(currentTime)}`
                : 'Belum ada lagu aktif'}
            </div>
          </div>
          {roomTrack && (
            <span className="w-7 h-7 rounded-full bg-[#1ed760]/15 text-[#1ed760] flex items-center justify-center shrink-0">
              {snapshot?.playback?.isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {roomTrack && (
            <button
              type="button"
              onClick={() =>
                onFollowRoomTrack(
                  roomTrack,
                  livePosSec,
                  Boolean(snapshot?.playback?.isPlaying)
                )
              }
              className="tap-press flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Ikuti Lagu Ruang</span>
            </button>
          )}
          <button
            type="button"
            disabled={!currentTrack}
            onClick={onBroadcastCurrentTrack}
            className="tap-press flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[11px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>{isPlaying ? 'Siarkan Lagu Saya' : 'Bagikan Lagu Ini'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleAutoSync}
            className={`tap-press px-2.5 py-2 rounded-full text-[10.5px] font-bold border cursor-pointer whitespace-nowrap ${
              autoSync
                ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/35'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            Auto {autoSync ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Live Chat & Comments Feed */}
      <div className="flex-1 min-h-[160px] max-h-[240px] overflow-y-auto no-scrollbar rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3 space-y-2">
        {messages.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Belum ada obrolan di ruang {roomCode}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Bagikan kode ruang ke teman untuk dengar bareng &amp; ngobrol langsung.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.kind === 'system') {
              return (
                <div
                  key={msg.id}
                  className="text-center text-[10.5px] text-[var(--text-secondary)] py-0.5"
                >
                  {msg.text}
                </div>
              );
            }
            const isMine = msg.senderId === myId;
            if (msg.kind === 'reaction') {
              return (
                <div
                  key={msg.id}
                  className={`flex items-center gap-1.5 text-[11px] ${
                    isMine ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <span className="text-[var(--text-secondary)]">{msg.senderName}</span>
                  <span className="text-lg leading-none">{msg.text}</span>
                </div>
              );
            }
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-0.5 px-1">
                  <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                    {isMine ? 'Kamu' : msg.senderName}
                  </span>
                  <span className="text-[9.5px] text-[var(--text-muted)] tabular-nums">
                    {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] px-3 py-2 rounded-2xl text-[12.5px] leading-snug break-words ${
                    isMine
                      ? 'bg-[#1ed760] text-[#051b0c] font-medium rounded-tr-sm'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-tl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Quick emoji reactions + Chat input */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => void onSendMessage(emoji, 'reaction')}
              className="tap-press px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm cursor-pointer hover:border-[#1ed760]/50"
            >
              {emoji}
            </button>
          ))}
        </div>
        <form onSubmit={handleSend} className="flex items-center gap-2">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ketik pesan atau komentar..."
            maxLength={280}
            className="flex-1 min-w-0 bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-full px-4 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[#1ed760]"
          />
          <button
            type="submit"
            disabled={!chatInput.trim() || sending}
            aria-label="Kirim pesan"
            className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
