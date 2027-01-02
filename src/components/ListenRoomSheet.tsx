import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Download,
  Globe,
  ListMusic,
  Loader2,
  Lock,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Settings2,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { formatTime } from '../data';
import { globalChatClient } from '../services/globalChatClient';
import {
  computeLiveRoomPosition,
  generateRandomRoomCode,
  listenRoomClient,
  parseRoomInviteInput,
  PublicRoomSummary,
  RoomErrorEvent,
  RoomJoinOptions,
  RoomSettingsPatch,
  RoomSnapshot,
  RoomTrackSnapshot,
} from '../services/listenRoomClient';
import { searchOnlineSongs } from '../services/musicSearch';
import { ZYNOVA_SHARED_APP_ORIGIN } from '../services/playlistShare';
import { Track } from '../types';
import { GlobalChatSheet } from './GlobalChatSheet';

export type ListenSheetTab = 'room' | 'globalChat';

interface ListenRoomSheetProps {
  roomCode: string;
  initialTab?: ListenSheetTab;
  onChangeRoomCode: (nextCode: string, opts?: RoomJoinOptions) => void;
  snapshot: RoomSnapshot | null;
  connStatus: 'connecting' | 'connected' | 'fallback' | 'disconnected';
  roomError?: RoomErrorEvent | null;
  onClearRoomError?: () => void;
  onUpdateRoomSettings?: (patch: RoomSettingsPatch) => Promise<boolean>;
  autoSync: boolean;
  onToggleAutoSync: () => void;
  currentTrack?: Track;
  isPlaying: boolean;
  currentTime: number;
  profileName: string;
  profileAvatar?: string;
  localTracks?: Track[];
  onFollowRoomTrack: (track: RoomTrackSnapshot, posSec: number, isPlaying: boolean) => void;
  onToggleRoomPlayback?: () => void;
  onSelectAndBroadcastTrack?: (track: Track) => void;
  onBroadcastCurrentTrack: () => void;
  onSendMessage: (text: string, kind?: 'chat' | 'reaction') => Promise<boolean>;
  onShareToGlobalChat?: (payload: {
    code: string;
    roomName: string;
    isPrivate: boolean;
    inviteKey?: string;
    memberCount: number;
    trackTitle?: string;
    trackArtist?: string;
    trackCover?: string;
  }) => void;
  onTabChange?: (tab: ListenSheetTab) => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
}

const QUICK_REACTIONS = ['🔥', '❤️', '🎵', '👏', '✨'];

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="tap-press w-full flex items-center justify-between gap-3 py-2 text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-bold text-white leading-snug">
          {label}
        </div>
        {hint && (
          <div className="text-[10px] text-zinc-400 leading-tight mt-0.5">
            {hint}
          </div>
        )}
      </div>
      <span
        className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-[#1ed760]' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

export function ListenRoomSheet({
  roomCode,
  initialTab = 'room',
  onChangeRoomCode,
  snapshot,
  connStatus,
  roomError,
  onClearRoomError,
  onUpdateRoomSettings,
  autoSync,
  onToggleAutoSync,
  currentTrack,
  isPlaying,
  currentTime,
  profileName,
  profileAvatar,
  localTracks = [],
  onFollowRoomTrack,
  onToggleRoomPlayback,
  onSelectAndBroadcastTrack,
  onBroadcastCurrentTrack,
  onSendMessage,
  onShareToGlobalChat,
  onTabChange,
  onClose,
  onToast,
}: ListenRoomSheetProps) {
  const [activeTab, setActiveTab] = useState<ListenSheetTab>(initialTab);
  const [globalOnlineCount, setGlobalOnlineCount] = useState(1);

  const [codeInput, setCodeInput] = useState(roomCode);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [livePosSec, setLivePosSec] = useState(0);
  const [pickerMode, setPickerMode] = useState<null | 'play' | 'request'>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<Track[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [publicLoading, setPublicLoading] = useState(false);

  // Panels: invite (QR + Link), host settings, create new room
  const [activePanel, setActivePanel] = useState<null | 'invite' | 'create' | 'settings'>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState('');

  // Create new room draft
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomPrivate, setNewRoomPrivate] = useState(false);
  const [newRoomShowLobby, setNewRoomShowLobby] = useState(true);
  const [newRoomAllControl, setNewRoomAllControl] = useState(true);
  const [newRoomAllowRequests, setNewRoomAllowRequests] = useState(true);
  const [creatingRoom, setCreatingRoom] = useState(false);

  const qrScanInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const roomScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Keep global online count badge fresh even while browsing the Ruang tab
  useEffect(() => {
    const unsub = globalChatClient.onOnlineCount((count) => {
      setGlobalOnlineCount(Math.max(1, count));
    });
    if (activeTab === 'room') {
      void globalChatClient.fetchSnapshot();
    }
    return unsub;
  }, [activeTab]);

  const switchTab = (next: ListenSheetTab) => {
    setActiveTab(next);
    onTabChange?.(next);
  };

  const handleGlobalOnlineCountChange = useCallback((count: number) => {
    setGlobalOnlineCount(Math.max(1, count));
  }, []);

  // Strict guard: NEVER display stale snapshot data belonging to a previous room!
  const activeSnap = snapshot && snapshot.code === roomCode ? snapshot : null;

  const myId = listenRoomClient.getMemberId();
  const isCurrentRoomHost = Boolean(activeSnap && activeSnap.hostId === myId);
  const currentRoomIsPrivate = Boolean(activeSnap?.isPrivate);
  const currentRoomName = activeSnap?.roomName || `Ruang ${roomCode}`;
  const currentShowLobby = activeSnap
    ? Boolean(activeSnap.showInPublicLobby)
    : !currentRoomIsPrivate;
  const currentAllowAllControl = activeSnap ? activeSnap.allowEveryoneControl !== false : true;
  const currentAllowRequests = activeSnap ? activeSnap.allowMemberRequests !== false : true;
  const canControlMusic = isCurrentRoomHost || currentAllowAllControl;
  const pendingRequests = activeSnap?.requests || [];

  const activeInviteKey = activeSnap?.inviteKey || listenRoomClient.getInviteKey();
  const inviteLink =
    currentRoomIsPrivate && activeInviteKey
      ? `${ZYNOVA_SHARED_APP_ORIGIN}/?room=${encodeURIComponent(roomCode)}&key=${encodeURIComponent(activeInviteKey)}`
      : `${ZYNOVA_SHARED_APP_ORIGIN}/?room=${encodeURIComponent(roomCode)}`;

  const roomTrack = activeSnap?.playback?.track || null;
  const members = activeSnap?.members || [];
  const messages = activeSnap?.messages || [];

  useEffect(() => {
    setCodeInput(roomCode);
  }, [roomCode]);

  useEffect(() => {
    if (activeSnap) {
      setRoomNameDraft(activeSnap.roomName || `Ruang ${roomCode}`);
    } else {
      setRoomNameDraft(`Ruang ${roomCode}`);
    }
  }, [activeSnap, roomCode]);

  // Generate QR code locally (never sends private invite keys to third-party QR servers)
  useEffect(() => {
    if (activePanel !== 'invite') return;
    let alive = true;
    QRCode.toDataURL(inviteLink, {
      width: 240,
      margin: 2,
      color: { dark: '#04180b', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [activePanel, inviteLink]);

  const refreshPublicRooms = useCallback(async (showSpinner = false) => {
    if (showSpinner) setPublicLoading(true);
    try {
      const list = await listenRoomClient.fetchPublicRooms();
      setPublicRooms(list);
    } finally {
      if (showSpinner) setPublicLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicRooms(true);
    const unsubLobby = listenRoomClient.onLobbyChange(() => {
      void refreshPublicRooms(false);
    });
    const timer = window.setInterval(() => {
      void refreshPublicRooms(false);
    }, 5000);
    return () => {
      unsubLobby();
      window.clearInterval(timer);
    };
  }, [refreshPublicRooms]);

  useEffect(() => {
    const tick = () => {
      if (!activeSnap?.playback?.track) {
        setLivePosSec(0);
        return;
      }
      setLivePosSec(computeLiveRoomPosition(activeSnap.playback, listenRoomClient.serverOffsetMs));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [activeSnap?.playback]);

  useEffect(() => {
    if (activeTab === 'room') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeTab]);

  useEffect(() => {
    if (!pickerMode) return;
    const q = pickerQuery.trim();
    if (!q) {
      setPickerResults([]);
      setPickerLoading(false);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPickerResults([]);
      setPickerLoading(false);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setPickerLoading(true);
      searchOnlineSongs(q, 10)
        .then((res) => {
          if (active) setPickerResults(res);
        })
        .catch(() => {
          if (active) setPickerResults([]);
        })
        .finally(() => {
          if (active) setPickerLoading(false);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pickerMode, pickerQuery]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRoomInviteInput(codeInput);
    if (!parsed) {
      onToast('Masukkan kode ruang atau tautan undangan yang valid');
      return;
    }
    onClearRoomError?.();
    setActivePanel(null);
    onChangeRoomCode(parsed.code, { inviteKey: parsed.inviteKey });
    onToast(`Menghubungkan ke ruang ${parsed.code}...`);
  };

  const handleScanQrImage = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca gambar QR'));
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onerror = () => reject(new Error('Gambar QR tidak valid'));
        el.onload = () => resolve(el);
        el.src = dataUrl;
      });
      const canvas = document.createElement('canvas');
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        onToast('Kode QR tidak terbaca. Pastikan foto jelas & terang.');
        return;
      }
      const parsed = parseRoomInviteInput(decoded.data);
      if (!parsed) {
        onToast('QR ini bukan undangan ruang Zynova.');
        return;
      }
      onClearRoomError?.();
      setCodeInput(parsed.code);
      setActivePanel(null);
      onChangeRoomCode(parsed.code, { inviteKey: parsed.inviteKey });
      onToast(`QR terbaca — bergabung ke ${parsed.code}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memindai kode QR');
    } finally {
      if (qrScanInputRef.current) qrScanInputRef.current.value = '';
    }
  };

  const handleJoinPublicRoom = (targetCode: string) => {
    if (targetCode === roomCode) return;
    onClearRoomError?.();
    setActivePanel(null);
    onChangeRoomCode(targetCode, { inviteKey: '', isPrivate: false });
    onToast(`Bergabung ke ruang publik ${targetCode}`);
  };

  const handleCreateNewRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRoom) return;
    setCreatingRoom(true);
    try {
      const next = generateRandomRoomCode();
      const cleanName = newRoomName.trim().slice(0, 40) || `Ruang ${next}`;
      const isPriv = newRoomPrivate;
      const showLobby = isPriv ? false : newRoomShowLobby;
      onClearRoomError?.();
      setPickerMode(null);
      setPickerQuery('');
      setChatInput('');
      onChangeRoomCode(next, {
        inviteKey: '',
        isPrivate: isPriv,
        roomName: cleanName,
        showInPublicLobby: showLobby,
        allowEveryoneControl: newRoomAllControl,
        allowMemberRequests: newRoomAllowRequests,
      });
      setCodeInput(next);
      setNewRoomName('');
      setNewRoomPrivate(false);
      setNewRoomShowLobby(true);
      setNewRoomAllControl(true);
      setNewRoomAllowRequests(true);
      setActivePanel(null);
      switchTab('room');
      onToast(
        isPriv
          ? `Ruang privat "${cleanName}" dibuat — bagikan via Link atau QR`
          : `Ruang "${cleanName}" dibuat!`
      );
      window.setTimeout(() => void refreshPublicRooms(false), 600);
    } finally {
      window.setTimeout(() => setCreatingRoom(false), 350);
    }
  };

  const applyHostSetting = async (patch: RoomSettingsPatch, okMsg?: string) => {
    if (!onUpdateRoomSettings || savingSettings) return;
    setSavingSettings(true);
    const ok = await onUpdateRoomSettings(patch);
    setSavingSettings(false);
    if (ok) {
      if (okMsg) onToast(okMsg);
      void refreshPublicRooms(false);
    } else {
      onToast('Gagal menyimpan pengaturan ruang');
    }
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
    }
    setSending(false);
  };

  const handleShareLink = () => {
    navigator.clipboard?.writeText(inviteLink).catch(() => {});
    setCopied(true);
    onToast(
      currentRoomIsPrivate
        ? `Link khusus ruang privat ${roomCode} disalin`
        : `Link ruang ${roomCode} disalin`
    );
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `zynova-ruang-${roomCode}.png`;
    a.click();
    onToast('Gambar QR undangan disimpan');
  };

  const isPlayingRoomTrack = Boolean(roomTrack && currentTrack?.id === roomTrack.id && isPlaying);
  const pickerLocalMatches = localTracks
    .filter((t) => {
      const q = pickerQuery.trim().toLowerCase();
      if (!q) return true;
      return t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q);
    })
    .slice(0, 8);
  const pickerList = (() => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    const push = (t: Track) => {
      const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
      if (seen.has(key)) return;
      seen.add(key);
      combined.push(t);
    };
    if (pickerQuery.trim() && pickerResults.length > 0) {
      pickerResults.forEach(push);
      pickerLocalMatches.forEach(push);
    } else {
      pickerLocalMatches.forEach(push);
      pickerResults.forEach(push);
    }
    return combined.slice(0, 12);
  })();

  const statusText =
    !activeSnap
      ? 'Menyiapkan ruang...'
      : connStatus === 'connected'
      ? 'Live'
      : connStatus === 'fallback'
      ? 'Sync'
      : connStatus === 'connecting'
      ? 'Menghubungkan...'
      : 'Terputus';

  const currentRoomSharePayload = activeSnap
    ? {
        code: activeSnap.code,
        roomName: activeSnap.roomName || `Ruang ${activeSnap.code}`,
        isPrivate: Boolean(activeSnap.isPrivate),
        inviteKey: activeSnap.isPrivate
          ? activeSnap.inviteKey || listenRoomClient.getInviteKey() || undefined
          : undefined,
        memberCount: activeSnap.members.length || 1,
        trackTitle: activeSnap.playback.track?.title,
        trackArtist: activeSnap.playback.track?.artist,
        trackCover: activeSnap.playback.track?.cover,
      }
    : null;

  return (
    <div className="relative w-full h-full min-h-0 flex flex-col bg-[#06080d] overflow-hidden">
      {/* Ambient top glow matching active tab */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[320px] h-[140px] rounded-full blur-3xl transition-colors duration-300 ${
          activeTab === 'globalChat' ? 'bg-sky-500/20' : 'bg-[#1ed760]/18'
        }`}
      />

      {/* Hidden QR image scanner input */}
      <input
        ref={qrScanInputRef}
        type="file"
        accept="image/*"
        className="sr-only fixed -top-20 -left-20 w-px h-px opacity-0 pointer-events-none"
        onChange={(e) => void handleScanQrImage(e.target.files?.[0])}
      />

      {/* Fixed Full-Screen Header: Back (<) + Title + Segmented Tab Switcher */}
      <header className="relative z-10 shrink-0 px-4 pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-3 border-b border-white/[0.08] bg-[#06080d]/82 backdrop-blur-2xl space-y-2.5">
        <div className="flex items-center gap-2.5">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="tap-press w-9 h-9 rounded-full bg-white/[0.08] border border-white/[0.12] text-white flex items-center justify-center shrink-0 cursor-pointer hover:bg-white/[0.14]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-extrabold tracking-tight text-white leading-tight truncate">
              {activeTab === 'globalChat' ? 'Obrolan Umum' : 'Dengar Bersama'}
            </h2>
            <p className="text-[11px] text-zinc-400 truncate tabular-nums">
              {activeTab === 'globalChat'
                ? `${globalOnlineCount} pengguna sedang online`
                : `${currentRoomName} · ${roomCode} · ${statusText}`}
            </p>
          </div>
          {activeTab === 'room' && (
            <button
              type="button"
              onClick={() => {
                setActivePanel((p) => {
                  const next = p === 'invite' ? null : 'invite';
                  if (next) {
                    roomScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                  return next;
                });
              }}
              className={`tap-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-[10.5px] font-bold cursor-pointer shrink-0 transition-colors ${
                activePanel === 'invite'
                  ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                  : 'bg-white/[0.08] border-white/[0.12] text-white'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Undang</span>
            </button>
          )}
        </div>

        {/* Unified Top Segmented Switcher: Ruang | Obrolan Umum */}
        <div className="relative grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/45 backdrop-blur-xl border border-white/[0.1] shrink-0">
          <button
            type="button"
            onClick={() => switchTab('room')}
            className={`tap-press flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-[12px] font-extrabold transition-all cursor-pointer ${
              activeTab === 'room'
                ? 'bg-gradient-to-r from-[#1ed760] to-[#17be52] text-[#04180b] shadow-[0_6px_18px_rgba(30,215,96,0.28)]'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Radio className="w-3.5 h-3.5 shrink-0" />
            <span>Ruang</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold tabular-nums ${
                activeTab === 'room'
                  ? 'bg-black/20 text-[#04180b]'
                  : 'bg-white/[0.1] text-zinc-200'
              }`}
            >
              {members.length || 1}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('globalChat')}
            className={`tap-press flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-[12px] font-extrabold transition-all cursor-pointer ${
              activeTab === 'globalChat'
                ? 'bg-gradient-to-r from-sky-400 to-cyan-400 text-[#051822] shadow-[0_6px_18px_rgba(56,189,248,0.28)]'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Obrolan Umum</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold tabular-nums ${
                activeTab === 'globalChat'
                  ? 'bg-black/20 text-[#051822]'
                  : 'bg-white/[0.1] text-sky-300'
              }`}
            >
              {globalOnlineCount}
            </span>
          </button>
        </div>
      </header>

      {/* TAB 2: Obrolan Umum (Embedded Full Screen) */}
      {activeTab === 'globalChat' ? (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
          <GlobalChatSheet
            embedded
            profileName={profileName}
            profileAvatar={profileAvatar}
            currentRoom={currentRoomSharePayload}
            onOnlineCountChange={handleGlobalOnlineCountChange}
            onJoinSharedRoom={(code, inviteKey) => {
              onClearRoomError?.();
              setActivePanel(null);
              onChangeRoomCode(code, { inviteKey: inviteKey || undefined });
              switchTab('room');
              onToast(`Bergabung ke ruang ${code}`);
            }}
            onToast={onToast}
          />
        </div>
      ) : (
        /* TAB 1: Ruang Dengar Bersama (Full Screen Scroll + Pinned Composer) */
        <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
          <div ref={roomScrollRef} className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 py-3 space-y-3">
          {/* Active Room Header Card */}
          <div className="rounded-2xl bg-white/[0.045] backdrop-blur-xl border border-white/[0.09] px-3.5 py-3 flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-[15.5px] font-extrabold text-white leading-tight truncate max-w-[190px]">
                  {currentRoomName}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                    currentRoomIsPrivate
                      ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                      : 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/30'
                  }`}
                >
                  {currentRoomIsPrivate ? (
                    <Lock className="w-2.5 h-2.5" />
                  ) : (
                    <Globe className="w-2.5 h-2.5" />
                  )}
                  <span>{currentRoomIsPrivate ? 'Privat' : 'Publik'}</span>
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-300/80 mt-0.5 truncate tabular-nums">
                {roomCode} ·{' '}
                <span
                  className={
                    activeSnap && connStatus === 'connected' ? 'text-[#1ed760] font-semibold' : ''
                  }
                >
                  {statusText}
                </span>{' '}
                · {members.length || 1} pendengar
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[10.5px] font-bold text-zinc-200 tabular-nums shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeSnap && connStatus === 'connected' ? 'bg-[#1ed760] animate-pulse' : 'bg-zinc-400'
                }`}
              />
              <Users className="w-3 h-3 text-[#1ed760]" />
              <span>{members.length || 1}</span>
            </div>
          </div>

          {/* Quick Action Bar: Buat Ruang / Scan QR / Atur Ruang */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'create' ? null : 'create'))}
              className={`tap-press flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[10.5px] font-bold cursor-pointer transition-colors ${
                activePanel === 'create'
                  ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                  : 'bg-white/[0.05] border-white/[0.09] text-white hover:bg-white/[0.08]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Ruang</span>
            </button>
            <button
              type="button"
              onClick={() => qrScanInputRef.current?.click()}
              className="tap-press flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-white/[0.05] border border-white/[0.09] text-white hover:bg-white/[0.08] text-[10.5px] font-bold cursor-pointer"
            >
              <ScanLine className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isCurrentRoomHost) {
                  onToast('Hanya host yang bisa mengubah pengaturan ruang');
                  return;
                }
                setActivePanel((p) => (p === 'settings' ? null : 'settings'));
              }}
              className={`tap-press flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[10.5px] font-bold cursor-pointer transition-colors ${
                activePanel === 'settings'
                  ? 'bg-violet-500 text-white border-violet-400'
                  : 'bg-white/[0.05] border-white/[0.09] text-white hover:bg-white/[0.08]'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Atur Ruang</span>
            </button>
          </div>

          {/* Error Banner */}
          {roomError && (
            <div className="flex items-start gap-2 rounded-2xl px-3 py-2.5 bg-amber-500/12 border border-amber-400/35 text-amber-100 text-[11px] leading-snug">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
              <div className="flex-1 min-w-0">{roomError.message}</div>
              {onClearRoomError && (
                <button
                  type="button"
                  onClick={onClearRoomError}
                  aria-label="Tutup peringatan"
                  className="text-amber-300/80 hover:text-amber-200 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Invite Panel: QR Code + Link + Code + Share to Global Chat */}
          {activePanel === 'invite' && (
            <div className="rounded-2xl p-3.5 bg-black/32 backdrop-blur-xl border border-white/[0.1] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-white">
                  Undang Teman ({currentRoomIsPrivate ? 'Ruang Privat' : 'Ruang Publik'})
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-28 h-28 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-lg">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt={`QR ${roomCode}`} className="w-full h-full object-contain" />
                  ) : (
                    <Loader2 className="w-5 h-5 text-black animate-spin" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-[10.5px] text-zinc-300/85 leading-snug">
                    {currentRoomIsPrivate
                      ? 'Scan QR atau buka link khusus di bawah agar bisa masuk ruang privat ini.'
                      : 'Scan QR, bagikan link, atau cukup sebutkan kode ruang.'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleShareLink}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[10.5px] font-extrabold cursor-pointer"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                      <span>Salin Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(roomCode).catch(() => {});
                        onToast(`Kode ${roomCode} disalin`);
                      }}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-white text-[10.5px] font-bold cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{roomCode}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      disabled={!qrDataUrl}
                      className="tap-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-40"
                    >
                      <Download className="w-3 h-3" />
                      <span>Simpan QR</span>
                    </button>
                  </div>
                  {onShareToGlobalChat && currentRoomSharePayload && (
                    <button
                      type="button"
                      onClick={() => onShareToGlobalChat(currentRoomSharePayload)}
                      className="tap-press w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl bg-sky-500/18 border border-sky-400/35 text-sky-300 text-[10.5px] font-bold cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>Bagikan ke Obrolan Umum</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Create New Room Panel */}
          {activePanel === 'create' && (
            <form
              onSubmit={handleCreateNewRoom}
              className="rounded-2xl p-3.5 bg-black/32 backdrop-blur-xl border border-[#1ed760]/30 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-[#1ed760]" />
                  <span>Buat Ruang Baru</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                maxLength={40}
                placeholder="Nama ruang (mis. Malam Santai, Galau Bareng)"
                className="w-full bg-white/[0.06] border border-white/[0.12] rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-[#1ed760]"
              />
              <div className="divide-y divide-white/[0.08]">
                <ToggleRow
                  label="Mode Privat"
                  hint="Hanya bisa masuk lewat link atau kode QR"
                  checked={newRoomPrivate}
                  onChange={(v) => {
                    setNewRoomPrivate(v);
                    setNewRoomShowLobby(!v);
                  }}
                />
                <ToggleRow
                  label="Tampilkan di Ruang Aktif"
                  hint={
                    newRoomPrivate
                      ? 'Otomatis nonaktif untuk ruang privat'
                      : 'Muncul agar teman bisa gabung tanpa link'
                  }
                  checked={!newRoomPrivate && newRoomShowLobby}
                  disabled={newRoomPrivate}
                  onChange={setNewRoomShowLobby}
                />
                <ToggleRow
                  label="Semua boleh mengatur musik"
                  hint="Jika mati, hanya host yang bisa putar/ganti/jeda lagu"
                  checked={newRoomAllControl}
                  onChange={setNewRoomAllControl}
                />
                <ToggleRow
                  label="Anggota boleh minta lagu"
                  hint="Anggota bisa kirim permintaan lagu ke host"
                  checked={newRoomAllowRequests}
                  onChange={setNewRoomAllowRequests}
                />
              </div>
              <button
                type="submit"
                disabled={creatingRoom}
                className="tap-press w-full py-2.5 rounded-xl bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer shadow-[0_6px_20px_rgba(30,215,96,0.3)] disabled:opacity-60"
              >
                {creatingRoom ? 'Membuka ruang...' : 'Buka Ruang Baru'}
              </button>
            </form>
          )}

          {/* Host Room Settings Panel */}
          {activePanel === 'settings' && isCurrentRoomHost && (
            <div className="rounded-2xl p-3.5 bg-black/32 backdrop-blur-xl border border-violet-400/35 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pengaturan Ruang (Host)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={roomNameDraft}
                  onChange={(e) => setRoomNameDraft(e.target.value)}
                  maxLength={40}
                  placeholder="Edit nama ruang"
                  className="flex-1 min-w-0 bg-white/[0.06] border border-white/[0.12] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#1ed760]"
                />
                <button
                  type="button"
                  disabled={savingSettings || !roomNameDraft.trim()}
                  onClick={() =>
                    void applyHostSetting({ roomName: roomNameDraft.trim() }, 'Nama ruang diperbarui')
                  }
                  className="tap-press px-3 py-1.5 rounded-xl bg-[#1ed760] text-[#051b0c] text-[11px] font-extrabold cursor-pointer disabled:opacity-45"
                >
                  Simpan
                </button>
              </div>
              <div className="divide-y divide-white/[0.08]">
                <ToggleRow
                  label="Mode Privat (Wajib Link/QR)"
                  checked={currentRoomIsPrivate}
                  disabled={savingSettings}
                  onChange={(v) =>
                    void applyHostSetting(
                      { isPrivate: v },
                      v ? 'Ruang diubah ke Privat' : 'Ruang diubah ke Publik'
                    )
                  }
                />
                <ToggleRow
                  label="Tampilkan di Ruang Aktif"
                  hint={
                    currentRoomIsPrivate
                      ? 'Nonaktifkan mode privat dulu untuk tampil di publik'
                      : undefined
                  }
                  checked={!currentRoomIsPrivate && currentShowLobby}
                  disabled={savingSettings || currentRoomIsPrivate}
                  onChange={(v) =>
                    void applyHostSetting(
                      { showInPublicLobby: v },
                      v ? 'Ditampilkan di Ruang Aktif' : 'Disembunyikan dari Ruang Aktif'
                    )
                  }
                />
                <ToggleRow
                  label="Semua boleh mengatur musik"
                  checked={currentAllowAllControl}
                  disabled={savingSettings}
                  onChange={(v) =>
                    void applyHostSetting(
                      { allowEveryoneControl: v },
                      v ? 'Semua boleh mengatur musik' : 'Hanya host yang boleh mengatur musik'
                    )
                  }
                />
                <ToggleRow
                  label="Anggota boleh minta lagu"
                  checked={currentAllowRequests}
                  disabled={savingSettings}
                  onChange={(v) =>
                    void applyHostSetting(
                      { allowMemberRequests: v },
                      v ? 'Anggota boleh minta lagu' : 'Permintaan lagu dimatikan'
                    )
                  }
                />
              </div>
            </div>
          )}

          {/* Join with Code or Pasted Link */}
          <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Masukkan kode ruang atau tempel link..."
              className="flex-1 min-w-0 bg-white/[0.05] border border-white/[0.1] rounded-xl px-3.5 py-2 text-xs font-semibold text-white placeholder:text-zinc-400 outline-none focus:border-[#1ed760]"
            />
            <button
              type="submit"
              className="tap-press px-3.5 py-2 rounded-xl bg-white/[0.09] border border-white/[0.12] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Gabung
            </button>
          </form>

          {/* Active Public Rooms Lobby */}
          <div className="rounded-2xl p-3 bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-white">
                <Globe className="w-3.5 h-3.5 text-[#1ed760]" />
                <span>Ruang Aktif</span>
                <span className="text-[10px] font-semibold text-zinc-400 tabular-nums">
                  ({publicRooms.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => void refreshPublicRooms(true)}
                aria-label="Segarkan daftar ruang publik"
                className="tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/[0.1] text-[10px] font-semibold text-zinc-200 cursor-pointer"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${publicLoading ? 'animate-spin text-[#1ed760]' : ''}`}
                />
                <span>Segarkan</span>
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <p className="text-[10.5px] text-zinc-400 px-1 pb-0.5 leading-relaxed">
                Belum ada ruang publik yang ditampilkan. Nyalakan &ldquo;Tampilkan di Ruang Aktif&rdquo; saat membuat ruang.
              </p>
            ) : (
              <div className="max-h-[240px] overflow-y-auto no-scrollbar space-y-1.5">
                {publicRooms.map((r) => {
                  const isHere = r.code === roomCode;
                  return (
                    <div
                      key={r.code}
                      className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                        isHere
                          ? 'bg-[#1ed760]/12 border-[#1ed760]/35'
                          : 'bg-white/[0.045] border-white/[0.08]'
                      }`}
                    >
                      {r.track?.cover ? (
                        <img
                          src={r.track.cover}
                          alt={r.track.title}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#1ed760]/15 text-[#1ed760] flex items-center justify-center shrink-0">
                          <Radio className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11.5px] font-extrabold text-white truncate">
                            {r.roomName || r.code}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-zinc-300 shrink-0 tabular-nums">
                            <Users className="w-2.5 h-2.5" />
                            {r.memberCount}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {r.track
                            ? `${r.track.isPlaying ? '♪ ' : ''}${r.track.title} · ${r.track.artist}`
                            : `${r.code} · Host: ${r.hostName}`}
                        </div>
                      </div>
                      {isHere ? (
                        <span className="px-2.5 py-1 rounded-full bg-[#1ed760]/20 text-[#1ed760] text-[10px] font-bold shrink-0">
                          Di sini
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleJoinPublicRoom(r.code)}
                          className="tap-press px-2.5 py-1.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[10.5px] font-extrabold shrink-0 cursor-pointer"
                        >
                          Gabung
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Listeners Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-zinc-400 shrink-0 mr-1">
              <Users className="w-3 h-3" />
              <span>Aktif:</span>
            </span>
            {members.length === 0 ? (
              <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.09] text-[10.5px] font-semibold text-white shrink-0">
                {profileName} (Kamu)
              </span>
            ) : (
              members.map((m) => (
                <span
                  key={m.id}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 border ${
                    m.id === myId
                      ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/35'
                      : 'bg-white/[0.06] text-white border-white/[0.09]'
                  }`}
                >
                  {m.avatar ? (
                    <img src={m.avatar} alt="" className="w-3.5 h-3.5 rounded-full object-cover" />
                  ) : null}
                  {m.isHost && <Crown className="w-2.5 h-2.5 text-amber-400" />}
                  <span className="truncate max-w-[100px]">
                    {m.name}
                    {m.id === myId ? ' (Kamu)' : ''}
                  </span>
                </span>
              ))
            )}
          </div>

          {/* Pending Song Requests */}
          {pendingRequests.length > 0 && (
            <div className="rounded-2xl p-2.5 bg-white/[0.04] border border-[#1ed760]/30 space-y-1.5">
              <div className="text-[10.5px] font-bold text-[#1ed760] flex items-center gap-1">
                <ListMusic className="w-3.5 h-3.5" />
                <span>Permintaan Lagu ({pendingRequests.length})</span>
              </div>
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center gap-2 p-1.5 rounded-xl bg-black/25 border border-white/[0.06]"
                >
                  {req.track.cover ? (
                    <img
                      src={req.track.cover}
                      alt={req.track.title}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-[#1ed760]/15 text-[#1ed760] flex items-center justify-center shrink-0">
                      <Music2 className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-white truncate">
                      {req.track.title}
                    </div>
                    <div className="text-[9.5px] text-zinc-400 truncate">
                      Oleh {req.requestedByName} · {req.track.artist}
                    </div>
                  </div>
                  {isCurrentRoomHost && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void listenRoomClient.resolveRequest(req.id, 'accept')}
                        className="tap-press px-2 py-1 rounded-full bg-[#1ed760] text-[#051b0c] text-[10px] font-extrabold cursor-pointer"
                      >
                        Putar
                      </button>
                      <button
                        type="button"
                        onClick={() => void listenRoomClient.resolveRequest(req.id, 'reject')}
                        aria-label="Tolak permintaan"
                        className="tap-press w-6 h-6 rounded-full bg-white/10 text-zinc-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Synced Now Playing Card */}
          <div className="rounded-2xl p-3 bg-white/[0.05] backdrop-blur-xl border border-white/[0.09] space-y-2.5">
            <div className="flex items-center gap-3">
              {roomTrack?.cover ? (
                <img
                  src={roomTrack.cover}
                  alt={roomTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10 shadow-md"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#1ed760]/18 border border-[#1ed760]/25 text-[#1ed760] flex items-center justify-center shrink-0">
                  <Music2 className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.06em] text-[#1ed760]">
                  {roomTrack ? 'Diputar di Ruang' : 'Belum Ada Lagu di Ruang'}
                </div>
                <div className="text-[13px] font-bold text-white truncate">
                  {roomTrack
                    ? roomTrack.title
                    : currentTrack
                    ? currentTrack.title
                    : 'Pilih lagu untuk mulai'}
                </div>
                <div className="text-[10.5px] text-zinc-400 truncate tabular-nums">
                  {roomTrack
                    ? `${roomTrack.artist} · ${formatTime(livePosSec)} / ${formatTime(roomTrack.duration)}`
                    : currentTrack
                    ? `${currentTrack.artist} · ${formatTime(currentTime)}`
                    : canControlMusic
                    ? 'Semua anggota bisa putar musik'
                    : 'Hanya host yang mengatur musik'}
                </div>
              </div>
              {roomTrack && (
                <button
                  type="button"
                  onClick={() => {
                    if (isPlayingRoomTrack && onToggleRoomPlayback) {
                      onToggleRoomPlayback();
                    } else {
                      onFollowRoomTrack(roomTrack, livePosSec, true);
                    }
                  }}
                  aria-label={isPlayingRoomTrack ? 'Jeda lagu ruang' : 'Putar lagu ruang'}
                  className="tap-press w-9 h-9 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_6px_16px_rgba(30,215,96,0.3)]"
                >
                  {isPlayingRoomTrack ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {roomTrack && (
                <button
                  type="button"
                  onClick={() => onFollowRoomTrack(roomTrack, livePosSec, true)}
                  className="tap-press flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-[10.5px] font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Radio className="w-3 h-3" />
                  <span>{isPlayingRoomTrack ? 'Sinkron' : 'Putar Lagu Ruang'}</span>
                </button>
              )}
              {canControlMusic && (
                <button
                  type="button"
                  disabled={!currentTrack}
                  onClick={onBroadcastCurrentTrack}
                  className="tap-press flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-full bg-white/[0.08] text-white border border-white/[0.11] text-[10.5px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-45"
                >
                  <Music2 className="w-3 h-3" />
                  <span>Siarkan</span>
                </button>
              )}
              {canControlMusic && onSelectAndBroadcastTrack && (
                <button
                  type="button"
                  onClick={() => setPickerMode((m) => (m === 'play' ? null : 'play'))}
                  className={`tap-press px-2.5 py-2 rounded-full text-[10.5px] font-bold border cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                    pickerMode === 'play'
                      ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/35'
                      : 'bg-white/[0.08] text-white border-white/[0.11]'
                  }`}
                >
                  <Search className="w-3 h-3" />
                  <span>Pilih Lagu</span>
                </button>
              )}
              {currentAllowRequests && (
                <button
                  type="button"
                  onClick={() => setPickerMode((m) => (m === 'request' ? null : 'request'))}
                  className={`tap-press px-2.5 py-2 rounded-full text-[10.5px] font-bold border cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                    pickerMode === 'request'
                      ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                      : 'bg-white/[0.08] text-white border-white/[0.11]'
                  }`}
                >
                  <ListMusic className="w-3 h-3" />
                  <span>Minta Lagu</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleAutoSync}
                className={`tap-press px-2.5 py-2 rounded-full text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                  autoSync
                    ? 'bg-[#1ed760]/18 text-[#1ed760] border-[#1ed760]/35'
                    : 'bg-white/[0.08] text-zinc-300 border-white/[0.11]'
                }`}
              >
                Auto {autoSync ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Inline Track Picker */}
            {pickerMode && (
              <div className="pt-2 border-t border-white/[0.08] space-y-2">
                <div className="flex items-center gap-2 bg-black/30 border border-white/[0.1] rounded-xl px-2.5 py-1.5">
                  <Search className="w-3.5 h-3.5 text-[#1ed760] shrink-0" />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder={
                      pickerMode === 'request'
                        ? 'Cari lagu untuk diminta ke host...'
                        : 'Cari lagu online atau dari pustaka...'
                    }
                    className="flex-1 min-w-0 bg-transparent border-none outline-none text-xs text-white placeholder:text-zinc-400"
                  />
                  {pickerLoading && (
                    <Loader2 className="w-3.5 h-3.5 text-[#1ed760] animate-spin shrink-0" />
                  )}
                  {pickerQuery && !pickerLoading && (
                    <button
                      type="button"
                      onClick={() => setPickerQuery('')}
                      aria-label="Hapus pencarian ruang"
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="max-h-[140px] overflow-y-auto no-scrollbar space-y-1">
                  {pickerList.length === 0 ? (
                    <div className="text-center text-[11px] text-zinc-400 py-3">
                      {pickerLoading ? 'Mencari lagu...' : 'Ketik judul lagu'}
                    </div>
                  ) : (
                    pickerList.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          if (pickerMode === 'request') {
                            void listenRoomClient.requestTrack(tr).then((ok) => {
                              if (ok) onToast(`Permintaan "${tr.title}" dikirim ke host`);
                            });
                          } else if (onSelectAndBroadcastTrack) {
                            onSelectAndBroadcastTrack(tr);
                          }
                          setPickerMode(null);
                          setPickerQuery('');
                        }}
                        className="tap-press w-full flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                      >
                        {tr.cover ? (
                          <img
                            src={tr.cover}
                            alt={tr.title}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center shrink-0">
                            <Music2 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">
                            {tr.title}
                          </div>
                          <div className="text-[10.5px] text-zinc-400 truncate">
                            {tr.artist} · {formatTime(tr.duration)}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-[#1ed760] shrink-0 mr-1">
                          {pickerMode === 'request' ? 'Minta' : 'Putar'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Live Room Chat Feed */}
          <div className="min-h-[160px] rounded-2xl bg-black/30 backdrop-blur-xl border border-white/[0.08] p-3 space-y-2">
            {messages.length === 0 ? (
              <div className="h-full min-h-[96px] flex flex-col items-center justify-center text-center px-4">
                <p className="text-xs font-bold text-zinc-200">
                  Belum ada obrolan di ruang {roomCode}
                </p>
                <p className="text-[10.5px] text-zinc-400 mt-0.5 leading-snug">
                  Undang teman lewat tombol Undang (Link / Kode QR) untuk dengar bareng.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.kind === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="text-center text-[10px] text-zinc-400 py-0.5"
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
                      <span className="text-zinc-400">{msg.senderName}</span>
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
                      {msg.senderAvatar && !isMine && (
                        <img
                          src={msg.senderAvatar}
                          alt=""
                          className="w-3.5 h-3.5 rounded-full object-cover"
                        />
                      )}
                      <span className="text-[10px] font-bold text-zinc-400">
                        {isMine ? 'Kamu' : msg.senderName}
                      </span>
                      <span className="text-[9.5px] text-zinc-500 tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div
                      className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-[12px] leading-snug break-words ${
                        isMine
                          ? 'bg-gradient-to-br from-[#1ed760] to-[#14b84d] text-[#04180b] font-semibold rounded-tr-sm'
                          : 'bg-white/[0.075] border border-white/[0.08] text-zinc-100 rounded-tl-sm'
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
          </div>

          {/* Pinned Bottom Quick Emoji Reactions + Room Chat Input */}
          <div className="shrink-0 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] border-t border-white/[0.08] bg-[#06080d]/92 backdrop-blur-2xl space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void onSendMessage(emoji, 'reaction')}
                  className="tap-press px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-sm cursor-pointer hover:border-[#1ed760]/50 shrink-0"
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
                placeholder="Ketik pesan di ruang..."
                maxLength={280}
                className="flex-1 min-w-0 bg-white/[0.06] border border-white/[0.1] rounded-full px-4 py-2.5 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-[#1ed760]"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || sending}
                aria-label="Kirim pesan"
                className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_6px_18px_rgba(30,215,96,0.3)] disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
