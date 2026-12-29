// Multi-track procedural Web Audio soundscape mixer (zero external audio files)

export interface SoundscapeLevels {
  master: number; // 0..1
  rain: number;   // 0..1
  stream: number; // 0..1
  fire: number;   // 0..1
  nature: number; // 0..1 (birds by day, crickets by night)
  chime: number;  // 0..1 (clocktower bells & UI feedback)
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = true;
  private levels: SoundscapeLevels = {
    master: 0.75,
    rain: 0.75,
    stream: 0.55,
    fire: 0.6,
    nature: 0.6,
    chime: 0.7,
  };

  private rainGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private initializedAmbience = false;
  private lastNatureTick = 0;
  private lastFireTick = 0;
  private lastTribeAccentTick = 0;
  private lastChimeHour = -1;

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  public resume(): void {
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  // Background simulation is synchronous. Suppress event cues without
  // suspending the foreground ambience or changing the user's mixer.
  public silently(run: () => void): void {
    const muted = this.muted;
    this.muted = true;
    try { run(); } finally { this.muted = muted; }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getLevels(): SoundscapeLevels {
    return { ...this.levels };
  }

  public setLevels(patch: Partial<SoundscapeLevels>): SoundscapeLevels {
    this.levels = { ...this.levels, ...patch };
    if (this.levels.master > 0 && this.muted && patch.master !== undefined) {
      this.muted = false;
      this.ensureContext();
    }
    return this.getLevels();
  }

  public applyPreset(preset: 'silent' | 'focus_rain' | 'meadow_sleep'): SoundscapeLevels {
    if (preset === 'silent') {
      this.setMuted(true);
      return this.getLevels();
    }
    this.muted = false;
    if (preset === 'focus_rain') {
      this.levels = { master: 0.78, rain: 0.9, stream: 0.35, fire: 0.65, nature: 0.25, chime: 0.65 };
    } else {
      this.levels = { master: 0.72, rain: 0.2, stream: 0.85, fire: 0.5, nature: 0.85, chime: 0.5 };
    }
    this.ensureContext();
    return this.getLevels();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      this.ensureContext();
    } else if (this.ctx) {
      this.rainGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      this.streamGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.initializedAmbience && this.ctx) {
      this.setupContinuousLoops(this.ctx);
      this.initializedAmbience = true;
    }
    return this.ctx;
  }

  private setupContinuousLoops(ctx: AudioContext): void {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.05 * white) / 1.05;
      lastOut = data[i];
    }

    // Rain bus (high-mid soft hiss)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1250;
    rainFilter.Q.value = 0.55;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(ctx.destination);
    rainSrc.start();
    this.rainGain = rainGain;

    // Stream bus (warm low-mid babbling brook)
    const streamSrc = ctx.createBufferSource();
    streamSrc.buffer = buffer;
    streamSrc.loop = true;
    const streamFilter = ctx.createBiquadFilter();
    streamFilter.type = 'bandpass';
    streamFilter.frequency.value = 460;
    streamFilter.Q.value = 1.1;
    const streamGain = ctx.createGain();
    streamGain.gain.value = 0;
    streamSrc.connect(streamFilter);
    streamFilter.connect(streamGain);
    streamGain.connect(ctx.destination);
    streamSrc.start();
    this.streamGain = streamGain;
  }

  public updateRainAmbience(rainIntensity: number): void {
    if (this.muted || !this.ctx) {
      if (this.ctx) {
        this.rainGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
        this.streamGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
      }
      return;
    }
    const m = this.levels.master;
    const targetRain = Math.min(0.14, rainIntensity * this.levels.rain * m * 0.13);
    const targetStream = Math.min(0.09, this.levels.stream * m * 0.07);
    this.rainGain?.gain.setTargetAtTime(targetRain, this.ctx.currentTime, 0.25);
    this.streamGain?.gain.setTargetAtTime(targetStream, this.ctx.currentTime, 0.35);
  }

  public tickDynamicSoundscape(opts: {
    nowMs: number;
    isNight: boolean;
    isRaining: boolean;
    hasCampfire: boolean;
    hasClocktower: boolean;
    hasSteamWorks?: boolean;
    tribeId?: string;
    timeOfDay: number;
  }): void {
    if (this.muted || this.levels.master <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Gentle fire crackle pops
    if (opts.hasCampfire && this.levels.fire > 0.05 && opts.nowMs - this.lastFireTick > 550 + Math.random() * 1100) {
      this.lastFireTick = opts.nowMs;
      this.playFireCrackle(ctx);
    }

    // Birds by day / crickets by night when not raining heavily
    if (!opts.isRaining && this.levels.nature > 0.05 && opts.nowMs - this.lastNatureTick > 2800 + Math.random() * 4200) {
      this.lastNatureTick = opts.nowMs;
      if (opts.isNight) {
        this.playCricketChirp(ctx);
      } else {
        this.playBirdChirp(ctx);
      }
    }

    // Tribe-signature ambient acoustic accents (wind chimes, distant steam puff, astral harp)
    if (this.levels.nature > 0.05 && opts.nowMs - this.lastTribeAccentTick > 7500 + Math.random() * 7500) {
      this.lastTribeAccentTick = opts.nowMs;
      if (opts.tribeId === 'tribe_yingxue') {
        this.playWindChime(ctx);
      } else if (opts.tribeId === 'tribe_xingqiong') {
        this.playAstralHarp(ctx);
      } else if (opts.tribeId === 'tribe_chitong' || opts.hasSteamWorks) {
        this.playSteamHiss(ctx);
      }
    }

    // Gentle clocktower bell on the hour!
    const currentHour = Math.floor(((opts.timeOfDay % 24) + 24) % 24);
    if (opts.hasClocktower && this.levels.chime > 0.05 && this.lastChimeHour !== -1 && currentHour !== this.lastChimeHour) {
      this.playClockBell(ctx);
    }
    this.lastChimeHour = currentHour;
  }

  private playWindChime(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const pentatonic = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
    const vol = 0.02 * this.levels.chime * this.levels.master;
    for (let i = 0; i < 2; i++) {
      const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
      const t = now + i * (0.14 + Math.random() * 0.12);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0005, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 1.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    }
  }

  private playAstralHarp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const notes = [587.33, 880.0, 1174.66, 1318.51];
    const vol = 0.018 * this.levels.nature * this.levels.master;
    notes.slice(0, 3).forEach((freq, i) => {
      const t = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0004, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 1.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.5);
    });
  }

  private playSteamHiss(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const dur = 0.55;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1950;
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.022 * this.levels.fire * this.levels.master, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  private playFireCrackle(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900 + Math.random() * 1400, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.035);
    const vol = 0.028 * this.levels.fire * this.levels.master;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  private playBirdChirp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const base = 1850 + Math.random() * 700;
    const vol = 0.022 * this.levels.nature * this.levels.master;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.32, t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.095);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.11);
    }
  }

  private playCricketChirp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const vol = 0.015 * this.levels.nature * this.levels.master;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4200, t);
      gain.gain.setValueAtTime(0.0005, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.055);
    }
  }

  private playClockBell(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const vol = 0.055 * this.levels.chime * this.levels.master;
    [440, 659.25].forEach((freq, i) => {
      const t = now + i * 0.42;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.65);
    });
  }

  public playPlop(pitch = 420): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.45, now + 0.08);
    gain.gain.setValueAtTime(0.07 * this.levels.chime * this.levels.master, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playBuildDone(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99];
    const vol = 0.065 * this.levels.chime * this.levels.master;
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }

  public playThunder(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 1.2;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.8);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(75, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24 * this.levels.master, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
  }

  public playMeteorImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    gain.gain.setValueAtTime(0.18 * this.levels.master, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
    this.playThunder();
  }

  public playFireworkBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 0.45;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.2);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.13 * this.levels.master, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
  }
}

export const soundEngine = new SoundEngine();
