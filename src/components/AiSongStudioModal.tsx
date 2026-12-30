import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Music2,
  Play,
  Plus,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { formatTime } from '../data';
import {
  AiSongSpec,
  AiVocalVoice,
  composeAndSynthesizeAiSong,
} from '../services/aiMusicSynth';
import { Track } from '../types';

interface AiSongStudioModalProps {
  open: boolean;
  artistName: string;
  onClose: () => void;
  onPlayTrack: (track: Track) => void;
  onSaveToLibrary: (track: Track) => void;
  onDownloadOffline: (track: Track) => void;
  onToast: (msg: string) => void;
}

const GENRE_OPTIONS = [
  { id: 'Pop Indo Estetik', label: 'Pop Indo' },
  { id: 'Lo-Fi Chill', label: 'Lo-Fi' },
  { id: 'Synthwave Neon', label: 'Synthwave' },
  { id: 'Phonk Drift', label: 'Phonk' },
  { id: 'Akustik Senja', label: 'Akustik' },
] as const;

const VOICE_OPTIONS: Array<{ id: AiVocalVoice; label: string; desc: string }> = [
  { id: 'Kore', label: 'Kore', desc: 'Wanita Cerah' },
  { id: 'Zephyr', label: 'Zephyr', desc: 'Wanita Lembut' },
  { id: 'Puck', label: 'Puck', desc: 'Pria Pop' },
  { id: 'Charon', label: 'Charon', desc: 'Pria Hangat' },
  { id: 'Fenrir', label: 'Fenrir', desc: 'Pria Enerjik' },
  { id: 'none', label: 'Instrumen', desc: 'Tanpa Vokal' },
];

const MOOD_OPTIONS = [
  'Santai & Hangat',
  'Romantis Malam',
  'Semangat & Nendang',
  'Melankolis Hujan',
  'Fokus Belajar',
] as const;

const PROMPT_IDEAS = [
  'Lagu santai ditemani hujan malam dan lampu kota di Jakarta',
  'Beat neon malam penuh semangat buat nyetir di jalan tol',
  'Melodi akustik hangat tentang kenangan senja bersama seseorang',
  'Musik lo-fi tenang untuk begadang ngerjain tugas sampai pagi',
];

export function AiSongStudioModal({
  open,
  artistName,
  onClose,
  onPlayTrack,
  onSaveToLibrary,
  onDownloadOffline,
  onToast,
}: AiSongStudioModalProps) {
  const [prompt, setPrompt] = useState('');
  const [genre, setGenre] = useState<string>('Pop Indo Estetik');
  const [mood, setMood] = useState<string>('Santai & Hangat');
  const [tempoMode, setTempoMode] = useState<'pelan' | 'sedang' | 'cepat'>('sedang');
  const [durationSec, setDurationSec] = useState<number>(45);
  const [vocalVoice, setVocalVoice] = useState<AiVocalVoice>('Kore');
  const [composerName, setComposerName] = useState<string>(artistName || 'Zynova Studio');

  const [stepPhase, setStepPhase] = useState<'idle' | 'composing' | 'vocals' | 'rendering' | 'done'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [vocalWarning, setVocalWarning] = useState<string | null>(null);
  const [hasVocalsResult, setHasVocalsResult] = useState(false);
  const [resultTrack, setResultTrack] = useState<Track | null>(null);
  const [resultSpec, setResultSpec] = useState<AiSongSpec | null>(null);
  const [peakBars, setPeakBars] = useState<number[]>([]);
  const [wavBlob, setWavBlob] = useState<Blob | null>(null);
  const [savedLib, setSavedLib] = useState(false);

  useEffect(() => {
    if (open && artistName && composerName === 'Zynova Studio') {
      setComposerName(artistName);
    }
  }, [open, artistName, composerName]);

  if (!open) return null;

  const isBusy = stepPhase === 'composing' || stepPhase === 'vocals' || stepPhase === 'rendering';

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || isBusy) {
      if (!cleanPrompt) setErrorMsg('Tulis ide atau suasana lagu terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setVocalWarning(null);
    setHasVocalsResult(false);
    setSavedLib(false);
    setResultTrack(null);
    setStepPhase('composing');

    try {
      const res = await composeAndSynthesizeAiSong({
        prompt: cleanPrompt,
        genre,
        mood,
        tempoMode,
        durationSec,
        artistName: composerName.trim() || artistName || 'Zynova Studio',
        vocalVoice,
        onPhase: (phase) => setStepPhase(phase),
      });

      setResultTrack(res.track);
      setResultSpec(res.spec);
      setPeakBars(res.peakBars);
      setWavBlob(res.wavBlob);
      setHasVocalsResult(res.hasVocals);
      if (res.vocalWarning) setVocalWarning(res.vocalWarning);
      setStepPhase('done');
      onToast(
        res.hasVocals
          ? `Lagu AI "${res.track.title}" dengan vokal ${vocalVoice} siap diputar!`
          : `Lagu AI "${res.track.title}" siap diputar!`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat lagu dengan AI.';
      setErrorMsg(msg);
      setStepPhase('idle');
    }
  };

  const handleExportDirectWav = () => {
    if (!wavBlob || !resultTrack) return;
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${resultTrack.title.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'zynova-ai'}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    onToast('File audio .WAV diunduh!');
  };

  return (
    <div className="absolute inset-0 z-[88] bg-[var(--bg-main)] flex flex-col overflow-hidden">
      {/* Subtle Nebula Backdrop */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[250px] overflow-hidden z-0">
        <div
          className="w-full h-full opacity-40 blur-[76px]"
          style={{
            background:
              'radial-gradient(circle at 20% 0%, #8b5cf6, transparent 58%), radial-gradient(circle at 85% 15%, #1ed760, transparent 58%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg-main)]/65 to-[var(--bg-main)]" />
      </div>

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/80 backdrop-blur-2xl shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#8b5cf6] to-[#1ed760] text-[#04140a] flex items-center justify-center shrink-0 shadow-[0_8px_22px_rgba(139,92,246,0.32)]">
            <Wand2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-extrabold tracking-tight text-[var(--text-primary)] truncate">
              Studio Lagu AI
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              Ciptakan musik stereo + vokal nyanyi &amp; lirik AI
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Studio Lagu AI"
          className="tap-press w-10 h-10 rounded-full auv-card text-[var(--text-primary)] flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-10 space-y-4">
        {/* Prompt Composer Card */}
        <div className="auv-card rounded-[24px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
              Ide &amp; Cerita Lagu
            </span>
            <Sparkles className="w-4 h-4 text-[#1ed760]" />
          </div>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Contoh: Lagu santai malam hari sambil lihat rintik hujan dan lampu jalan kota..."
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[#1ed760] resize-none"
          />

          {/* Quick Inspiration Ideas */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {PROMPT_IDEAS.map((idea, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setPrompt(idea)}
                className="tap-press px-3 py-1.5 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {idea.slice(0, 32)}...
              </button>
            ))}
          </div>
        </div>

        {/* Genre & Mood Selectors */}
        <div className="auv-card rounded-[24px] p-4 space-y-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
              Genre Musik
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {GENRE_OPTIONS.map((g) => {
                const active = genre === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGenre(g.id)}
                    className={`tap-press px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border ${
                      active
                        ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                        : 'bg-[var(--bg-main)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
              Suasana (Mood)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_OPTIONS.map((m) => {
                const active = mood === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMood(m)}
                    className={`tap-press px-3 py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer border ${
                      active
                        ? 'bg-violet-500/20 text-violet-300 border-violet-400/50'
                        : 'bg-[var(--bg-main)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tempo & Duration */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Tempo
              </div>
              <div className="grid grid-cols-3 p-1 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                {(['pelan', 'sedang', 'cepat'] as const).map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setTempoMode(tp)}
                    className={`tap-press py-1.5 rounded-full text-[11px] font-bold capitalize cursor-pointer ${
                      tempoMode === tp
                        ? 'bg-[#1ed760] text-[#051b0c]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {tp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Durasi
              </div>
              <div className="grid grid-cols-3 p-1 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                {[30, 45, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationSec(sec)}
                    className={`tap-press py-1.5 rounded-full text-[11px] font-bold tabular-nums cursor-pointer ${
                      durationSec === sec
                        ? 'bg-[#1ed760] text-[#051b0c]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {sec}d
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
              Vokal Penyanyi AI
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {VOICE_OPTIONS.map((v) => {
                const active = vocalVoice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVocalVoice(v.id)}
                    className={`tap-press px-3 py-1.5 rounded-2xl text-left whitespace-nowrap shrink-0 cursor-pointer border ${
                      active
                        ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                        : 'bg-[var(--bg-main)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="text-[11.5px] font-extrabold leading-tight">{v.label}</div>
                    <div
                      className={`text-[10px] leading-tight ${
                        active ? 'text-[#051b0c]/75 font-semibold' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {v.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
              Nama Pencipta / Artis
            </label>
            <input
              type="text"
              maxLength={36}
              value={composerName}
              onChange={(e) => setComposerName(e.target.value)}
              placeholder="Nama kamu atau Zynova Studio"
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[#1ed760]"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-xs font-semibold text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Primary Generate Action Button */}
        <button
          type="button"
          disabled={isBusy}
          onClick={handleGenerate}
          className="tap-press w-full py-3.5 rounded-full bg-gradient-to-r from-[#1ed760] to-[#10b981] text-[#041b0c] text-sm font-extrabold flex items-center justify-center gap-2 shadow-[0_12px_30px_rgba(30,215,96,0.3)] cursor-pointer disabled:opacity-65"
        >
          {isBusy ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {stepPhase === 'composing'
                  ? 'Merancang melodi & lirik dengan AI...'
                  : stepPhase === 'vocals'
                  ? `Merekam suara vokal AI (${vocalVoice})...`
                  : 'Menggabungkan vokal & musik WAV...'}
              </span>
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              <span>{resultTrack ? 'Buat Variasi Lagu Baru' : 'Ciptakan Lagu Sekarang'}</span>
            </>
          )}
        </button>

        {/* Generated Song Result Card */}
        {resultTrack && stepPhase === 'done' && (
          <div className="rounded-[24px] p-4 border border-[#1ed760]/35 bg-gradient-to-br from-[#12261e] via-[#11141a] to-[#171226] text-white space-y-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
            <div className="flex items-center gap-3">
              <img
                src={resultTrack.cover}
                alt={resultTrack.title}
                className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-white/15 shadow-lg"
              />
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1ed760]">
                  {hasVocalsResult ? `Lagu + Vokal AI (${vocalVoice}) Siap` : 'Lagu Instrumental AI Siap'}
                </div>
                <h3 className="text-[16px] font-extrabold truncate leading-tight mt-0.5">
                  {resultTrack.title}
                </h3>
                <p className="text-xs text-white/65 truncate tabular-nums">
                  {resultTrack.artist} · {resultSpec?.bpm || 108} BPM · {formatTime(resultTrack.duration)}
                </p>
              </div>
              <Music2 className="w-5 h-5 text-white/35 shrink-0" />
            </div>

            {vocalWarning && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3 py-2 text-[11px] font-medium text-amber-200 leading-snug">
                {vocalWarning}
              </div>
            )}

            {/* Synthesized Waveform Preview */}
            {peakBars.length > 0 && (
              <div className="h-10 flex items-center gap-[3px] px-1">
                {peakBars.map((p, idx) => (
                  <span
                    key={idx}
                    className="flex-1 rounded-full bg-gradient-to-t from-[#1ed760] to-[#34d399]"
                    style={{ height: `${Math.round(p * 100)}%` }}
                  />
                ))}
              </div>
            )}

            {/* LRC Lyric Preview */}
            {resultTrack.lyrics.length > 0 && (
              <div className="rounded-2xl bg-black/30 border border-white/10 p-3 max-h-[118px] overflow-y-auto no-scrollbar space-y-1">
                {resultTrack.lyrics.slice(0, 6).map((l, idx) => (
                  <div key={idx} className="text-xs text-white/80 leading-snug">
                    <span className="text-[10px] font-bold text-[#1ed760] tabular-nums mr-2">
                      {formatTime(l.t)}
                    </span>
                    {l.text}
                  </div>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!savedLib) {
                    onSaveToLibrary(resultTrack);
                    onDownloadOffline(resultTrack);
                    setSavedLib(true);
                  }
                  onPlayTrack(resultTrack);
                  onClose();
                }}
                className="tap-press py-2.5 px-2 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar</span>
              </button>

              <button
                type="button"
                disabled={savedLib}
                onClick={() => {
                  onSaveToLibrary(resultTrack);
                  onDownloadOffline(resultTrack);
                  setSavedLib(true);
                }}
                className={`tap-press py-2.5 px-2 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer border ${
                  savedLib
                    ? 'bg-white/15 border-[#1ed760]/45 text-[#1ed760]'
                    : 'bg-white/10 border-white/15 text-white'
                }`}
              >
                {savedLib ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{savedLib ? 'Tersimpan' : 'Pustaka'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!savedLib) {
                    onSaveToLibrary(resultTrack);
                    onDownloadOffline(resultTrack);
                    setSavedLib(true);
                  }
                  handleExportDirectWav();
                }}
                className="tap-press py-2.5 px-2 rounded-full bg-white/10 border border-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Simpan WAV</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
