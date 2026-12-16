/**
 * Synthesized Web Audio sound engine for Klang Run.
 * Generates motorcycle engine drone + street hazards, horns, near misses, and comical fly-away SFX.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineRunning = false;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private currentRainIntensity = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(
        muted || !this.engineRunning ? 0 : 0.045,
        this.ctx.currentTime,
        0.04
      );
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(
        muted || !this.engineRunning ? 0 : this.currentRainIntensity * 0.055,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.engineRunning) return;

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    subOsc.type = 'triangle';
    osc.frequency.value = 68;
    subOsc.frequency.value = 34;

    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 2.4;

    gain.gain.value = 0;

    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    subOsc.start();

    this.engineOsc = osc;
    this.engineSubOsc = subOsc;
    this.engineFilter = filter;
    this.engineGain = gain;
    this.engineRunning = true;

    if (!this.muted) {
      gain.gain.setTargetAtTime(0.042, ctx.currentTime, 0.12);
    }

    // Start looping ambient rain noise generator (silent until rainIntensity > 0)
    const bufferSize = ctx.sampleRate * 2;
    const rainBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = rainBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish filtered noise for natural tropical rain hiss
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = lastOut * 2.4 + white * 0.25;
    }

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = rainBuffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1350;
    rainFilter.Q.value = 0.55;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(ctx.destination);
    rainSrc.start();

    this.rainSource = rainSrc;
    this.rainFilter = rainFilter;
    this.rainGain = rainGain;
  }

  public updateEngine(
    speedKmh: number,
    accelerating: boolean,
    braking: boolean,
    rainIntensity = 0,
    floodLevel = 0
  ): void {
    if (!this.engineRunning || !this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.engineGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const normalized = Math.max(0, Math.min(1, (speedKmh - 20) / 115));
    // Kapcai 4-gear feel; slightly heavier bogged-down pitch when wading through deep floodwater
    const gearMod = (normalized * 3.4) % 1;
    const floodBog = floodLevel * 14;
    const baseFreq =
      58 + normalized * 88 + gearMod * 22 + (accelerating ? 10 : 0) - (braking ? 8 : 0) - floodBog;

    this.engineOsc.frequency.setTargetAtTime(Math.max(42, baseFreq), now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(Math.max(21, baseFreq * 0.5), now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(
      Math.max(150, 210 + normalized * 420 + (accelerating ? 120 : 0) - floodLevel * 90),
      now,
      0.06
    );

    const targetGain = this.muted ? 0 : 0.032 + normalized * 0.025 + (accelerating ? 0.012 : 0);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);

    // Update looping rain noise bed
    this.currentRainIntensity = rainIntensity;
    if (this.rainGain && this.rainFilter) {
      const rainVol = this.muted ? 0 : rainIntensity * 0.058;
      this.rainGain.gain.setTargetAtTime(rainVol, now, 0.18);
      this.rainFilter.frequency.setTargetAtTime(1050 + rainIntensity * 950, now, 0.18);
    }
  }

  public stopEngine(): void {
    if (!this.engineRunning) return;
    this.engineRunning = false;
    try {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      if (this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      const osc = this.engineOsc;
      const sub = this.engineSubOsc;
      const rainSrc = this.rainSource;
      window.setTimeout(() => {
        try {
          osc?.stop();
          sub?.stop();
          rainSrc?.stop();
          osc?.disconnect();
          sub?.disconnect();
          rainSrc?.disconnect();
        } catch {
          // Ignore already stopped oscillators
        }
      }, 90);
    } catch {
      // Ignore cleanup errors
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.rainSource = null;
    this.rainFilter = null;
    this.rainGain = null;
  }

  public playThunder(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep low rolling thunder rumble
    const duration = 1.4;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      smooth = smooth * 0.96 + white * 0.04;
      data[i] = smooth * 5.2;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration);
  }

  public playHorn(pitchMultiplier = 1): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [390 * pitchMultiplier, 495 * pitchMultiplier];
    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq * 1.6;
      filter.Q.value = 1.4;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.015);
      gain.gain.setValueAtTime(0.055, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  public playPotholeHit(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playGlassShatter(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // High-frequency crisp shards burst
    const freqs = [2200, 3150, 4100, 5200];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.018;
      osc.frequency.setValueAtTime(f + Math.random() * 400, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.07);

      gain.gain.setValueAtTime(0.04, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    });
  }

  public playNailPuncture(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sharp metallic ping + brief hiss
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1750, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.12);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);

    this.playNoiseBurst(0.18, 2800, 0.07);
  }

  public playCrash(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    this.playNoiseBurst(0.28, 900, 0.14);
  }

  public playPedestrianFly(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Comical bonk + ascending/descending slide whistle
    const bonk = ctx.createOscillator();
    const bonkGain = ctx.createGain();
    bonk.type = 'sine';
    bonk.frequency.setValueAtTime(220, now);
    bonk.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    bonkGain.gain.setValueAtTime(0.18, now);
    bonkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    bonk.connect(bonkGain);
    bonkGain.connect(ctx.destination);
    bonk.start(now);
    bonk.stop(now + 0.11);

    const whistle = ctx.createOscillator();
    const wGain = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(420, now + 0.04);
    whistle.frequency.exponentialRampToValueAtTime(1250, now + 0.24);
    whistle.frequency.exponentialRampToValueAtTime(340, now + 0.56);
    wGain.gain.setValueAtTime(0.001, now + 0.04);
    wGain.gain.linearRampToValueAtTime(0.085, now + 0.09);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    whistle.connect(wGain);
    wGain.connect(ctx.destination);
    whistle.start(now + 0.04);
    whistle.stop(now + 0.6);
  }

  public playDeliveryWhoosh(): void {
    if (this.muted) return;
    this.playNoiseBurst(0.22, 1400, 0.065);
  }

  public playTreeCrack(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two sharp splintering timber snaps
    [0, 0.09].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx === 0 ? 320 : 240, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.08);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
    this.playNoiseBurst(0.16, 1650, 0.085);
  }

  public playTreeCrash(isFlooded: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy low timber slam onto asphalt/floodwater
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.32);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);

    // Leafy canopy thump + water splash hiss when flooded
    this.playNoiseBurst(isFlooded ? 0.38 : 0.24, isFlooded ? 1250 : 720, isFlooded ? 0.14 : 0.1);
  }

  public playNearMiss(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.11);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playZoneChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.08;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playVictory(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.11;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration);
  }
}
