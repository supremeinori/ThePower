/**
 * Arena BGM Manager:
 * - Plays the Google Flow Music track (/audio/arcane_duel.m4a) by default via Web Audio GainNode
 * - Supports smooth fade-in, Playground vs 1v1 Duel intensity scaling, and combat sidechain ducking
 * - Falls back automatically to procedural Arcane Duel synth if audio file fails to load
 */
export class BgmManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stepTimer: number | null = null;
  private stepIndex = 0;
  private started = false;
  private trackSource: AudioBufferSourceNode | null = null;

  muted = false;
  intensity: 'calm' | 'duel' = 'calm';
  private readonly trackUrl = '/audio/arcane_duel.m4a';

  // D natural minor / arcane modal progression (Hz) for fallback synth
  private readonly arpPatterns = [
    [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 587.33, 440.0], // Dm
    [233.08, 293.66, 349.23, 440.0, 349.23, 293.66, 466.16, 349.23], // Bb
    [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 440.0, 392.0], // C
    [220.0, 261.63, 329.63, 440.0, 329.63, 293.66, 329.63, 261.63], // Am
  ];
  private readonly bassRoots = [73.42, 58.27, 65.41, 55.0];

  private targetGain(): number {
    if (this.muted) return 0;
    return this.intensity === 'duel' ? 0.42 : 0.28;
  }

  start(sharedCtx: AudioContext): void {
    if (this.started) return;
    this.started = true;
    this.ctx = sharedCtx;

    this.masterGain = sharedCtx.createGain();
    this.masterGain.gain.setValueAtTime(0.0001, sharedCtx.currentTime);
    this.masterGain.connect(sharedCtx.destination);

    void this.loadTrack(this.trackUrl);
  }

  async loadTrack(url: string): Promise<void> {
    if (!this.ctx || !this.masterGain) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arrayBuf = await res.arrayBuffer();
      const audioBuf = await this.ctx.decodeAudioData(arrayBuf);

      const src = this.ctx.createBufferSource();
      src.buffer = audioBuf;
      src.loop = true;
      src.connect(this.masterGain);
      this.trackSource?.stop();
      src.start(0);
      this.trackSource = src;

      if (this.stepTimer !== null) {
        window.clearInterval(this.stepTimer);
        this.stepTimer = null;
      }

      // Smooth 1.1s fade-in when audio unlocks
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0.0001, now);
      this.masterGain.gain.linearRampToValueAtTime(this.targetGain(), now + 1.1);
    } catch {
      this.masterGain.gain.setValueAtTime(this.targetGain(), this.ctx.currentTime);
      this.startProceduralLoop();
    }
  }

  setIntensity(next: 'calm' | 'duel'): void {
    this.intensity = next;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(this.targetGain(), now + 0.6);
  }

  private startProceduralLoop(): void {
    if (this.stepTimer !== null) return;
    this.stepTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
      this.playBeatStep(this.stepIndex++);
    }, 246);
  }

  private playBeatStep(step: number): void {
    const ctx = this.ctx!;
    const out = this.masterGain!;
    const now = ctx.currentTime;

    const bar = Math.floor(step / 8) % this.arpPatterns.length;
    const beat = step % 8;

    const note = this.arpPatterns[bar][beat];
    const pluck = ctx.createOscillator();
    const pluckFilter = ctx.createBiquadFilter();
    const pluckGain = ctx.createGain();
    pluck.type = 'triangle';
    pluck.frequency.setValueAtTime(note, now);
    pluckFilter.type = 'lowpass';
    pluckFilter.frequency.setValueAtTime(this.intensity === 'duel' ? 2100 : 1350, now);
    pluckFilter.frequency.exponentialRampToValueAtTime(380, now + 0.24);
    pluckGain.gain.setValueAtTime(0.22, now);
    pluckGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    pluck.connect(pluckFilter).connect(pluckGain).connect(out);
    pluck.start(now);
    pluck.stop(now + 0.28);

    if (beat === 0 || (this.intensity === 'duel' && beat === 4)) {
      const bass = ctx.createOscillator();
      const bGain = ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(this.bassRoots[bar], now);
      bGain.gain.setValueAtTime(0.42, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      bass.connect(bGain).connect(out);
      bass.start(now);
      bass.stop(now + 0.75);
    }

    if (beat === 0 || beat === 3 || (this.intensity === 'duel' && (beat === 4 || beat === 6))) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      const isAccent = beat === 0 || beat === 4;
      kick.frequency.setValueAtTime(isAccent ? 105 : 85, now);
      kick.frequency.exponentialRampToValueAtTime(36, now + 0.11);
      kGain.gain.setValueAtTime(this.intensity === 'duel' ? (isAccent ? 0.45 : 0.24) : 0.16, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      kick.connect(kGain).connect(out);
      kick.start(now);
      kick.stop(now + 0.14);
    }
  }

  /**
   * Sidechain ducking: briefly drops BGM ~40% on heavy hits, clashes, and chain reactions.
   */
  duck(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.targetGain();
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(target * 0.56, now);
    this.masterGain.gain.linearRampToValueAtTime(target, now + 0.42);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.targetGain(), now);
    }
  }
}
