/**
 * Arena BGM Manager:
 * - Automatically plays /audio/bgm.mp3 if a Google Flow / Lyria track is placed in public/audio/bgm.mp3
 * - Seamlessly falls back to a built-in procedural Arcane Duel soundtrack (122 BPM D-minor harp + bass + duel percussion)
 * - Supports dynamic combat audio ducking (~22% dip on heavy impacts & spell clashes)
 */
export class BgmManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stepTimer: number | null = null;
  private stepIndex = 0;
  private started = false;
  private externalAudio: HTMLAudioElement | null = null;

  muted = false;
  intensity: 'calm' | 'duel' = 'calm';
  private readonly baseVolume = 0.24;

  // D natural minor / arcane modal progression (Hz)
  private readonly arpPatterns = [
    [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 587.33, 440.0], // Dm
    [233.08, 293.66, 349.23, 440.0, 349.23, 293.66, 466.16, 349.23], // Bb
    [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 440.0, 392.0], // C
    [220.0, 261.63, 329.63, 440.0, 329.63, 293.66, 329.63, 261.63], // Am
  ];
  private readonly bassRoots = [73.42, 58.27, 65.41, 55.0];

  start(sharedCtx: AudioContext): void {
    if (this.started) return;
    this.started = true;
    this.ctx = sharedCtx;

    this.masterGain = sharedCtx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.baseVolume;
    this.masterGain.connect(sharedCtx.destination);

    // Start procedural Arcane Duel BGM immediately with zero failed network probes.
    // Call loadCustomTrack('/audio/bgm.mp3') or open with ?bgm=custom when using a Google Flow / Lyria mp3.
    const params = new URLSearchParams(window.location.search);
    if (params.get('bgm') === 'custom') {
      void this.loadCustomTrack('/audio/bgm.mp3');
    } else {
      this.startProceduralLoop();
    }
  }

  async loadCustomTrack(url: string): Promise<void> {
    try {
      const audio = new Audio(url);
      audio.loop = true;
      audio.volume = this.muted ? 0 : 0.35;
      await audio.play();
      if (this.stepTimer !== null) {
        window.clearInterval(this.stepTimer);
        this.stepTimer = null;
      }
      this.externalAudio = audio;
    } catch {
      this.startProceduralLoop();
    }
  }

  private startProceduralLoop(): void {
    if (this.stepTimer !== null) return;
    // 122 BPM eighth notes (~246ms per step)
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

    // 1. Plucked arcane harp arpeggio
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

    // 2. Warm low bass pulse on downbeat & beat 4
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

    // 3. Duel war drum percussion (subtle in playground, driving in 1v1 duel)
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
   * Sidechain ducking: briefly drops BGM ~25% when heavy hit / clash / electric chain occurs.
   */
  duck(): void {
    if (this.muted) return;
    if (this.externalAudio) {
      this.externalAudio.volume = 0.18;
      window.setTimeout(() => {
        if (this.externalAudio && !this.muted) this.externalAudio.volume = 0.35;
      }, 320);
      return;
    }
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.baseVolume * 0.55, now);
    this.masterGain.gain.linearRampToValueAtTime(this.baseVolume, now + 0.36);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.externalAudio) {
      this.externalAudio.volume = muted ? 0 : 0.35;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : this.baseVolume, this.ctx.currentTime);
    }
  }
}
