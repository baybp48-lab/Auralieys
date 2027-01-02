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
import { apiUrl } from '../services/apiConfig';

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
    fxBypass?: boolean;
    pbQuality?: string;
    libraryCount: number;
    offlineCount: number;
    playlistCount: number;
  };
  onRunAction: (action: AiAction) => void;
  onSetStyle?: (style: SoundStyleId) => void;
}

const STARTER_PROMPTS = [
  'Kenapa suara musik patah-patah?',
  'Cara bikin suara bass nendang & kencang?',
  'Cara download lagu supaya bisa diputar offline?',
  'Cara pakai Dengar Bersama & Obrolan Umum?',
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
      text: 'Halo! Aku Zynova AI. Tanya aku apa saja soal cara memaksimalkan audio, equalizer, download musik offline, playlist Spotify, atau minta rekomendasi lagu!',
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

    const priorHistory = messages
      .filter((m) => m.id !== 'welcome' && !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setLoading(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 50000);
    const bodyStr = JSON.stringify({
      message: clean,
      history: priorHistory,
      appContext,
    });

    const primaryUrl = apiUrl('/api/ai/chat');
    const candidateUrls =
      primaryUrl !== '/api/ai/chat' ? [primaryUrl, '/api/ai/chat'] : [primaryUrl];

    try {
      let lastErr: Error | null = null;
      let succeeded = false;

      for (let attempt = 0; attempt < 2 && !succeeded; attempt++) {
        const targetUrl = candidateUrls[Math.min(attempt, candidateUrls.length - 1)];
        try {
          const res = await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: bodyStr,
          });
          const ct = res.headers.get('content-type') || '';
          const rawText = await res.text();
          let data: { reply?: string; actions?: AiAction[]; error?: string } = {};
          const trimmed = rawText.trim();
          const looksHtml = trimmed.toLowerCase().startsWith('<!doctype') || trimmed.toLowerCase().startsWith('<html');

          if (!looksHtml && (ct.includes('application/json') || trimmed.startsWith('{'))) {
            try {
              data = JSON.parse(rawText) as { reply?: string; actions?: AiAction[]; error?: string };
            } catch {
              data = {};
            }
          }

          if (looksHtml) {
            lastErr = new Error(
              'Layanan Zynova AI belum terhubung ke server backend. Pastikan koneksi aktif atau muat ulang aplikasi.'
            );
            continue;
          }

          if (!res.ok) {
            const msg = data.error || 'Zynova AI sedang sibuk, coba kirim ulang ya.';
            if (res.status >= 500 && attempt === 0) {
              lastErr = new Error(msg);
              await new Promise((r) => window.setTimeout(r, 700));
              continue;
            }
            throw new Error(msg);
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
          succeeded = true;
        } catch (innerErr: unknown) {
          if (innerErr instanceof Error && innerErr.name === 'AbortError') {
            throw innerErr;
          }
          const rawMsg = innerErr instanceof Error ? innerErr.message : '';
          const isNetErr = /failed to fetch|networkerror|load failed/i.test(rawMsg);
          lastErr = isNetErr
            ? new Error(
                'Koneksi ke server Zynova AI terputus. Cek internet lalu tekan "Coba lagi".'
              )
            : innerErr instanceof Error
            ? innerErr
            : new Error('Gagal menghubungi Zynova AI.');
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 700));
            continue;
          }
          throw lastErr;
        }
      }
      if (!succeeded && lastErr) {
        throw lastErr;
      }
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const rawMsg = err instanceof Error ? err.message : '';
      const errText = isAbort
        ? 'Waktu tunggu Zynova AI habis. Coba kirim ulang pertanyaanmu.'
        : /failed to fetch|networkerror|load failed/i.test(rawMsg)
        ? 'Koneksi ke server Zynova AI terputus. Cek internet lalu tekan "Coba lagi".'
        : rawMsg || 'Gagal menghubungi Zynova AI.';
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
      window.clearTimeout(timer);
      setLoading(false);
    }
  };

  const retryLastPrompt = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser && !loading) {
      sendMessage(lastUser.text);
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
      <div className="relative z-10 flex items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--border-glass)] auv-glass-bar shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1ed760] to-[#0ea5e9] text-[#04140a] flex items-center justify-center shrink-0 shadow-[0_8px_20px_rgba(30,215,96,0.28)]">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-extrabold tracking-tight text-[var(--text-primary)] truncate">
              Zynova AI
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
                  text: 'Percakapan dibersihkan. Silakan tanya apa saja tentang Zynova!',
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
            aria-label="Tutup Zynova AI"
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
              className={`max-w-[86%] rounded-[20px] px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line break-words ${
                m.role === 'user'
                  ? 'bg-[#1ed760] text-[#041b0c] font-semibold rounded-br-md'
                  : m.isError
                  ? 'bg-red-500/15 border border-red-500/30 text-red-200 rounded-bl-md'
                  : 'auv-card text-[var(--text-primary)] rounded-bl-md'
              }`}
            >
              {m.text}
            </div>
            {m.isError && (
              <button
                type="button"
                onClick={retryLastPrompt}
                disabled={loading}
                className="tap-press mt-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-[11px] font-bold text-white cursor-pointer disabled:opacity-45"
              >
                Coba lagi
              </button>
            )}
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
              <span>Zynova AI sedang berpikir...</span>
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
        className="relative z-10 p-3 border-t border-[var(--border-glass)] auv-glass-bar shrink-0"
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
            aria-label="Kirim pertanyaan ke Zynova AI"
            className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#041b0c] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      </form>
    </div>
  );
}
