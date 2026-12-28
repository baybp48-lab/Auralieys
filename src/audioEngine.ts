import Hls from 'hls.js';
import { AudioFxSettings, Track } from './types';

function semiRatio(semi: number): number {
  return Math.pow(2, semi / 12);
}

class AuvalysAudioEngine {
  private ctx: AudioContext | null = null;
  private rumbleCut: BiquadFilterNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private airShelf: BiquadFilterNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private styleLowpass: BiquadFilterNode | null = null;
  private panner: StereoPannerNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;

  // Lightweight zero-stutter stereo algorithmic reverb (damped cross-delay network)
  private revDelayL: DelayNode | null = null;
  private revDelayR: DelayNode | null = null;
  private revDampL: BiquadFilterNode | null = null;
  private revDampR: BiquadFilterNode | null = null;
  private revFbL: GainNode | null = null;
  private revFbR: GainNode | null = null;
  private revPanL: StereoPannerNode | null = null;
  private revPanR: StereoPannerNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;

  private compressor: DynamicsCompressorNode | null = null;
  private softClipper: WaveShaperNode | null = null;
  private preampGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Karaoke (Mid/Side center-channel vocal reducer) nodes
  private kSplit: ChannelSplitterNode | null = null;
  private kMerge: ChannelMergerNode | null = null;
  private kInvR: GainNode | null = null;
  private kInvL: GainNode | null = null;
  private kDry: GainNode | null = null;
  private kWet: GainNode | null = null;
  private kOut: GainNode | null = null;
  private kBassKeep: BiquadFilterNode | null = null;
  private kBassGain: GainNode | null = null;

  private htmlAudio: HTMLAudioElement | null = null;
  private htmlAudioB: HTMLAudioElement | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private mediaSourceB: MediaElementAudioSourceNode | null = null;
  private deckGainA: GainNode | null = null;
  private deckGainB: GainNode | null = null;
  private activeDeck: 'A' | 'B' = 'A';
  private hls: Hls | null = null;
  private hlsB: Hls | null = null;
  private currentStreamUrl = '';
  private streamUrlB = '';
  private preloadedTrackId = '';
  private crossfadeTimer: number | null = null;
  private usingHtmlAudio = false;
  private onDurationCb: ((trackId: string, sec: number) => void) | null = null;
  private onEndedCb: ((trackId: string) => void) | null = null;

  // Ambient Soundscape Mixer (Rain / Vinyl Crackle / Cafe)
  private ambientInitialized = false;
  private ambientRainGain: GainNode | null = null;
  private ambientVinylGain: GainNode | null = null;
  private ambientCafeGain: GainNode | null = null;
  private ambientRainLevel = 0;
  private ambientVinylLevel = 0;
  private ambientCafeLevel = 0;

  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private timeData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));

  private schedulerTimer: number | null = null;
  private nextNoteTime = 0;
  private stepIndex = 0;
  private activeTrack: Track | null = null;
  private isRunning = false;
  private quality: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi' = 'Jernih';
  private loudnessBoost = 1.24;
  private volumeBoostPct = 145;
  private karaokeMode = false;
  private panBalance = 0;
  private smoothPauseFade = true;
  private crossfadeSec = 3;
  private gaplessEnabled = true;
  private playbackRate = 1;
  private pitchSemi = 0;
  private octaveShift: -1 | 0 | 1 = 0;
  private spacePct = 18;
  private spatialActive = false;
  private spatialStartMs = 0;
  private styleLowpassHz = 20000;
  private pendingFx: AudioFxSettings | null = null;
  private corsFallbackActive = false;

  public setMediaCallbacks(cbs: {
    onDuration?: (trackId: string, sec: number) => void;
    onEnded?: (trackId: string) => void;
  }): void {
    this.onDurationCb = cbs.onDuration || null;
    this.onEndedCb = cbs.onEnded || null;
  }

  public getState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC({ latencyHint: 'playback' });

        this.deckGainA = this.ctx.createGain();
        this.deckGainA.gain.value = 1.0;
        this.deckGainB = this.ctx.createGain();
        this.deckGainB.gain.value = 0.0;

        // 1. Sub-rumble cleaner (cuts muddy sub-28Hz energy)
        this.rumbleCut = this.ctx.createBiquadFilter();
        this.rumbleCut.type = 'highpass';
        this.rumbleCut.frequency.value = 28;
        this.rumbleCut.Q.value = 0.65;

        this.deckGainA.connect(this.rumbleCut);
        this.deckGainB.connect(this.rumbleCut);

        this.bassFilter = this.ctx.createBiquadFilter();
        this.bassFilter.type = 'lowshelf';
        this.bassFilter.frequency.value = 115;

        this.trebleFilter = this.ctx.createBiquadFilter();
        this.trebleFilter.type = 'highshelf';
        this.trebleFilter.frequency.value = 3400;

        // 2. Subtle Studio Air Clarity Shelf (crisp vocals & sparkle without harshness)
        this.airShelf = this.ctx.createBiquadFilter();
        this.airShelf.type = 'highshelf';
        this.airShelf.frequency.value = 9500;
        this.airShelf.gain.value = 2.0;

        const eqFreqs = [60, 230, 910, 3600, 14000];
        this.eqNodes = eqFreqs.map((freq, idx) => {
          const node = this.ctx!.createBiquadFilter();
          node.type = idx === 0 ? 'lowshelf' : idx === 4 ? 'highshelf' : 'peaking';
          node.frequency.value = freq;
          node.Q.value = 1.05;
          node.gain.value = 0;
          return node;
        });

        this.dryGain = this.ctx.createGain();
        this.dryGain.gain.value = 1.0;

        this.wetGain = this.ctx.createGain();
        this.wetGain.gain.value = 0.14;

        // Punchy loudness compressor + soft-clipper limiter (loud Auvalys sound without clipping)
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -13;
        this.compressor.knee.value = 24;
        this.compressor.ratio.value = 3.2;
        this.compressor.attack.value = 0.008;
        this.compressor.release.value = 0.22;

        this.preampGain = this.ctx.createGain();
        this.preampGain.gain.value = (this.volumeBoostPct / 100) * this.loudnessBoost;

        this.softClipper = this.ctx.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < curve.length; i++) {
          const x = (i * 2) / (curve.length - 1) - 1;
          curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
        }
        this.softClipper.curve = curve;
        this.softClipper.oversample = '2x';

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1.0;

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.82;

        this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
        this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

        // Main signal chain: rumbleCut -> bass -> treble -> airShelf -> eq[0..4]
        this.rumbleCut.connect(this.bassFilter);
        this.bassFilter.connect(this.trebleFilter);
        this.trebleFilter.connect(this.airShelf);
        this.airShelf.connect(this.eqNodes[0]);
        for (let i = 0; i < this.eqNodes.length - 1; i++) {
          this.eqNodes[i].connect(this.eqNodes[i + 1]);
        }
        const postEq = this.eqNodes[this.eqNodes.length - 1];
        postEq.connect(this.dryGain);
        this.dryGain.connect(this.compressor);

        // Zero-stutter Stereo Algorithmic Reverb (damped cross-feedback delays — <2% CPU, velvety tail!)
        try {
          this.revDelayL = this.ctx.createDelay(1.0);
          this.revDelayR = this.ctx.createDelay(1.0);
          this.revDelayL.delayTime.value = 0.135;
          this.revDelayR.delayTime.value = 0.197;

          this.revDampL = this.ctx.createBiquadFilter();
          this.revDampR = this.ctx.createBiquadFilter();
          this.revDampL.type = 'lowpass';
          this.revDampR.type = 'lowpass';
          this.revDampL.frequency.value = 3200;
          this.revDampR.frequency.value = 2800;

          this.revFbL = this.ctx.createGain();
          this.revFbR = this.ctx.createGain();
          this.revFbL.gain.value = 0.42;
          this.revFbR.gain.value = 0.42;

          postEq.connect(this.revDelayL);
          postEq.connect(this.revDelayR);

          this.revDelayL.connect(this.revDampL);
          this.revDelayR.connect(this.revDampR);

          // Cross-feed L -> R and R -> L for lush stereo width
          this.revDampL.connect(this.revFbL);
          this.revDampR.connect(this.revFbR);
          this.revFbL.connect(this.revDelayR);
          this.revFbR.connect(this.revDelayL);

          if (typeof this.ctx.createStereoPanner === 'function') {
            this.revPanL = this.ctx.createStereoPanner();
            this.revPanR = this.ctx.createStereoPanner();
            this.revPanL.pan.value = -0.65;
            this.revPanR.pan.value = 0.65;
            this.revDampL.connect(this.revPanL);
            this.revDampR.connect(this.revPanR);
            this.revPanL.connect(this.wetGain);
            this.revPanR.connect(this.wetGain);
          } else {
            this.revDampL.connect(this.wetGain);
            this.revDampR.connect(this.wetGain);
          }

          this.wetGain.connect(this.compressor);
        } catch {
          // dry audio always continues unaffected
        }

        this.styleLowpass = this.ctx.createBiquadFilter();
        this.styleLowpass.type = 'lowpass';
        this.styleLowpass.frequency.value = this.styleLowpassHz;
        this.styleLowpass.Q.value = 0.6;

        this.panner = typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;

        // Native audio-thread LFO for silky 8D Keliling panning (ZERO JS timer jitter!)
        if (this.panner) {
          this.lfoOsc = this.ctx.createOscillator();
          this.lfoOsc.type = 'sine';
          this.lfoOsc.frequency.value = 0.22; // ~4.5s smooth left-right sweep
          this.lfoGain = this.ctx.createGain();
          this.lfoGain.gain.value = this.spatialActive ? 0.88 : 0;
          this.lfoOsc.connect(this.lfoGain);
          this.lfoGain.connect(this.panner.pan);
          this.lfoOsc.start();
        }

        // Karaoke Mid/Side Vocal Reducer stage (inserted cleanly after styleLowpass)
        this.kDry = this.ctx.createGain();
        this.kDry.gain.value = this.karaokeMode ? 0 : 1;
        this.kWet = this.ctx.createGain();
        this.kWet.gain.value = this.karaokeMode ? 1 : 0;
        this.kOut = this.ctx.createGain();
        this.kOut.gain.value = 1;

        this.styleLowpass.connect(this.kDry);
        this.kDry.connect(this.kOut);

        try {
          this.kSplit = this.ctx.createChannelSplitter(2);
          this.kMerge = this.ctx.createChannelMerger(2);
          this.kInvR = this.ctx.createGain();
          this.kInvR.gain.value = -0.9;
          this.kInvL = this.ctx.createGain();
          this.kInvL.gain.value = -0.9;
          this.kBassKeep = this.ctx.createBiquadFilter();
          this.kBassKeep.type = 'lowpass';
          this.kBassKeep.frequency.value = 230;
          this.kBassGain = this.ctx.createGain();
          this.kBassGain.gain.value = 0.72;

          this.styleLowpass.connect(this.kSplit);
          // Left out = L - 0.9*R, Right out = R - 0.9*L
          this.kSplit.connect(this.kMerge, 0, 0);
          this.kSplit.connect(this.kInvR, 1);
          this.kInvR.connect(this.kMerge, 0, 0);

          this.kSplit.connect(this.kMerge, 1, 1);
          this.kSplit.connect(this.kInvL, 0);
          this.kInvL.connect(this.kMerge, 0, 1);

          // Keep warm center bass punch during karaoke
          this.styleLowpass.connect(this.kBassKeep);
          this.kBassKeep.connect(this.kBassGain);
          this.kBassGain.connect(this.kWet);

          this.kMerge.connect(this.kWet);
          this.kWet.connect(this.kOut);
        } catch {
          this.styleLowpass.connect(this.kOut);
        }

        this.compressor.connect(this.preampGain!);
        this.preampGain!.connect(this.softClipper!);
        this.softClipper!.connect(this.styleLowpass);

        if (this.panner) {
          this.kOut.connect(this.panner);
          this.panner.connect(this.masterGain);
        } else {
          this.kOut.connect(this.masterGain);
        }
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);

        this.noiseBuffer = this.ctx.createBuffer(
          1,
          Math.max(1, Math.floor(this.ctx.sampleRate * 0.12)),
          this.ctx.sampleRate
        );
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        if (this.pendingFx) {
          this.applyFx(this.pendingFx);
        }
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Tiny silent buffer kick for iOS Safari / Android Chrome gesture unlock
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }
  }

  public playTestChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.02;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
      osc.connect(g);
      g.connect(this.compressor || ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public applyFx(fx: AudioFxSettings): void {
    this.pendingFx = fx;
    const volNorm = Math.max(0, Math.min(1, fx.volume / 100));
    const powerScale = (this.volumeBoostPct / 100) * this.loudnessBoost;

    // Keep <audio> element at unity gain when Web Audio mediaSource handles volume + boost
    // so volume isn't squared/halved down. Only scale element volume in CORS fallback mode.
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.mediaSource ? 1.0 : Math.min(1, volNorm);
    }
    if (this.remoteAudio) {
      this.remoteAudio.volume = Math.min(1, volNorm * Math.min(1.4, powerScale));
    }
    if (!this.ctx || !this.bassFilter || !this.trebleFilter || !this.dryGain || !this.wetGain || !this.masterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.bassFilter.gain.setTargetAtTime(fx.bass, now, 0.04);
    this.trebleFilter.gain.setTargetAtTime(fx.treble, now, 0.04);
    this.eqNodes.forEach((node, idx) => {
      node.gain.setTargetAtTime(fx.eqBands[idx] || 0, now, 0.04);
    });
    const normSpace = Math.max(0, Math.min(1, this.spacePct / 100));
    const wet = normSpace * 0.56;
    const dry = Math.max(0.76, 1 - normSpace * 0.16);
    this.wetGain.gain.setTargetAtTime(wet, now, 0.05);
    this.dryGain.gain.setTargetAtTime(dry, now, 0.05);
    if (this.revFbL && this.revFbR) {
      const fb = 0.18 + normSpace * 0.44;
      this.revFbL.gain.setTargetAtTime(fb, now, 0.06);
      this.revFbR.gain.setTargetAtTime(fb, now, 0.06);
    }
    if (this.preampGain) {
      this.preampGain.gain.setTargetAtTime(powerScale, now, 0.04);
    }
    this.masterGain.gain.setTargetAtTime(volNorm * 1.15, now, 0.04);
  }

  public setQuality(q: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi'): void {
    this.quality = q;
  }

  public setLoudnessMode(mode: string): void {
    this.loudnessBoost = mode.includes('-14') ? 1.24 : 1.08;
    if (this.pendingFx) {
      this.applyFx(this.pendingFx);
    }
  }

  public setPowerOptions(opts: {
    volumeBoost?: number;
    karaokeMode?: boolean;
    panBalance?: number;
    smoothPauseFade?: boolean;
  }): void {
    if (typeof opts.volumeBoost === 'number') {
      this.volumeBoostPct = Math.max(80, Math.min(200, opts.volumeBoost));
    }
    if (typeof opts.karaokeMode === 'boolean') {
      this.karaokeMode = opts.karaokeMode;
      if (this.ctx && this.kDry && this.kWet) {
        const now = this.ctx.currentTime;
        this.kDry.gain.setTargetAtTime(this.karaokeMode ? 0 : 1, now, 0.05);
        this.kWet.gain.setTargetAtTime(this.karaokeMode ? 1 : 0, now, 0.05);
      }
    }
    if (typeof opts.panBalance === 'number') {
      this.panBalance = Math.max(-1, Math.min(1, opts.panBalance));
      if (this.ctx && this.panner && !this.spatialActive) {
        this.panner.pan.setTargetAtTime(this.panBalance, this.ctx.currentTime, 0.05);
      }
    }
    if (typeof opts.smoothPauseFade === 'boolean') {
      this.smoothPauseFade = opts.smoothPauseFade;
    }
    if (this.pendingFx) {
      this.applyFx(this.pendingFx);
    }
  }

  public setCrossfade(mode: string): void {
    const num = parseInt(mode, 10);
    if (!isNaN(num) && num > 0) {
      this.crossfadeSec = Math.min(12, Math.max(1, num));
    } else {
      this.crossfadeSec = 0;
    }
  }

  public getCrossfadeSec(): number {
    return this.crossfadeSec;
  }

  public setGapless(enabled: boolean): void {
    this.gaplessEnabled = enabled;
  }

  public isGaplessEnabled(): boolean {
    return this.gaplessEnabled;
  }

  private ensureAmbientNodes(): void {
    if (this.ambientInitialized || !this.ctx) return;
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    this.ambientInitialized = true;

    try {
      // 1. Gentle Rain Soundscape (4-second stereo pink-ish rain + soft high droplet shimmer)
      const rainLen = sr * 4;
      const rainBuf = ctx.createBuffer(2, rainLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const out = rainBuf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < rainLen; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.095;
        }
      }
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;
      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 3400;
      const rainHp = ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.value = 260;
      this.ambientRainGain = ctx.createGain();
      this.ambientRainGain.gain.value = (this.ambientRainLevel / 100) * 0.42;
      rainSrc.connect(rainHp);
      rainHp.connect(rainLp);
      rainLp.connect(this.ambientRainGain);
      this.ambientRainGain.connect(ctx.destination);
      rainSrc.start();

      // 2. Warm Analog Vinyl Crackle (5-second buffer with micro needle pops & silky surface warmth)
      const vinylLen = sr * 5;
      const vinylBuf = ctx.createBuffer(1, vinylLen, sr);
      const vData = vinylBuf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < vinylLen; i++) {
        const hiss = (Math.random() * 2 - 1) * 0.025;
        lp = lp * 0.88 + hiss * 0.12;
        let pop = 0;
        if (Math.random() < 0.00055) {
          pop = (Math.random() * 2 - 1) * 0.55;
        } else if (Math.random() < 0.0018) {
          pop = (Math.random() * 2 - 1) * 0.16;
        }
        vData[i] = lp + pop;
      }
      const vinylSrc = ctx.createBufferSource();
      vinylSrc.buffer = vinylBuf;
      vinylSrc.loop = true;
      const vinylBp = ctx.createBiquadFilter();
      vinylBp.type = 'bandpass';
      vinylBp.frequency.value = 2600;
      vinylBp.Q.value = 0.7;
      this.ambientVinylGain = ctx.createGain();
      this.ambientVinylGain.gain.value = (this.ambientVinylLevel / 100) * 0.36;
      vinylSrc.connect(vinylBp);
      vinylBp.connect(this.ambientVinylGain);
      this.ambientVinylGain.connect(ctx.destination);
      vinylSrc.start();

      // 3. Night Cafe Murmur (warm muffled room ambience + modulated room tone)
      const cafeLen = sr * 5;
      const cafeBuf = ctx.createBuffer(2, cafeLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const out = cafeBuf.getChannelData(ch);
        let prev = 0;
        for (let i = 0; i < cafeLen; i++) {
          const t = i / sr;
          const mod = 0.65 + 0.35 * Math.sin(t * 2.1 + ch * 1.3) * Math.cos(t * 0.7);
          const n = Math.random() * 2 - 1;
          prev = prev * 0.94 + n * 0.06;
          out[i] = prev * mod * 0.45;
        }
      }
      const cafeSrc = ctx.createBufferSource();
      cafeSrc.buffer = cafeBuf;
      cafeSrc.loop = true;
      const cafeBp = ctx.createBiquadFilter();
      cafeBp.type = 'bandpass';
      cafeBp.frequency.value = 620;
      cafeBp.Q.value = 0.55;
      this.ambientCafeGain = ctx.createGain();
      this.ambientCafeGain.gain.value = (this.ambientCafeLevel / 100) * 0.45;
      cafeSrc.connect(cafeBp);
      cafeBp.connect(this.ambientCafeGain);
      this.ambientCafeGain.connect(ctx.destination);
      cafeSrc.start();
    } catch {
      // ignore if audio context not unlocked yet
    }
  }

  public setAmbientMix(opts: { rain?: number; vinyl?: number; cafe?: number }): void {
    if (typeof opts.rain === 'number') this.ambientRainLevel = Math.max(0, Math.min(100, opts.rain));
    if (typeof opts.vinyl === 'number') this.ambientVinylLevel = Math.max(0, Math.min(100, opts.vinyl));
    if (typeof opts.cafe === 'number') this.ambientCafeLevel = Math.max(0, Math.min(100, opts.cafe));

    const anyOn = this.ambientRainLevel > 0 || this.ambientVinylLevel > 0 || this.ambientCafeLevel > 0;
    if (!this.ctx && !anyOn) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (anyOn && !this.ambientInitialized) {
      this.ensureAmbientNodes();
    }
    const now = ctx.currentTime;
    if (this.ambientRainGain) {
      this.ambientRainGain.gain.setTargetAtTime((this.ambientRainLevel / 100) * 0.42, now, 0.08);
    }
    if (this.ambientVinylGain) {
      this.ambientVinylGain.gain.setTargetAtTime((this.ambientVinylLevel / 100) * 0.36, now, 0.08);
    }
    if (this.ambientCafeGain) {
      this.ambientCafeGain.gain.setTargetAtTime((this.ambientCafeLevel / 100) * 0.45, now, 0.08);
    }
  }

  private computeEffectiveAudioRate(): number {
    // Combine speed + pitch semitones + octave shift for unmistakable real-time shifting on audio files
    const pitchRatio = Math.pow(2, this.pitchSemi / 12);
    const octRatio = this.octaveShift === 1 ? 1.52 : this.octaveShift === -1 ? 0.64 : 1;
    return Math.max(0.35, Math.min(3.2, this.playbackRate * pitchRatio * octRatio));
  }

  private syncMediaRate(): void {
    const eff = this.computeEffectiveAudioRate();
    const shiftActive = this.pitchSemi !== 0 || this.octaveShift !== 0;
    [this.htmlAudio, this.htmlAudioB, this.remoteAudio].forEach((el) => {
      if (!el) return;
      try {
        // When shifting pitch/octave, turn off preservesPitch so frequency genuinely shifts
        (el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }).preservesPitch = !shiftActive;
        (el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }).webkitPreservesPitch = !shiftActive;
        el.playbackRate = eff;
      } catch {
        // ignore
      }
    });
  }

  public setPlaybackRate(rate: number): void {
    const safe = Math.max(0.5, Math.min(2.5, rate || 1));
    this.playbackRate = safe;
    this.syncMediaRate();
  }

  public getCurrentPan(): number {
    if (!this.spatialActive) return 0;
    const elapsedSec = (performance.now() - this.spatialStartMs) / 1000;
    return Math.sin(elapsedSec * 0.22 * Math.PI * 2) * 0.88;
  }

  public getHtmlAudioTime(): number | null {
    const el = this.getActiveMediaElement();
    if (!el || el.paused) return null;
    return isFinite(el.currentTime) ? el.currentTime : null;
  }

  public playQuizTone(ok: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime + 0.01;
    const freqs = ok ? [523.25, 659.25, 783.99] : [261.63, 207.65];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = ok ? 'triangle' : 'sawtooth';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(ok ? 0.16 : 0.1, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  public setSoundDsp(opts: {
    pitchSemi: number;
    octaveShift: -1 | 0 | 1;
    spacePct: number;
    spatial?: boolean;
    lowpassHz?: number;
  }): void {
    this.pitchSemi = Math.max(-6, Math.min(6, opts.pitchSemi || 0));
    this.octaveShift = opts.octaveShift || 0;
    this.spacePct = Math.max(0, Math.min(100, opts.spacePct ?? 18));
    this.styleLowpassHz = opts.lowpassHz || 20000;
    const nextSpatial = Boolean(opts.spatial);
    if (nextSpatial && !this.spatialActive) {
      this.spatialStartMs = performance.now();
    }
    this.spatialActive = nextSpatial;

    this.syncMediaRate();

    if (this.ctx && this.styleLowpass) {
      this.styleLowpass.frequency.setTargetAtTime(this.styleLowpassHz, this.ctx.currentTime, 0.06);
    }
    if (this.ctx && this.wetGain && this.dryGain) {
      const normSpace = Math.max(0, Math.min(1, this.spacePct / 100));
      const wet = normSpace * 0.56;
      const dry = Math.max(0.76, 1 - normSpace * 0.16);
      this.wetGain.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.05);
      this.dryGain.gain.setTargetAtTime(dry, this.ctx.currentTime, 0.05);
      if (this.revFbL && this.revFbR) {
        const fb = 0.18 + normSpace * 0.44;
        this.revFbL.gain.setTargetAtTime(fb, this.ctx.currentTime, 0.06);
        this.revFbR.gain.setTargetAtTime(fb, this.ctx.currentTime, 0.06);
      }
    }
    if (this.ctx && this.lfoGain) {
      this.lfoGain.gain.setTargetAtTime(this.spatialActive ? 0.88 : 0, this.ctx.currentTime, 0.12);
    }
    if (this.ctx && this.panner && !this.spatialActive) {
      this.panner.pan.setTargetAtTime(this.panBalance, this.ctx.currentTime, 0.1);
    }
  }

  public playChordStrum(freqs: number[]): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.01;
    freqs.forEach((f, idx) => {
      if (!f || f <= 0) return;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.032;
      osc.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, t);
      lp.frequency.exponentialRampToValueAtTime(620, t + 1.1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.compressor!);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  private getActiveMediaElement(): HTMLAudioElement | null {
    if (!this.usingHtmlAudio) return null;
    if (this.corsFallbackActive) {
      return this.remoteAudio;
    }
    return this.activeDeck === 'B' ? this.htmlAudioB : this.htmlAudio;
  }

  public seekHtmlAudio(sec: number): void {
    const el = this.getActiveMediaElement();
    if (el && isFinite(sec)) {
      try {
        el.currentTime = Math.max(0, Math.min(el.duration || sec, sec));
      } catch {
        // ignore
      }
    }
  }

  public seekRelative(deltaSec: number): number | null {
    const el = this.getActiveMediaElement();
    if (el && isFinite(el.currentTime)) {
      const dur = isFinite(el.duration) && el.duration > 1 ? el.duration : el.currentTime + 60;
      const target = Math.max(0, Math.min(dur - 0.5, el.currentTime + deltaSec));
      try {
        el.currentTime = target;
      } catch {
        // ignore
      }
      return target;
    }
    return null;
  }

  private destroyHlsFor(deck: 'A' | 'B'): void {
    if (deck === 'A' && this.hls) {
      try { this.hls.destroy(); } catch { /* ignore */ }
      this.hls = null;
    } else if (deck === 'B' && this.hlsB) {
      try { this.hlsB.destroy(); } catch { /* ignore */ }
      this.hlsB = null;
    }
  }

  private destroyHls(): void {
    this.destroyHlsFor('A');
    this.destroyHlsFor('B');
  }

  private attachElementEvents(el: HTMLAudioElement, deck?: 'A' | 'B'): void {
    const isCurrentDeck = () => !deck || this.activeDeck === deck || this.corsFallbackActive;
    el.onloadedmetadata = () => {
      if (isCurrentDeck() && this.activeTrack && isFinite(el.duration) && el.duration > 5) {
        this.onDurationCb?.(this.activeTrack.id, Math.round(el.duration));
      }
    };
    el.ondurationchange = () => {
      if (isCurrentDeck() && this.activeTrack && isFinite(el.duration) && el.duration > 5) {
        this.onDurationCb?.(this.activeTrack.id, Math.round(el.duration));
      }
    };
    el.onended = () => {
      if (isCurrentDeck() && this.activeTrack && this.isRunning) {
        this.onEndedCb?.(this.activeTrack.id);
      }
    };
  }

  private ensureDeckStream(deck: 'A' | 'B', url: string): { el: HTMLAudioElement; isNewHls: boolean } {
    const ctx = this.ensureContext();
    let el = deck === 'A' ? this.htmlAudio : this.htmlAudioB;
    if (!el) {
      el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      this.attachElementEvents(el, deck);
      if (deck === 'A') {
        this.htmlAudio = el;
        if (ctx && this.deckGainA && !this.mediaSource) {
          try {
            this.mediaSource = ctx.createMediaElementSource(el);
            this.mediaSource.connect(this.deckGainA);
          } catch {
            this.mediaSource = null;
          }
        }
      } else {
        this.htmlAudioB = el;
        if (ctx && this.deckGainB && !this.mediaSourceB) {
          try {
            this.mediaSourceB = ctx.createMediaElementSource(el);
            this.mediaSourceB.connect(this.deckGainB);
          } catch {
            this.mediaSourceB = null;
          }
        }
      }
    }

    const isRemote = /^https?:\/\//i.test(url);
    if ((isRemote || url.startsWith('/')) && el.crossOrigin !== 'anonymous') {
      el.crossOrigin = 'anonymous';
    }

    const existingUrl = deck === 'A' ? this.currentStreamUrl : this.streamUrlB;
    const existingHls = deck === 'A' ? this.hls : this.hlsB;
    const isHlsUrl = url.includes('.m3u8');

    if (isHlsUrl && Hls.isSupported()) {
      if (existingUrl !== url || !existingHls) {
        this.destroyHlsFor(deck);
        if (deck === 'A') this.currentStreamUrl = url;
        else this.streamUrlB = url;
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 32,
          maxMaxBufferLength: 60,
        });
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
            else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
            else this.destroyHlsFor(deck);
          }
        });
        hls.loadSource(url);
        hls.attachMedia(el);
        if (deck === 'A') this.hls = hls;
        else this.hlsB = hls;
        this.syncMediaRate();
        return { el, isNewHls: true };
      }
      this.syncMediaRate();
      return { el, isNewHls: false };
    }

    this.destroyHlsFor(deck);
    if (existingUrl !== url || el.src !== url) {
      if (deck === 'A') this.currentStreamUrl = url;
      else this.streamUrlB = url;
      el.src = url;
    }
    this.syncMediaRate();
    return { el, isNewHls: false };
  }

  private ensureWebAudioStream(url: string): { el: HTMLAudioElement; isNewHls: boolean } {
    if (this.remoteAudio) {
      this.remoteAudio.pause();
    }
    this.corsFallbackActive = false;
    const deck = this.activeDeck;
    const otherEl = deck === 'A' ? this.htmlAudioB : this.htmlAudio;
    if (otherEl) {
      otherEl.pause();
    }
    const ctx = this.ensureContext();
    if (ctx) {
      const activeGain = deck === 'A' ? this.deckGainA : this.deckGainB;
      const otherGain = deck === 'A' ? this.deckGainB : this.deckGainA;
      if (activeGain) activeGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.02);
      if (otherGain) otherGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.02);
    }
    return this.ensureDeckStream(deck, url);
  }

  public preloadNext(track: Track): void {
    if (!track.audioUrl || this.activeTrack?.id === track.id || this.preloadedTrackId === track.id) return;
    const standbyDeck: 'A' | 'B' = this.activeDeck === 'A' ? 'B' : 'A';
    const ctx = this.ensureContext();
    const { el } = this.ensureDeckStream(standbyDeck, track.audioUrl);
    const standbyGain = standbyDeck === 'A' ? this.deckGainA : this.deckGainB;
    if (ctx && standbyGain) {
      standbyGain.gain.setValueAtTime(0, ctx.currentTime);
    }
    el.volume = 1.0;
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
    this.preloadedTrackId = track.id;
  }

  public crossfadeTo(nextTrack: Track, fadeSec: number): boolean {
    if (!nextTrack.audioUrl || !this.usingHtmlAudio) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.deckGainA || !this.deckGainB) return false;

    const oldDeck = this.activeDeck;
    const newDeck: 'A' | 'B' = oldDeck === 'A' ? 'B' : 'A';
    const oldEl = oldDeck === 'A' ? this.htmlAudio : this.htmlAudioB;
    const oldGain = oldDeck === 'A' ? this.deckGainA : this.deckGainB;
    const newGain = newDeck === 'A' ? this.deckGainA : this.deckGainB;

    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }

    const dur = Math.max(0.04, fadeSec);
    const { el: newEl, isNewHls } = this.ensureDeckStream(newDeck, nextTrack.audioUrl);
    newEl.volume = 1.0;

    this.activeDeck = newDeck;
    this.activeTrack = nextTrack;
    this.preloadedTrackId = '';
    this.isRunning = true;

    const now = ctx.currentTime;
    oldGain.gain.cancelScheduledValues(now);
    oldGain.gain.setValueAtTime(oldGain.gain.value || 1.0, now);
    oldGain.gain.linearRampToValueAtTime(0.0001, now + dur);

    newGain.gain.cancelScheduledValues(now);
    newGain.gain.setValueAtTime(dur > 0.15 ? 0.001 : 0.9, now);
    newGain.gain.linearRampToValueAtTime(1.0, now + dur);

    const beginNew = () => {
      try {
        newEl.currentTime = 0;
      } catch {
        // ignore
      }
      newEl.play().catch(() => {});
    };

    const hlsInstance = newDeck === 'A' ? this.hls : this.hlsB;
    if (isNewHls && hlsInstance && newEl.readyState < 2) {
      hlsInstance.once(Hls.Events.MANIFEST_PARSED, beginNew);
    } else {
      beginNew();
    }

    this.crossfadeTimer = window.setTimeout(() => {
      if (oldEl && this.activeDeck !== oldDeck) {
        oldEl.pause();
      }
      this.crossfadeTimer = null;
    }, Math.round(dur * 1000) + 120);

    return true;
  }

  private ensureFallbackRemoteAudio(url: string): HTMLAudioElement {
    if (this.htmlAudio) {
      this.htmlAudio.pause();
    }
    this.destroyHls();
    this.corsFallbackActive = true;
    if (!this.remoteAudio) {
      this.remoteAudio = new Audio();
      this.remoteAudio.preload = 'auto';
      this.attachElementEvents(this.remoteAudio);
    }
    if (this.remoteAudio.src !== url) {
      this.remoteAudio.src = url;
    }
    this.syncMediaRate();
    return this.remoteAudio;
  }

  private scheduleStep(track: Track, step: number, time: number): void {
    if (!this.ctx || !this.bassFilter) return;
    const syn = track.synth;
    const scale = syn.scale;
    const effBpm = Math.max(40, syn.bpm * this.playbackRate);
    const stepDur = 60 / effBpm / 2;
    const transposedRoot = syn.root * semiRatio(this.pitchSemi + this.octaveShift * 12);
    const cutoff =
      this.quality === 'Hemat'
        ? 1400
        : this.quality === 'Seimbang'
        ? 2600
        : this.quality === 'Jernih'
        ? 4000
        : 7200;

    // Chord progression root shifts every 8 steps
    const chordRoots = [0, 3, 2, 4];
    const chordDeg = scale[chordRoots[Math.floor(step / 8) % chordRoots.length] % scale.length];

    // 1. Punchy Bassline (plays every 2 steps with octave bounce)
    if (step % 2 === 0) {
      const octBounce = step % 4 === 2 ? 1 : 0.5;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(transposedRoot * octBounce * semiRatio(chordDeg), time);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(cutoff, 1200), time);
      lp.frequency.exponentialRampToValueAtTime(320, time + stepDur * 1.4);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(0.32, time + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 1.55);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.bassFilter);
      osc.start(time);
      osc.stop(time + stepDur * 1.65);
    }

    // 2. Warm Kick Drum (4-on-floor)
    if (step % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(142, time);
      osc.frequency.exponentialRampToValueAtTime(46, time + 0.12);
      g.gain.setValueAtTime(0.56, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      osc.connect(g);
      g.connect(this.bassFilter);
      osc.start(time);
      osc.stop(time + 0.26);
    }

    // 3. Soft Snare / Clap on backbeats (steps 4, 12, ...)
    if (this.noiseBuffer && step % 8 === 4) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      bp.Q.value = 0.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.bassFilter);
      src.start(time);
      src.stop(time + 0.14);
    }

    // 4. Lush Ambient Chord Pad
    if (step % 8 === 0) {
      [0, 3, 7].forEach((interval) => {
        const osc = this.ctx!.createOscillator();
        const lp = this.ctx!.createBiquadFilter();
        const g = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(transposedRoot * semiRatio(chordDeg + interval), time);
        lp.type = 'lowpass';
        lp.frequency.value = Math.min(cutoff, 2200);
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(0.095, time + 0.18);
        g.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 7.4);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.bassFilter!);
        osc.start(time);
        osc.stop(time + stepDur * 7.8);
      });
    }

    // 5. Catchy Lead Melody Pluck
    const mel = [0, 2, 4, 2, 3, 1, 2, 4, 0, 3, 4, 2, 1, 2, 0, 4];
    const melRest = step % 8 === 7;
    if (!melRest) {
      const idx = mel[step % mel.length] % scale.length;
      const oct = step % 4 === 0 ? 12 : 0;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = syn.wave;
      osc.frequency.setValueAtTime(transposedRoot * semiRatio(scale[idx] + oct), time);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoff, time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(800, cutoff * 0.45), time + stepDur * 0.9);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(0.22, time + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 1.15);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.bassFilter);
      osc.start(time);
      osc.stop(time + stepDur * 1.25);
    }

    // 6. Crisp Off-beat Hi-Hat
    if (this.noiseBuffer && step % 2 === 1) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.085, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.bassFilter);
      src.start(time);
      src.stop(time + 0.06);
    }
  }

  public start(track: Track, resetStep = false, seekSec?: number): void {
    this.activeTrack = track;
    if (resetStep) {
      this.stepIndex = 0;
    }

    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    this.preloadedTrackId = '';

    this.stopTimerOnly();
    const ctx = this.ensureContext();

    // Real audio file (local MP3/WAV/M4A/OGG, full SoundCloud HLS / Audius stream, or preview URL)
    if (track.audioUrl) {
      this.usingHtmlAudio = true;
      const url = track.audioUrl;
      const isRemote = /^https?:\/\//i.test(url);
      const { el: audio, isNewHls } = this.ensureWebAudioStream(url);
      if (this.pendingFx) {
        const volNorm = Math.max(0, Math.min(1, this.pendingFx.volume / 100));
        audio.volume = this.mediaSource ? 1.0 : volNorm;
      }
      this.syncMediaRate();

      // Apply gentle crossfade / smooth resume fade on Web Audio masterGain
      if (ctx && this.masterGain && this.pendingFx) {
        const fadeSec = this.crossfadeSec > 0 ? this.crossfadeSec : this.smoothPauseFade ? 0.14 : 0;
        if (fadeSec > 0) {
          const target = Math.max(0, Math.min(1.5, (this.pendingFx.volume / 100) * 1.15));
          this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
          this.masterGain.gain.setValueAtTime(Math.max(0.03, target * 0.1), ctx.currentTime);
          this.masterGain.gain.linearRampToValueAtTime(target, ctx.currentTime + fadeSec);
        }
      }

      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const startPlayback = () => {
        if (!this.isRunning || this.activeTrack?.audioUrl !== url) return;
        if (typeof seekSec === 'number' && (resetStep || Math.abs((audio.currentTime || 0) - seekSec) > 0.6)) {
          try {
            audio.currentTime = seekSec;
          } catch {
            // ignore
          }
        } else if (resetStep) {
          try {
            audio.currentTime = 0;
          } catch {
            // ignore
          }
        }
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (isRemote && this.isRunning && this.activeTrack?.audioUrl === url) {
              const fb = this.ensureFallbackRemoteAudio(url);
              if (this.pendingFx) {
                fb.volume = Math.min(1, (this.pendingFx.volume / 100) * this.loudnessBoost);
              }
              if (typeof seekSec === 'number') {
                try { fb.currentTime = seekSec; } catch { /* ignore */ }
              }
              fb.play().catch(() => {});
            }
          });
        }
      };

      this.isRunning = true;
      if (isNewHls && this.hls) {
        this.hls.once(Hls.Events.MANIFEST_PARSED, startPlayback);
      } else {
        startPlayback();
      }
      return;
    }

    // Stop any previous HTML audio file
    this.usingHtmlAudio = false;
    this.destroyHls();
    this.currentStreamUrl = '';
    this.streamUrlB = '';
    if (this.htmlAudio) {
      this.htmlAudio.pause();
    }
    if (this.htmlAudioB) {
      this.htmlAudioB.pause();
    }
    if (this.remoteAudio) {
      this.remoteAudio.pause();
    }

    if (!ctx) return;

    // Gentle fade-in if crossfade enabled
    if (this.crossfadeSec > 0 && this.masterGain && this.pendingFx) {
      const target = Math.min(1.0, (this.pendingFx.volume / 100) * 0.92 * this.loudnessBoost);
      this.masterGain.gain.setValueAtTime(Math.max(0.05, target * 0.2), ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(target, ctx.currentTime + this.crossfadeSec);
    }

    this.isRunning = true;

    const kickOff = () => {
      if (!this.isRunning || !this.ctx || !this.activeTrack) return;
      const sd = 60 / this.activeTrack.synth.bpm / 2;
      this.nextNoteTime = this.ctx.currentTime + 0.02;
      // Play step 0 immediately so there's zero perceived lag on tap
      this.scheduleStep(this.activeTrack, this.stepIndex, this.nextNoteTime);
      this.nextNoteTime += sd;
      this.stepIndex++;

      this.stopTimerOnly();
      this.schedulerTimer = window.setInterval(() => {
        if (!this.isRunning || !this.ctx || !this.activeTrack) return;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
          return;
        }
        // Keep scheduler tightly aligned if browser throttled timers
        if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
          this.nextNoteTime = this.ctx.currentTime + 0.02;
        }
        const curSd = 60 / this.activeTrack.synth.bpm / 2;
        while (this.nextNoteTime < this.ctx.currentTime + 0.18) {
          this.scheduleStep(this.activeTrack, this.stepIndex, this.nextNoteTime);
          this.nextNoteTime += curSd;
          this.stepIndex++;
        }
      }, 35);
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(kickOff)
        .catch(() => {
          kickOff();
        });
    } else {
      kickOff();
    }
  }

  private stopTimerOnly(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public stop(): void {
    this.isRunning = false;
    this.stopTimerOnly();
    const activeEl = this.getActiveMediaElement();
    if (this.htmlAudio && this.htmlAudio !== activeEl) this.htmlAudio.pause();
    if (this.htmlAudioB && this.htmlAudioB !== activeEl) this.htmlAudioB.pause();
    if (this.remoteAudio) {
      this.remoteAudio.pause();
    }

    if (activeEl) {
      if (this.smoothPauseFade && this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.linearRampToValueAtTime(0.001, now + 0.14);
        window.setTimeout(() => {
          if (!this.isRunning) {
            this.htmlAudio?.pause();
            this.htmlAudioB?.pause();
          }
        }, 150);
      } else {
        this.htmlAudio?.pause();
        this.htmlAudioB?.pause();
      }
    }
  }

  public getFrequencyData(): Uint8Array | null {
    if (!this.analyser) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    return this.freqData;
  }

  public getTimeDomainData(): Uint8Array | null {
    if (!this.analyser) return null;
    this.analyser.getByteTimeDomainData(this.timeData);
    return this.timeData;
  }

  public getAnalyserInfo(): { fftSize: number; bins: number; active: boolean } {
    return {
      fftSize: this.analyser ? this.analyser.fftSize : 256,
      bins: this.analyser ? this.analyser.frequencyBinCount : 128,
      active: this.isRunning && !!this.analyser,
    };
  }

  public getSpectrumMetrics(barCount = 20): {
    bars: number[];
    bass: number;
    mid: number;
    active: boolean;
  } {
    const out: number[] = [];
    if (!this.isRunning) {
      for (let i = 0; i < barCount; i++) out.push(0.08);
      return { bars: out, bass: 0, mid: 0, active: false };
    }

    let realEnergy = 0;
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
      for (let i = 0; i < Math.min(36, this.freqData.length); i++) {
        realEnergy += this.freqData[i];
      }
    }

    if (realEnergy > 18 && this.analyser) {
      const bins = Math.min(56, this.freqData.length);
      let bassSum = 0;
      for (let b = 0; b < 6; b++) bassSum += this.freqData[b] || 0;
      let midSum = 0;
      for (let m = 6; m < 22; m++) midSum += this.freqData[m] || 0;

      for (let i = 0; i < barCount; i++) {
        const idx = Math.min(bins - 1, Math.floor((i / barCount) * bins * 0.85));
        const val = (this.freqData[idx] || 0) / 255;
        out.push(Math.max(0.1, Math.min(1, val * 1.15)));
      }
      return {
        bars: out,
        bass: Math.min(1, (bassSum / (6 * 255)) * 1.25),
        mid: Math.min(1, (midSum / (16 * 255)) * 1.2),
        active: true,
      };
    }

    // Fallback rhythmic pulse synced to track BPM when playing via CORS-restricted stream
    const now = performance.now() / 1000;
    const bpm = this.activeTrack?.synth?.bpm || 112;
    const beatPhase = (now * (bpm / 60)) % 1;
    const kick = Math.pow(Math.max(0, 1 - beatPhase * 2.4), 1.8);
    for (let i = 0; i < barCount; i++) {
      const wave = 0.35 + 0.32 * Math.sin(now * 6.5 + i * 0.55) + 0.28 * Math.cos(now * 4.1 - i * 0.35);
      const tilt = i < barCount * 0.35 ? kick * 0.48 : 0.12;
      out.push(Math.max(0.12, Math.min(0.96, wave + tilt)));
    }
    return {
      bars: out,
      bass: Math.min(1, 0.25 + kick * 0.72),
      mid: 0.45,
      active: true,
    };
  }

  public triggerVinylBrake(): void {
    const ctx = this.ensureContext();
    const el = this.getActiveMediaElement();
    const targetRate = Math.max(
      0.5,
      Math.min(2.5, this.playbackRate * semiRatio(this.pitchSemi) * Math.pow(2, this.octaveShift))
    );

    if (el) {
      let step = 0;
      const totalSteps = 12;
      const timer = window.setInterval(() => {
        step++;
        if (step <= 7) {
          const r = Math.max(0.28, targetRate * (1 - step * 0.11));
          try {
            el.playbackRate = r;
          } catch {
            // ignore
          }
        } else if (step < totalSteps) {
          const prog = (step - 7) / (totalSteps - 7);
          try {
            el.playbackRate = 0.35 + (targetRate - 0.35) * prog;
          } catch {
            // ignore
          }
        } else {
          try {
            el.playbackRate = targetRate;
          } catch {
            // ignore
          }
          window.clearInterval(timer);
        }
      }, 65);
    }

    if (ctx && this.styleLowpass) {
      const t = ctx.currentTime;
      const lp = this.styleLowpass;
      const origHz = this.styleLowpassHz || 20000;
      lp.frequency.cancelScheduledValues(t);
      lp.frequency.setValueAtTime(Math.max(320, lp.frequency.value), t);
      lp.frequency.exponentialRampToValueAtTime(340, t + 0.48);
      lp.frequency.exponentialRampToValueAtTime(Math.max(500, origHz), t + 0.92);
    }
  }

  public triggerFilterSweep(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.styleLowpass) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    const lp = this.styleLowpass;
    const origHz = this.styleLowpassHz || 20000;
    lp.frequency.cancelScheduledValues(t);
    lp.Q.cancelScheduledValues(t);
    lp.Q.setValueAtTime(5.2, t);
    lp.Q.linearRampToValueAtTime(0.7, t + 1.35);
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(1200, origHz), t + 1.35);
  }

  public triggerDjSfx(kind: 'scratch' | 'drop' | 'horn'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;

    if (kind === 'drop') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.65);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.45, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t);
      osc.stop(t + 0.9);
      return;
    }

    if (kind === 'horn') {
      [440, 446, 554].forEach((freq) => {
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.linearRampToValueAtTime(freq * 0.985, t + 0.42);
        filt.type = 'bandpass';
        filt.frequency.value = 1450;
        filt.Q.value = 1.6;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
        gain.gain.setValueAtTime(0.1, t + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(this.compressor!);
        osc.start(t);
        osc.stop(t + 0.6);
      });
      return;
    }

    // Vinyl scratch baby-scratch chirp
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      bp.type = 'bandpass';
      bp.Q.value = 4.5;
      bp.frequency.setValueAtTime(750, t);
      bp.frequency.exponentialRampToValueAtTime(2800, t + 0.09);
      bp.frequency.exponentialRampToValueAtTime(520, t + 0.19);
      bp.frequency.exponentialRampToValueAtTime(2200, t + 0.27);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.32, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.compressor);
      noise.start(t);
      noise.stop(t + 0.36);
    }
  }
}

export const audioEngine = new AuvalysAudioEngine();
