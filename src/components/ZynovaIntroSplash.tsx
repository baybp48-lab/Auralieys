import { useEffect, useState } from 'react';

interface ZynovaIntroSplashProps {
  smoothAnim?: boolean;
  onDone: () => void;
}

export function ZynovaIntroSplash({ smoothAnim = true, onDone }: ZynovaIntroSplashProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const fast = !smoothAnim || prefersReduced;
    const holdMs = fast ? 320 : 1480;
    const exitMs = fast ? 240 : 460;

    const t1 = window.setTimeout(() => setExiting(true), holdMs);
    const t2 = window.setTimeout(() => onDone(), holdMs + exitMs);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [smoothAnim, onDone]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onDone, 260);
  };

  return (
    <div
      role="status"
      aria-label="Membuka Zynova"
      onClick={handleSkip}
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#040608] select-none cursor-pointer overflow-hidden transition-[opacity,transform] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        exiting ? 'opacity-0 scale-[1.045] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Soft breathing emerald-cyan studio halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[340px] h-[340px] rounded-full blur-[78px] zynova-intro-aura"
        style={{
          background:
            'radial-gradient(circle at 40% 40%, rgba(30,215,96,0.42), rgba(56,189,248,0.22) 52%, transparent 74%)',
        }}
      />

      {/* Emblem & Sonic Ripple Centerpiece */}
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute w-[112px] h-[112px] rounded-[34px] border border-[#1ed760]/45 zynova-intro-ring-1"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute w-[112px] h-[112px] rounded-[34px] border border-[#38bdf8]/35 zynova-intro-ring-2"
        />

        {/* Iconic Zynova APK Cover */}
        <div className="relative w-[104px] h-[104px] rounded-[28px] p-[1.5px] bg-gradient-to-br from-[#1ed760]/65 via-white/25 to-[#38bdf8]/55 shadow-[0_24px_64px_rgba(30,215,96,0.28),0_12px_32px_rgba(0,0,0,0.65)] zynova-intro-cover overflow-hidden">
          <div className="relative w-full h-full rounded-[26.5px] bg-gradient-to-br from-[#0b1512] via-[#0a0c10] to-[#071e15] flex items-center justify-center overflow-hidden">
            {/* Specular diagonal glass sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-full w-[65%] skew-x-[-22deg] bg-gradient-to-r from-transparent via-white/22 to-transparent zynova-intro-sheen"
            />
            <svg
              viewBox="0 0 512 512"
              className="w-[74px] h-[74px] relative z-10"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="zynovaIntroGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#1ed760" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
              </defs>
              <circle
                cx="256"
                cy="256"
                r="164"
                fill="none"
                stroke="url(#zynovaIntroGrad)"
                strokeWidth="22"
                opacity="0.24"
              />
              <rect
                x="146"
                y="212"
                width="30"
                height="88"
                rx="15"
                fill="url(#zynovaIntroGrad)"
                className="zynova-intro-bar zynova-intro-bar-1"
              />
              <rect
                x="194"
                y="156"
                width="30"
                height="200"
                rx="15"
                fill="url(#zynovaIntroGrad)"
                className="zynova-intro-bar zynova-intro-bar-2"
              />
              <rect
                x="242"
                y="124"
                width="30"
                height="264"
                rx="15"
                fill="url(#zynovaIntroGrad)"
                className="zynova-intro-bar zynova-intro-bar-3"
              />
              <rect
                x="290"
                y="170"
                width="30"
                height="172"
                rx="15"
                fill="url(#zynovaIntroGrad)"
                className="zynova-intro-bar zynova-intro-bar-4"
              />
              <rect
                x="338"
                y="220"
                width="30"
                height="72"
                rx="15"
                fill="url(#zynovaIntroGrad)"
                className="zynova-intro-bar zynova-intro-bar-5"
              />
            </svg>
          </div>
        </div>
      </div>

      {/* Wordmark Reveal */}
      <div className="mt-6 text-center zynova-intro-wordmark">
        <div className="text-[30px] font-extrabold tracking-[-0.04em] leading-none text-white">
          Zynova
        </div>
        <div className="text-[12px] font-medium tracking-[0.14em] text-white/55 mt-2">
          Audio Studio
        </div>
      </div>
    </div>
  );
}
