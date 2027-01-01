import { useState } from 'react';
import {
  BarChart3,
  Bot,
  CircleDot,
  CloudRain,
  Coffee,
  Disc3,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  Waves,
  ZapOff,
} from 'lucide-react';
import { audioEngine } from '../audioEngine';
import { EQ_LABELS, EQ_PRESETS } from '../data';
import { CustomAudioPreset, StudioSettings, Track, VisualizerStyle } from '../types';
import { AudioVisualizer } from './AudioVisualizer';

interface AudioFxTabProps {
  settings: StudioSettings;
  currentTrack?: Track;
  isPlaying: boolean;
  customPresets?: CustomAudioPreset[];
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onTogglePlay: () => void;
  onSavePreset?: (name: string) => void;
  onApplyPreset?: (preset: CustomAudioPreset) => void;
  onDeletePreset?: (id: string) => void;
  onOpenAi?: () => void;
  onToast: (msg: string) => void;
}

const VISUALIZER_OPTIONS: {
  id: VisualizerStyle;
  label: string;
  desc: string;
  icon: typeof BarChart3;
}[] = [
  { id: 'bar', label: 'Bar Spectrum', desc: 'Frekuensi', icon: BarChart3 },
  { id: 'wave', label: 'Wave Oscillation', desc: 'Osilasi', icon: Waves },
  { id: 'circle', label: 'Circular Pulse', desc: 'Denyut Radial', icon: CircleDot },
];

export function AudioFxTab({
  settings,
  currentTrack,
  isPlaying,
  customPresets = [],
  onUpdateSettings,
  onTogglePlay,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onOpenAi,
  onToast,
}: AudioFxTabProps) {
  const [presetName, setPresetName] = useState('');

  const handleReset = () => {
    onUpdateSettings({
      bass: 0,
      treble: 0,
      reverb: 0,
      pbSpacePct: 0,
      volume: 92,
      volumeBoost: 100,
      karaokeMode: false,
      panBalance: 0,
      smoothPauseFade: true,
      fxBypass: false,
      eqPreset: 'Mati',
      eqBands: [0, 0, 0, 0, 0],
    });
    onToast('Audio FX direset ke default');
  };

  const handleEqPreset = (presetName: string) => {
    const bands = EQ_PRESETS[presetName] ? [...EQ_PRESETS[presetName]] : [0, 0, 0, 0, 0];
    onUpdateSettings({ eqPreset: presetName, eqBands: bands });
    onToast(`Preset Equalizer: ${presetName}`);
  };

  const handleEqBand = (index: number, value: number) => {
    const next = [...settings.eqBands];
    next[index] = value;
    onUpdateSettings({ eqPreset: 'Kustom', eqBands: next });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-0.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            Pemrosesan Real-Time
          </p>
          <h1 className="text-[31px] font-extrabold tracking-[-0.03em] leading-none text-[var(--text-primary)] mt-0.5">
            Audio FX
          </h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenAi && (
            <button
              type="button"
              onClick={onOpenAi}
              aria-label="Tanya Zynova AI"
              className="tap-press auv-card inline-flex items-center gap-1 px-2.5 py-2 rounded-full text-sky-400 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              audioEngine.playTestChime();
              onToast('Nada uji diputar — cek volume perangkat');
            }}
            className="tap-press auv-card inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[#1ed760] text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Tes Suara</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset FX"
            className="tap-press auv-card w-9 h-9 rounded-full text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Visualizer Card with Style Selector */}
      <div className="auv-card relative rounded-[24px] p-4 overflow-hidden">
        {isPlaying && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 right-4 w-44 h-44 rounded-full bg-[#1ed760]/18 blur-[48px]"
          />
        )}
        <div className="relative flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] truncate">
              Visualisasi Audio Live
            </h2>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {currentTrack
                ? `${currentTrack.title} · ${isPlaying ? 'AnalyserNode aktif' : 'Jeda (siap diputar)'}`
                : 'Belum ada audio lokal — tekan Tes Suara atau impor MP3'}
            </p>
          </div>
          {currentTrack && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
              className="tap-press w-10 h-10 rounded-full bg-[#1ed760] text-[#051b0c] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_6px_18px_rgba(30,215,96,0.35)]"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
          )}
        </div>

        {/* Visualizer Canvas Container */}
        <div className="relative rounded-[18px] overflow-hidden bg-[var(--bg-main)]/80 dark:bg-[#050508]/82 border border-[var(--border-subtle)] dark:border-white/10 p-2 mb-3 shadow-inner">
          <AudioVisualizer
            style={settings.visualizerStyle}
            isPlaying={isPlaying}
            theme={settings.theme}
            accentColor="#1ed760"
          />
        </div>

        {/* Visualizer Style Selector */}
        <div
          role="tablist"
          aria-label="Pilih gaya visualisasi audio"
          className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--bg-main)] rounded-2xl border border-[var(--border-subtle)]"
        >
          {VISUALIZER_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = settings.visualizerStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onUpdateSettings({ visualizerStyle: opt.id });
                  onToast(`Visualisasi: ${opt.label}`);
                }}
                className={`tap-press flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer min-h-[48px] ${
                  active
                    ? 'bg-[var(--bg-elevated)] text-[#1ed760] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Web Audio Node Sliders */}
      <div className="auv-card rounded-[22px] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
              Filter &amp; Kualitas Audio
            </h2>
            <p className="text-[11px] font-semibold mt-0.5 text-[#1ed760] truncate">
              {settings.fxBypass
                ? 'Bypass Manual · Jalur Murni Tanpa Filter'
                : settings.pbQuality === 'Hemat'
                ? 'DSP Aktif · Profil Low (96k Hemat)'
                : settings.pbQuality === 'Seimbang'
                ? 'DSP Aktif · Profil Normal (160k)'
                : settings.pbQuality === 'Jernih'
                ? 'DSP Aktif · Profil High (320k Jernih)'
                : 'DSP Aktif · Profil Hi-Fi (Studio Wide)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !settings.fxBypass;
              onUpdateSettings({ fxBypass: next });
              onToast(
                next
                  ? 'Bypass Manual ON — jalur murni tanpa EQ, kualitas & kompresor'
                  : `DSP ON — profil ${settings.pbQuality} aktif kembali`
              );
            }}
            className={`tap-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer transition-colors shrink-0 ${
              settings.fxBypass
                ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ZapOff className="w-3 h-3 shrink-0" />
            <span>{settings.fxBypass ? 'Bypass ON' : 'Bypass Efek'}</span>
          </button>
        </div>

        {/* Inline Audio Quality Switcher for instant audible comparison */}
        <div className="grid grid-cols-4 gap-1.5 p-1 bg-[var(--bg-main)] rounded-2xl border border-[var(--border-subtle)]">
          {(
            [
              { id: 'Hemat', label: '96k', sub: 'Low' },
              { id: 'Seimbang', label: '160k', sub: 'Normal' },
              { id: 'Jernih', label: '320k', sub: 'High' },
              { id: 'Hi-Fi', label: 'Hi-Fi', sub: 'Wide' },
            ] as const
          ).map((q) => {
            const active = settings.pbQuality === q.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  onUpdateSettings({ pbQuality: q.id, fxBypass: false });
                  onToast(`Kualitas audio: ${q.sub} (${q.label})`);
                }}
                className={`tap-press py-1.5 px-1 rounded-xl text-center transition-colors cursor-pointer ${
                  active && !settings.fxBypass
                    ? 'bg-[#1ed760] text-[#051b0c] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <div className="text-[11px] font-extrabold leading-tight tabular-nums">{q.label}</div>
                <div className="text-[9.5px] font-semibold opacity-80 leading-tight">{q.sub}</div>
              </button>
            );
          })}
        </div>

        {settings.fxBypass && (
          <p className="text-[11.5px] leading-snug rounded-xl px-3 py-2 bg-amber-400/10 border border-amber-400/25 text-amber-200/90">
            Mode murni aktif: seluruh filter kualitas, EQ, bass, treble, reverb &amp; compressor diputus langsung dari jalur audio. Matikan Bypass untuk mendengar efek Kualitas &amp; EQ.
          </p>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <label htmlFor="fx-bass" className="font-semibold text-[var(--text-primary)]">
              Bass (Low Shelf)
            </label>
            <span className="tabular-nums text-xs font-bold text-[#1ed760]">
              {settings.bass > 0 ? `+${settings.bass}` : settings.bass} dB
            </span>
          </div>
          <input
            id="fx-bass"
            type="range"
            min={-12}
            max={12}
            step={1}
            value={settings.bass}
            onChange={(e) => onUpdateSettings({ bass: Number(e.target.value) })}
            className="auv-range"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <label htmlFor="fx-treble" className="font-semibold text-[var(--text-primary)]">
              Treble (High Shelf)
            </label>
            <span className="tabular-nums text-xs font-bold text-[#1ed760]">
              {settings.treble > 0 ? `+${settings.treble}` : settings.treble} dB
            </span>
          </div>
          <input
            id="fx-treble"
            type="range"
            min={-12}
            max={12}
            step={1}
            value={settings.treble}
            onChange={(e) => onUpdateSettings({ treble: Number(e.target.value) })}
            className="auv-range"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <label htmlFor="fx-reverb" className="font-semibold text-[var(--text-primary)]">
              Reverb (Ruang Gema)
            </label>
            <span className="tabular-nums text-xs font-bold text-[#1ed760]">
              {settings.reverb}%
            </span>
          </div>
          <input
            id="fx-reverb"
            type="range"
            min={0}
            max={100}
            step={1}
            value={settings.reverb}
            onChange={(e) => {
              const v = Number(e.target.value);
              onUpdateSettings({ reverb: v, pbSpacePct: v });
            }}
            className="auv-range"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <label htmlFor="fx-volume" className="font-semibold text-[var(--text-primary)]">
              Volume Master
            </label>
            <span className="tabular-nums text-xs font-bold text-[#1ed760]">
              {settings.volume}%
            </span>
          </div>
          <input
            id="fx-volume"
            type="range"
            min={0}
            max={100}
            step={1}
            value={settings.volume}
            onChange={(e) => onUpdateSettings({ volume: Number(e.target.value) })}
            className="auv-range"
          />
        </div>

        {/* Power Amp Volume Booster */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <label htmlFor="fx-boost" className="font-semibold text-[var(--text-primary)]">
              Power Amp Booster (Suara Lebih Besar)
            </label>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  volumeBoost: (settings.volumeBoost ?? 100) >= 175 ? 100 : 180,
                  volume: Math.max(settings.volume, 92),
                })
              }
              className={`tap-press px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer ${
                (settings.volumeBoost ?? 100) >= 175
                  ? 'bg-[#1ed760] text-[#051b0c]'
                  : 'bg-[var(--bg-elevated)] text-[#1ed760]'
              }`}
            >
              {settings.volumeBoost ?? 100}%
            </button>
          </div>
          <input
            id="fx-boost"
            type="range"
            min={100}
            max={200}
            step={5}
            value={settings.volumeBoost ?? 100}
            onChange={(e) => onUpdateSettings({ volumeBoost: Number(e.target.value) })}
            className="auv-range"
          />
        </div>

        {/* Smooth Pause Fade */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ smoothPauseFade: !(settings.smoothPauseFade ?? true) })
            }
            className={`tap-press w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl border text-xs font-bold cursor-pointer ${
              settings.smoothPauseFade ?? true
                ? 'bg-sky-500/18 border-sky-400/45 text-sky-400'
                : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Fade Pause Halus {settings.smoothPauseFade ?? true ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {/* Stereo L/R Balance */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-semibold text-[var(--text-primary)]">Balance Kiri – Kanan</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ panBalance: 0 })}
              className="text-xs font-bold text-[#1ed760] tabular-nums cursor-pointer"
            >
              {(settings.panBalance ?? 0) === 0
                ? 'Tengah'
                : (settings.panBalance ?? 0) < 0
                ? `Kiri ${Math.abs(Math.round((settings.panBalance ?? 0) * 100))}%`
                : `Kanan ${Math.round((settings.panBalance ?? 0) * 100)}%`}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-[var(--text-secondary)]">L</span>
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
            <span className="text-[11px] font-bold text-[var(--text-secondary)]">R</span>
          </div>
        </div>
      </div>

      {/* Transisi Auto-Mix, Crossfade & Gapless Playback */}
      <div className="auv-card rounded-[22px] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
              Auto-Mix &amp; Transisi Lagu
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Haluskan perpindahan antar lagu ala DJ (Web Audio API)
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !Boolean(settings.autoMixEnabled);
                onUpdateSettings({ autoMixEnabled: next });
                onToast(next ? 'Mode Auto-Mix aktif' : 'Mode Auto-Mix mati');
              }}
              className={`tap-press px-2.5 py-1.5 rounded-full text-[11px] font-extrabold border cursor-pointer ${
                settings.autoMixEnabled
                  ? 'bg-[#1ed760] border-[#1ed760] text-[#051b0c]'
                  : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              Auto-Mix {settings.autoMixEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !(settings.pbGapless ?? true);
                onUpdateSettings({ pbGapless: next });
                onToast(next ? 'Gapless Playback aktif' : 'Gapless Playback dimatikan');
              }}
              className={`tap-press px-2.5 py-1.5 rounded-full text-[11px] font-extrabold border cursor-pointer ${
                settings.pbGapless ?? true
                  ? 'bg-[#1ed760]/18 border-[#1ed760]/45 text-[#1ed760]'
                  : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              Gapless {settings.pbGapless ?? true ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="space-y-2 p-3 rounded-2xl bg-[var(--bg-main)]/65 border border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-primary)]">Crossfade Auto-Mix (0–10 detik)</span>
            <span className="font-extrabold text-[#1ed760] tabular-nums">
              {settings.autoMixCrossfadeSec ?? 4} detik
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={settings.autoMixCrossfadeSec ?? 4}
            aria-label="Crossfade Auto-Mix"
            onChange={(e) =>
              onUpdateSettings({
                autoMixCrossfadeSec: Number(e.target.value),
                autoMixEnabled: Number(e.target.value) > 0 ? true : settings.autoMixEnabled,
              })
            }
            className="auv-range w-full"
          />
          <button
            type="button"
            onClick={() => {
              const next = !(settings.autoMixBassDip ?? true);
              onUpdateSettings({ autoMixBassDip: next });
              onToast(next ? 'Auto-EQ Bass Dip aktif' : 'Auto-EQ Bass Dip dimatikan');
            }}
            className={`tap-press w-full flex items-center justify-between px-3 py-2 rounded-xl text-[11.5px] font-bold border cursor-pointer ${
              settings.autoMixBassDip ?? true
                ? 'bg-[#1ed760]/14 border-[#1ed760]/40 text-[#1ed760]'
                : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <span>Auto-EQ Dip (turunkan bass lagu lama saat transisi)</span>
            <span>{(settings.autoMixBassDip ?? true) ? 'Aktif' : 'Mati'}</span>
          </button>
        </div>

        {!settings.autoMixEnabled && (
          <div className="grid grid-cols-5 gap-1.5">
            {(['Mati', '3 detik', '6 detik', '9 detik', '12 detik'] as const).map((opt) => {
              const active = settings.pbCrossfade === opt;
              const short = opt === 'Mati' ? 'Off' : opt.replace(' detik', 'd');
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ pbCrossfade: opt });
                    onToast(opt === 'Mati' ? 'Crossfade dimatikan' : `Crossfade antar lagu: ${opt}`);
                  }}
                  className={`tap-press py-2 rounded-xl text-xs font-bold border cursor-pointer tabular-nums ${
                    active
                      ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                      : 'bg-[var(--bg-main)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {short}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mixer Suara Alam Estetik */}
      <div className="auv-card rounded-[22px] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
              Mixer Suara Alam Estetik
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Suasana hujan, piringan vinyl, atau kafe malam di latar
            </p>
          </div>
          {(settings.ambientRain > 0 || settings.ambientVinyl > 0 || settings.ambientCafe > 0) && (
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ ambientRain: 0, ambientVinyl: 0, ambientCafe: 0 });
                onToast('Suara alam dimatikan');
              }}
              className="text-[11px] font-bold text-red-400 cursor-pointer"
            >
              Reset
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
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <Icon className="w-3.5 h-3.5 text-[#1ed760]" />
                  <span>{item.label}</span>
                </span>
                <span className="font-bold text-[#1ed760] tabular-nums">{item.val}%</span>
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

      {/* 5-Band Equalizer */}
      <div className="auv-card rounded-[22px] p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
            Equalizer 5-Band
          </h2>
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            {settings.eqPreset}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {Object.keys(EQ_PRESETS).map((preset) => {
            const active = settings.eqPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handleEqPreset(preset)}
                className={`tap-press px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[#1ed760] text-[#051b0c] border-[#1ed760]'
                    : 'bg-[var(--bg-main)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <div className="space-y-3 pt-1">
          {EQ_LABELS.map((label, idx) => (
            <div key={label} className="flex items-center gap-3">
              <span className="text-xs font-semibold text-[var(--text-secondary)] w-14 shrink-0 tabular-nums">
                {label}
              </span>
              <input
                type="range"
                min={-10}
                max={10}
                step={1}
                aria-label={`Equalizer ${label}`}
                value={settings.eqBands[idx] || 0}
                onChange={(e) => handleEqBand(idx, Number(e.target.value))}
                className="auv-range flex-1"
              />
              <span className="text-xs font-bold text-[var(--text-primary)] w-11 text-right shrink-0 tabular-nums">
                {(settings.eqBands[idx] || 0) > 0 ? `+${settings.eqBands[idx]}` : settings.eqBands[idx] || 0} dB
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Audio Presets */}
      {onSavePreset && (
        <div className="auv-card rounded-[22px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
              Preset Pribadi Kamu
            </h2>
            <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
              {customPresets.length} tersimpan
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Nama preset baru (mis. Bass Nendang)..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[#1ed760]"
            />
            <button
              type="button"
              onClick={() => {
                const clean = presetName.trim() || `Preset ${customPresets.length + 1}`;
                onSavePreset(clean);
                setPresetName('');
              }}
              className="tap-press inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-[#1ed760] text-[#051b0c] text-xs font-extrabold cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan</span>
            </button>
          </div>
          {customPresets.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {customPresets.map((pr) => (
                <div
                  key={pr.id}
                  className="inline-flex items-center rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset?.(pr)}
                    className="tap-press px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:text-[#1ed760] cursor-pointer"
                  >
                    {pr.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePreset?.(pr.id)}
                    aria-label={`Hapus ${pr.name}`}
                    className="pr-3 pl-1 py-1.5 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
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
  );
}
