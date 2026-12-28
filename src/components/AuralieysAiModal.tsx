import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { SoundStyleId } from '../types';

export interface AiAction {
  type: string;
  label: string;
  payload?: string;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'model';
  text: string;
  actions?: AiAction[];
  isError?: boolean;
}

interface AuralieysAiModalProps {
  open: boolean;
  onClose: () => void;
  appContext: {
    currentTrack?: string;
    soundStyle: string;
    volume: number;
    volumeBoost: number;
    karaokeMode: boolean;
    libraryCount: number;
    offlineCount: number;
    playlistCount: number;
  };
  onRunAction: (action: AiAction) => void;
  onSetStyle?: (style: SoundStyleId) => void;
}

const STARTER_PROMPTS = [
  'Cara bikin suara bass nendang & kencang?',
  'Jelaskan fitur lengkap Auralieys Studio',
  'Cara download lagu supaya bisa diputar offline?',
  'Rekomendasi lagu buat main game / santai malam',
];

export function AuralieysAiModal({
  open,
  onClose,
  appContext,
  onRunAction,
}: AuralieysAiModalProps) {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Halo! Aku Auralieys AI. Tanya aku apa saja soal cara memaksimalkan audio, equalizer, download musik offline, playlist Spotify, atau minta rekomendasi lagu!',
      actions: [
        { type: 'boost_power', label: 'Aktifkan Suara Besar' },
        { type: 'set_style', label: 'Coba Gaya Keliling 8D', payload: 'keliling' },
        { type: 'open_offline', label: 'Buka Musik Offline' },
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading, open]);

  if (!open) return null;

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || loading) return;

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: nextHistory
            .filter((m) => m.id !== 'welcome' && !m.isError)
            .slice(-6)
            .map((m) => ({ role: m.role, text: m.text })),
          appContext,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        actions?: AiAction[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Auralieys AI sedang sibuk, coba lagi.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: 'model',
          text: data.reply || 'Siap membantu!',
          actions: Array.isArray(data.actions) ? data.actions : [],
        },
      ]);
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : 'Gagal menghubungi Auralieys AI.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: errText,
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="absolute inset-0 z-[85] bg-[var(--bg-main)] flex flex-col overflow-hidden">
      {/* Subtle Backdrop Aura */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[240px] overflow-hidden z-0">
        <div
          className="w-full h-full opacity-35 blur-[76px]"
          style={{
            background:
              'radial-gradient(circle at 20% 10%, #1ed760, transparent 58%), radial-gradient(circle at 80% 10%, #3b82f6, transparent 58%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg-main)]/65 to-[var(--bg-main)]" />
      </div>

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/80 backdrop-blur-2xl shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1ed760] to-[#0ea5e9] text-[#04140a] flex items-center justify-center shrink-0 shadow-[0_8px_20px_rgba(30,215,96,0.28)]">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-extrabold tracking-tight text-[var(--text-primary)] truncate">
              Auralieys AI
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              Asisten Pintar Musik &amp; Fitur Aplikasi
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: 'welcome',
                  role: 'model',
                  text: 'Percakapan dibersihkan. Silakan tanya apa saja tentang Auralieys Studio!',
                  actions: [{ type: 'boost_power', label: 'Aktifkan Suara Besar' }],
                },
              ])
            }
            aria-label="Bersihkan chat"
            className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Auralieys AI"
            className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 py-4 space-y-3"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[86%] rounded-[20px] px-3.5 py-2.5 text-[13px] leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#1ed760] text-[#041b0c] font-semibold rounded-br-md'
                  : m.isError
                  ? 'bg-red-500/15 border border-red-500/30 text-red-200 rounded-bl-md'
                  : 'auv-card text-[var(--text-primary)] rounded-bl-md'
              }`}
            >
              {m.text}
            </div>
            {m.actions && m.actions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2 max-w-[92%]">
                {m.actions.map((act, idx) => (
                  <button
                    key={`${m.id}-act-${idx}`}
                    type="button"
                    onClick={() => onRunAction(act)}
                    className="tap-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1ed760]/16 hover:bg-[#1ed760]/24 border border-[#1ed760]/35 text-[#1ed760] text-[11.5px] font-bold cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3 shrink-0" />
                    <span>{act.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-start">
            <div className="auv-card rounded-[20px] rounded-bl-md px-3.5 py-2.5 inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="w-3.5 h-3.5 text-[#1ed760] animate-spin" />
              <span>Auralieys AI sedang berpikir...</span>
            </div>
          </div>
        )}

        {/* Quick Questions */}
        {messages.length <= 2 && !loading && (
          <div className="pt-2 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] px-1">
              <Sparkles className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Pertanyaan cepat</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="tap-press px-3 py-2 rounded-2xl auv-card text-left text-[11.5px] font-semibold text-[var(--text-primary)] hover:border-[#1ed760]/40 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="relative z-10 p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-main)]/88 backdrop-blur-2xl shrink-0"
      >
        <div className="auv-card flex items-center gap-2 rounded-full pl-4 pr-1.5 py-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya tentang fitur atau minta saran lagu..."
            className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[36px]"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="Kirim pertanyaan ke Auralieys AI"
            className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#041b0c] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      </form>
    </div>
  );
}
