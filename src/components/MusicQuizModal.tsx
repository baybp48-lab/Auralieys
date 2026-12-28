import { useCallback, useEffect, useState } from 'react';
import { Award, Flame, Loader2, Play, RotateCcw, Trophy, Volume2, X } from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { searchOnlineSongs } from '../services/musicSearch';
import { Track } from '../types';

interface MusicQuizModalProps {
  open: boolean;
  libraryTracks: Track[];
  highScore: number;
  onUpdateHighScore: (score: number) => void;
  onClose: () => void;
  onPauseMainPlayer: () => void;
}

interface QuizRound {
  answer: Track;
  options: Track[];
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function MusicQuizModal({
  open,
  libraryTracks,
  highScore,
  onUpdateHighScore,
  onClose,
  onPauseMainPlayer,
}: MusicQuizModalProps) {
  const [pool, setPool] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [round, setRound] = useState<QuizRound | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [snippetLeft, setSnippetLeft] = useState(0);

  const pickRound = useCallback((sourcePool: Track[]) => {
    if (sourcePool.length < 4) return;
    const shuffled = shuffleArr(sourcePool);
    const answer = shuffled[0];
    const distractors = shuffled.slice(1, 4);
    setRound({ answer, options: shuffleArr([answer, ...distractors]) });
    setSelectedId(null);
    setSnippetLeft(7);
    audioEngine.start(answer, true, 0);
  }, []);

  useEffect(() => {
    if (!open) {
      audioEngine.stop();
      setSnippetLeft(0);
      return;
    }
    onPauseMainPlayer();
    const playableLib = libraryTracks.filter((t) => Boolean(t.audioUrl));
    if (playableLib.length >= 4) {
      setPool(playableLib);
      pickRound(playableLib);
      return;
    }
    setLoading(true);
    searchOnlineSongs('pop indonesia', 16)
      .then((res) => {
        const merged = [...playableLib, ...res].filter(
          (t, i, arr) => arr.findIndex((x) => x.id === t.id) === i
        );
        setPool(merged);
        pickRound(merged);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Countdown for 7-second snippet
  useEffect(() => {
    if (!open || !round || selectedId || snippetLeft <= 0) return;
    const id = window.setTimeout(() => {
      setSnippetLeft((prev) => {
        if (prev <= 1) {
          audioEngine.stop();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearTimeout(id);
  }, [open, round, selectedId, snippetLeft]);

  if (!open) return null;

  const handleAnswer = (opt: Track) => {
    if (!round || selectedId) return;
    setSelectedId(opt.id);
    const correct = opt.id === round.answer.id;
    audioEngine.playQuizTone(correct);
    if (correct) {
      const nextScore = score + 10 + streak * 5;
      setScore(nextScore);
      setStreak((s) => s + 1);
      if (nextScore > highScore) onUpdateHighScore(nextScore);
    } else {
      setStreak(0);
    }
  };

  const replaySnippet = () => {
    if (!round) return;
    setSnippetLeft(7);
    audioEngine.start(round.answer, true, 0);
  };

  return (
    <div
      onClick={() => {
        audioEngine.stop();
        onClose();
      }}
      className="absolute inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-[30px] border border-white/15 bg-gradient-to-b from-[#161c20] to-[#0a0d10] p-5 text-white shadow-[0_32px_90px_rgba(0,0,0,0.85)] space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-[#1ed760]/18 text-[#1ed760] flex items-center justify-center">
              <Trophy className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-[17px] font-extrabold leading-tight">Tebak Lagu Live</h3>
              <p className="text-[11px] text-white/55 tabular-nums">
                Rekor tertinggi: {highScore} poin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              audioEngine.stop();
              onClose();
            }}
            aria-label="Tutup Tebak Lagu"
            className="tap-press w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Score & Streak pills */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white/55">Skor</span>
            <span className="text-[16px] font-extrabold text-[#1ed760] tabular-nums flex items-center gap-1">
              <Award className="w-4 h-4" /> {score}
            </span>
          </div>
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white/55">Beruntun</span>
            <span className="text-[16px] font-extrabold text-orange-400 tabular-nums flex items-center gap-1">
              <Flame className="w-4 h-4" /> {streak}×
            </span>
          </div>
        </div>

        {loading || !round ? (
          <div className="py-12 flex flex-col items-center gap-2 text-white/60">
            <Loader2 className="w-7 h-7 animate-spin text-[#1ed760]" />
            <span className="text-xs font-semibold">Menyiapkan lagu tebak-tebakan...</span>
          </div>
        ) : (
          <>
            {/* Audio Clue Card */}
            <div className="rounded-[22px] bg-white/[0.06] border border-white/12 p-4 flex items-center gap-3.5">
              <div className="relative w-14 h-14 rounded-2xl overflow-hidden shrink-0 border border-white/15 bg-black/40 flex items-center justify-center">
                {selectedId ? (
                  <img
                    src={round.answer.cover}
                    alt={round.answer.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Volume2 className={`w-6 h-6 text-[#1ed760] ${snippetLeft > 0 ? 'animate-pulse' : ''}`} />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="text-xs font-bold text-white/90 truncate">
                  {selectedId ? round.answer.title : 'Dengarkan cuplikan lagunya!'}
                </div>
                <div className="text-[11px] text-white/55 truncate">
                  {selectedId ? round.answer.artist : snippetLeft > 0 ? `Sisa waktu: ${snippetLeft} dtk` : 'Cuplikan selesai'}
                </div>
                <div className="h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-[#1ed760] transition-all duration-500"
                    style={{ width: `${(snippetLeft / 7) * 100}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={replaySnippet}
                aria-label="Putar ulang cuplikan"
                className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* 4 Choices */}
            <div className="space-y-2">
              {round.options.map((opt) => {
                const isPicked = selectedId === opt.id;
                const isCorrect = opt.id === round.answer.id;
                let cls = 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.11]';
                if (selectedId) {
                  if (isCorrect) cls = 'bg-[#1ed760]/22 border-[#1ed760] text-[#1ed760]';
                  else if (isPicked) cls = 'bg-red-500/22 border-red-400 text-red-300';
                  else cls = 'bg-white/[0.03] border-white/5 text-white/40';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(selectedId)}
                    onClick={() => handleAnswer(opt)}
                    className={`tap-press w-full px-4 py-3 rounded-2xl border text-left transition-all cursor-pointer disabled:cursor-default ${cls}`}
                  >
                    <div className="text-[13px] font-bold truncate">{opt.title}</div>
                    <div className="text-[11px] opacity-70 truncate">{opt.artist}</div>
                  </button>
                );
              })}
            </div>

            {selectedId && (
              <button
                type="button"
                onClick={() => pickRound(pool)}
                className="tap-press w-full py-3 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Lagu Berikutnya</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
