import { useEffect, useState } from 'react';
import {
  Loader2,
  Music2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { createCoverDataUri, formatTime } from '../data';
import { apiUrl } from '../services/apiConfig';
import { searchOnlineSongs } from '../services/musicSearch';
import { Track } from '../types';

interface AiPlaylistModalProps {
  open: boolean;
  allKnownTracks: Track[];
  onClose: () => void;
  onSavePlaylist: (payload: {
    name: string;
    subtitle: string;
    tracks: Track[];
    playNow: boolean;
  }) => void;
  onToast: (msg: string) => void;
}

interface PlaylistPlanResponse {
  title: string;
  description: string;
  moodTag: string;
  searchQueries: string[];
  source?: 'ai' | 'fallback';
}

const QUICK_PROMPTS = [
  'Musik santai buat begadang ngoding',
  'Beat kenceng buat gym & lari',
  'Lagu galau akustik pas hujan malam',
  'Phonk & bass buat main game atau nyetir',
  'Pop Indonesia santai buat nongkrong sore',
];

function buildLocalFallbackPlan(rawPrompt: string): PlaylistPlanResponse {
  const low = rawPrompt.toLowerCase();
  if (/(ngoding|coding|begadang|belajar|study|fokus|kerja)/.test(low)) {
    return {
      title: 'Fokus Malam & Ngoding',
      description: `Beat lo-fi & instrumental tenang untuk menemani "${rawPrompt}".`,
      moodTag: 'Fokus & Santai',
      searchQueries: ['lofi chill beats', 'piano study focus', 'chillhop instrumental'],
      source: 'fallback',
    };
  }
  if (/(gym|olahraga|lari|workout|cardio|semangat|energ)/.test(low)) {
    return {
      title: 'Pump Energi & Gym',
      description: `Beat cepat dan bass nendang buat "${rawPrompt}".`,
      moodTag: 'Energi Tinggi',
      searchQueries: ['workout edm hits', 'gym hype music', 'running pop energy'],
      source: 'fallback',
    };
  }
  if (/(galau|sedih|hujan|malam|senja|rindu)/.test(low)) {
    return {
      title: 'Rintik Malam & Senja',
      description: `Lagu akustik & melankolis pilihan buat "${rawPrompt}".`,
      moodTag: 'Galau & Syahdu',
      searchQueries: ['galau indonesia populer', 'indie akustik indonesia', 'lagu sedih indonesia'],
      source: 'fallback',
    };
  }
  if (/(game|gaming|mabar|phonk|drift|nyetir)/.test(low)) {
    return {
      title: 'Neon Drive & Phonk',
      description: `Drift phonk dan bass cepat sesuai suasana "${rawPrompt}".`,
      moodTag: 'Adrenalin',
      searchQueries: ['brazilian phonk viral', 'drift phonk', 'synthwave night drive'],
      source: 'fallback',
    };
  }
  const shortTopic = rawPrompt
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  return {
    title: `Mix ${shortTopic || 'Pilihan AI'}`,
    description: `Playlist khusus Zynova berdasarkan permintaan "${rawPrompt}".`,
    moodTag: 'Kustom AI',
    searchQueries: [rawPrompt.slice(0, 70), `${shortTopic} hits`, `${shortTopic} populer`].filter(Boolean),
    source: 'fallback',
  };
}

function rankLocalMatches(tracks: Track[], prompt: string, queries: string[]): Track[] {
  const tokens = Array.from(
    new Set(
      `${prompt} ${queries.join(' ')}`
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3)
    )
  );
  if (!tokens.length) return [];

  const scored: Array<{ track: Track; score: number }> = [];
  for (const t of tracks) {
    const hay = `${t.title} ${t.artist} ${t.mood}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 2;
    }
    if (score > 0) {
      if (t.fullResolved && t.audioUrl) score += 1;
      scored.push({ track: t, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}

export function AiPlaylistModal({
  open,
  allKnownTracks,
  onClose,
  onSavePlaylist,
  onToast,
}: AiPlaylistModalProps) {
  const [prompt, setPrompt] = useState('');
  const [targetCount, setTargetCount] = useState<8 | 12 | 16>(12);
  const [phase, setPhase] = useState<'idle' | 'planning' | 'searching' | 'done'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [planSource, setPlanSource] = useState<'ai' | 'fallback'>('ai');
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [playlistDesc, setPlaylistDesc] = useState('');
  const [moodTag, setMoodTag] = useState('');
  const [curatedTracks, setCuratedTracks] = useState<Track[]>([]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
  }, [open]);

  if (!open) return null;

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setErrorMsg('Tuliskan suasana, aktivitas, atau genre lagu terlebih dahulu.');
      return;
    }

    setErrorMsg(null);
    setPhase('planning');

    let plan: PlaylistPlanResponse;
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 14000) : null;
      const res = await fetch(apiUrl('/api/ai/generate-playlist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: cleanPrompt, targetCount }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timer !== null) window.clearTimeout(timer);
      if (res.ok) {
        plan = (await res.json()) as PlaylistPlanResponse;
      } else {
        plan = buildLocalFallbackPlan(cleanPrompt);
      }
    } catch {
      plan = buildLocalFallbackPlan(cleanPrompt);
    }

    setPhase('searching');
    setPlanSource(plan.source === 'ai' ? 'ai' : 'fallback');
    setPlaylistTitle(plan.title || 'Playlist AI Zynova');
    setPlaylistDesc(plan.description || `Kurasi otomatis untuk "${cleanPrompt}"`);
    setMoodTag(plan.moodTag || 'Kurasi AI');

    const queries = Array.isArray(plan.searchQueries) && plan.searchQueries.length > 0
      ? plan.searchQueries.slice(0, 4)
      : [cleanPrompt];

    // 1. Collect matching tracks from existing local library first
    const localMatches = rankLocalMatches(allKnownTracks, cleanPrompt, queries);

    // 2. Search Zynova online catalog in parallel using AI queries
    const onlineBatches = await Promise.all(
      queries.map((q) => searchOnlineSongs(q, Math.max(6, Math.ceil(targetCount / 2))).catch(() => [] as Track[]))
    );

    const seenKeys = new Set<string>();
    const collected: Track[] = [];
    const addUnique = (t: Track) => {
      if (collected.length >= targetCount) return;
      const normKey = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
      if (seenKeys.has(t.id) || seenKeys.has(normKey)) return;
      seenKeys.add(t.id);
      seenKeys.add(normKey);
      collected.push({
        ...t,
        cover: t.cover || createCoverDataUri(t.title, t.c1, t.c2, t.shape),
      });
    };

    // Interleave online search results + strong local matches
    localMatches.slice(0, Math.min(4, Math.floor(targetCount / 3))).forEach(addUnique);
    const maxLen = Math.max(0, ...onlineBatches.map((b) => b.length));
    for (let i = 0; i < maxLen && collected.length < targetCount; i++) {
      for (const batch of onlineBatches) {
        if (batch[i]) addUnique(batch[i]);
      }
    }
    localMatches.forEach(addUnique);

    if (collected.length === 0) {
      setPhase('idle');
      setErrorMsg('Belum menemukan lagu yang cocok. Coba ubah kata kunci atau periksa koneksi internet.');
      return;
    }

    setCuratedTracks(collected);
    setPhase('done');
  };

  const handleRemoveTrack = (id: string) => {
    setCuratedTracks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSave = (playNow: boolean) => {
    if (curatedTracks.length === 0) {
      onToast('Minimal pilih 1 lagu di playlist');
      return;
    }
    const finalName = playlistTitle.trim() || 'Playlist AI Zynova';
    const finalDesc = playlistDesc.trim() || `Disusun otomatis oleh Zynova AI`;
    onSavePlaylist({
      name: finalName,
      subtitle: moodTag ? `${moodTag} · ${finalDesc}` : finalDesc,
      tracks: curatedTracks,
      playNow,
    });
    onClose();
  };

  const isBusy = phase === 'planning' || phase === 'searching';

  return (
    <div className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] rounded-t-[28px] sm:rounded-[28px] bg-[#12161f] border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#1ed760] to-[#0ea5e9] flex items-center justify-center text-[#051b0c] shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-extrabold tracking-tight truncate">
                Pembuat Playlist AI
              </h2>
              <p className="text-[11px] text-white/55 truncate">
                Susun playlist otomatis dari deskripsi mood atau aktivitasmu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pembuat Playlist AI"
            className="tap-press w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/80 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-4">
          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/60">
              Jelaskan Playlist yang Kamu Mau
            </label>
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='Contoh: "musik santai buat begadang ngoding" atau "beat kenceng buat gym"'
              className="w-full rounded-2xl bg-white/[0.06] border border-white/12 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/35 outline-none focus:border-[#1ed760] resize-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setPrompt(q)}
                  className="tap-press px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/10 text-[10.5px] font-semibold text-white/75 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[12px] font-bold text-white block">Jumlah Lagu</span>
              <span className="text-[10.5px] text-white/50">Target panjang playlist</span>
            </div>
            <div className="flex items-center gap-1.5">
              {([8, 12, 16] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setTargetCount(cnt)}
                  className={`tap-press px-3 py-1.5 rounded-full text-[11.5px] font-bold border cursor-pointer tabular-nums ${
                    targetCount === cnt
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                      : 'bg-white/[0.06] text-white/75 border-white/10'
                  }`}
                >
                  {cnt} lagu
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleGenerate()}
            className="tap-press w-full py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-[13.5px] font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 shadow-[0_10px_28px_rgba(30,215,96,0.28)]"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {phase === 'planning' ? 'Menyusun konsep playlist...' : 'Mencari lagu yang cocok...'}
                </span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                <span>{phase === 'done' ? 'Susun Ulang Playlist' : 'Buat Playlist Otomatis'}</span>
              </>
            )}
          </button>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-red-500/15 border border-red-400/30 text-[12px] text-red-200">
              {errorMsg}
            </div>
          )}

          {phase === 'done' && curatedTracks.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-white/[0.06] border border-white/12 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#1ed760]">
                    {planSource === 'ai' ? 'Kurasi Zynova AI' : 'Kurasi Katalog Pintar'}
                  </span>
                  {moodTag && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold text-white/80">
                      {moodTag}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={playlistTitle}
                  onChange={(e) => setPlaylistTitle(e.target.value)}
                  placeholder="Judul playlist..."
                  className="w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 text-[14px] font-extrabold text-white outline-none focus:border-[#1ed760]"
                />
                <input
                  type="text"
                  value={playlistDesc}
                  onChange={(e) => setPlaylistDesc(e.target.value)}
                  placeholder="Deskripsi singkat playlist..."
                  className="w-full rounded-xl bg-black/25 border border-white/10 px-3 py-1.5 text-[11.5px] text-white/80 outline-none focus:border-[#1ed760]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11.5px] font-bold text-white/70 mb-2 px-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5 text-[#1ed760]" />
                    <span>Daftar Lagu Terpilih ({curatedTracks.length})</span>
                  </span>
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto no-scrollbar pr-0.5">
                  {curatedTracks.map((tr, idx) => (
                    <div
                      key={tr.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/8"
                    >
                      <span className="w-5 text-center text-[11px] font-bold text-white/40 tabular-nums">
                        {idx + 1}
                      </span>
                      <img
                        src={tr.cover}
                        alt={tr.title}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover shrink-0 bg-white/10"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[12.5px] font-bold text-white truncate leading-tight">
                          {tr.title}
                        </div>
                        <div className="text-[10.5px] text-white/55 truncate">
                          {tr.artist} · {formatTime(tr.duration)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveTrack(tr.id)}
                        aria-label={`Hapus ${tr.title}`}
                        className="tap-press w-7 h-7 rounded-full hover:bg-red-500/20 text-white/45 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions when tracks are ready */}
        {phase === 'done' && curatedTracks.length > 0 && (
          <div className="px-5 py-3.5 border-t border-white/10 bg-black/30 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSave(false)}
              className="tap-press flex-1 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Simpan ke Pustaka</span>
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              className="tap-press flex-1 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Simpan &amp; Putar</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
