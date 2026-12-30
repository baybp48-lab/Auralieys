import { createCoverDataUri } from '../data';
import { LyricLine, Track } from '../types';
import { apiUrl } from './apiConfig';

export type AiVocalVoice = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir' | 'none';

export interface AiSongSpec {
  title: string;
  artist: string;
  mood: string;
  bpm: number;
  rootHz: number;
  scaleSemis: number[];
  chordRoots: number[];
  drumStyle: 'pop' | 'lofi' | 'phonk' | 'acoustic' | 'synth';
  leadTimbre: 'piano' | 'synth' | 'guitar' | 'bell';
  c1: string;
  c2: string;
  lyrics: LyricLine[];
}

interface VocalSectionPayload {
  lineIndices: number[];
  startT: number;
  audioBase64: string;
  mimeType: string;
  model?: string;
}

interface DecodedVocalClip {
  buffer: AudioBuffer;
  startSec: number;
  playbackRate: number;
  durationSec: number;
  lineIndices: number[];
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.includes(',') ? base64.split(',').pop() || '' : base64;
  const binary = atob(clean.trim());
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 55000
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const candidates = url.includes('/api/') && !url.startsWith('/api/')
    ? [url, url.slice(url.indexOf('/api/'))]
    : [url];

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const targetUrl = candidates[Math.min(attempt, candidates.length - 1)];
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(targetUrl, { ...init, signal: controller.signal });
      const raw = await res.text();
      const trimmed = raw.trim();
      const looksHtml =
        trimmed.toLowerCase().startsWith('<!doctype') || trimmed.toLowerCase().startsWith('<html');
      if (looksHtml) {
        lastErr = new Error('Layanan AI belum terhubung ke server backend.');
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        return {
          ok: false,
          status: 502,
          data: { error: 'Layanan AI belum terhubung ke server backend.' } as T & { error?: string },
        };
      }
      let parsed: Record<string, unknown> = {};
      if (trimmed.startsWith('{') || (res.headers.get('content-type') || '').includes('application/json')) {
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = {};
        }
      }
      if (!res.ok && res.status >= 500 && attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 700));
        continue;
      }
      return {
        ok: res.ok,
        status: res.status,
        data: parsed as T & { error?: string },
      };
    } catch (err) {
      lastErr = err;
      if (err instanceof Error && err.name === 'AbortError') throw err;
      if (attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 700));
        continue;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gagal menghubungi server AI.');
}

function semiRatio(semi: number): number {
  return Math.pow(2, semi / 12);
}

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const totalSize = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const l = Math.max(-0.99, Math.min(0.99, ch0[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const r = Math.max(-0.99, Math.min(0.99, ch1[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function extractWaveformPeaks(buffer: AudioBuffer, bars = 42): number[] {
  const ch = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    let maxVal = 0;
    const start = i * step;
    const end = Math.min(ch.length, start + step);
    for (let j = start; j < end; j += Math.max(1, Math.floor(step / 48))) {
      const v = Math.abs(ch[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks.push(Math.min(1, Math.max(0.14, maxVal)));
  }
  return peaks;
}

export async function renderAiSongToWav(
  rawSpec: AiSongSpec,
  durationSec = 45,
  vocalSections: VocalSectionPayload[] = []
): Promise<{
  blob: Blob;
  wavUrl: string;
  duration: number;
  peakBars: number[];
  syncedLyrics: LyricLine[];
  hasVocals: boolean;
}> {
  const sampleRate = 44100;
  let dur = Math.min(90, Math.max(30, Math.round(durationSec)));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  // Decode vocal WAV clips first so we know exact vocal lengths and can extend song slightly if needed
  const decoderCtx = new OfflineCtx(1, 1, sampleRate);
  const decodedClips: DecodedVocalClip[] = [];

  if (vocalSections.length > 0) {
    const rawDecoded: Array<{ buffer: AudioBuffer; lineIndices: number[] }> = [];
    for (const sec of vocalSections) {
      if (!sec.audioBase64) continue;
      try {
        const ab = base64ToArrayBuffer(sec.audioBase64);
        const buf = await decoderCtx.decodeAudioData(ab);
        if (buf.duration > 0.2) {
          rawDecoded.push({ buffer: buf, lineIndices: sec.lineIndices || [] });
        }
      } catch {
        // Skip invalid clip cleanly
      }
    }

    if (rawDecoded.length > 0) {
      const gapSec = 2.0;
      const introSec = 1.8;
      const outroSec = 2.6;
      const totalRawDur = rawDecoded.reduce((sum, item) => sum + item.buffer.duration, 0);
      const totalGaps = Math.max(0, rawDecoded.length - 1) * gapSec;
      const maxAllowedDur = 90;
      // Fit song length gracefully (up to 90s) and mildly speed up only if total vocals exceed 90s
      const availableVocalBudget = maxAllowedDur - introSec - outroSec - totalGaps;
      const globalRate =
        totalRawDur > availableVocalBudget
          ? Math.min(1.22, totalRawDur / Math.max(12, availableVocalBudget))
          : 1.0;

      let cursorSec = introSec;
      for (const item of rawDecoded) {
        const placedDur = item.buffer.duration / globalRate;
        if (cursorSec + 0.5 >= maxAllowedDur - 1) break;
        decodedClips.push({
          buffer: item.buffer,
          startSec: cursorSec,
          playbackRate: globalRate,
          durationSec: Math.min(placedDur, maxAllowedDur - cursorSec - 0.5),
          lineIndices: item.lineIndices,
        });
        cursorSec += placedDur + gapSec;
      }

      if (decodedClips.length > 0) {
        const lastClip = decodedClips[decodedClips.length - 1];
        const requiredDur = Math.ceil(lastClip.startSec + lastClip.durationSec + outroSec);
        dur = Math.min(maxAllowedDur, Math.max(dur, requiredDur));
      }
    }
  }

  // Re-align lyrics timestamps cleanly to actual vocal sections when vocals exist
  const syncedLyrics: LyricLine[] = rawSpec.lyrics.map((l) => ({ ...l }));
  if (decodedClips.length > 0) {
    for (const clip of decodedClips) {
      const idxs = clip.lineIndices.filter((i) => i >= 0 && i < syncedLyrics.length);
      if (idxs.length > 0) {
        const step = clip.durationSec / idxs.length;
        idxs.forEach((lineIdx, pos) => {
          syncedLyrics[lineIdx] = {
            ...syncedLyrics[lineIdx],
            t: Math.round((clip.startSec + pos * step) * 10) / 10,
          };
        });
      }
    }
    syncedLyrics.sort((a, b) => a.t - b.t);
  }

  const ctx = new OfflineCtx(2, sampleRate * dur, sampleRate);

  const bpm = Math.max(68, Math.min(165, rawSpec.bpm || 108));
  const rootHz = Math.max(110, Math.min(360, rawSpec.rootHz || 220));
  const scale =
    Array.isArray(rawSpec.scaleSemis) && rawSpec.scaleSemis.length >= 4
      ? rawSpec.scaleSemis
      : [0, 3, 5, 7, 10];
  const chords =
    Array.isArray(rawSpec.chordRoots) && rawSpec.chordRoots.length >= 4
      ? rawSpec.chordRoots
      : [0, -4, -2, -5];
  const stepDur = 60 / bpm / 4; // 16th-note resolution!
  const totalSteps = Math.floor((dur - 1.5) / stepDur);

  const hasVocals = decodedClips.length > 0;

  // Master bus: compressor + stereo delay + limiter
  const musicBus = ctx.createGain();
  musicBus.gain.setValueAtTime(hasVocals ? 0.72 : 0.85, 0);

  // Duck instrumental gently while the AI singer is performing so vocals are front-and-center
  if (hasVocals) {
    for (const clip of decodedClips) {
      const s = Math.max(0.1, clip.startSec - 0.15);
      const e = Math.min(dur - 0.2, clip.startSec + clip.durationSec + 0.15);
      musicBus.gain.setTargetAtTime(0.48, s, 0.12);
      musicBus.gain.setTargetAtTime(0.76, e, 0.28);
    }
  }

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 18;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.008;
  comp.release.value = 0.2;

  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(512);
  for (let i = 0; i < curve.length; i++) {
    const x = (i * 2) / (curve.length - 1) - 1;
    curve[i] = Math.tanh(x * 1.3) / Math.tanh(1.3);
  }
  shaper.curve = curve;

  const delayL = ctx.createDelay(1.0);
  const delayR = ctx.createDelay(1.0);
  delayL.delayTime.value = stepDur * 3;
  delayR.delayTime.value = stepDur * 4;
  const dlFilter = ctx.createBiquadFilter();
  dlFilter.type = 'lowpass';
  dlFilter.frequency.value = 2600;
  const dlFb = ctx.createGain();
  dlFb.gain.value = 0.28;
  const dlWet = ctx.createGain();
  dlWet.gain.value = rawSpec.drumStyle === 'lofi' ? 0.24 : 0.18;

  musicBus.connect(comp);
  musicBus.connect(delayL);
  delayL.connect(dlFilter);
  dlFilter.connect(dlFb);
  dlFb.connect(delayR);
  delayR.connect(dlWet);
  dlWet.connect(comp);

  comp.connect(shaper);
  shaper.connect(ctx.destination);

  // Pre-build noise buffer for crisp drums
  const noiseBuf = ctx.createBuffer(1, Math.floor(sampleRate * 0.25), sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) {
    nd[i] = Math.random() * 2 - 1;
  }

  // Deterministic melodic motifs (verse & chorus feel)
  const verseMotif = [0, -1, 2, 1, 3, -1, 2, 4, 2, 0, -1, 1, 3, 2, 0, -1];
  const chorusMotif = [4, 4, 3, 2, 4, 5, 3, -1, 2, 3, 4, 2, 1, 2, 0, -1];

  for (let s = 0; s < totalSteps; s++) {
    const t = 0.15 + s * stepDur;
    const bar = Math.floor(s / 16);
    const beatStep = s % 16;
    const chordSemi = chords[bar % chords.length];
    const isChorus = bar % 8 >= 4;
    const fadeOutMult = t > dur - 4.5 ? Math.max(0.05, (dur - t) / 4.5) : 1;

    // 1. Kick drum
    const isKick =
      rawSpec.drumStyle === 'phonk'
        ? beatStep === 0 || beatStep === 6 || beatStep === 10
        : rawSpec.drumStyle === 'lofi'
        ? beatStep === 0 || beatStep === 7 || beatStep === 10
        : beatStep % 4 === 0;
    if (isKick) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(rawSpec.drumStyle === 'phonk' ? 165 : 138, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      g.gain.setValueAtTime(0.62 * fadeOutMult, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(t);
      osc.stop(t + 0.27);
    }

    // 2. Snare / Rim / Clap
    if (beatStep === 4 || beatStep === 12) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = rawSpec.drumStyle === 'acoustic' ? 2200 : 1700;
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24 * fadeOutMult, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      nSrc.connect(bp);
      bp.connect(g);
      g.connect(musicBus);
      nSrc.start(t);
      nSrc.stop(t + 0.16);

      // Snap body
      const body = ctx.createOscillator();
      const bg = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(190, t);
      body.frequency.exponentialRampToValueAtTime(95, t + 0.08);
      bg.gain.setValueAtTime(0.18 * fadeOutMult, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      body.connect(bg);
      bg.connect(musicBus);
      body.start(t);
      body.stop(t + 0.1);
    }

    // 3. Hi-hat groove
    const hatHit =
      rawSpec.drumStyle === 'phonk' || rawSpec.drumStyle === 'synth'
        ? beatStep % 2 === 0 || beatStep === 15
        : beatStep % 2 === 0;
    if (hatHit) {
      const hSrc = ctx.createBufferSource();
      hSrc.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = rawSpec.drumStyle === 'lofi' ? 4800 : 6800;
      const g = ctx.createGain();
      const accent = beatStep % 4 === 2 ? 0.1 : 0.055;
      g.gain.setValueAtTime(accent * fadeOutMult, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      hSrc.connect(hp);
      hp.connect(g);
      g.connect(musicBus);
      hSrc.start(t);
      hSrc.stop(t + 0.06);
    }

    // 4. Warm stereo chords on bar start & mid-bar
    if (beatStep === 0) {
      const padIntervals = [0, 3, 7, 10];
      padIntervals.forEach((iv, idx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        const pan = ctx.createStereoPanner();
        osc.type = rawSpec.drumStyle === 'lofi' ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(rootHz * semiRatio(chordSemi + iv), t);
        osc.detune.setValueAtTime((idx % 2 === 0 ? -7 : 7), t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(rawSpec.drumStyle === 'lofi' ? 1400 : 2100, t);
        pan.pan.value = idx % 2 === 0 ? -0.45 : 0.45;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.08 * fadeOutMult, t + 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 15.2);
        osc.connect(lp);
        lp.connect(g);
        g.connect(pan);
        pan.connect(musicBus);
        osc.start(t);
        osc.stop(t + stepDur * 15.5);
      });
    }

    // 5. Punchy sub & synth bassline
    if (beatStep % 4 === 0 || (isChorus && beatStep === 10)) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const bassOct = beatStep === 8 ? 0.5 : 0.25;
      osc.frequency.setValueAtTime(rootHz * bassOct * semiRatio(chordSemi), t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, t);
      lp.frequency.exponentialRampToValueAtTime(190, t + stepDur * 3.5);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.32 * fadeOutMult, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 3.7);
      osc.connect(lp);
      lp.connect(g);
      g.connect(musicBus);
      osc.start(t);
      osc.stop(t + stepDur * 3.8);
    }

    // 6. Sparkle Arpeggio
    if (beatStep % 2 === 1) {
      const arpDeg = scale[(bar + Math.floor(beatStep / 2)) % scale.length];
      const arpOsc = ctx.createOscillator();
      const ag = ctx.createGain();
      const ap = ctx.createStereoPanner();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(rootHz * 2 * semiRatio(chordSemi * 0 + arpDeg), t);
      ap.pan.value = beatStep % 4 === 1 ? -0.5 : 0.5;
      ag.gain.setValueAtTime(0.001, t);
      ag.gain.exponentialRampToValueAtTime((isChorus ? 0.095 : 0.06) * fadeOutMult, t + 0.01);
      ag.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.8);
      arpOsc.connect(ag);
      ag.connect(ap);
      ap.connect(musicBus);
      arpOsc.start(t);
      arpOsc.stop(t + stepDur * 1.9);
    }

    // 7. Expressive Lead Melody
    if (beatStep % 2 === 0) {
      const motif = isChorus ? chorusMotif : verseMotif;
      const degIdx = motif[(bar * 8 + beatStep / 2) % motif.length];
      if (degIdx >= 0) {
        const semi = scale[degIdx % scale.length] + (isChorus ? 12 : 0);
        const leadFreq = rootHz * semiRatio(semi);
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();

        osc.type =
          rawSpec.leadTimbre === 'synth'
            ? 'sawtooth'
            : rawSpec.leadTimbre === 'guitar'
            ? 'triangle'
            : 'sine';
        osc.frequency.setValueAtTime(leadFreq, t);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(rawSpec.leadTimbre === 'bell' ? 4200 : 2800, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + stepDur * 2.2);

        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime((hasVocals ? 0.11 : 0.22) * fadeOutMult, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 2.4);

        osc.connect(lp);
        lp.connect(g);
        g.connect(musicBus);
        osc.start(t);
        osc.stop(t + stepDur * 2.5);
      }
    }
  }

  // 8. Real AI Singing/Vocal Track (Gemini TTS) with studio EQ & gentle stereo echo
  if (hasVocals) {
    const vocalBus = ctx.createGain();
    vocalBus.gain.value = 1.25;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 115;

    const warm = ctx.createBiquadFilter();
    warm.type = 'peaking';
    warm.frequency.value = 240;
    warm.Q.value = 1.0;
    warm.gain.value = 2.0;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3200;
    presence.Q.value = 1.2;
    presence.gain.value = 3.8;

    const vDelay = ctx.createDelay(0.6);
    vDelay.delayTime.value = 0.22;
    const vDelayFilter = ctx.createBiquadFilter();
    vDelayFilter.type = 'lowpass';
    vDelayFilter.frequency.value = 2900;
    const vDelayWet = ctx.createGain();
    vDelayWet.gain.value = 0.17;

    vocalBus.connect(hp);
    hp.connect(warm);
    warm.connect(presence);
    presence.connect(comp);
    presence.connect(vDelay);
    vDelay.connect(vDelayFilter);
    vDelayFilter.connect(vDelayWet);
    vDelayWet.connect(comp);

    for (const clip of decodedClips) {
      const src = ctx.createBufferSource();
      src.buffer = clip.buffer;
      src.playbackRate.setValueAtTime(clip.playbackRate, clip.startSec);

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, clip.startSec);
      cg.gain.linearRampToValueAtTime(1.0, clip.startSec + 0.08);
      const endSec = Math.min(dur - 0.15, clip.startSec + clip.durationSec);
      cg.gain.setValueAtTime(1.0, Math.max(clip.startSec + 0.1, endSec - 0.18));
      cg.gain.linearRampToValueAtTime(0.001, endSec);

      src.connect(cg);
      cg.connect(vocalBus);
      src.start(clip.startSec);
    }
  }

  const rendered = await ctx.startRendering();
  const blob = encodeWavFromAudioBuffer(rendered);
  const wavUrl = URL.createObjectURL(blob);
  const peakBars = extractWaveformPeaks(rendered);

  return { blob, wavUrl, duration: dur, peakBars, syncedLyrics, hasVocals };
}

export async function composeAndSynthesizeAiSong(params: {
  prompt: string;
  genre: string;
  mood: string;
  tempoMode: 'pelan' | 'sedang' | 'cepat';
  durationSec: number;
  artistName: string;
  vocalVoice?: AiVocalVoice;
  onPhase?: (phase: 'composing' | 'vocals' | 'rendering') => void;
}): Promise<{
  track: Track;
  spec: AiSongSpec;
  wavBlob: Blob;
  peakBars: number[];
  hasVocals: boolean;
  vocalWarning?: string;
}> {
  params.onPhase?.('composing');
  let res;
  try {
    res = await fetchJsonWithTimeout<Partial<AiSongSpec>>(
      apiUrl('/api/ai/compose-song'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      55000
    );
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new Error(
      isAbort
        ? 'Waktu tunggu pembuatan lagu AI habis. Coba lagi ya.'
        : 'Tidak dapat terhubung ke Studio Lagu AI.'
    );
  }

  const data = res.data;
  if (!res.ok) {
    throw new Error(data.error || 'Gagal membuat lagu dengan Zynova AI.');
  }

  const spec: AiSongSpec = {
    title: String(data.title || 'Melodi Zynova'),
    artist: String(data.artist || params.artistName || 'Zynova AI'),
    mood: String(data.mood || params.genre || 'AI Studio'),
    bpm: Number(data.bpm) || 108,
    rootHz: Number(data.rootHz) || 220,
    scaleSemis:
      Array.isArray(data.scaleSemis) && data.scaleSemis.length >= 4
        ? data.scaleSemis
        : [0, 3, 5, 7, 10],
    chordRoots:
      Array.isArray(data.chordRoots) && data.chordRoots.length >= 4
        ? data.chordRoots
        : [0, -4, -2, -5],
    drumStyle:
      data.drumStyle === 'lofi' ||
      data.drumStyle === 'phonk' ||
      data.drumStyle === 'acoustic' ||
      data.drumStyle === 'synth'
        ? data.drumStyle
        : 'pop',
    leadTimbre:
      data.leadTimbre === 'synth' || data.leadTimbre === 'guitar' || data.leadTimbre === 'bell'
        ? data.leadTimbre
        : 'piano',
    c1: typeof data.c1 === 'string' && data.c1.startsWith('#') ? data.c1 : '#1ed760',
    c2: typeof data.c2 === 'string' && data.c2.startsWith('#') ? data.c2 : '#161b26',
    lyrics:
      Array.isArray(data.lyrics) && data.lyrics.length > 0
        ? data.lyrics
            .map((l) => ({
              t: Math.max(0, Number(l.t) || 0),
              text: String(l.text || '').trim(),
            }))
            .filter((l) => Boolean(l.text))
            .sort((a, b) => a.t - b.t)
        : [
            { t: 1, text: String(data.title || 'Melodi Zynova') },
            { t: 10, text: `Karya orisinal bersama ${params.artistName || 'Zynova AI'}` },
          ],
  };

  let vocalSections: VocalSectionPayload[] = [];
  let vocalWarning: string | undefined;

  if (params.vocalVoice && params.vocalVoice !== 'none') {
    params.onPhase?.('vocals');
    try {
      const vRes = await fetchJsonWithTimeout<{ sections?: VocalSectionPayload[] }>(
        apiUrl('/api/ai/vocal-tts'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lyrics: spec.lyrics,
            voice: params.vocalVoice,
            genre: params.genre,
            mood: params.mood,
            tempoMode: params.tempoMode,
          }),
        },
        45000
      );
      const vData = vRes.data;
      if (!vRes.ok) {
        vocalWarning = vData.error || 'Vokal AI sementara gagal dibuat; hanya musik instrumen.';
      } else if (Array.isArray(vData.sections) && vData.sections.length > 0) {
        vocalSections = vData.sections;
      } else {
        vocalWarning = 'Server tidak mengembalikan audio vokal; lagu dibuat sebagai instrumen.';
      }
    } catch {
      vocalWarning = 'Koneksi vokal AI terputus atau timeout; lagu dibuat sebagai instrumen.';
    }
  }

  params.onPhase?.('rendering');
  const rendered = await renderAiSongToWav(spec, params.durationSec, vocalSections);

  const track: Track = {
    id: `ai-song-${Date.now()}`,
    title: spec.title,
    artist: spec.artist,
    mood: `${spec.mood} · ${rendered.hasVocals ? 'Vokal AI' : 'AI'}`,
    duration: rendered.duration,
    c1: spec.c1,
    c2: spec.c2,
    shape: 'wave',
    cover: createCoverDataUri(spec.title, spec.c1, spec.c2, 'wave'),
    tag: 'baru',
    audioUrl: rendered.wavUrl,
    fullResolved: true,
    isPreviewOnly: false,
    isCustom: true,
    isAiGenerated: true,
    synth: {
      bpm: spec.bpm,
      root: spec.rootHz,
      scale: spec.scaleSemis,
      wave: spec.leadTimbre === 'synth' ? 'sawtooth' : 'triangle',
    },
    lyrics: rendered.syncedLyrics,
  };

  return {
    track,
    spec: { ...spec, lyrics: rendered.syncedLyrics },
    wavBlob: rendered.blob,
    peakBars: rendered.peakBars,
    hasVocals: rendered.hasVocals,
    vocalWarning,
  };
}
