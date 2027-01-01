import { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CloudRain,
  Coffee,
  Disc3,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { AUDIO_QUALITY_META, EQ_LABELS, EQ_PRESETS, SOUND_STYLES } from '../data';
import { CoverWordMode, CustomAudioPreset, PlayerBgMode, PlayerLayout, SoundStyleId, StudioSettings } from '../types';

const SPEED_STOPS = [0.5, 0.63, 0.8, 1.0, 1.25, 1.6, 2.0, 2.5];
const PITCH_STOPS = [-6, -3, 0, 3, 6];

function RulerSlider({
  min,
  max,
  step,
  value,
  ticks,
  labels,
  onChange,
  ariaLabel,
}: {
  min: number;
  max: number;
  step: number;
  value: number;
  ticks: number;
  labels: { value: number; text: string }[];
  onChange: (val: number) => void;
  ariaLabel: string;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  const mid = (min + max) / 2;

  return (
    <div className="space-y-1.5 select-none">
      <div className="relative h-10 flex items-center">
        {/* Tick marks */}
        <div className="w-full flex items-center justify-between px-1 pointer-events-none">
          {Array.from({ length: ticks }).map((_, i) => {
            const major = i % 3 === 0;
            const tVal = min + (i / (ticks - 1)) * (max - min);
            const nearMid = Math.abs(tVal - mid) < (max - min) * 0.04;
            return (
              <span
                key={i}
                className={`rounded-full transition-colors ${
                  nearMid
                    ? 'w-[2px] h-7 bg-white/75'
                    : major
                    ? 'w-[1.5px] h-5 bg-white/40'
                    : 'w-[1px] h-3 bg-white/22'
                }`}
              />
            );
          })}
        </div>

        {/* Crisp white needle indicator */}
        <div
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[3.5px] h-9 rounded-full bg-white shadow-[0_0_14px_rgba(255,255,255,0.65)] transition-[left] duration-75"
          style={{ left: `${pct}%` }}
        />

        {/* Invisible accessible range overlay */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>

      {/* Labels row */}
      <div className="flex items-center justify-between px-0.5 text-[10.5px] font-semibold text-white/40 tabular-nums">
        {labels.map((lb) => {
          const active = Math.abs(value - lb.value) < (max - min) * 0.06;
          return (
            <button
              key={lb.text}
              type="button"
              onClick={() => onChange(lb.value)}
              className={`cursor-pointer transition-colors ${
                active ? 'text-white font-bold' : 'text-white/40 hover:text-white/70'
              }`}
            >
              {lb.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface SuaraSheetProps {
  open: boolean;
  settings: StudioSettings;
  customPresets?: CustomAudioPreset[];
  onClose: () => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onSelectStyle: (id: SoundStyleId) => void;
  onResetSound: () => void;
  onSavePreset?: (name: string) => void;
  onApplyPreset?: (preset: CustomAudioPreset) => void;
  onDeletePreset?: (id: string) => void;
  onOpenAi?: () => void;
}

export function SuaraSheet({
  open,
  settings,
  customPresets = [],
  onClose,
  onUpdateSettings,
  onSelectStyle,
  onResetSound,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onOpenAi,
}: SuaraSheetProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [panPos, setPanPos] = useState(0);

  useEffect(() => {
    if (!open || settings.soundStyle !== 'keliling') {
      setPanPos(0);
      return;
    }
    const id = window.setInterval(() => {
      setPanPos(audioEngine.getCurrentPan());
    }, 60);
    return () => window.clearInterval(id);
  }, [open, settings.soundStyle]);

  if (!open) return null;

  const activeStyle = SOUND_STYLES.find((s) => s.id === settings.soundStyle) || SOUND_STYLES[0];
  const speedText = `${settings.pbSpeed.toFixed(2).replace('.', ',')}×`;
  const pitchText =
    settings.pbPitch === 0
      ? 'Asli'
      : `${settings.pbPitch > 0 ? '+' : ''}${settings.pbPitch} st`;

  return (
    <div
      onClick={() => {
        setDropdownOpen(false);
        setEqOpen(false);
        onClose();
      }}
      className="absolute inset-0 z-[70] bg-black/45 backdrop-blur-[1px] flex items-end justify-center"
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          if (dropdownOpen) setDropdownOpen(false);
        }}
        className="relative w-full bg-gradient-to-b from-[#3b424d]/82 via-[#242a32]/90 to-[#181c22]/96 backdrop-blur-3xl border-t border-white/22 rounded-t-[34px] px-5 pt-3 pb-7 shadow-[0_-24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.22)] text-white max-h-[82%] overflow-y-auto no-scrollbar"
      >
        {/* Grabber */}
        <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-4" />

        {!eqOpen ? (
          <div className="space-y-5">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h3 className="text-[24px] font-extrabold tracking-tight">Suara</h3>
              <button
                type="button"
                onClick={onResetSound}
                className="tap-press text-[12.5px] font-semibold text-white/75 hover:text-white cursor-pointer"
              >
                Atur ulang
              </button>
            </div>

            {/* Gaya suara dropdown */}
            <div className="relative space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[14.5px] font-semibold text-white/95 block leading-tight">
                    Gaya suara
                  </span>
                  <span className="text-[11px] text-white/50 truncate block mt-0.5">
                    {activeStyle.desc}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDropdownOpen((v) => !v);
                  }}
                  className="tap-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/14 border border-white/15 text-[13px] font-bold text-white cursor-pointer shrink-0"
                >
                  <span>{activeStyle.label}</span>
                  <ChevronsUpDown className="w-3.5 h-3.5 text-white/70" />
                </button>
              </div>

              {/* Live 8D Stereo Pan Visualizer when "Keliling" is active */}
              {settings.soundStyle === 'keliling' && (
                <div className="flex items-center gap-2.5 px-3 py-2 rounded-full bg-[#1ed760]/10 border border-[#1ed760]/25">
                  <span className="text-[10px] font-extrabold text-[#1ed760]">L</span>
                  <div className="relative flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                    <span className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-white/25" />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#1ed760] shadow-[0_0_12px_rgba(30,215,96,0.9)] transition-[left] duration-75"
                      style={{ left: `${50 + panPos * 46}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-extrabold text-[#1ed760]">R</span>
                </div>
              )}

              {dropdownOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-10 z-30 w-[228px] max-h-[340px] overflow-y-auto no-scrollbar rounded-[22px] bg-[#1a2022]/98 backdrop-blur-2xl border border-white/16 shadow-[0_24px_60px_rgba(0,0,0,0.85)] py-1.5"
                >
                  {SOUND_STYLES.map((style) => {
                    const selected = style.id === settings.soundStyle;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => {
                          onSelectStyle(style.id);
                          setDropdownOpen(false);
                        }}
                        className="tap-press w-full flex items-center gap-2.5 px-4 py-2.5 text-left hover:bg-white/10 cursor-pointer"
                      >
                        <span className="w-4 flex items-center justify-center shrink-0">
                          {selected && <Check className="w-4 h-4 text-white" />}
                        </span>
                        <span
                          className={`text-[14px] ${
                            selected ? 'font-bold text-white' : 'font-medium text-white/85'
                          }`}
                        >
                          {style.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Kecepatan ruler slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14.5px] font-semibold text-white/95">Kecepatan</span>
                <span className="text-[13px] font-semibold text-white/60 tabular-nums">
                  {speedText}
                </span>
              </div>
              <RulerSlider
                min={0.5}
                max={2.5}
                step={0.01}
                value={settings.pbSpeed}
                ticks={28}
                labels={SPEED_STOPS.slice(0, 7).map((s) => ({
                  value: s,
                  text: `${String(s).replace('.', ',')}×`,
                }))}
                ariaLabel="Kecepatan putar"
                onChange={(v) => onUpdateSettings({ pbSpeed: Number(v.toFixed(2)) })}
              />
            </div>

            {/* Nada (Pitch) ruler slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14.5px] font-semibold text-white/95">Nada</span>
                <span className="text-[13px] font-semibold text-white/60 tabular-nums">
                  {pitchText}
                </span>
              </div>
              <div className="max-w-[240px] mx-auto w-full">
                <RulerSlider
                  min={-6}
                  max={6}
                  step={1}
                  value={settings.pbPitch}
                  ticks={13}
                  labels={PITCH_STOPS.map((p) => ({
                    value: p,
                    text: p > 0 ? `+${p}` : `${p}`,
                  }))}
                  ariaLabel="Nada pitch semitone"
                  onChange={(v) => onUpdateSettings({ pbPitch: Math.round(v) })}
                />
              </div>
            </div>

            {/* Oktaf 3-way segmented control */}
            <div className="space-y-2">
              <span className="text-[14.5px] font-semibold text-white/95 block">Oktaf</span>
              <div className="grid grid-cols-3 p-1 rounded-full bg-white/[0.08] border border-white/10">
                {(
                  [
                    { val: -1, label: 'Lebih rendah' },
                    { val: 0, label: 'Asli' },
                    { val: 1, label: 'Lebih tinggi' },
                  ] as const
                ).map((opt) => {
                  const active = settings.pbOctave === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => onUpdateSettings({ pbOctave: opt.val })}
                      className={`tap-press py-2 rounded-full text-[12px] font-bold transition-all cursor-pointer ${
                        active ? 'bg-white/22 text-white shadow-sm' : 'text-white/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ruang (Reverb space) slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14.5px] font-semibold text-white/95">Ruang</span>
                <span className="text-[12.5px] font-semibold text-white/60 tabular-nums">
                  {settings.pbSpacePct}% dari gaya
                </span>
              </div>
              <div className="relative flex items-center h-7">
                <div className="w-full h-[5px] rounded-full bg-white/16 overflow-hidden">
                  <div
                    className="h-full bg-white/85 rounded-full"
                    style={{ width: `${settings.pbSpacePct}%` }}
                  />
                </div>
                <div
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-6 rounded-full bg-white shadow-[0_3px_12px_rgba(0,0,0,0.45)]"
                  style={{ left: `clamp(18px, ${settings.pbSpacePct}%, calc(100% - 18px))` }}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.pbSpacePct}
                  aria-label="Ruang gema"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateSettings({ pbSpacePct: v, reverb: v });
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
            </div>

            {/* Power Amp Volume Booster (Suara Besar Zynova) */}
            <div className="p-3.5 rounded-[20px] bg-white/[0.06] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Volume2 className="w-4 h-4 text-[#1ed760] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[13.5px] font-bold text-white block leading-tight">
                      Power Amp Booster
                    </span>
                    <span className="text-[10.5px] text-white/50 block">
                      Penguat suara lantang bebas pecah · {settings.volumeBoost ?? 100}%
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      volumeBoost: (settings.volumeBoost ?? 100) >= 175 ? 100 : 180,
                      volume: Math.max(settings.volume, 92),
                    })
                  }
                  className={`tap-press px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer shrink-0 border ${
                    (settings.volumeBoost ?? 100) >= 175
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                      : 'bg-white/12 text-white border-white/15'
                  }`}
                >
                  {(settings.volumeBoost ?? 100) >= 175 ? 'Maks Aktif' : 'Suara Besar +'}
                </button>
              </div>
              <input
                type="range"
                min={100}
                max={200}
                step={5}
                value={settings.volumeBoost ?? 100}
                aria-label="Power Amp Volume Booster"
                onChange={(e) => onUpdateSettings({ volumeBoost: Number(e.target.value) })}
                className="auv-range"
              />
            </div>

            {/* Smooth Pause Fade */}
            <button
              type="button"
              onClick={() => onUpdateSettings({ smoothPauseFade: !(settings.smoothPauseFade ?? true) })}
              className={`tap-press w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[16px] border text-[12px] font-bold cursor-pointer ${
                settings.smoothPauseFade ?? true
                  ? 'bg-sky-500/20 border-sky-400/45 text-sky-300'
                  : 'bg-white/[0.06] border-white/10 text-white/75'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Fade Pause {settings.smoothPauseFade ?? true ? 'Halus' : 'Cepat'}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ fxBypass: !settings.fxBypass })}
              className={`tap-press w-full flex items-center justify-center gap-2 py-2 px-3 rounded-[14px] border text-[12px] font-bold cursor-pointer ${
                settings.fxBypass
                  ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                  : 'bg-white/[0.05] border-white/10 text-white/75'
              }`}
            >
              <span>
                {settings.fxBypass
                  ? 'Bypass Efek ON — Jalur Bersih (Hemat CPU)'
                  : 'Bypass Efek OFF — Putus DSP jika patah-patah'}
              </span>
            </button>

            {/* Stereo Balance Kiri - Kanan */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="font-semibold text-white/90">Balance Kiri – Kanan</span>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ panBalance: 0 })}
                  className="text-[11px] font-bold text-[#1ed760] tabular-nums cursor-pointer"
                >
                  {(settings.panBalance ?? 0) === 0
                    ? 'Tengah'
                    : (settings.panBalance ?? 0) < 0
                    ? `Kiri ${Math.abs(Math.round((settings.panBalance ?? 0) * 100))}%`
                    : `Kanan ${Math.round((settings.panBalance ?? 0) * 100)}%`}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-white/50">L</span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={settings.panBalance ?? 0}
                  aria-label="Keseimbangan Kiri Kanan"
                  onChange={(e) => onUpdateSettings({ panBalance: Number(e.target.value) })}
                  className="auv-range flex-1"
                />
                <span className="text-[10px] font-bold text-white/50">R</span>
              </div>
            </div>

            {/* Kualitas Audio (96/160/320/Lossless) */}
            <div className="p-3.5 rounded-[20px] bg-white/[0.06] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[13.5px] font-bold text-white block leading-tight">
                    Kualitas Audio
                  </span>
                  <span className="text-[10.5px] text-white/50 block">
                    {AUDIO_QUALITY_META[settings.pbQuality].id === 'Hi-Fi'
                      ? 'Lossless khusus FLAC/WAV lokal · stream adaptif'
                      : AUDIO_QUALITY_META[settings.pbQuality].desc}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#1ed760]/18 border border-[#1ed760]/35 text-[10px] font-bold text-[#1ed760] shrink-0">
                  {AUDIO_QUALITY_META[settings.pbQuality].bitrateLabel}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['Hemat', 'Seimbang', 'Jernih', 'Hi-Fi'] as const).map((qid) => {
                  const active = settings.pbQuality === qid;
                  const meta = AUDIO_QUALITY_META[qid];
                  return (
                    <button
                      key={qid}
                      type="button"
                      onClick={() => onUpdateSettings({ pbQuality: qid })}
                      className={`tap-press py-1.5 px-1 rounded-xl border text-center cursor-pointer transition-all ${
                        active
                          ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                          : 'bg-white/8 text-white/80 border-white/10'
                      }`}
                    >
                      <span className="block text-[11px] font-extrabold leading-tight">{meta.shortLabel}</span>
                      <span className={`block text-[9.5px] font-semibold ${active ? 'text-[#051b0c]/85' : 'text-white/50'}`}>
                        {qid === 'Hi-Fi' ? 'FLAC/WAV' : meta.bitrateLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Transisi Crossfade, Auto-Mix & Gapless */}
            <div className="p-3.5 rounded-[20px] bg-white/[0.06] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[13.5px] font-bold text-white block leading-tight">
                    Mix &amp; Crossfade
                  </span>
                  <span className="text-[10.5px] text-white/50 block">
                    Transisi halus + Auto-EQ Bass Dip antar lagu
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ autoMixEnabled: !Boolean(settings.autoMixEnabled) })}
                    className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border cursor-pointer ${
                      settings.autoMixEnabled
                        ? 'bg-[#1ed760] border-[#1ed760] text-[#051b0c]'
                        : 'bg-white/10 border-white/15 text-white/70'
                    }`}
                  >
                    Auto-Mix {settings.autoMixEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ pbGapless: !(settings.pbGapless ?? true) })}
                    className={`tap-press px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border cursor-pointer ${
                      settings.pbGapless ?? true
                        ? 'bg-[#1ed760]/22 border-[#1ed760]/50 text-[#1ed760]'
                        : 'bg-white/10 border-white/15 text-white/60'
                    }`}
                  >
                    Gapless {settings.pbGapless ?? true ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {settings.autoMixEnabled ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-white/85">Durasi Auto-Mix Crossfade</span>
                    <span className="font-bold text-[#1ed760] tabular-nums">
                      {settings.autoMixCrossfadeSec ?? 4} detik
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={settings.autoMixCrossfadeSec ?? 4}
                    aria-label="Durasi Auto-Mix Crossfade"
                    onChange={(e) => onUpdateSettings({ autoMixCrossfadeSec: Number(e.target.value) })}
                    className="auv-range w-full"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ autoMixBassDip: !(settings.autoMixBassDip ?? true) })}
                    className={`tap-press w-full py-1.5 px-3 rounded-xl text-[11px] font-bold border flex items-center justify-between cursor-pointer ${
                      settings.autoMixBassDip ?? true
                        ? 'bg-[#1ed760]/14 border-[#1ed760]/40 text-[#1ed760]'
                        : 'bg-white/5 border-white/10 text-white/65'
                    }`}
                  >
                    <span>Auto-EQ Bass Dip saat transisi</span>
                    <span>{(settings.autoMixBassDip ?? true) ? 'Aktif' : 'Mati'}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-1">
                  {(['Mati', '3 detik', '6 detik', '9 detik', '12 detik'] as const).map((opt) => {
                    const active = settings.pbCrossfade === opt;
                    const short = opt === 'Mati' ? 'Off' : opt.replace(' detik', 'd');
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => onUpdateSettings({ pbCrossfade: opt })}
                        className={`tap-press py-1.5 rounded-full text-[11px] font-bold cursor-pointer border ${
                          active
                            ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                            : 'bg-white/10 text-white/75 border-white/10'
                        }`}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mixer Suara Alam Estetik (Rain, Vinyl Crackle, Night Cafe) */}
            <div className="p-3.5 rounded-[20px] bg-white/[0.06] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[13.5px] font-bold text-white block leading-tight">
                    Mixer Suara Alam
                  </span>
                  <span className="text-[10.5px] text-white/50 block">
                    Padukan suara hujan, piringan vinyl, atau kafe malam
                  </span>
                </div>
                {(settings.ambientRain > 0 || settings.ambientVinyl > 0 || settings.ambientCafe > 0) && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ambientRain: 0, ambientVinyl: 0, ambientCafe: 0 })}
                    className="text-[10.5px] font-bold text-red-300 cursor-pointer"
                  >
                    Matikan
                  </button>
                )}
              </div>

              {[
                { label: 'Rintik Hujan', icon: CloudRain, key: 'ambientRain' as const, val: settings.ambientRain ?? 0 },
                { label: 'Vinyl Crackle', icon: Disc3, key: 'ambientVinyl' as const, val: settings.ambientVinyl ?? 0 },
                { label: 'Kafe Malam', icon: Coffee, key: 'ambientCafe' as const, val: settings.ambientCafe ?? 0 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white/85">
                        <Icon className="w-3.5 h-3.5 text-[#1ed760]" />
                        <span>{item.label}</span>
                      </span>
                      <span className="text-[11px] font-bold text-[#1ed760] tabular-nums">{item.val}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={item.val}
                      aria-label={item.label}
                      onChange={(e) => onUpdateSettings({ [item.key]: Number(e.target.value) })}
                      className="auv-range"
                    />
                  </div>
                );
              })}
            </div>

            {/* Equalizer row with live mini EQ bars preview */}
            <button
              type="button"
              onClick={() => setEqOpen(true)}
              className="tap-press w-full flex items-center justify-between px-4 py-3.5 rounded-[20px] bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 cursor-pointer"
            >
              <div>
                <span className="text-[14.5px] font-semibold text-white block text-left leading-tight">
                  Equalizer
                </span>
                <span className="text-[11px] text-white/45 block text-left mt-0.5">
                  Preset: {settings.eqPreset}
                </span>
              </div>
              <span className="flex items-center gap-3 text-white/70">
                <span className="flex items-end gap-[3px] h-5" aria-hidden="true">
                  {(settings.eqBands || [0, 0, 0, 0, 0]).map((val, i) => {
                    const h = Math.max(4, Math.min(20, Math.round(((val + 10) / 20) * 18) + 2));
                    return (
                      <span
                        key={i}
                        className="w-[3px] rounded-full bg-[#1ed760] transition-all duration-200"
                        style={{ height: `${h}px` }}
                      />
                    );
                  })}
                </span>
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Custom Audio Presets & Zynova AI Advice */}
            {onSavePreset && (
              <div className="p-3.5 rounded-[20px] bg-white/[0.05] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-bold text-white/90">Preset Suara Pribadi</span>
                  {onOpenAi && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAi();
                      }}
                      className="text-[11px] font-bold text-[#1ed760] cursor-pointer"
                    >
                      Minta Saran AI
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Nama preset (mis. Jedag Bass)..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-full bg-white/[0.08] border border-white/12 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#1ed760]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = presetName.trim() || `Preset ${customPresets.length + 1}`;
                      onSavePreset(clean);
                      setPresetName('');
                    }}
                    className="tap-press inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#1ed760] text-[#051b0c] text-[11.5px] font-extrabold cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Simpan</span>
                  </button>
                </div>
                {customPresets.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {customPresets.map((pr) => (
                      <div
                        key={pr.id}
                        className="inline-flex items-center rounded-full bg-white/10 border border-white/12 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => onApplyPreset?.(pr)}
                          className="tap-press px-3 py-1.5 text-[11px] font-bold text-white hover:text-[#1ed760] cursor-pointer"
                        >
                          {pr.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePreset?.(pr.id)}
                          aria-label={`Hapus preset ${pr.name}`}
                          className="pr-2.5 pl-1 py-1.5 text-white/45 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* EQ Sub-panel Header */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setEqOpen(false)}
                className="tap-press inline-flex items-center gap-1 text-sm font-bold text-white/80 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
                <span>Suara</span>
              </button>
              <h3 className="text-[17px] font-extrabold">Equalizer 5-Band</h3>
              <button
                type="button"
                onClick={() => onUpdateSettings({ eqPreset: 'Mati', eqBands: [0, 0, 0, 0, 0], bass: 0, treble: 0 })}
                className="tap-press text-[12px] font-semibold text-white/65 hover:text-white cursor-pointer"
              >
                Flat
              </button>
            </div>

            {/* Preset pills */}
            <div className="flex flex-wrap gap-2">
              {Object.keys(EQ_PRESETS).map((name) => {
                const active = settings.eqPreset === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ eqPreset: name, eqBands: [...EQ_PRESETS[name]] })
                    }
                    className={`tap-press px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border ${
                      active
                        ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                        : 'bg-white/[0.07] text-white/80 border-white/10'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>

            {/* 5-Band sliders */}
            <div className="grid grid-cols-5 gap-2 pt-2">
              {EQ_LABELS.map((freq, idx) => {
                const val = settings.eqBands[idx] || 0;
                return (
                  <div key={freq} className="flex flex-col items-center gap-2">
                    <span className="text-[11px] font-bold text-[#1ed760] tabular-nums">
                      {val > 0 ? `+${val}` : val}
                    </span>
                    <div className="h-[130px] flex items-center justify-center">
                      <input
                        type="range"
                        min={-10}
                        max={10}
                        step={1}
                        value={val}
                        aria-label={`EQ ${freq}`}
                        onChange={(e) => {
                          const next = [...settings.eqBands];
                          next[idx] = Number(e.target.value);
                          onUpdateSettings({ eqBands: next, eqPreset: 'Kustom' });
                        }}
                        className="w-[110px] -rotate-90 accent-[#1ed760] cursor-pointer"
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-white/55 tabular-nums">
                      {freq}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Bass / Treble quick knobs */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold">
                  <span className="text-white/70">Bass</span>
                  <span className="text-white tabular-nums">{settings.bass > 0 ? `+${settings.bass}` : settings.bass} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={settings.bass}
                  onChange={(e) => onUpdateSettings({ bass: Number(e.target.value) })}
                  className="auv-range"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold">
                  <span className="text-white/70">Treble</span>
                  <span className="text-white tabular-nums">{settings.treble > 0 ? `+${settings.treble}` : settings.treble} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={settings.treble}
                  onChange={(e) => onUpdateSettings({ treble: Number(e.target.value) })}
                  className="auv-range"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface DisplaySheetProps {
  open: boolean;
  cover: string;
  settings: StudioSettings;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
}

const LAYOUT_OPTIONS: { id: PlayerLayout; label: string }[] = [
  { id: 'tegak', label: 'Tegak' },
  { id: 'klasik', label: 'Klasik' },
  { id: 'kaca', label: 'Kartu Kaca' },
  { id: 'vinyl', label: 'Vinyl Putar' },
  { id: 'kaset', label: 'Kaset Retro' },
];

const COVER_WORD_OPTIONS: { id: CoverWordMode; label: string }[] = [
  { id: 'sekarang', label: 'Baris sekarang' },
  { id: 'dua', label: 'Dua baris' },
  { id: 'sembunyi', label: 'Sembunyi' },
];

export function DisplaySheet({
  open,
  cover,
  settings,
  onClose,
  onUpdateSettings,
}: DisplaySheetProps) {
  if (!open) return null;

  const currentWordOpt =
    COVER_WORD_OPTIONS.find((o) => o.id === settings.coverWordMode) || COVER_WORD_OPTIONS[0];

  const cycleCoverWord = () => {
    const idx = COVER_WORD_OPTIONS.findIndex((o) => o.id === settings.coverWordMode);
    const next = COVER_WORD_OPTIONS[(idx + 1) % COVER_WORD_OPTIONS.length];
    onUpdateSettings({ coverWordMode: next.id });
  };

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-[70] bg-black/42 backdrop-blur-[1px] flex items-end justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] mx-auto bg-gradient-to-b from-[#424954]/78 via-[#272d35]/88 to-[#1b1f25]/96 backdrop-blur-3xl border-t border-x border-white/24 rounded-t-[34px] px-5 pt-3 pb-7 shadow-[0_-20px_60px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.25)] text-white space-y-5 max-h-[86%] overflow-y-auto no-scrollbar"
      >
        <div className="w-9 h-1 rounded-full bg-white/30 mx-auto" />

        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[25px] font-bold tracking-[-0.02em] leading-tight">
            Tampilan pemutar
          </h3>
          <span className="text-[11px] font-medium text-white/55 text-right leading-tight">
            Tahan sampul
            <br />
            untuk ubah cepat
          </span>
        </div>

        {/* 3-Column Primary Layout Previews (Tegak, Klasik, Kartu Kaca) + Swipeable Vinyl & Kaset */}
        <div className="flex items-start gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory py-0.5">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = settings.playerLayout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ playerLayout: opt.id })}
                className="tap-press w-[calc((100%-24px)/3)] shrink-0 snap-start flex flex-col items-center gap-2.5 cursor-pointer group"
              >
                {/* Uniform 116px Preview Stage */}
                <div className="w-full h-[116px] flex items-center justify-center">
                  {opt.id === 'tegak' && (
                    <div
                      className={`relative w-[66px] h-[112px] rounded-[17px] overflow-hidden flex flex-col justify-between px-1.5 pt-2.5 pb-1.5 transition-all ${
                        active
                          ? 'ring-[2.5px] ring-white border border-black/35 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
                          : 'border border-white/25 opacity-90 group-hover:opacity-100'
                      }`}
                    >
                      <img
                        src={cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover blur-[10px] scale-125 opacity-75"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-white/15 via-black/35 to-black/75" />

                      {/* Miniature centered square cover */}
                      <div className="relative mx-auto w-[44px] h-[44px] rounded-[8px] overflow-hidden shadow-md border border-white/20">
                        <img
                          src={cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* Title lines, scrubber & 3 transport dots */}
                      <div className="relative space-y-1.5 mt-auto">
                        <div className="space-y-1">
                          <div className="h-[3px] w-9 rounded-full bg-white/90" />
                          <div className="h-[2.5px] w-5 rounded-full bg-white/55" />
                        </div>
                        <div className="h-[2.5px] w-full rounded-full bg-white/30 overflow-hidden">
                          <div className="h-full w-3/5 bg-white/90 rounded-full" />
                        </div>
                        <div className="flex items-center justify-center gap-1.5 pt-0.5">
                          <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
                          <span className="w-[4.5px] h-[4.5px] rounded-full bg-white" />
                          <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
                        </div>
                        <div className="w-6 h-[2.5px] rounded-full bg-white/75 mx-auto mt-1" />
                      </div>
                    </div>
                  )}

                  {opt.id === 'klasik' && (
                    <div
                      className={`relative w-full h-[64px] rounded-[13px] overflow-hidden flex items-center gap-2 p-2 transition-all ${
                        active
                          ? 'ring-[2.5px] ring-white border border-black/30 shadow-[0_8px_28px_rgba(255,255,255,0.18)]'
                          : 'border border-white/18 opacity-95 group-hover:opacity-100'
                      }`}
                    >
                      <img
                        src={cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover blur-[12px] scale-125 opacity-60"
                      />
                      <div className="absolute inset-0 bg-[#525862]/55 backdrop-blur-sm" />
                      <img
                        src={cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="relative w-[44px] h-[44px] rounded-[8px] object-cover shrink-0 shadow-md border border-white/20"
                      />
                      <div className="relative flex-1 min-w-0 space-y-1.5">
                        <div className="space-y-1">
                          <div className="h-[3px] w-4/5 rounded-full bg-white/95" />
                          <div className="h-[2.5px] w-3/5 rounded-full bg-white/60" />
                        </div>
                        <div className="h-[2px] w-full rounded-full bg-white/35 overflow-hidden">
                          <div className="h-full w-1/2 bg-white/85 rounded-full" />
                        </div>
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
                          <span className="w-[4px] h-[4px] rounded-full bg-white" />
                          <span className="w-[3px] h-[3px] rounded-full bg-white/80" />
                        </div>
                      </div>
                    </div>
                  )}

                  {opt.id === 'kaca' && (
                    <div
                      className={`relative w-full h-[64px] rounded-[13px] overflow-hidden flex items-center gap-2 p-2 transition-all ${
                        active
                          ? 'ring-[2.5px] ring-white border border-black/30 shadow-[0_8px_28px_rgba(255,255,255,0.2)]'
                          : 'border border-white/28 opacity-95 group-hover:opacity-100'
                      }`}
                    >
                      <img
                        src={cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover blur-[7px] scale-125 brightness-110"
                      />
                      <div className="absolute inset-0 bg-white/30 backdrop-blur-[2px]" />

                      {/* Inner vertical frosted glass card on left */}
                      <div className="relative w-[30px] h-[48px] rounded-[7px] border border-white/55 bg-white/35 backdrop-blur-md p-1 flex flex-col justify-between shrink-0 shadow-sm">
                        <div className="w-full aspect-square rounded-[4px] overflow-hidden border border-white/35">
                          <img
                            src={cover}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <div className="h-[2px] w-4 rounded-full bg-white/90" />
                          <div className="h-[1.5px] w-3 rounded-full bg-white/65" />
                          <div className="h-[1.5px] w-full rounded-full bg-white/45" />
                        </div>
                      </div>

                      {/* Right side floating frosted bars & dots */}
                      <div className="relative flex-1 min-w-0 space-y-1.5">
                        <div className="h-[3.5px] w-4/5 rounded-full bg-white/95 shadow-sm" />
                        <div className="h-[2.5px] w-3/5 rounded-full bg-white/75" />
                        <div className="h-[2px] w-full rounded-full bg-white/55" />
                        <div className="flex items-center justify-between pt-0.5 px-0.5">
                          <span className="w-[3px] h-[3px] rounded-full bg-white/85" />
                          <span className="w-[3.5px] h-[3.5px] rounded-full bg-white" />
                          <span className="w-[3.5px] h-[3.5px] rounded-full bg-white" />
                          <span className="w-[3px] h-[3px] rounded-full bg-white/85" />
                          <span className="w-[3px] h-[3px] rounded-full bg-white/75" />
                        </div>
                      </div>
                    </div>
                  )}

                  {opt.id === 'vinyl' && (
                    <div
                      className={`relative w-[78px] h-[78px] rounded-full bg-[#111317] flex items-center justify-center shadow-lg transition-all ${
                        active
                          ? 'ring-[2.5px] ring-white shadow-[0_8px_24px_rgba(255,255,255,0.22)]'
                          : 'border border-white/25 opacity-90 group-hover:opacity-100'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-full border border-white/12 flex items-center justify-center">
                        <img
                          src={cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-white/35"
                        />
                      </div>
                      <span className="absolute w-2 h-2 rounded-full bg-[#1ed760]" />
                      <span className="absolute right-0.5 top-1 w-[3px] h-7 bg-white/80 rounded-full origin-top rotate-[20deg]" />
                    </div>
                  )}

                  {opt.id === 'kaset' && (
                    <div
                      className={`w-full h-[64px] rounded-[13px] bg-gradient-to-b from-[#252b34] to-[#13171d] p-2 flex flex-col justify-between transition-all ${
                        active
                          ? 'ring-[2.5px] ring-white shadow-[0_8px_24px_rgba(255,255,255,0.2)]'
                          : 'border border-white/22 opacity-90 group-hover:opacity-100'
                      }`}
                    >
                      <div className="h-3.5 rounded-[5px] bg-[#1ed760]/85 px-1.5 flex items-center gap-1.5">
                        <img
                          src={cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-2.5 h-2.5 rounded-[2px] object-cover"
                        />
                        <div className="h-1 w-9 rounded-full bg-[#051b0c]/85" />
                      </div>
                      <div className="flex items-center justify-between px-2 py-1 rounded-[6px] bg-black/55 border border-white/12">
                        <span className="w-4 h-4 rounded-full border-2 border-white/75" />
                        <span className="h-2 w-6 bg-amber-900/80 rounded-sm" />
                        <span className="w-4 h-4 rounded-full border-2 border-white/75" />
                      </div>
                    </div>
                  )}
                </div>

                <span
                  className={`text-[13.5px] font-semibold tracking-tight whitespace-nowrap ${
                    active ? 'text-white' : 'text-white/80'
                  }`}
                >
                  {opt.label}
                </span>

                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                    active
                      ? 'bg-white text-[#14181f] shadow-sm'
                      : 'border-[1.5px] border-white/38 text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="border-t border-white/12 pt-4 space-y-3">
          <div className="text-[15.5px] font-semibold text-white">Latar pemutar</div>
          <div className="grid grid-cols-2 p-1 rounded-full bg-white/[0.11] border border-white/10">
            {(
              [
                { id: 'kabut', label: 'Kabut sampul' },
                { id: 'polos', label: 'Warna polos' },
              ] as { id: PlayerBgMode; label: string }[]
            ).map((opt) => {
              const active = settings.playerBgMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ playerBgMode: opt.id })}
                  className={`tap-press py-2.5 rounded-full text-[13.5px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-white/26 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                      : 'text-white/70 hover:text-white/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[12.5px] text-white/65">
            {settings.playerBgMode === 'kabut'
              ? 'Warna sampul yang diburamkan.'
              : 'Latar polos bersih tanpa kabut sampul.'}
          </p>
        </div>

        {/* Mode Orientasi (Khusus Klasik & Kartu Kaca; Tegak selalu vertikal!) */}
        <div className="border-t border-white/12 pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14.5px] font-semibold text-white">Mode hadap layar</span>
            <span className="text-[11px] text-white/55 text-right">
              {settings.playerLayout === 'klasik' || settings.playerLayout === 'kaca'
                ? (settings.orientationMode || 'landscape') === 'landscape'
                  ? 'Lanskap aktif (Klasik & Kartu Kaca)'
                  : settings.orientationMode === 'portrait'
                  ? 'Potret vertikal'
                  : 'Otomatis ikuti layar'
                : 'Khusus Klasik & Kartu Kaca · Tegak selalu vertikal'}
            </span>
          </div>
          <div className="grid grid-cols-3 p-1 rounded-full bg-white/[0.11] border border-white/10">
            {(
              [
                { id: 'auto', label: 'Otomatis' },
                { id: 'portrait', label: 'Potret' },
                { id: 'landscape', label: 'Lanskap' },
              ] as const
            ).map((opt) => {
              const active = (settings.orientationMode || 'landscape') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (
                      opt.id === 'landscape' &&
                      settings.playerLayout !== 'klasik' &&
                      settings.playerLayout !== 'kaca'
                    ) {
                      onUpdateSettings({ orientationMode: opt.id, playerLayout: 'kaca' });
                    } else {
                      onUpdateSettings({ orientationMode: opt.id });
                    }
                  }}
                  className={`tap-press py-2 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-white/26 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                      : 'text-white/70 hover:text-white/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Efek Spektrum Sampul & Gaya Kaca Interaktif */}
        <div className="border-t border-white/12 pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14.5px] font-semibold text-white">Efek visual &amp; warna kaca</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ partyBeatGlow: !(settings.partyBeatGlow ?? true) })}
              className={`tap-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                settings.partyBeatGlow ?? true
                  ? 'bg-[#1ed760]/22 border-[#1ed760]/50 text-[#1ed760]'
                  : 'bg-white/10 border-white/14 text-white/65'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Beat Glow {(settings.partyBeatGlow ?? true) ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-full bg-white/[0.11] border border-white/10">
            {(
              [
                { id: 'bar', label: 'Bar Irama' },
                { id: 'ring', label: 'Cincin Beat' },
                { id: 'off', label: 'Mati' },
              ] as const
            ).map((opt) => {
              const active = (settings.coverVisualizer || 'bar') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ coverVisualizer: opt.id })}
                  className={`tap-press py-2 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-white/26 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                      : 'text-white/70 hover:text-white/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 p-1 rounded-full bg-white/[0.11] border border-white/10">
            {(
              [
                { id: 'crystal', label: 'Kristal Cerah' },
                { id: 'dark', label: 'Kaca Gelap' },
                { id: 'aurora', label: 'Aurora Neon' },
              ] as const
            ).map((opt) => {
              const active = (settings.glassTint || 'crystal') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ glassTint: opt.id })}
                  className={`tap-press py-2 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-white/26 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                      : 'text-white/70 hover:text-white/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Kata di sampul row */}
        <button
          type="button"
          onClick={cycleCoverWord}
          className="tap-press w-full flex items-center gap-3.5 pt-1 text-left cursor-pointer"
        >
          <span className="w-10 h-10 rounded-[11px] bg-white/20 border border-white/16 flex items-center justify-center shrink-0">
            <MessageSquareText className="w-5 h-5 text-white" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[15.5px] font-semibold text-white leading-snug">Kata di sampul</div>
            <div className="text-[12.5px] text-white/60 truncate">
              {settings.coverWordMode === 'sekarang'
                ? 'Lirik tampil di bawah sampul.'
                : settings.coverWordMode === 'dua'
                ? 'Menampilkan baris aktif & berikutnya.'
                : 'Lirik di sampul disembunyikan.'}
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-white/75 shrink-0">
            <span>{currentWordOpt.label}</span>
            <ChevronsUpDown className="w-4 h-4 text-white/60" />
          </span>
        </button>
      </div>
    </div>
  );
}
