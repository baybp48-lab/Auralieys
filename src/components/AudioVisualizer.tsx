import { useEffect, useRef } from 'react';
import { audioEngine } from '../audioEngine';
import { VisualizerStyle } from '../types';

interface AudioVisualizerProps {
  style: VisualizerStyle;
  isPlaying: boolean;
  theme: 'dark' | 'light';
  accentColor?: string;
}

export function AudioVisualizer({
  style,
  isPlaying,
  theme,
  accentColor = '#1ed760',
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(28).fill(0.06));
  const smoothFreqRef = useRef<number[]>(new Array(48).fill(0));
  const phaseRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(100, Math.floor(rect.width));
      const h = Math.max(100, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const isDark = theme === 'dark';

    const drawBarSpectrum = (w: number, h: number, freq: Uint8Array | null) => {
      const count = 28;
      const padX = 8;
      const gap = 4;
      const barW = Math.max(3, (w - padX * 2 - gap * (count - 1)) / count);
      const usableH = h - 18;

      const grad = ctx.createLinearGradient(0, h, 0, 8);
      grad.addColorStop(0, '#2e77e6');
      grad.addColorStop(0.55, accentColor);
      grad.addColorStop(1, '#86efac');

      // Subtle guide lines
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1;
      for (let g = 1; g <= 3; g++) {
        const gy = Math.round((h * g) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padX, gy);
        ctx.lineTo(w - padX, gy);
        ctx.stroke();
      }

      for (let i = 0; i < count; i++) {
        let norm = 0.08 + 0.04 * Math.sin(phaseRef.current * 1.8 + i * 0.45);
        if (isPlaying && freq) {
          // Focus on musical bins (0..78)
          const bin = Math.min(freq.length - 1, Math.floor((i / count) * 68));
          const raw = freq[bin] / 255;
          norm = Math.max(0.06, Math.min(1, raw * 1.12));
        }
        smoothFreqRef.current[i] = smoothFreqRef.current[i] * 0.68 + norm * 0.32;
        const val = smoothFreqRef.current[i];

        if (val > peaksRef.current[i]) {
          peaksRef.current[i] = val;
        } else {
          peaksRef.current[i] = Math.max(0.06, peaksRef.current[i] - 0.012);
        }

        const bh = Math.max(5, val * usableH);
        const x = padX + i * (barW + gap);
        const y = h - 8 - bh;

        ctx.fillStyle = isPlaying ? grad : isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)';
        ctx.beginPath();
        const r = Math.min(barW / 2, 4);
        ctx.roundRect(x, y, barW, bh, [r, r, 2, 2]);
        ctx.fill();

        // Peak cap
        if (isPlaying) {
          const py = h - 8 - Math.max(6, peaksRef.current[i] * usableH) - 3;
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.75)' : 'rgba(9,9,11,0.45)';
          ctx.beginPath();
          ctx.roundRect(x, Math.max(4, py), barW, 2.5, 1.5);
          ctx.fill();
        }
      }
    };

    const drawWaveOscillation = (w: number, h: number, timeData: Uint8Array | null) => {
      const midY = h / 2;
      const padX = 8;
      const usableW = w - padX * 2;
      const amp = h * 0.38;

      // Center axis
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(padX, midY);
      ctx.lineTo(w - padX, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Secondary ghost wave
      ctx.beginPath();
      const samples = timeData ? timeData.length : 128;
      for (let i = 0; i < samples; i++) {
        const x = padX + (i / (samples - 1)) * usableW;
        let v = 0;
        if (isPlaying && timeData) {
          v = (timeData[i] - 128) / 128;
        } else {
          v = Math.sin(phaseRef.current * 1.4 + i * 0.08) * 0.14;
        }
        const y = midY + v * amp * 0.65;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(46, 119, 230, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Primary glow wave
      const waveGrad = ctx.createLinearGradient(padX, 0, w - padX, 0);
      waveGrad.addColorStop(0, '#2e77e6');
      waveGrad.addColorStop(0.5, accentColor);
      waveGrad.addColorStop(1, '#4ade80');

      ctx.beginPath();
      for (let i = 0; i < samples; i++) {
        const x = padX + (i / (samples - 1)) * usableW;
        let v = 0;
        if (isPlaying && timeData) {
          v = (timeData[i] - 128) / 128;
        } else {
          v =
            Math.sin(phaseRef.current * 2 + i * 0.11) * 0.16 * Math.sin((i / (samples - 1)) * Math.PI);
        }
        const y = midY + v * amp * 1.35;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.save();
      ctx.strokeStyle = isPlaying ? waveGrad : isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (isPlaying) {
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.restore();

      // Subtle filled area under wave
      ctx.lineTo(w - padX, midY);
      ctx.lineTo(padX, midY);
      ctx.closePath();
      const fillGrad = ctx.createLinearGradient(0, midY - amp, 0, midY + amp);
      fillGrad.addColorStop(0, isPlaying ? 'rgba(30,215,96,0.2)' : 'rgba(161,161,170,0.08)');
      fillGrad.addColorStop(0.5, 'rgba(30,215,96,0.02)');
      fillGrad.addColorStop(1, isPlaying ? 'rgba(46,119,230,0.18)' : 'rgba(161,161,170,0.08)');
      ctx.fillStyle = fillGrad;
      ctx.fill();
    };

    const drawCircularPulse = (w: number, h: number, freq: Uint8Array | null) => {
      const cx = w / 2;
      const cy = h / 2;
      const baseR = Math.min(w, h) * 0.23;

      // Compute bass energy
      let bassEnergy = 0;
      if (isPlaying && freq) {
        for (let i = 0; i < 10; i++) bassEnergy += freq[i];
        bassEnergy = bassEnergy / (10 * 255);
      } else {
        bassEnergy = 0.08 + 0.04 * Math.sin(phaseRef.current * 2);
      }

      const ringR = baseR + bassEnergy * 16;

      // Outer pulse halo
      const halo = ctx.createRadialGradient(cx, cy, ringR * 0.4, cx, cy, ringR + 36);
      halo.addColorStop(0, isPlaying ? 'rgba(30,215,96,0.28)' : 'rgba(161,161,170,0.12)');
      halo.addColorStop(0.6, isPlaying ? 'rgba(46,119,230,0.12)' : 'rgba(161,161,170,0.04)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR + 36, 0, Math.PI * 2);
      ctx.fill();

      // Radiating spectrum rays
      const rayCount = 44;
      for (let i = 0; i < rayCount; i++) {
        const angle = (i / rayCount) * Math.PI * 2 - Math.PI / 2 + phaseRef.current * 0.15;
        let norm = 0.1 + 0.06 * Math.sin(phaseRef.current * 2.2 + i * 0.5);
        if (isPlaying && freq) {
          const bin = Math.min(freq.length - 1, Math.floor((i / rayCount) * 60));
          norm = Math.max(0.08, (freq[bin] / 255) * 1.15);
        }
        smoothFreqRef.current[i] = smoothFreqRef.current[i] * 0.65 + norm * 0.35;
        const rayLen = 6 + smoothFreqRef.current[i] * (Math.min(w, h) * 0.22);

        const x1 = cx + Math.cos(angle) * (ringR + 3);
        const y1 = cy + Math.sin(angle) * (ringR + 3);
        const x2 = cx + Math.cos(angle) * (ringR + 3 + rayLen);
        const y2 = cy + Math.sin(angle) * (ringR + 3 + rayLen);

        ctx.strokeStyle = isPlaying
          ? i % 2 === 0
            ? accentColor
            : '#2e77e6'
          : isDark
          ? 'rgba(255,255,255,0.22)'
          : 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Main ring
      ctx.save();
      ctx.strokeStyle = isPlaying ? accentColor : isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2.5;
      if (isPlaying) {
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Inner pulsing disc
      const innerGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, baseR * 0.85);
      innerGrad.addColorStop(0, isPlaying ? '#4ade80' : isDark ? '#3f3f46' : '#a1a1aa');
      innerGrad.addColorStop(1, isPlaying ? '#15803d' : isDark ? '#18181b' : '#71717a');
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(8, baseR * (0.62 + bassEnergy * 0.25)), 0, Math.PI * 2);
      ctx.fill();

      // Center play state ring detail
      ctx.fillStyle = isPlaying ? '#052e16' : isDark ? '#fafafa' : '#ffffff';
      if (isPlaying) {
        ctx.fillRect(cx - 5, cy - 6, 3.5, 12);
        ctx.fillRect(cx + 1.5, cy - 6, 3.5, 12);
      } else {
        ctx.beginPath();
        ctx.moveTo(cx - 4, cy - 6);
        ctx.lineTo(cx + 6, cy);
        ctx.lineTo(cx - 4, cy + 6);
        ctx.closePath();
        ctx.fill();
      }
    };

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      phaseRef.current += isPlaying ? 0.045 : 0.02;

      if (style === 'bar') {
        drawBarSpectrum(w, h, isPlaying ? audioEngine.getFrequencyData() : null);
      } else if (style === 'wave') {
        drawWaveOscillation(w, h, isPlaying ? audioEngine.getTimeDomainData() : null);
      } else {
        drawCircularPulse(w, h, isPlaying ? audioEngine.getFrequencyData() : null);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [style, isPlaying, theme, accentColor]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Visualisasi audio: ${style === 'bar' ? 'Bar Spectrum' : style === 'wave' ? 'Wave Oscillation' : 'Circular Pulse'}`}
      className="w-full h-[156px] block rounded-xl"
    />
  );
}
