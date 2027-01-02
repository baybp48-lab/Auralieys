import Hls from 'hls.js';
import { AudioFxSettings, Track } from './types';
import { resolveStreamUrl } from './services/apiConfig';

const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function semiRatio(semi: number): number {
  return Math.pow(2, semi / 12);
}

function isCrossOriginUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (typeof window === 'undefined' || !window.location?.origin) return true;
  try {
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return !url.startsWith(window.location.origin);
  }
}

function applyCrossOrigin(el: HTMLAudioElement, url: string): boolean {
  if (isCrossOriginUrl(url)) {
    if (el.crossOrigin !== 'anonymous') {
      el.crossOrigin = 'anonymous';
      return true;
    }
    return false;
  }
  if (el.hasAttribute('crossorigin')) {
    el.removeAttribute('crossorigin');
    return true;
  }
  return false;
}

class AuvalysAudioEngine {
  private ctx: AudioContext | null = null;
  private rumbleCut: BiquadFilterNode | null = null;
  private mudCut: BiquadFilterNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private airShelf: BiquadFilterNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private qualityLowpass: BiquadFilterNode | null = null;
  private qualityAir: BiquadFilterNode | null = null;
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
  private deckBassA: BiquadFilterNode | null = null;
  private deckBassB: BiquadFilterNode | null = null;
  private activeDeck: 'A' | 'B' = 'A';
  private hls: Hls | null = null;
  private hlsB: Hls | null = null;
  private currentStreamUrl = '';
  private streamUrlB = '';
  private activeLoadedUrl = '';
  private preloadedTrackId = '';
  private crossfadeTimer: number | null = null;
  private usingHtmlAudio = false;
  private onDurationCb: ((trackId: string, sec: number) => void) | null = null;
  private onEndedCb: ((trackId: string) => void) | null = null;
  private onErrorCb: ((trackId: string, failedUrl: string) => void) | null = null;
  private stuckWatchdogTimer: number | null = null;
  private stuckKickTimer: number | null = null;
  private mediaErrorRetryTimer: number | null = null;
  private stopFadePauseTimer: number | null = null;
  private vinylBrakeTimer: number | null = null;
  private hlsRecoverTimer: number | null = null;
  private clearingSrcDeck: 'A' | 'B' | null = null;
  private visibilityListener: (() => void) | null = null;
  private resumeCheckListener: (() => void) | null = null;
  private connectionChangeTarget: EventTarget | null = null;
  private connectionChangeListener: (() => void) | null = null;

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
  private loudnessBoost = 1.0;
  private volumeBoostPct = 100;
  private karaokeMode = false;
  private fxBypass = false;
  private reverbConnected = false;
  private karaokeConnected = false;
  private pannerConnected = false;
  private lfoConnected = false;
  private bgListenersBound = false;
  private lastResumeAttemptMs = 0;
  private mediaErrorRetries = 0;
  private panBalance = 0;
  private smoothPauseFade = true;
  private crossfadeSec = 3;
  private autoMixEnabled = false;
  private autoMixCrossfadeSec = 4;
  private autoMixBassDip = true;
  private gaplessEnabled = true;
  private playbackRate = 1;
  private pitchSemi = 0;
  private octaveShift: -1 | 0 | 1 = 0;
  private spacePct = 0;
  private spatialActive = false;
  private spatialStartMs = 0;
  private styleLowpassHz = 20000;
  private currentBass = 0;
  private currentTreble = 0;
  private currentEqBands: number[] = [0, 0, 0, 0, 0];
  private pendingFx: AudioFxSettings | null = null;
  private corsFallbackActive = false;

  public setMediaCallbacks(cbs: {
    onDuration?: (trackId: string, sec: number) => void;
    onEnded?: (trackId: string) => void;
    onError?: (trackId: string, failedUrl: string) => void;
  }): void {
    this.onDurationCb = cbs.onDuration || null;
    this.onEndedCb = cbs.onEnded || null;
    this.onErrorCb = cbs.onError || null;
  }

  public isUsingHtmlAudio(): boolean {
    return this.usingHtmlAudio;
  }

  public getActiveLoadedUrl(): string {
    return this.activeLoadedUrl;
  }

  public unlockAudio(): void {
    const ctx = this.ensureContext();
    if (ctx && (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted')) {
      ctx.resume().catch(() => {});
    }
    // Synchronously prime the primary HTML <audio> elements inside the user gesture
    // so subsequent async play() after resolving full audio isn't blocked on mobile WebViews
    try {
      if (!this.htmlAudio) {
        const el = new Audio();
        el.preload = 'auto';
        this.attachElementEvents(el, 'A');
        this.htmlAudio = el;
        if (ctx && this.deckGainA && !this.mediaSource) {
          try {
            this.mediaSource = ctx.createMediaElementSource(el);
            this.mediaSource.connect(this.deckBassA || this.deckGainA);
          } catch {
            this.mediaSource = null;
          }
        }
      }
      if (!this.htmlAudioB) {
        const elB = new Audio();
        elB.preload = 'auto';
        this.attachElementEvents(elB, 'B');
        this.htmlAudioB = elB;
        if (ctx && this.deckGainB && !this.mediaSourceB) {
          try {
            this.mediaSourceB = ctx.createMediaElementSource(elB);
            this.mediaSourceB.connect(this.deckBassB || this.deckGainB);
          } catch {
            this.mediaSourceB = null;
          }
        }
      }
      if (!this.remoteAudio) {
        const fb = new Audio();
        fb.preload = 'auto';
        this.attachElementEvents(fb);
        this.remoteAudio = fb;
      }
      const primeElement = (el: HTMLAudioElement | null, allowWhenUrlEmpty: boolean) => {
        if (!el || this.isRunning) return;
        const curAttr = el.getAttribute('src') || '';
        if (curAttr && !curAttr.startsWith('data:')) return;
        if (!allowWhenUrlEmpty) return;
        const prevMuted = el.muted;
        el.muted = true;
        el.src = SILENT_WAV_DATA_URI;
        el.play()
          .then(() => {
            if (!this.isRunning && el.getAttribute('src') === SILENT_WAV_DATA_URI) {
              el.pause();
              el.removeAttribute('src');
            }
            el.muted = prevMuted;
          })
          .catch(() => {
            if (!this.isRunning && el.getAttribute('src') === SILENT_WAV_DATA_URI) {
              el.removeAttribute('src');
            }
            el.muted = prevMuted;
          });
      };
      if (typeof window !== 'undefined' && !(window as unknown as { __zynovaUnlocked?: boolean }).__zynovaUnlocked) {
        (window as unknown as { __zynovaUnlocked?: boolean }).__zynovaUnlocked = true;
        primeElement(this.htmlAudio, !this.currentStreamUrl);
        primeElement(this.htmlAudioB, !this.streamUrlB);
        primeElement(this.remoteAudio, true);
      }
    } catch {
      // ignore
    }
  }

  private clearStuckWatchdog(): void {
    if (this.stuckKickTimer !== null) {
      window.clearTimeout(this.stuckKickTimer);
      this.stuckKickTimer = null;
    }
    if (this.stuckWatchdogTimer !== null) {
      window.clearTimeout(this.stuckWatchdogTimer);
      this.stuckWatchdogTimer = null;
    }
  }

  private armStuckWatchdog(trackId: string, url: string): void {
    this.clearStuckWatchdog();
    const isFullProxy = url.includes('/api/full-audio/');
    const kickMs = isFullProxy ? 9000 : 4800;
    const failMs = isFullProxy ? 24000 : 11000;
    const isStillTarget = () =>
      this.isRunning &&
      this.usingHtmlAudio &&
      this.activeTrack?.id === trackId &&
      Boolean(this.activeTrack?.audioUrl) &&
      resolveStreamUrl(this.activeTrack.audioUrl!) === url;

    this.stuckKickTimer = window.setTimeout(() => {
      this.stuckKickTimer = null;
      if (!isStillTarget()) return;
      const el = this.getActiveMediaElement();
      if (!el || (isFinite(el.currentTime) && el.currentTime >= 0.25)) return;
      const activeHls = this.activeDeck === 'A' ? this.hls : this.hlsB;
      if (activeHls) {
        try {
          activeHls.startLoad(0);
        } catch {
          // ignore
        }
      }
      if (el.paused) {
        el.play().catch(() => {});
      }
    }, kickMs);

    this.stuckWatchdogTimer = window.setTimeout(() => {
      this.stuckWatchdogTimer = null;
      if (!isStillTarget()) return;
      const el = this.getActiveMediaElement();
      if (el && isFinite(el.currentTime) && el.currentTime >= 0.25) return;
      this.onErrorCb?.(trackId, url);
    }, failMs);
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

        // Per-deck low-shelf filters for Auto-Mix Bass Dip transitions
        this.deckBassA = this.ctx.createBiquadFilter();
        this.deckBassA.type = 'lowshelf';
        this.deckBassA.frequency.value = 140;
        this.deckBassA.gain.value = 0;
        this.deckBassA.connect(this.deckGainA);

        this.deckBassB = this.ctx.createBiquadFilter();
        this.deckBassB.type = 'lowshelf';
        this.deckBassB.frequency.value = 140;
        this.deckBassB.gain.value = 0;
        this.deckBassB.connect(this.deckGainB);

        // 1. Clean Butterworth sub-rumble filter (tighter bass without mud)
        this.rumbleCut = this.ctx.createBiquadFilter();
        this.rumbleCut.type = 'highpass';
        this.rumbleCut.frequency.value = 32;
        this.rumbleCut.Q.value = 0.707;

        // 1b. Subtle studio low-mid mud remover (separates vocals & snare cleanly)
        this.mudCut = this.ctx.createBiquadFilter();
        this.mudCut.type = 'peaking';
        this.mudCut.frequency.value = 280;
        this.mudCut.Q.value = 1.15;
        this.mudCut.gain.value = -1.2;

        this.bassFilter = this.ctx.createBiquadFilter();
        this.bassFilter.type = 'lowshelf';
        this.bassFilter.frequency.value = 105;

        this.trebleFilter = this.ctx.createBiquadFilter();
        this.trebleFilter.type = 'highshelf';
        this.trebleFilter.frequency.value = 3600;

        // 2. Silky studio air shelf (crisp presence & detail without sibilance)
        this.airShelf = this.ctx.createBiquadFilter();
        this.airShelf.type = 'highshelf';
        this.airShelf.frequency.value = 10500;
        this.airShelf.gain.value = 1.2;

        // 2b. Dedicated Audio Quality profile filters (audible differentiation when Bypass is OFF)
        this.qualityLowpass = this.ctx.createBiquadFilter();
        this.qualityLowpass.type = 'lowpass';
        this.qualityLowpass.frequency.value = 20000;
        this.qualityLowpass.Q.value = 0.707;

        this.qualityAir = this.ctx.createBiquadFilter();
        this.qualityAir.type = 'highshelf';
        this.qualityAir.frequency.value = 9500;
        this.qualityAir.gain.value = 0;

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
        this.wetGain.gain.value = 0.0;

        // Transparent mastering compressor (preserves punch & natural clarity)
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -8;
        this.compressor.knee.value = 12;
        this.compressor.ratio.value = 1.8;
        this.compressor.attack.value = 0.015;
        this.compressor.release.value = 0.16;

        this.preampGain = this.ctx.createGain();
        this.preampGain.gain.value = (this.volumeBoostPct / 100) * this.loudnessBoost;

        // Transparent peak protector (no continuous harmonic distortion on mastered tracks)
        this.softClipper = this.ctx.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < curve.length; i++) {
          const x = (i * 2) / (curve.length - 1) - 1;
          curve[i] = Math.tanh(x * 1.1) / Math.tanh(1.1);
        }
        this.softClipper.curve = curve;
        // Disable 2x oversampling to prevent CPU spikes / crackling on Android WebView
        this.softClipper.oversample = 'none';

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1.0;

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.8;

        this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
        this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

        // Core FX chain: rumbleCut -> mudCut -> bass -> treble -> airShelf -> qualityLowpass -> qualityAir -> eq[0..4] -> dryGain -> compressor -> preamp -> softClipper -> styleLowpass
        this.rumbleCut.connect(this.mudCut);
        this.mudCut.connect(this.bassFilter);
        this.bassFilter.connect(this.trebleFilter);
        this.trebleFilter.connect(this.airShelf);
        this.airShelf.connect(this.qualityLowpass);
        this.qualityLowpass.connect(this.qualityAir);
        this.qualityAir.connect(this.eqNodes[0]);
        for (let i = 0; i < this.eqNodes.length - 1; i++) {
          this.eqNodes[i].connect(this.eqNodes[i + 1]);
        }
        const postEq = this.eqNodes[this.eqNodes.length - 1];
        postEq.connect(this.dryGain);
        this.dryGain.connect(this.compressor);
        this.applyQualityProfile();

        // Prepare lightweight stereo algorithmic reverb branch (lazily connected only when spacePct > 0)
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
          this.revFbL.gain.value = 0.4;
          this.revFbR.gain.value = 0.4;

          this.revDelayL.connect(this.revDampL);
          this.revDelayR.connect(this.revDampR);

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
        } catch {
          // dry audio always continues unaffected
        }

        this.styleLowpass = this.ctx.createBiquadFilter();
        this.styleLowpass.type = 'lowpass';
        this.styleLowpass.frequency.value = this.styleLowpassHz;
        this.styleLowpass.Q.value = 0.6;

        this.panner = typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;

        // Native audio-thread LFO for 8D panning (lazily connected only when spatialActive is true)
        if (this.panner) {
          this.lfoOsc = this.ctx.createOscillator();
          this.lfoOsc.type = 'sine';
          this.lfoOsc.frequency.value = 0.22;
          this.lfoGain = this.ctx.createGain();
          this.lfoGain.gain.value = 0;
          this.lfoOsc.connect(this.lfoGain);
          this.lfoOsc.start();
        }

        // Karaoke Mid/Side Vocal Reducer stage (lazily connected only when karaokeMode is true)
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

          this.kSplit.connect(this.kMerge, 0, 0);
          this.kSplit.connect(this.kInvR, 1);
          this.kInvR.connect(this.kMerge, 0, 0);

          this.kSplit.connect(this.kMerge, 1, 1);
          this.kSplit.connect(this.kInvL, 0);
          this.kInvL.connect(this.kMerge, 0, 1);

          this.kBassKeep.connect(this.kBassGain);
          this.kBassGain.connect(this.kWet);
          this.kMerge.connect(this.kWet);
        } catch {
          // dry path stays active
        }

        this.compressor.connect(this.preampGain!);
        this.preampGain!.connect(this.softClipper!);
        this.softClipper!.connect(this.styleLowpass);

        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);

        // Route graph according to fxBypass and active sub-modules
        this.rewireSignalChain();

        // Auto-resume AudioContext if Android WebView suspends/interrupts it while playing
        this.ctx.onstatechange = () => {
          if (this.isRunning && this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
            this.attemptBackgroundResume();
          }
        };

        this.bindBackgroundListeners();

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

      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }

      return this.ctx;
    } catch {
      return null;
    }
  }

  private clearTransientTimers(): void {
    if (this.mediaErrorRetryTimer !== null) {
      window.clearTimeout(this.mediaErrorRetryTimer);
      this.mediaErrorRetryTimer = null;
    }
    if (this.stopFadePauseTimer !== null) {
      window.clearTimeout(this.stopFadePauseTimer);
      this.stopFadePauseTimer = null;
    }
    if (this.vinylBrakeTimer !== null) {
      window.clearInterval(this.vinylBrakeTimer);
      this.vinylBrakeTimer = null;
    }
    if (this.hlsRecoverTimer !== null) {
      window.clearTimeout(this.hlsRecoverTimer);
      this.hlsRecoverTimer = null;
    }
  }

  private bindBackgroundListeners(): void {
    if (this.bgListenersBound || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    this.bgListenersBound = true;

    const handleResumeCheck = () => {
      if (!this.isRunning) return;
      this.attemptBackgroundResume();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleResumeCheck();
      } else if (this.isRunning && this.ctx && this.ctx.state === 'suspended') {
        // Proactively try resuming before Android fully throttles the WebView
        this.ctx.resume().catch(() => {});
      }
    };
    const handleNetworkRecover = () => {
      if (!this.isRunning) return;
      const activeHls = this.activeDeck === 'B' ? this.hlsB : this.hls;
      if (activeHls) {
        try {
          const activeEl = this.getActiveMediaElement();
          const resumeAt = activeEl && isFinite(activeEl.currentTime) ? activeEl.currentTime : -1;
          activeHls.startLoad(resumeAt);
        } catch {
          // ignore
        }
      }
      this.attemptBackgroundResume();
    };

    this.resumeCheckListener = handleResumeCheck;
    this.visibilityListener = handleVisibility;
    this.connectionChangeListener = handleNetworkRecover;

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', handleResumeCheck);
    window.addEventListener('focus', handleResumeCheck);
    window.addEventListener('online', handleNetworkRecover);

    try {
      const nav = navigator as Navigator & { connection?: EventTarget };
      if (nav.connection && typeof nav.connection.addEventListener === 'function') {
        this.connectionChangeTarget = nav.connection;
        nav.connection.addEventListener('change', handleNetworkRecover);
      }
    } catch {
      // ignore unsupported Network Information API
    }
  }

  public destroy(): void {
    this.stop();
    this.clearTransientTimers();
    this.destroyHlsFor('A');
    this.destroyHlsFor('B');
    if (this.bgListenersBound) {
      try {
        if (this.visibilityListener) {
          document.removeEventListener('visibilitychange', this.visibilityListener);
        }
        if (this.resumeCheckListener) {
          window.removeEventListener('pageshow', this.resumeCheckListener);
          window.removeEventListener('focus', this.resumeCheckListener);
        }
        if (this.connectionChangeListener) {
          window.removeEventListener('online', this.connectionChangeListener);
          this.connectionChangeTarget?.removeEventListener('change', this.connectionChangeListener);
        }
      } catch {
        // ignore
      }
      this.bgListenersBound = false;
      this.visibilityListener = null;
      this.resumeCheckListener = null;
      this.connectionChangeListener = null;
      this.connectionChangeTarget = null;
    }
  }

  private attemptBackgroundResume(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastResumeAttemptMs < 350) return;
    this.lastResumeAttemptMs = nowMs;

    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }

    const activeEl = this.getActiveMediaElement();
    if (this.isRunning && activeEl && activeEl.paused && activeEl.readyState >= 1 && !activeEl.ended) {
      activeEl.play().catch(() => {});
    }

    const activeHls = this.activeDeck === 'B' ? this.hlsB : this.hls;
    if (this.isRunning && activeHls && activeEl && activeEl.readyState < 2) {
      try {
        activeHls.startLoad();
      } catch {
        // ignore
      }
    }
  }

  private hasActiveDspProcessing(): boolean {
    if (this.quality !== 'Seimbang') {
      return true;
    }
    if (Math.abs(this.currentBass) > 0.05 || Math.abs(this.currentTreble) > 0.05) {
      return true;
    }
    if (this.currentEqBands.some((v) => Math.abs(v) > 0.05)) {
      return true;
    }
    if (
      this.spacePct > 0 ||
      this.karaokeMode ||
      this.spatialActive ||
      Math.abs(this.panBalance) > 0.01 ||
      this.styleLowpassHz < 19500 ||
      this.volumeBoostPct !== 100
    ) {
      return true;
    }
    return false;
  }

  private isBypassedChain(): boolean {
    // Manual bypass ALWAYS routes pure untouched audio (zero EQ/quality/compressor/clipper)
    return this.fxBypass || !this.hasActiveDspProcessing();
  }

  public getDspStatus(): {
    mode: 'bypass' | 'flat' | 'active';
    quality: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi';
    label: string;
  } {
    if (this.fxBypass) {
      return { mode: 'bypass', quality: this.quality, label: 'Bypass Manual · Jalur Murni' };
    }
    if (!this.hasActiveDspProcessing()) {
      return { mode: 'flat', quality: this.quality, label: 'Normal Datar · Hemat CPU' };
    }
    const qLabel =
      this.quality === 'Hemat'
        ? 'Low 96k'
        : this.quality === 'Seimbang'
        ? 'Normal 160k'
        : this.quality === 'Jernih'
        ? 'High 320k'
        : 'Hi-Fi';
    return { mode: 'active', quality: this.quality, label: `DSP Aktif · ${qLabel}` };
  }

  private applyQualityProfile(): void {
    if (!this.ctx || !this.qualityLowpass || !this.qualityAir || !this.mudCut || !this.airShelf) return;
    const now = this.ctx.currentTime;
    if (this.quality === 'Hemat') {
      // Compact 96 kbps acoustic character: tighter bandwidth + softer highs (lower perceived harshness)
      this.qualityLowpass.frequency.setTargetAtTime(8600, now, 0.05);
      this.qualityLowpass.Q.setTargetAtTime(0.6, now, 0.05);
      this.qualityAir.frequency.setTargetAtTime(5200, now, 0.05);
      this.qualityAir.gain.setTargetAtTime(-3.2, now, 0.05);
      this.mudCut.gain.setTargetAtTime(0, now, 0.05);
      this.airShelf.gain.setTargetAtTime(-1.5, now, 0.05);
    } else if (this.quality === 'Seimbang') {
      // Balanced 160 kbps profile: natural midrange & smooth roll-off
      this.qualityLowpass.frequency.setTargetAtTime(14500, now, 0.05);
      this.qualityLowpass.Q.setTargetAtTime(0.7, now, 0.05);
      this.qualityAir.frequency.setTargetAtTime(8800, now, 0.05);
      this.qualityAir.gain.setTargetAtTime(0, now, 0.05);
      this.mudCut.gain.setTargetAtTime(-0.6, now, 0.05);
      this.airShelf.gain.setTargetAtTime(0.4, now, 0.05);
    } else if (this.quality === 'Jernih') {
      // High 320 kbps clarity: wide 20 kHz + crisp air presence
      this.qualityLowpass.frequency.setTargetAtTime(20000, now, 0.05);
      this.qualityLowpass.Q.setTargetAtTime(0.707, now, 0.05);
      this.qualityAir.frequency.setTargetAtTime(9200, now, 0.05);
      this.qualityAir.gain.setTargetAtTime(2.6, now, 0.05);
      this.mudCut.gain.setTargetAtTime(-1.8, now, 0.05);
      this.airShelf.gain.setTargetAtTime(1.8, now, 0.05);
    } else {
      // Hi-Fi / Lossless profile: wide open headroom + studio sparkle & tighter low-mids
      this.qualityLowpass.frequency.setTargetAtTime(22000, now, 0.05);
      this.qualityLowpass.Q.setTargetAtTime(0.707, now, 0.05);
      this.qualityAir.frequency.setTargetAtTime(11000, now, 0.05);
      this.qualityAir.gain.setTargetAtTime(3.6, now, 0.05);
      this.mudCut.gain.setTargetAtTime(-2.6, now, 0.05);
      this.airShelf.gain.setTargetAtTime(2.4, now, 0.05);
    }
  }

  private rewireSignalChain(): void {
    if (!this.ctx || !this.deckGainA || !this.deckGainB || !this.masterGain || !this.rumbleCut || !this.kOut) {
      return;
    }
    const postEq = this.eqNodes[this.eqNodes.length - 1];

    // Disconnect deck outputs before re-attaching clean path
    try { this.deckGainA.disconnect(); } catch { /* ignore */ }
    try { this.deckGainB.disconnect(); } catch { /* ignore */ }

    if (this.isBypassedChain()) {
      // SMART AUTO-BYPASS (explicit fxBypass OR neutral flat DSP):
      // Audio flows straight deck -> masterGain -> analyser -> destination with ZERO Biquad/Compressor/WaveShaper CPU load!
      if (this.reverbConnected && postEq && this.revDelayL && this.revDelayR && this.wetGain && this.compressor) {
        try { postEq.disconnect(this.revDelayL); } catch { /* ignore */ }
        try { postEq.disconnect(this.revDelayR); } catch { /* ignore */ }
        try { this.wetGain.disconnect(this.compressor); } catch { /* ignore */ }
        this.reverbConnected = false;
      }
      if (this.karaokeConnected && this.styleLowpass && this.kSplit && this.kBassKeep && this.kWet && this.kOut) {
        try { this.styleLowpass.disconnect(this.kSplit); } catch { /* ignore */ }
        try { this.styleLowpass.disconnect(this.kBassKeep); } catch { /* ignore */ }
        try { this.kWet.disconnect(this.kOut); } catch { /* ignore */ }
        this.karaokeConnected = false;
      }
      if (this.lfoConnected && this.lfoGain && this.panner) {
        try { this.lfoGain.disconnect(this.panner.pan); } catch { /* ignore */ }
        this.lfoConnected = false;
      }
      if (this.pannerConnected && this.kOut && this.panner) {
        try { this.kOut.disconnect(this.panner); } catch { /* ignore */ }
        try { this.panner.disconnect(this.masterGain); } catch { /* ignore */ }
        this.pannerConnected = false;
      } else {
        try { this.kOut.disconnect(this.masterGain); } catch { /* ignore */ }
      }

      this.deckGainA.connect(this.masterGain);
      this.deckGainB.connect(this.masterGain);
      return;
    }

    // Active DSP path: deck -> rumbleCut -> ... -> kOut
    this.deckGainA.connect(this.rumbleCut);
    this.deckGainB.connect(this.rumbleCut);

    // 1. Lazy reverb branch (only active when spacePct > 0)
    const wantReverb = this.spacePct > 0 && !!postEq && !!this.revDelayL && !!this.revDelayR && !!this.wetGain && !!this.compressor;
    if (wantReverb && !this.reverbConnected) {
      try {
        postEq!.connect(this.revDelayL!);
        postEq!.connect(this.revDelayR!);
        this.wetGain!.connect(this.compressor!);
        this.reverbConnected = true;
      } catch { /* ignore */ }
    } else if (!wantReverb && this.reverbConnected) {
      try { postEq?.disconnect(this.revDelayL!); } catch { /* ignore */ }
      try { postEq?.disconnect(this.revDelayR!); } catch { /* ignore */ }
      try { this.wetGain?.disconnect(this.compressor!); } catch { /* ignore */ }
      this.reverbConnected = false;
    }

    // 2. Lazy karaoke Mid/Side branch (only active when karaokeMode === true)
    const wantKaraoke = this.karaokeMode && !!this.styleLowpass && !!this.kSplit && !!this.kBassKeep && !!this.kWet && !!this.kOut;
    if (wantKaraoke && !this.karaokeConnected) {
      try {
        this.styleLowpass!.connect(this.kSplit!);
        this.styleLowpass!.connect(this.kBassKeep!);
        this.kWet!.connect(this.kOut!);
        this.karaokeConnected = true;
      } catch { /* ignore */ }
    } else if (!wantKaraoke && this.karaokeConnected) {
      try { this.styleLowpass?.disconnect(this.kSplit!); } catch { /* ignore */ }
      try { this.styleLowpass?.disconnect(this.kBassKeep!); } catch { /* ignore */ }
      try { this.kWet?.disconnect(this.kOut!); } catch { /* ignore */ }
      this.karaokeConnected = false;
    }

    // 3. Lazy stereo panner + 8D LFO (only active when spatialActive or balance shifted)
    const wantPanner = !!this.panner && (this.spatialActive || Math.abs(this.panBalance) > 0.01);
    if (wantPanner && !this.pannerConnected) {
      try { this.kOut.disconnect(this.masterGain); } catch { /* ignore */ }
      try {
        this.kOut.connect(this.panner!);
        this.panner!.connect(this.masterGain);
        this.pannerConnected = true;
      } catch {
        this.kOut.connect(this.masterGain);
      }
    } else if (!wantPanner && this.pannerConnected) {
      try { this.kOut.disconnect(this.panner!); } catch { /* ignore */ }
      try { this.panner!.disconnect(this.masterGain); } catch { /* ignore */ }
      this.pannerConnected = false;
      try { this.kOut.connect(this.masterGain); } catch { /* ignore */ }
    } else if (!wantPanner && !this.pannerConnected) {
      try { this.kOut.disconnect(this.masterGain); } catch { /* ignore */ }
      try { this.kOut.connect(this.masterGain); } catch { /* ignore */ }
    }

    const wantLfo = this.spatialActive && wantPanner && !!this.lfoGain && !!this.panner;
    if (wantLfo && !this.lfoConnected) {
      try {
        this.lfoGain!.connect(this.panner!.pan);
        this.lfoConnected = true;
      } catch { /* ignore */ }
    } else if (!wantLfo && this.lfoConnected) {
      try { this.lfoGain?.disconnect(this.panner!.pan); } catch { /* ignore */ }
      this.lfoConnected = false;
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
      const sfxOut = this.isBypassedChain() ? this.masterGain : this.compressor;
      g.connect(sfxOut || ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public applyFx(fx: AudioFxSettings): void {
    const prevBypass = this.isBypassedChain();
    this.pendingFx = fx;
    this.currentBass = fx.bass || 0;
    this.currentTreble = fx.treble || 0;
    this.currentEqBands = [
      fx.eqBands?.[0] || 0,
      fx.eqBands?.[1] || 0,
      fx.eqBands?.[2] || 0,
      fx.eqBands?.[3] || 0,
      fx.eqBands?.[4] || 0,
    ];
    if (this.isBypassedChain() !== prevBypass) {
      this.rewireSignalChain();
    }

    const volNorm = Math.max(0, Math.min(1, fx.volume / 100));
    const powerScale = (this.volumeBoostPct / 100) * this.loudnessBoost;
    const bypassed = this.isBypassedChain();

    // Keep <audio> element at unity gain when Web Audio mediaSource handles volume + boost
    // so volume isn't squared/halved down. Only scale element volume in CORS fallback mode.
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.mediaSource ? 1.0 : Math.min(1, volNorm);
    }
    if (this.htmlAudioB) {
      this.htmlAudioB.volume = this.mediaSourceB ? 1.0 : Math.min(1, volNorm);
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
    const bypassGain = bypassed
      ? Math.min(1.12, volNorm * (this.fxBypass ? 1.0 : this.loudnessBoost))
      : volNorm;
    this.masterGain.gain.setTargetAtTime(bypassGain, now, 0.04);
  }

  public setQuality(q: 'Hemat' | 'Seimbang' | 'Jernih' | 'Hi-Fi'): void {
    const prevBypass = this.isBypassedChain();
    this.quality = q;
    this.applyQualityProfile();
    if (this.isBypassedChain() !== prevBypass) {
      this.rewireSignalChain();
    }
    if (this.pendingFx) {
      this.applyFx(this.pendingFx);
    }
  }

  public setLoudnessMode(mode: string): void {
    this.loudnessBoost = mode.includes('-14') ? 1.04 : 1.0;
    if (this.pendingFx) {
      this.applyFx(this.pendingFx);
    }
  }

  public setPowerOptions(opts: {
    volumeBoost?: number;
    karaokeMode?: boolean;
    panBalance?: number;
    smoothPauseFade?: boolean;
    fxBypass?: boolean;
  }): void {
    const prevBypass = this.isBypassedChain();
    let needsRewire = false;
    if (typeof opts.fxBypass === 'boolean' && opts.fxBypass !== this.fxBypass) {
      this.fxBypass = opts.fxBypass;
      needsRewire = true;
    }
    if (typeof opts.volumeBoost === 'number') {
      const nextBoost = Math.max(80, Math.min(200, opts.volumeBoost));
      if ((nextBoost !== 100) !== (this.volumeBoostPct !== 100)) {
        needsRewire = true;
      }
      this.volumeBoostPct = nextBoost;
    }
    if (typeof opts.karaokeMode === 'boolean') {
      if (opts.karaokeMode !== this.karaokeMode) needsRewire = true;
      this.karaokeMode = opts.karaokeMode;
      if (this.ctx && this.kDry && this.kWet) {
        const now = this.ctx.currentTime;
        this.kDry.gain.setTargetAtTime(this.karaokeMode ? 0 : 1, now, 0.05);
        this.kWet.gain.setTargetAtTime(this.karaokeMode ? 1 : 0, now, 0.05);
      }
    }
    if (typeof opts.panBalance === 'number') {
      const nextPan = Math.max(-1, Math.min(1, opts.panBalance));
      if ((Math.abs(nextPan) > 0.01) !== (Math.abs(this.panBalance) > 0.01)) {
        needsRewire = true;
      }
      this.panBalance = nextPan;
      if (this.ctx && this.panner && !this.spatialActive) {
        this.panner.pan.setTargetAtTime(this.panBalance, this.ctx.currentTime, 0.05);
      }
    }
    if (typeof opts.smoothPauseFade === 'boolean') {
      this.smoothPauseFade = opts.smoothPauseFade;
    }
    if (needsRewire || this.isBypassedChain() !== prevBypass) {
      this.rewireSignalChain();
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

  public setAutoMixOptions(opts: {
    enabled?: boolean;
    crossfadeSec?: number;
    bassDip?: boolean;
  }): void {
    if (typeof opts.enabled === 'boolean') {
      this.autoMixEnabled = opts.enabled;
    }
    if (typeof opts.crossfadeSec === 'number' && Number.isFinite(opts.crossfadeSec)) {
      this.autoMixCrossfadeSec = Math.max(0, Math.min(10, opts.crossfadeSec));
    }
    if (typeof opts.bassDip === 'boolean') {
      this.autoMixBassDip = opts.bassDip;
    }
  }

  public getCrossfadeSec(): number {
    if (this.autoMixEnabled) {
      return this.autoMixCrossfadeSec;
    }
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

  public getEffectivePlaybackRate(): number {
    return this.computeEffectiveAudioRate();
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
    const sfxOut = this.isBypassedChain() ? this.masterGain : this.compressor;
    if (!ctx || !sfxOut) return;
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
      g.connect(sfxOut);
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
    const prevBypass = this.isBypassedChain();
    const prevSpaceOn = this.spacePct > 0;
    const prevSpatial = this.spatialActive;
    this.pitchSemi = Math.max(-6, Math.min(6, opts.pitchSemi || 0));
    this.octaveShift = opts.octaveShift || 0;
    this.spacePct = Math.max(0, Math.min(100, opts.spacePct ?? 0));
    this.styleLowpassHz = opts.lowpassHz || 20000;
    const nextSpatial = Boolean(opts.spatial);
    if (nextSpatial && !this.spatialActive) {
      this.spatialStartMs = performance.now();
    }
    this.spatialActive = nextSpatial;

    if (
      (this.spacePct > 0) !== prevSpaceOn ||
      this.spatialActive !== prevSpatial ||
      this.isBypassedChain() !== prevBypass
    ) {
      this.rewireSignalChain();
    }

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
    const sfxOut = this.isBypassedChain() ? this.masterGain : this.compressor;
    if (!ctx || !sfxOut) return;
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
      g.connect(sfxOut);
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
    const isSilentPrime = () => (el.getAttribute('src') || '').startsWith('data:');
    const isCurrentDeck = () => !isSilentPrime() && (!deck || this.activeDeck === deck || this.corsFallbackActive);
    el.onplaying = () => {
      if (isCurrentDeck() && isFinite(el.currentTime) && el.currentTime >= 0.15) {
        this.mediaErrorRetries = 0;
        this.clearStuckWatchdog();
      }
    };
    el.ontimeupdate = () => {
      if (!isCurrentDeck()) return;
      if (this.isRunning && this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
        this.ctx.resume().catch(() => {});
      }
      if (isFinite(el.currentTime) && el.currentTime >= 0.25) {
        this.mediaErrorRetries = 0;
        this.clearStuckWatchdog();
      }
    };
    el.onloadedmetadata = () => {
      if (isCurrentDeck() && this.activeTrack && isFinite(el.duration) && el.duration > 5) {
        this.mediaErrorRetries = 0;
        this.onDurationCb?.(this.activeTrack.id, Math.round(el.duration));
      }
    };
    el.ondurationchange = () => {
      if (isCurrentDeck() && this.activeTrack && isFinite(el.duration) && el.duration > 5) {
        this.onDurationCb?.(this.activeTrack.id, Math.round(el.duration));
      }
    };
    el.onwaiting = () => {
      if (isCurrentDeck() && this.isRunning) {
        const activeHls = deck === 'B' ? this.hlsB : this.hls;
        if (activeHls) {
          try { activeHls.startLoad(); } catch { /* ignore */ }
        }
      }
    };
    el.onstalled = () => {
      if (isCurrentDeck() && this.isRunning) {
        this.attemptBackgroundResume();
      }
    };
    el.onerror = () => {
      if (isSilentPrime()) return;
      if (deck && this.clearingSrcDeck === deck) return;
      if (!isCurrentDeck() || !this.isRunning || !this.activeTrack?.audioUrl) return;
      const trackId = this.activeTrack.id;
      const retryUrl = resolveStreamUrl(this.activeTrack.audioUrl);
      const isHls = retryUrl.includes('.m3u8');
      const canNativeHls = Boolean(el.canPlayType('application/vnd.apple.mpegurl'));

      // Never wait blindly if HLS element errors on non-native browsers
      if (isHls && !canNativeHls && this.mediaErrorRetries >= 1) {
        this.clearStuckWatchdog();
        this.onErrorCb?.(trackId, retryUrl);
        return;
      }

      if (this.mediaErrorRetries >= 2) {
        this.clearStuckWatchdog();
        this.onErrorCb?.(trackId, retryUrl);
        return;
      }
      this.mediaErrorRetries++;
      const resumeAt = isFinite(el.currentTime) ? el.currentTime : 0;
      if (this.mediaErrorRetryTimer !== null) {
        window.clearTimeout(this.mediaErrorRetryTimer);
      }
      this.mediaErrorRetryTimer = window.setTimeout(() => {
        this.mediaErrorRetryTimer = null;
        if (!this.isRunning || this.activeTrack?.id !== trackId) return;
        const activeHls = deck === 'B' ? this.hlsB : this.hls;
        if (activeHls) {
          try {
            activeHls.startLoad(resumeAt);
            el.play().catch(() => {});
            return;
          } catch { /* fallback below */ }
        }
        try {
          const canPlainFallback = /^https?:\/\//i.test(retryUrl) || retryUrl.startsWith('/api/');
          if (canPlainFallback && !isHls && !this.corsFallbackActive) {
            const fb = this.ensureFallbackRemoteAudio(retryUrl);
            if (resumeAt > 0.5) fb.currentTime = resumeAt;
            fb.play().catch(() => {
              this.clearStuckWatchdog();
              this.onErrorCb?.(trackId, retryUrl);
            });
          } else if (!isHls || canNativeHls) {
            el.load();
            if (resumeAt > 0.5) el.currentTime = resumeAt;
            el.play().catch(() => {
              this.clearStuckWatchdog();
              this.onErrorCb?.(trackId, retryUrl);
            });
          } else {
            this.clearStuckWatchdog();
            this.onErrorCb?.(trackId, retryUrl);
          }
        } catch {
          this.clearStuckWatchdog();
          this.onErrorCb?.(trackId, retryUrl);
        }
      }, 650 * this.mediaErrorRetries);
    };
    el.onended = () => {
      if (isSilentPrime()) return;
      this.clearStuckWatchdog();
      if (isCurrentDeck() && this.activeTrack && this.isRunning) {
        this.mediaErrorRetries = 0;
        this.onEndedCb?.(this.activeTrack.id);
      }
    };
  }

  private ensureDeckStream(deck: 'A' | 'B', rawUrl: string): { el: HTMLAudioElement; isNewHls: boolean } {
    const url = resolveStreamUrl(rawUrl);
    const ctx = this.ensureContext();
    let el = deck === 'A' ? this.htmlAudio : this.htmlAudioB;
    if (!el) {
      el = new Audio();
      el.preload = 'auto';
      this.attachElementEvents(el, deck);
      if (deck === 'A') {
        this.htmlAudio = el;
        if (ctx && this.deckGainA && !this.mediaSource) {
          try {
            this.mediaSource = ctx.createMediaElementSource(el);
            this.mediaSource.connect(this.deckBassA || this.deckGainA);
          } catch {
            this.mediaSource = null;
          }
        }
      } else {
        this.htmlAudioB = el;
        if (ctx && this.deckGainB && !this.mediaSourceB) {
          try {
            this.mediaSourceB = ctx.createMediaElementSource(el);
            this.mediaSourceB.connect(this.deckBassB || this.deckGainB);
          } catch {
            this.mediaSourceB = null;
          }
        }
      }
    }

    const crossOriginChanged = applyCrossOrigin(el, url);

    const existingUrl = deck === 'A' ? this.currentStreamUrl : this.streamUrlB;
    const existingHls = deck === 'A' ? this.hls : this.hlsB;
    const isHlsUrl = url.includes('.m3u8');

    if (isHlsUrl && Hls.isSupported()) {
      if (existingUrl !== url || !existingHls) {
        try {
          el.pause();
        } catch {
          // ignore
        }
        this.destroyHlsFor(deck);
        // Reset previous direct MP3/M4A source cleanly so MediaSource attaches reliably
        if (el.getAttribute('src')) {
          this.clearingSrcDeck = deck;
          el.removeAttribute('src');
          try {
            el.load();
          } catch {
            // ignore
          }
          window.setTimeout(() => {
            if (this.clearingSrcDeck === deck) this.clearingSrcDeck = null;
          }, 0);
        }
        if (deck === 'A') this.currentStreamUrl = url;
        else this.streamUrlB = url;
        const hls = new Hls({
          enableWorker: false,
          lowLatencyMode: false,
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          maxBufferSize: 60 * 1000 * 1000,
          backBufferLength: 30,
          maxBufferHole: 0.8,
          highBufferWatchdogPeriod: 3,
          nudgeOffset: 0.2,
          nudgeMaxRetry: 8,
          fragLoadingTimeOut: 15000,
          manifestLoadingTimeOut: 10000,
          levelLoadingTimeOut: 10000,
          fragLoadingMaxRetry: 4,
          fragLoadingRetryDelay: 600,
          manifestLoadingMaxRetry: 3,
          levelLoadingMaxRetry: 3,
          xhrSetup: (xhr, reqUrl) => {
            xhr.withCredentials = !isCrossOriginUrl(reqUrl);
          },
        });
        let fatalRecoverCount = 0;
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL
          ) {
            if (this.isRunning) {
              this.attemptBackgroundResume();
            }
            return;
          }
          if (data.fatal) {
            fatalRecoverCount++;
            if (fatalRecoverCount <= 2) {
              if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                if (this.hlsRecoverTimer !== null) window.clearTimeout(this.hlsRecoverTimer);
                this.hlsRecoverTimer = window.setTimeout(() => {
                  this.hlsRecoverTimer = null;
                  if (!this.isRunning) return;
                  try { hls.startLoad(); } catch { /* ignore */ }
                }, 500 * fatalRecoverCount);
                return;
              }
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                try { hls.recoverMediaError(); } catch { /* ignore */ }
                return;
              }
            }
            this.destroyHlsFor(deck);
            if (this.isRunning && this.activeTrack) {
              const failedId = this.activeTrack.id;
              const canNativeHls = Boolean(el.canPlayType('application/vnd.apple.mpegurl'));
              if (canNativeHls) {
                const fb = this.ensureFallbackRemoteAudio(url);
                fb.play().catch(() => {
                  this.clearStuckWatchdog();
                  this.onErrorCb?.(failedId, url);
                });
              } else {
                this.clearStuckWatchdog();
                this.onErrorCb?.(failedId, url);
              }
            }
          }
        });
        hls.once(Hls.Events.MEDIA_ATTACHED, () => {
          const current = deck === 'A' ? this.hls : this.hlsB;
          if (current === hls) {
            hls.loadSource(url);
          }
        });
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
    if (existingUrl !== url || crossOriginChanged) {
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
      if (this.deckBassA) this.deckBassA.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      if (this.deckBassB) this.deckBassB.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    }
    return this.ensureDeckStream(deck, url);
  }

  public preloadNext(track: Track): void {
    if (!track.audioUrl || this.activeTrack?.id === track.id || this.preloadedTrackId === track.id) return;
    const standbyDeck: 'A' | 'B' = this.activeDeck === 'A' ? 'B' : 'A';
    const ctx = this.ensureContext();
    const { el } = this.ensureDeckStream(standbyDeck, track.audioUrl);
    const standbyGain = standbyDeck === 'A' ? this.deckGainA : this.deckGainB;
    const standbyBass = standbyDeck === 'A' ? this.deckBassA : this.deckBassB;
    if (ctx && standbyGain) {
      standbyGain.gain.setValueAtTime(0, ctx.currentTime);
    }
    if (ctx && standbyBass) {
      standbyBass.gain.setValueAtTime(0, ctx.currentTime);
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
    const oldBass = oldDeck === 'A' ? this.deckBassA : this.deckBassB;
    const newBass = newDeck === 'A' ? this.deckBassA : this.deckBassB;

    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }

    const dur = Math.max(0.04, fadeSec);
    const { el: newEl, isNewHls } = this.ensureDeckStream(newDeck, nextTrack.audioUrl);
    newEl.volume = 1.0;

    const resolvedNextUrl = resolveStreamUrl(nextTrack.audioUrl);
    this.activeDeck = newDeck;
    this.activeTrack = nextTrack;
    this.activeLoadedUrl = resolvedNextUrl;
    this.preloadedTrackId = '';
    this.isRunning = true;
    this.armStuckWatchdog(nextTrack.id, resolvedNextUrl);

    const now = ctx.currentTime;
    oldGain.gain.cancelScheduledValues(now);
    oldGain.gain.setValueAtTime(oldGain.gain.value || 1.0, now);
    oldGain.gain.linearRampToValueAtTime(0.0001, now + dur);

    newGain.gain.cancelScheduledValues(now);
    newGain.gain.setValueAtTime(dur > 0.15 ? 0.001 : 0.9, now);
    newGain.gain.linearRampToValueAtTime(1.0, now + dur);

    // Auto-EQ Bass Dip: smoothly ducks outgoing deck low-end so incoming bass kicks in cleanly
    if (oldBass) {
      oldBass.gain.cancelScheduledValues(now);
      oldBass.gain.setValueAtTime(0, now);
      if (this.autoMixEnabled && this.autoMixBassDip && dur >= 0.8) {
        oldBass.gain.linearRampToValueAtTime(-10.5, now + dur * 0.65);
      }
    }
    if (newBass) {
      newBass.gain.cancelScheduledValues(now);
      newBass.gain.setValueAtTime(0, now);
    }

    const beginNew = () => {
      try {
        newEl.currentTime = 0;
      } catch {
        // ignore
      }
      newEl.play().catch((err: unknown) => {
        const errName = (err as { name?: string })?.name || '';
        if (errName !== 'AbortError' && this.isRunning && this.activeTrack?.id === nextTrack.id) {
          this.clearStuckWatchdog();
          this.onErrorCb?.(nextTrack.id, resolvedNextUrl);
        }
      });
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
      if (oldBass && this.ctx) {
        oldBass.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      this.crossfadeTimer = null;
    }, Math.round(dur * 1000) + 120);

    return true;
  }

  private ensureFallbackRemoteAudio(rawUrl: string): HTMLAudioElement {
    const url = resolveStreamUrl(rawUrl);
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
    const remoteCrossChanged = this.remoteAudio.hasAttribute('crossorigin');
    if (remoteCrossChanged) {
      this.remoteAudio.removeAttribute('crossorigin');
    }
    if (this.remoteAudio.src !== url || remoteCrossChanged) {
      this.remoteAudio.src = url;
    }
    this.syncMediaRate();
    return this.remoteAudio;
  }

  private scheduleStep(track: Track, step: number, time: number): void {
    const targetNode = this.isBypassedChain() ? this.masterGain : this.bassFilter;
    if (!this.ctx || !targetNode) return;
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
      g.connect(targetNode);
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
      g.connect(targetNode);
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
      g.connect(targetNode);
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
        g.connect(targetNode);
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
      g.connect(targetNode);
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
      g.connect(targetNode);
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
    this.clearTransientTimers();
    this.preloadedTrackId = '';

    this.stopTimerOnly();
    const ctx = this.ensureContext();

    // Real audio file (local MP3/WAV/M4A/OGG, full SoundCloud HLS / Audius stream, or preview URL)
    if (track.audioUrl) {
      this.usingHtmlAudio = true;
      this.mediaErrorRetries = 0;
      const url = resolveStreamUrl(track.audioUrl);
      this.activeLoadedUrl = url;
      const isRemote = /^https?:\/\//i.test(url);
      const { el: audio, isNewHls } = this.ensureWebAudioStream(url);
      if (this.pendingFx) {
        const volNorm = Math.max(0, Math.min(1, this.pendingFx.volume / 100));
        audio.volume = this.mediaSource ? 1.0 : volNorm;
      }
      this.syncMediaRate();

      // Use a crisp anti-click micro-ramp on cold track starts (never the full multi-second crossfade),
      // so the Web Audio thread & Android decoder don't stutter during initial buffering.
      if (ctx && this.masterGain && this.pendingFx) {
        const volNorm = Math.max(0, Math.min(1.0, this.pendingFx.volume / 100));
        const target = this.isBypassedChain()
          ? Math.min(1.0, volNorm)
          : Math.min(1.08, volNorm * (this.quality === 'Hi-Fi' ? 1.04 : 1.0));
        const fadeSec = this.smoothPauseFade ? 0.065 : 0.015;
        this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
        this.masterGain.gain.setValueAtTime(Math.max(0.01, target * 0.25), ctx.currentTime);
        this.masterGain.gain.linearRampToValueAtTime(target, ctx.currentTime + fadeSec);
      }

      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const startPlayback = () => {
        if (!this.isRunning || !this.activeTrack?.audioUrl) return;
        if (resolveStreamUrl(this.activeTrack.audioUrl) !== url) return;
        if (typeof seekSec === 'number' && seekSec > 2 && (resetStep || Math.abs((audio.currentTime || 0) - seekSec) > 1.2)) {
          try {
            audio.currentTime = seekSec;
          } catch {
            // ignore
          }
        } else if (resetStep && (!seekSec || seekSec <= 2) && audio.readyState >= 1) {
          try {
            audio.currentTime = 0;
          } catch {
            // ignore
          }
        }
        const canPlainFallback = isRemote || url.startsWith('/api/');
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            const errName = (err as { name?: string })?.name || '';
            if (errName === 'AbortError') return;
            const isHls = url.includes('.m3u8');
            const canNativeHls = Boolean(audio.canPlayType('application/vnd.apple.mpegurl'));
            if (
              canPlainFallback &&
              (!isHls || canNativeHls) &&
              this.isRunning &&
              this.activeTrack?.audioUrl &&
              resolveStreamUrl(this.activeTrack.audioUrl) === url
            ) {
              const fb = this.ensureFallbackRemoteAudio(url);
              if (this.pendingFx) {
                fb.volume = Math.min(1, (this.pendingFx.volume / 100) * this.loudnessBoost);
              }
              if (typeof seekSec === 'number' && seekSec > 2) {
                try { fb.currentTime = seekSec; } catch { /* ignore */ }
              }
              fb.play().catch((fbErr: unknown) => {
                const fbName = (fbErr as { name?: string })?.name || '';
                if (fbName !== 'AbortError' && this.isRunning && this.activeTrack?.id === track.id) {
                  this.clearStuckWatchdog();
                  this.onErrorCb?.(track.id, url);
                }
              });
            }
          });
        }
      };

      this.isRunning = true;
      this.armStuckWatchdog(track.id, url);
      const activeHls = this.activeDeck === 'A' ? this.hls : this.hlsB;
      if (isNewHls && activeHls) {
        let started = false;
        const triggerOnce = () => {
          if (started) return;
          started = true;
          startPlayback();
        };
        activeHls.once(Hls.Events.MANIFEST_PARSED, triggerOnce);
      } else if (audio.readyState < 2 && isRemote && !url.startsWith('blob:')) {
        // Briefly let Android WebView buffer initial frames before starting playback
        // so the very first second doesn't crackle or stutter.
        let started = false;
        let safetyTimer: number | null = null;
        const triggerOnce = () => {
          if (started) return;
          started = true;
          if (safetyTimer !== null) window.clearTimeout(safetyTimer);
          audio.removeEventListener('canplay', triggerOnce);
          startPlayback();
        };
        audio.addEventListener('canplay', triggerOnce, { once: true });
        safetyTimer = window.setTimeout(triggerOnce, 420);
      } else {
        startPlayback();
      }
      return;
    }

    // Stop any previous HTML audio file
    this.activeLoadedUrl = '';
    this.clearStuckWatchdog();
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
    this.clearStuckWatchdog();
    this.clearTransientTimers();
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
        this.stopFadePauseTimer = window.setTimeout(() => {
          this.stopFadePauseTimer = null;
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
      if (this.vinylBrakeTimer !== null) {
        window.clearInterval(this.vinylBrakeTimer);
        this.vinylBrakeTimer = null;
      }
      let step = 0;
      const totalSteps = 12;
      this.vinylBrakeTimer = window.setInterval(() => {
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
          if (this.vinylBrakeTimer !== null) {
            window.clearInterval(this.vinylBrakeTimer);
            this.vinylBrakeTimer = null;
          }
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
    const sfxOut = this.isBypassedChain() ? this.masterGain : this.compressor;
    if (!ctx || !sfxOut) return;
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
      gain.connect(sfxOut);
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
        gain.connect(sfxOut);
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
      gain.connect(sfxOut);
      noise.start(t);
      noise.stop(t + 0.36);
    }
  }
}

export const audioEngine = new AuvalysAudioEngine();
