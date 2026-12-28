import { Track } from '../types';

export function StringLights({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <svg
      className="pointer-events-none absolute top-0 left-0 right-0 h-10 w-full z-10 overflow-hidden"
      viewBox="0 0 430 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M0,4 Q72,26 144,10 T288,12 T430,8"
        fill="none"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1.3"
      />
      <circle className="bulb-anim" cx="28" cy="12" r="3.4" fill="#facc15" style={{ color: '#facc15' }} />
      <circle className="bulb-anim-2" cx="76" cy="18" r="3.4" fill="#38bdf8" style={{ color: '#38bdf8' }} />
      <circle className="bulb-anim-3" cx="122" cy="13" r="3.4" fill="#fb923c" style={{ color: '#fb923c' }} />
      <circle className="bulb-anim" cx="174" cy="12" r="3.4" fill="#facc15" style={{ color: '#facc15' }} />
      <circle className="bulb-anim-2" cx="226" cy="18" r="3.4" fill="#38bdf8" style={{ color: '#38bdf8' }} />
      <circle className="bulb-anim-3" cx="278" cy="13" r="3.4" fill="#fb923c" style={{ color: '#fb923c' }} />
      <circle className="bulb-anim" cx="332" cy="16" r="3.4" fill="#facc15" style={{ color: '#facc15' }} />
      <circle className="bulb-anim-2" cx="386" cy="11" r="3.4" fill="#38bdf8" style={{ color: '#38bdf8' }} />
    </svg>
  );
}

export function CoverCollage({
  trackIds,
  tracks,
  className = 'w-14 h-14 rounded-xl',
}: {
  trackIds: string[];
  tracks: Track[];
  className?: string;
}) {
  const findCover = (id: string) => {
    const found = tracks.find((t) => t.id === id) || tracks[0];
    return found ? found.cover : '';
  };
  const pool = trackIds.length ? trackIds : tracks.map((t) => t.id);
  const four = [0, 1, 2, 3].map((i) => pool[i % Math.max(1, pool.length)] || 't1');

  return (
    <div
      className={`overflow-hidden grid grid-cols-2 grid-rows-2 gap-[1.5px] bg-[var(--bg-main)] shrink-0 ${className}`}
    >
      {four.map((id, i) => (
        <img
          key={`${id}-${i}`}
          src={findCover(id)}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover block"
        />
      ))}
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative w-[46px] h-[26px] rounded-full border shrink-0 transition-colors cursor-pointer ${
        checked
          ? 'bg-[#1ed760] border-[#1ed760]'
          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`absolute top-[2px] left-[2px] w-[20px] h-[20px] rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function WaveformDots({ active, color = '#ff6b35' }: { active: boolean; color?: string }) {
  return (
    <div className="flex items-center gap-[2px] h-3 shrink-0" aria-hidden="true">
      <span
        className={`w-[2px] rounded-full ${active ? 'wave-bar-1' : 'h-1'}`}
        style={{ backgroundColor: color, height: active ? undefined : 4 }}
      />
      <span
        className={`w-[2px] rounded-full ${active ? 'wave-bar-2' : 'h-1'}`}
        style={{ backgroundColor: color, height: active ? undefined : 4 }}
      />
      <span
        className={`w-[2px] rounded-full ${active ? 'wave-bar-3' : 'h-1'}`}
        style={{ backgroundColor: color, height: active ? undefined : 4 }}
      />
    </div>
  );
}
