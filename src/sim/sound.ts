import { SoundCue, WeatherType } from './types';

/**
 * Natural Acoustic Foley & Living City Ambience Engine (#25)
 * Uses filtered pink/brown noise, soft physical envelopes, and adaptive
 * ambient layers (city breeze, park birdsong, plaza murmur on zoom, rain/storm patter, night hum).
 * Zero harsh synth beeps!
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private bustleGain: GainNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private ambientStarted = false;
  private muted = false;
  private lastPlayed: Partial<Record<SoundCue, number>> = {};
  private birdTimer = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.006;
      comp.release.value = 0.18;

      const warmLP = this.ctx.createBiquadFilter();
      warmLP.type = 'lowpass';
      warmLP.frequency.value = 4600;
      warmLP.Q.value = 0.55;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.42;

      this.sfxGain.connect(warmLP);
      this.ambientGain.connect(warmLP);
      warmLP.connect(comp);
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.pinkBuffer = this.createNoiseBuffer(this.ctx, 'pink', 3.0);
      this.brownBuffer = this.createNoiseBuffer(this.ctx, 'brown', 3.0);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.ambientStarted && this.ctx.state === 'running') {
      this.startAmbienceLoops();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, color: 'pink' | 'brown', seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.4;
      }
    }
    return buffer;
  }

  private startAmbienceLoops(): void {
    if (!this.ctx || !this.ambientGain || !this.pinkBuffer || !this.brownBuffer || this.ambientStarted) return;
    this.ambientStarted = true;
    const ctx = this.ctx;

    // 1. Soft city breeze / distant traffic & river hum (brown noise lowpassed)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.brownBuffer;
    breezeSrc.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 340;
    this.breezeGain = ctx.createGain();
    this.breezeGain.gain.value = 0.14;
    breezeSrc.connect(breezeFilter).connect(this.breezeGain).connect(this.ambientGain);
    breezeSrc.start();

    // 2. Rain / storm patter layer (bandpassed pink noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.pinkBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1450;
    rainFilter.Q.value = 0.55;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.0001;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.ambientGain);
    rainSrc.start();

    // 3. Close-up plaza/street murmur when zoomed in (midrange soft pink noise)
    const bustleSrc = ctx.createBufferSource();
    bustleSrc.buffer = this.pinkBuffer;
    bustleSrc.loop = true;
    const bustleFilter = ctx.createBiquadFilter();
    bustleFilter.type = 'bandpass';
    bustleFilter.frequency.value = 620;
    bustleFilter.Q.value = 1.1;
    this.bustleGain = ctx.createGain();
    this.bustleGain.gain.value = 0.0001;
    bustleSrc.connect(bustleFilter).connect(this.bustleGain).connect(this.ambientGain);
    bustleSrc.start();
  }

  /** Called smoothly from the render loop to adapt city ambience to zoom, day/night, weather & pause */
  public updateAmbience(zoom: number, timeOfDay: number, weather: WeatherType, paused: boolean, dt: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (!this.ambientStarted) this.startAmbienceLoops();
    if (!this.breezeGain || !this.rainGain || !this.bustleGain) return;

    const now = this.ctx.currentTime;
    const isDay = timeOfDay >= 6.5 && timeOfDay <= 20.5;
    const zoomNorm = Math.max(0, Math.min(1, (zoom - 0.6) / 3.8));

    const targetBreeze = paused ? 0.03 : isDay ? 0.14 + zoomNorm * 0.04 : 0.08;
    const targetRain =
      paused
        ? 0.001
        : weather === 'storm'
          ? 0.34
          : weather === 'rain'
            ? 0.22
            : weather === 'snow'
              ? 0.04
              : 0.001;
    const targetBustle =
      paused || !isDay || weather === 'storm' ? 0.001 : Math.max(0.001, (zoomNorm - 0.25) * 0.14);

    this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.35);
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.35);
    this.bustleGain.gain.setTargetAtTime(targetBustle, now, 0.35);

    // Subtle organic park birdsong during sunny/cloudy daytime when not muted
    if (!paused && isDay && (weather === 'sun' || weather === 'cloudy') && zoomNorm > 0.15) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 3.2 + Math.random() * 5.2;
        this.playSubtleBirdChirp();
      }
    }
  }

  private playSubtleBirdChirp(): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const base = 2400 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.24, t + 0.055);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.018, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.ambientGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playFilteredNoise(
    buffer: AudioBuffer | null,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    q = 1.0
  ): void {
    if (!this.ctx || !this.sfxGain || !buffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.016, duration * 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter).connect(g).connect(this.sfxGain);
    const offset = Math.random() * Math.max(0.1, buffer.duration - duration - 0.1);
    src.start(now, offset, duration + 0.04);
  }

  private playWarmTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(2200, freqStart * 2.2);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peakGain, t + Math.min(0.012, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(lp).connect(g).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  public play(cue: SoundCue): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const minCooldown =
      cue === 'siren' || cue === 'police'
        ? 2600
        : cue === 'thunder'
          ? 2400
          : cue === 'firework'
            ? 240
            : cue === 'build' || cue === 'merge'
              ? 85
              : 180;
    if (this.lastPlayed[cue] && nowMs - this.lastPlayed[cue]! < minCooldown) return;
    this.lastPlayed[cue] = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    switch (cue) {
      case 'click':
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 1100, 650, 0.032, 0.11, 2.0);
        break;

      case 'build':
        // Tactile wooden/stone thump
        this.playWarmTone(145, 78, 0.095, 0.18);
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 580, 180, 0.11, 0.24, 0.9);
        break;

      case 'merge':
        // Warm masonry lock-in chord
        this.playWarmTone(165, 92, 0.11, 0.16);
        this.playWarmTone(248, 240, 0.14, 0.1, 0.035);
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 650, 220, 0.12, 0.2, 1.0);
        break;

      case 'demolish':
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 480, 95, 0.24, 0.34, 0.8);
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 950, 260, 0.18, 0.14, 1.1);
        break;

      case 'fire':
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 620, 280, 0.32, 0.24, 0.85);
        this.playWarmTone(110, 62, 0.2, 0.14);
        break;

      case 'zap':
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 2400, 520, 0.14, 0.24, 2.2);
        this.playWarmTone(125, 65, 0.12, 0.12);
        break;

      case 'water':
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 880, 420, 0.26, 0.22, 1.3);
        break;

      case 'coin':
        this.playWarmTone(740, 735, 0.12, 0.08);
        this.playWarmTone(988, 982, 0.16, 0.075, 0.045);
        break;

      case 'rumor':
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 720, 980, 0.15, 0.11, 1.8);
        this.playWarmTone(340, 415, 0.13, 0.065);
        break;

      case 'siren': {
        // Muffled distant European two-tone Martinshorn (soft, realistic, never shrill)
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 950;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.055, now + 0.09);
        g.gain.setValueAtTime(0.05, now + 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(587, now + 0.34);
        osc.connect(lp).connect(g).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.88);
        break;
      }

      case 'police': {
        // Quick soft German police double-tone
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1050;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.048, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
        osc.frequency.setValueAtTime(494, now);
        osc.frequency.setValueAtTime(659, now + 0.25);
        osc.connect(lp).connect(g).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.65);
        break;
      }

      case 'crash':
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 420, 85, 0.22, 0.3, 0.9);
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 1400, 420, 0.12, 0.16, 1.4);
        break;

      case 'festival':
        this.playWarmTone(330, 330, 0.22, 0.075);
        this.playWarmTone(415, 415, 0.22, 0.065, 0.09);
        this.playWarmTone(494, 494, 0.28, 0.07, 0.18);
        break;

      case 'epidemic':
        this.playWarmTone(220, 175, 0.28, 0.1);
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 380, 160, 0.25, 0.12, 0.9);
        break;

      case 'thunder':
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 240, 58, 1.35, 0.42, 0.7);
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 520, 140, 0.45, 0.16, 0.8);
        break;

      case 'firework':
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 360, 90, 0.22, 0.26, 0.8);
        this.playFilteredNoise(this.pinkBuffer, 'bandpass', 1800, 750, 0.34, 0.13, 1.2);
        break;

      case 'election':
        this.playWarmTone(392, 392, 0.26, 0.085);
        this.playWarmTone(523, 523, 0.36, 0.08, 0.13);
        break;

      case 'meltdown':
        this.playFilteredNoise(this.brownBuffer, 'lowpass', 200, 45, 1.8, 0.5, 0.65);
        this.playWarmTone(140, 75, 0.95, 0.2);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
