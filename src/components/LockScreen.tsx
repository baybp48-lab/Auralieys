import { useEffect, useRef, useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { hashPin } from '../data';

interface LockScreenProps {
  profileName: string;
  pinHash: string;
  onUnlock: () => void;
  onResetPin: () => void;
}

export function LockScreen({ profileName, pinHash, onUnlock, onResetPin }: LockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, []);

  const checkPin = async (next: string) => {
    const hashed = await hashPin(next);
    if (hashed === pinHash) {
      setError(null);
      setDigits('');
      onUnlock();
    } else {
      setError('PIN salah. Coba lagi.');
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
      clearTimerRef.current = window.setTimeout(() => {
        clearTimerRef.current = null;
        setDigits('');
      }, 180);
    }
  };

  const handleDigit = (d: string) => {
    if (digits.length >= 4) return;
    setError(null);
    const next = digits + d;
    setDigits(next);
    if (next.length === 4) {
      checkPin(next);
    }
  };

  const handleBackspace = () => {
    setError(null);
    setDigits((prev) => prev.slice(0, -1));
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#040407]/95 backdrop-blur-2xl px-6 text-white">
      <div className="relative w-full max-w-[340px] rounded-[34px] border border-white/15 bg-gradient-to-b from-[#161920]/95 to-[#0b0d12]/95 p-7 shadow-[0_32px_90px_rgba(0,0,0,0.85)] text-center overflow-hidden">
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-48 rounded-full bg-[#1ed760]/20 blur-3xl" />

        <div className="relative space-y-2 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#1ed760]/18 border border-[#1ed760]/35 text-[#1ed760] flex items-center justify-center mx-auto shadow-[0_10px_28px_rgba(30,215,96,0.2)]">
            {error ? <Lock className="w-6 h-6 text-red-400" /> : <ShieldCheck className="w-7 h-7" />}
          </div>
          <h1 className="text-[20px] font-extrabold tracking-tight pt-1">Zynova Terkunci</h1>
          <p className="text-xs text-white/60">
            Masukkan PIN 4 digit untuk membuka {profileName}
          </p>
        </div>

        {/* 4 PIN dots */}
        <div className="relative flex items-center justify-center gap-4 mb-3">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                  error
                    ? 'bg-red-400 shadow-[0_0_12px_rgba(248,113,113,0.7)]'
                    : filled
                    ? 'bg-[#1ed760] scale-110 shadow-[0_0_14px_rgba(30,215,96,0.65)]'
                    : 'bg-white/20'
                }`}
              />
            );
          })}
        </div>

        <div className="h-5 mb-4 text-xs font-semibold text-red-400">
          {error || ''}
        </div>

        {/* Numeric Keypad */}
        <div className="relative grid grid-cols-3 gap-3 max-w-[248px] mx-auto mb-5">
          {keys.map((k, i) => {
            if (!k) return <div key={`empty-${i}`} />;
            if (k === 'del') {
              return (
                <button
                  key="del"
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Hapus digit"
                  className="tap-press h-16 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-white/80 cursor-pointer"
                >
                  <Delete className="w-5 h-5" />
                </button>
              );
            }
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleDigit(k)}
                className="tap-press h-16 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-[22px] font-bold tabular-nums text-white cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
              >
                {k}
              </button>
            );
          })}
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="text-[11.5px] font-semibold text-white/45 hover:text-white/75 cursor-pointer"
          >
            Lupa PIN?
          </button>
        ) : (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] text-white/60 leading-snug">
              Reset akan mematikan kunci PIN lokal (lagu &amp; playlist tetap aman).
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="tap-press px-3.5 py-1.5 rounded-full bg-white/10 text-[11px] font-semibold text-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onResetPin}
                className="tap-press px-3.5 py-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold cursor-pointer"
              >
                Matikan PIN
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
