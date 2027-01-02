import { useEffect, useRef, useState } from 'react';
import {
  Flag,
  ImagePlus,
  Loader2,
  Lock,
  Radio,
  Send,
  ShieldAlert,
  Smile,
  Trash2,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GLOBAL_STICKER_MAP,
  GLOBAL_STICKERS,
  globalChatClient,
  GlobalChatMessage,
  GlobalChatRoomShare,
  GlobalMuteStatus,
  resolveGlobalMediaUrl,
} from '../services/globalChatClient';
import { compressImageFileToDataUrl, fileToDataUrl } from '../utils/imageCompress';

interface GlobalChatSheetProps {
  profileName: string;
  profileAvatar?: string;
  currentRoom?: GlobalChatRoomShare | null;
  embedded?: boolean;
  onOnlineCountChange?: (count: number) => void;
  onJoinSharedRoom: (code: string, inviteKey?: string) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_RULES = [
  'Dilarang promosi judi online, slot, taruhan, atau pinjol ilegal.',
  'Dilarang spam pesan berulang atau menyebar tautan mencurigakan/promosi tanpa izin.',
  'Dilarang menghina, merundung, memfitnah, atau menggunakan kata kasar & SARA.',
  'Dilarang mengirim gambar/video pornografi, kekerasan, atau konten berbahaya.',
  'Saling menghormati sesama pendengar agar obrolan Zynova tetap nyaman.',
];

const LOCAL_MUTED_KEY = 'zynova_global_local_muted_v1';
const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
const MAX_GIF_BYTES = 3 * 1024 * 1024;

function inferImageMime(file: File): string {
  const t = (file.type || '').toLowerCase();
  if (t.startsWith('image/')) return t;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function inferVideoMime(file: File): 'video/mp4' | 'video/webm' | null {
  const t = (file.type || '').toLowerCase().split(';')[0].trim();
  if (t === 'video/webm') return 'video/webm';
  if (t === 'video/mp4' || t === 'video/quicktime' || t === 'video/x-m4v' || t === 'video/3gpp') {
    return 'video/mp4';
  }
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mp4') || name.endsWith('.mov') || name.endsWith('.m4v') || name.endsWith('.3gp')) {
    return 'video/mp4';
  }
  return null;
}

function extractDataUrlMime(dataUrl: string, fallback: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i);
  return match?.[1]?.toLowerCase() || fallback;
}

interface PendingMediaAttachment {
  kind: 'image' | 'video';
  file: File;
  previewUrl: string;
  mime: string;
  fileName: string;
  sizeBytes: number;
  uploaded?: { mediaUrl: string; mediaMime: string };
}

export function GlobalChatSheet({
  profileName,
  profileAvatar,
  currentRoom,
  embedded = false,
  onOnlineCountChange,
  onJoinSharedRoom,
  onToast,
}: GlobalChatSheetProps) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [rules, setRules] = useState<string[]>(DEFAULT_RULES);
  const [muteStatus, setMuteStatus] = useState<GlobalMuteStatus>({
    muted: false,
    mutedUntilMs: 0,
    strikes: 0,
    reason: '',
  });
  const [showRules, setShowRules] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingMediaAttachment | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; caption?: string } | null>(null);
  const [localMutedIds, setLocalMutedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_MUTED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const vidInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const onToastRef = useRef(onToast);
  const onOnlineCountChangeRef = useRef(onOnlineCountChange);
  onToastRef.current = onToast;
  onOnlineCountChangeRef.current = onOnlineCountChange;
  const myId = globalChatClient.getMemberId();

  useEffect(() => {
    const unsubMsgs = globalChatClient.onMessages(setMessages);
    const unsubOnline = globalChatClient.onOnlineCount((count) => {
      setOnlineCount(count);
      onOnlineCountChangeRef.current?.(count);
    });
    const unsubRules = globalChatClient.onRules((r) => {
      if (r.length > 0) setRules(r);
    });
    const unsubMute = globalChatClient.onMute(setMuteStatus);
    const unsubErr = globalChatClient.onError((err) => {
      onToastRef.current(err.message);
    });
    globalChatClient.connect(profileName, profileAvatar);
    return () => {
      unsubMsgs();
      unsubOnline();
      unsubRules();
      unsubMute();
      unsubErr();
      globalChatClient.disconnect();
    };
  }, [profileName, profileAvatar]);

  useEffect(() => {
    if (!muteStatus.muted || muteStatus.mutedUntilMs <= Date.now()) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(t);
  }, [muteStatus.muted, muteStatus.mutedUntilMs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    pendingPreviewUrlRef.current = pendingMedia?.previewUrl || null;
  }, [pendingMedia?.previewUrl]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      }
    };
  }, []);

  const isMutedNow = muteStatus.muted && muteStatus.mutedUntilMs > nowMs;
  const muteRemainingMins = isMutedNow
    ? Math.max(1, Math.ceil((muteStatus.mutedUntilMs - nowMs) / 60000))
    : 0;

  const toggleLocalMute = (senderId: string, senderName: string) => {
    setLocalMutedIds((prev) => {
      const exists = prev.includes(senderId);
      const next = exists ? prev.filter((id) => id !== senderId) : [...prev, senderId];
      try {
        localStorage.setItem(LOCAL_MUTED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      onToast(exists ? `${senderName} tidak lagi dibisukan` : `${senderName} dibisukan di perangkatmu`);
      return next;
    });
  };

  const clearPendingMedia = () => {
    setPendingMedia((prev) => {
      if (prev?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
  };

  const stagePendingMedia = (next: PendingMediaAttachment) => {
    setPendingMedia((prev) => {
      if (prev?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return next;
    });
    window.setTimeout(() => textInputRef.current?.focus(), 60);
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textInput.trim();
    if ((!clean && !pendingMedia) || sending || uploading || isMutedNow) return;
    setShowStickers(false);

    if (!pendingMedia) {
      setSending(true);
      setTextInput('');
      try {
        const res = await globalChatClient.sendMessage({ kind: 'text', text: clean });
        if (!res.ok) {
          onToast(res.error || 'Pesan tidak terkirim');
          if (res.error && !res.error.includes('dihapus otomatis')) {
            setTextInput(clean);
          }
        }
      } finally {
        setSending(false);
      }
      return;
    }

    const draft = pendingMedia;
    setSending(true);
    try {
      let uploaded = draft.uploaded;
      if (!uploaded) {
        setUploading(true);
        let dataUrl: string;
        let uploadMime: string;
        if (draft.kind === 'image') {
          if (draft.mime === 'image/gif' && draft.file.size <= MAX_GIF_BYTES) {
            dataUrl = await fileToDataUrl(draft.file);
            uploadMime = 'image/gif';
          } else {
            dataUrl = await compressImageFileToDataUrl(draft.file, {
              size: 960,
              cropSquare: false,
              quality: 0.82,
              mimeType: 'image/webp',
              maxDataUrlBytes: 1_200_000,
            });
            uploadMime = extractDataUrlMime(dataUrl, 'image/jpeg');
          }
        } else {
          dataUrl = await fileToDataUrl(draft.file);
          uploadMime = draft.mime;
        }
        const up = await globalChatClient.uploadMedia(dataUrl, uploadMime);
        setUploading(false);
        if (!up.ok || !up.mediaUrl) {
          onToast(up.error || `Gagal mengunggah ${draft.kind === 'video' ? 'video' : 'foto'}`);
          return;
        }
        uploaded = { mediaUrl: up.mediaUrl, mediaMime: up.mediaMime || uploadMime };
        setPendingMedia((cur) => (cur && cur.file === draft.file ? { ...cur, uploaded } : cur));
      }

      const res = await globalChatClient.sendMessage({
        kind: draft.kind,
        text: clean || undefined,
        mediaUrl: uploaded.mediaUrl,
        mediaMime: uploaded.mediaMime,
      });
      if (!res.ok) {
        onToast(res.error || `Gagal mengirim ${draft.kind === 'video' ? 'video' : 'foto'}`);
        if (res.error && res.error.includes('dihapus otomatis')) {
          setTextInput('');
        }
        return;
      }

      clearPendingMedia();
      setTextInput('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses media');
    } finally {
      setUploading(false);
      setSending(false);
    }
  };

  const handleSendSticker = async (stickerId: string) => {
    if (isMutedNow || sending) return;
    setShowStickers(false);
    setSending(true);
    try {
      const res = await globalChatClient.sendMessage({ kind: 'sticker', stickerId });
      if (!res.ok) onToast(res.error || 'Gagal mengirim stiker');
    } finally {
      setSending(false);
    }
  };

  const handleImagePick = async (file?: File | null) => {
    if (!file || uploading || sending || isMutedNow) return;
    setShowStickers(false);
    const detectedMime = inferImageMime(file);
    if (!detectedMime.startsWith('image/')) {
      onToast('Pilih file foto yang valid (JPG, PNG, WebP, atau GIF).');
      if (imgInputRef.current) imgInputRef.current.value = '';
      return;
    }
    try {
      const previewUrl =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : await fileToDataUrl(file);
      stagePendingMedia({
        kind: 'image',
        file,
        previewUrl,
        mime: detectedMime,
        fileName: file.name || 'Foto',
        sizeBytes: file.size,
      });
    } catch {
      onToast('Gagal membuka preview foto.');
    } finally {
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleVideoPick = async (file?: File | null) => {
    if (!file || uploading || sending || isMutedNow) return;
    setShowStickers(false);
    if (file.size > MAX_VIDEO_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      onToast(`Video terlalu besar (${mb} MB). Maksimal 8 MB agar ringan dikirim.`);
      if (vidInputRef.current) vidInputRef.current.value = '';
      return;
    }
    const allowedMime = inferVideoMime(file);
    if (!allowedMime) {
      onToast('Format video belum didukung. Gunakan MP4, MOV, atau WebM.');
      if (vidInputRef.current) vidInputRef.current.value = '';
      return;
    }
    try {
      const previewUrl =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : await fileToDataUrl(file);
      stagePendingMedia({
        kind: 'video',
        file,
        previewUrl,
        mime: allowedMime,
        fileName: file.name || 'Video',
        sizeBytes: file.size,
      });
    } catch {
      onToast('Gagal membuka preview video.');
    } finally {
      if (vidInputRef.current) vidInputRef.current.value = '';
    }
  };

  const handleShareRoom = async () => {
    if (!currentRoom || isMutedNow || sending) {
      onToast('Buka atau buat ruang Dengar Bersama dulu');
      return;
    }
    setSending(true);
    try {
      const res = await globalChatClient.sendMessage({
        kind: 'room_share',
        text: `Yuk gabung dengar bareng di "${currentRoom.roomName}"!`,
        roomShare: currentRoom,
      });
      if (res.ok) {
        onToast('Undangan ruang dibagikan ke Obrolan Umum');
      } else {
        onToast(res.error || 'Gagal membagikan ruang');
      }
    } finally {
      setSending(false);
    }
  };

  const visibleMessages = messages.filter((m) => !localMutedIds.includes(m.senderId));

  return (
    <div className={`flex flex-col ${embedded ? 'flex-1 min-h-0 h-full overflow-hidden' : 'max-h-[82vh] space-y-2.5'}`}>
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        className="sr-only fixed -top-20 -left-20 w-px h-px opacity-0 pointer-events-none"
        onChange={(e) => void handleImagePick(e.target.files?.[0])}
      />
      <input
        ref={vidInputRef}
        type="file"
        accept="video/*"
        className="sr-only fixed -top-20 -left-20 w-px h-px opacity-0 pointer-events-none"
        onChange={(e) => void handleVideoPick(e.target.files?.[0])}
      />

      {/* Lightbox Preview for Images */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            aria-label="Tutup preview foto"
            className="tap-press absolute top-[calc(env(safe-area-inset-top,0px)+16px)] right-4 w-10 h-10 rounded-full bg-white/15 border border-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImage.url}
            alt={previewImage.caption || 'Preview foto'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] max-w-[94vw] rounded-2xl object-contain shadow-2xl border border-white/10"
          />
          {previewImage.caption && (
            <p className="mt-3 text-xs text-zinc-200 text-center max-w-md px-3">
              {previewImage.caption}
            </p>
          )}
        </div>
      )}

      {/* Top info bar + collapsible rules + mute notice */}
      <div className={`shrink-0 space-y-2.5 ${embedded ? 'px-4 pt-3 pb-2' : ''}`}>
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/[0.045] border border-white/[0.08] px-3 py-2.5 backdrop-blur-xl">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {!embedded && (
                <h3 className="text-[15px] font-extrabold text-white leading-tight">
                  Obrolan Umum
                </h3>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1ed760]/15 border border-[#1ed760]/35 text-[#1ed760] text-[10px] font-bold tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760] animate-pulse" />
                <Users className="w-2.5 h-2.5" />
                {onlineCount} online
              </span>
            </div>
            <p className="text-[10.5px] text-zinc-300/80 mt-0.5 truncate">
              Stiker, foto, video (maks 8 MB) &amp; bagikan ruang
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className={`tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 transition-colors ${
              showRules
                ? 'bg-amber-400 text-[#1b1200] border-amber-300'
                : 'bg-amber-500/12 border-amber-400/30 text-amber-300'
            }`}
          >
            <ShieldAlert className="w-3 h-3" />
            <span>Aturan</span>
          </button>
        </div>

        {/* Rules Collapsible Card */}
        {showRules && (
          <div className="rounded-2xl p-3 bg-amber-500/[0.1] border border-amber-400/30 backdrop-blur-xl space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-amber-200 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Aturan Obrolan Umum Zynova
              </span>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="text-amber-200/70 hover:text-amber-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="space-y-1 text-[10.5px] text-amber-100/90 list-disc pl-4 leading-snug">
              {rules.map((rule, i) => (
                <li key={i}>{rule}</li>
              ))}
            </ul>
            <p className="text-[10px] text-amber-200/80 pt-0.5">
              Pesan pelanggar akan <strong>dihapus otomatis</strong>. Pelanggaran berulang membuat akun dibisukan (15 menit / 24 jam).
            </p>
          </div>
        )}

        {/* Muted Account Notice */}
        {isMutedNow && (
          <div className="flex items-start gap-2 rounded-2xl px-3 py-2.5 bg-red-500/15 border border-red-400/35 text-red-100 text-[11px] leading-snug">
            <VolumeX className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
            <div className="min-w-0 flex-1">
              <span className="font-bold">Akun dibisukan sementara ({muteRemainingMins} menit lagi).</span>{' '}
              {muteStatus.reason || 'Melanggar aturan obrolan.'}
            </div>
          </div>
        )}
      </div>

      {/* Messages Feed */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2.5 ${
          embedded
            ? 'px-4 py-3'
            : 'min-h-[210px] max-h-[340px] rounded-2xl bg-black/28 backdrop-blur-xl border border-white/[0.08] p-3'
        }`}
      >
        {visibleMessages.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-5">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center mb-2.5">
              <Users className="w-5 h-5 text-sky-300" />
            </div>
            <p className="text-xs font-bold text-white/90">
              Belum ada pesan di Obrolan Umum
            </p>
            <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
              Mulai sapa pendengar lain, kirim stiker, foto, video, atau bagikan ruang Dengar Bersama!
            </p>
          </div>
        ) : (
          visibleMessages.map((m) => {
            const isMine = m.senderId === myId;
            const sticker = m.stickerId ? GLOBAL_STICKER_MAP.get(m.stickerId) : undefined;
            const resolvedMedia = resolveGlobalMediaUrl(m.mediaUrl);
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-0.5 px-1">
                  {m.senderAvatar && !isMine ? (
                    <img
                      src={m.senderAvatar}
                      alt=""
                      className="w-4 h-4 rounded-full object-cover border border-white/15"
                    />
                  ) : null}
                  <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                    {isMine ? 'Kamu' : m.senderName}
                  </span>
                  <span className="text-[9.5px] text-[var(--text-muted)] tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {isMine ? (
                    <button
                      type="button"
                      onClick={() => void globalChatClient.deleteMessage(m.id)}
                      aria-label="Hapus pesan"
                      className="text-[var(--text-muted)] hover:text-red-400 cursor-pointer ml-0.5"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void globalChatClient.reportMessage(m.id).then((r) => {
                            if (r.deleted) onToast('Pesan dihapus otomatis karena laporan.');
                            else if (r.ok) onToast('Laporan dikirim untuk moderasi.');
                          })
                        }
                        title="Laporkan pesan melanggar aturan"
                        className="text-[var(--text-muted)] hover:text-amber-300 cursor-pointer ml-0.5"
                      >
                        <Flag className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleLocalMute(m.senderId, m.senderName)}
                        title="Bisukan pengguna ini di perangkatku"
                        className="text-[var(--text-muted)] hover:text-red-300 cursor-pointer"
                      >
                        <VolumeX className="w-2.5 h-2.5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Message Bubble */}
                {m.kind === 'sticker' && sticker ? (
                  <div className="flex flex-col items-center gap-1 py-1 px-1">
                    <span className="text-5xl leading-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]">
                      {sticker.emoji}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[9.5px] font-bold text-white/90">
                      {sticker.label}
                    </span>
                  </div>
                ) : m.kind === 'image' && resolvedMedia ? (
                  <div
                    className={`max-w-[78%] rounded-2xl overflow-hidden border shadow-lg ${
                      isMine
                        ? 'bg-[#1ed760]/16 border-[#1ed760]/35'
                        : 'bg-white/[0.06] border-white/[0.12]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewImage({ url: resolvedMedia, caption: m.text || undefined })}
                      aria-label="Perbesar foto"
                      className="block w-full cursor-zoom-in"
                    >
                      <img
                        src={resolvedMedia}
                        alt={m.text || 'Gambar obrolan'}
                        loading="lazy"
                        className="max-h-[240px] w-auto object-cover block"
                      />
                    </button>
                    {m.text && (
                      <div className="px-3 py-1.5 text-[12px] text-zinc-100 leading-snug whitespace-pre-wrap break-words">
                        {m.text}
                      </div>
                    )}
                  </div>
                ) : m.kind === 'video' && resolvedMedia ? (
                  <div
                    className={`max-w-[84%] w-[268px] rounded-2xl overflow-hidden border shadow-lg ${
                      isMine
                        ? 'bg-[#1ed760]/16 border-[#1ed760]/35'
                        : 'bg-white/[0.06] border-white/[0.12]'
                    }`}
                  >
                    <video
                      src={resolvedMedia}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-[230px] w-full bg-black object-contain block"
                    />
                    {m.text && (
                      <div className="px-3 py-1.5 text-[12px] text-zinc-100 leading-snug whitespace-pre-wrap break-words">
                        {m.text}
                      </div>
                    )}
                  </div>
                ) : m.kind === 'room_share' && m.roomShare ? (
                  <div className="max-w-[86%] w-[248px] rounded-2xl p-2.5 bg-white/[0.06] backdrop-blur-xl border border-[#1ed760]/35 space-y-2 shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
                    <div className="flex items-center gap-2.5">
                      {m.roomShare.trackCover ? (
                        <img
                          src={m.roomShare.trackCover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#1ed760]/18 border border-[#1ed760]/30 text-[#1ed760] flex items-center justify-center shrink-0">
                          <Radio className="w-4.5 h-4.5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="text-[12px] font-extrabold text-white truncate">
                            {m.roomShare.roomName}
                          </span>
                          {m.roomShare.isPrivate && (
                            <Lock className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-300/80 truncate mt-0.5">
                          {m.roomShare.trackTitle
                            ? `♪ ${m.roomShare.trackTitle}`
                            : `Kode: ${m.roomShare.code} · ${m.roomShare.memberCount} pendengar`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinSharedRoom(m.roomShare!.code, m.roomShare!.inviteKey)}
                      className="tap-press w-full py-1.5 rounded-xl bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold cursor-pointer shadow-[0_4px_14px_rgba(30,215,96,0.28)]"
                    >
                      Gabung Ruang
                    </button>
                  </div>
                ) : (
                  <div
                    className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-[12px] leading-snug break-words ${
                      isMine
                        ? 'bg-gradient-to-br from-[#1ed760] to-[#14b84d] text-[#04180b] font-semibold rounded-tr-sm shadow-[0_4px_14px_rgba(30,215,96,0.2)]'
                        : 'bg-white/[0.075] border border-white/[0.08] text-zinc-100 rounded-tl-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom Pinned Composer Area */}
      <div
        className={`shrink-0 space-y-2 ${
          embedded
            ? 'px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] border-t border-white/[0.08] bg-[#06080d]/92 backdrop-blur-2xl'
            : 'pt-0.5'
        }`}
      >
        {/* Sticker Picker Tray */}
        {showStickers && (
          <div className="grid grid-cols-4 gap-1.5 p-2.5 rounded-2xl bg-black/45 backdrop-blur-xl border border-white/[0.1] max-h-[168px] overflow-y-auto no-scrollbar">
            {GLOBAL_STICKERS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void handleSendSticker(s.id)}
                className={`tap-press flex flex-col items-center justify-center p-2 rounded-xl bg-gradient-to-br ${s.bg} border border-white/15 cursor-pointer`}
              >
                <span className="text-2xl leading-none">{s.emoji}</span>
                <span className="text-[9px] font-bold text-white/95 mt-1 truncate w-full text-center">
                  {s.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Pending Media Attachment Preview (WhatsApp-style caption staging) */}
        {pendingMedia && (
          <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] border border-[#1ed760]/35 backdrop-blur-xl">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-black/50 border border-white/10 shrink-0 flex items-center justify-center">
              {pendingMedia.kind === 'image' ? (
                <button
                  type="button"
                  onClick={() => setPreviewImage({ url: pendingMedia.previewUrl, caption: textInput.trim() || undefined })}
                  aria-label="Lihat preview foto"
                  className="w-full h-full cursor-zoom-in"
                >
                  <img
                    src={pendingMedia.previewUrl}
                    alt="Preview foto"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <video
                  src={pendingMedia.previewUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded-md bg-[#1ed760]/20 text-[#1ed760] text-[9.5px] font-extrabold uppercase tracking-wide">
                  {pendingMedia.kind === 'video' ? 'Video' : 'Foto'}
                </span>
                <span className="text-[10.5px] text-zinc-300 tabular-nums">
                  {pendingMedia.sizeBytes >= 1024 * 1024
                    ? `${(pendingMedia.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                    : `${Math.max(1, Math.round(pendingMedia.sizeBytes / 1024))} KB`}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                {pendingMedia.fileName}
              </p>
              <p className="text-[10px] text-zinc-400 truncate">
                {uploading ? 'Mengunggah media...' : 'Tulis pesan tambahan di bawah lalu tekan Kirim'}
              </p>
            </div>
            <button
              type="button"
              disabled={sending || uploading}
              onClick={clearPendingMedia}
              aria-label="Batalkan lampiran media"
              className="tap-press w-7 h-7 rounded-full bg-white/10 hover:bg-red-500/25 border border-white/15 text-zinc-200 hover:text-red-200 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer Toolbar */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              disabled={isMutedNow}
              onClick={() => setShowStickers((v) => !v)}
              className={`tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-40 transition-colors ${
                showStickers
                  ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                  : 'bg-white/[0.06] border-white/[0.1] text-white'
              }`}
            >
              <Smile className="w-3.5 h-3.5" />
              <span>Stiker</span>
            </button>
            <button
              type="button"
              disabled={isMutedNow || uploading || sending}
              onClick={() => imgInputRef.current?.click()}
              className={`tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-40 ${
                pendingMedia?.kind === 'image'
                  ? 'bg-[#1ed760]/20 border-[#1ed760]/45 text-[#1ed760]'
                  : 'bg-white/[0.06] border-white/[0.1] text-white'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Gambar</span>
            </button>
            <button
              type="button"
              disabled={isMutedNow || uploading || sending}
              onClick={() => vidInputRef.current?.click()}
              className={`tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-40 ${
                pendingMedia?.kind === 'video'
                  ? 'bg-sky-500/20 border-sky-400/45 text-sky-300'
                  : 'bg-white/[0.06] border-white/[0.1] text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5 text-sky-400" />
              <span>Video</span>
            </button>
            <button
              type="button"
              disabled={isMutedNow || !currentRoom}
              onClick={() => void handleShareRoom()}
              className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-white text-[10.5px] font-bold cursor-pointer shrink-0 disabled:opacity-40"
            >
              <Radio className="w-3.5 h-3.5 text-amber-300" />
              <span>Bagikan Ruang</span>
            </button>
            {uploading && (
              <span className="inline-flex items-center gap-1 text-[10px] text-[#1ed760] font-semibold shrink-0 ml-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Mengunggah...
              </span>
            )}
          </div>

          <form onSubmit={handleSendSubmit} className="flex items-center gap-2">
            <input
              ref={textInputRef}
              type="text"
              disabled={isMutedNow}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                isMutedNow
                  ? `Akun dibisukan (${muteRemainingMins} mnt lagi)`
                  : pendingMedia?.kind === 'image'
                  ? 'Tambah keterangan foto (opsional)...'
                  : pendingMedia?.kind === 'video'
                  ? 'Tambah keterangan video (opsional)...'
                  : 'Tulis pesan di Obrolan Umum...'
              }
              maxLength={360}
              className="flex-1 min-w-0 bg-white/[0.06] border border-white/[0.1] rounded-full px-4 py-2.5 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-[#1ed760] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={(!textInput.trim() && !pendingMedia) || sending || uploading || isMutedNow}
              aria-label="Kirim pesan"
              className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_6px_18px_rgba(30,215,96,0.3)] disabled:opacity-45"
            >
              {sending || uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
