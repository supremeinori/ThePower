import type { CombatEvent, ElementId } from '../core/types';

/**
 * Zero-latency layered Web Audio combat SFX synthesizer.
 * Features:
 * - 3-layer impact sound (sub-bass thud + crisp transient + elemental tail)
 * - +/- 6% random pitch jitter to prevent machine-gun ear fatigue
 * - +1 semitone musical escalation per hit combo (up to +8 semitones)
 */
export class SfxSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;
  volume = 0.72;

  unlock(sharedCtx?: AudioContext): AudioContext {
    if (!this.ctx) {
      this.ctx = sharedCtx ?? new AudioContext();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private jitter(base: number): number {
    return base * (0.94 + Math.random() * 0.12);
  }

  handleEvent(ev: CombatEvent, onHeavyAudio?: () => void): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    switch (ev.type) {
      case 'hit':
        this.playImpact(ev.element, ev.isHeavy, ev.comboCount);
        if (ev.isHeavy) onHeavyAudio?.();
        break;
      case 'basic_swing':
        this.playSwing(ev.attackId, ev.comboStep);
        break;
      case 'cast_start':
        this.playCastWindup(ev.element, ev.castTime);
        break;
      case 'cast_release':
        this.playElementRelease(ev.element, ev.power);
        break;
      case 'clash':
        this.playClash();
        onHeavyAudio?.();
        break;
      case 'reaction':
        this.playReaction(ev.kind);
        if (ev.kind === 'conduct' || ev.kind === 'steam') onHeavyAudio?.();
        break;
      case 'low_mana':
        this.playFizzle();
        break;
      case 'evade_dash':
        this.playDashWhoosh();
        break;
      case 'guard_block':
        this.playGuardSound(ev.broken);
        if (ev.broken) onHeavyAudio?.();
        break;
      case 'round_end':
        this.playFinisherBoom();
        onHeavyAudio?.();
        break;
    }
  }

  private playImpact(element: ElementId | 'arcane', isHeavy: boolean, comboCount: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = this.volume * (isHeavy ? 0.52 : 0.36);
    master.connect(ctx.destination);

    // Layer 1: Sub-bass thud (chest punch)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    const startFreq = this.jitter(isHeavy ? 135 : 108);
    sub.frequency.setValueAtTime(startFreq, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + (isHeavy ? 0.19 : 0.11));
    subGain.gain.setValueAtTime(0.95, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.21 : 0.12));
    sub.connect(subGain).connect(master);
    sub.start(now);
    sub.stop(now + 0.22);

    // Layer 2: High-frequency transient snap/crunch
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(isHeavy ? 1400 : 2100);
      filter.Q.value = 1.6;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.65, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(filter).connect(nGain).connect(master);
      noise.start(now);
      noise.stop(now + 0.075);
    }

    // Layer 3: Combo pitch-escalating harmonic hit-confirm ping (+1 semitone per combo, cap +8)
    const semitoneSteps = Math.min(8, Math.max(0, comboCount - 1));
    const comboBase = element === 'ice' ? 660 : element === 'lightning' ? 740 : 440;
    const pingFreq = this.jitter(comboBase * Math.pow(2, semitoneSteps / 12));
    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(pingFreq, now);
    ping.frequency.exponentialRampToValueAtTime(pingFreq * 1.18, now + 0.09);
    pingGain.gain.setValueAtTime(0.28, now);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    ping.connect(pingGain).connect(master);
    ping.start(now);
    ping.stop(now + 0.14);
  }

  private playSwing(attackId: string, comboStep: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (!this.noiseBuffer) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const base = attackId === 'pulse_palm' ? 420 : attackId === 'wand_bolt' ? 1600 : 920;
    filter.frequency.setValueAtTime(this.jitter(base * (1 + comboStep * 0.14)), now);
    filter.frequency.exponentialRampToValueAtTime(base * 0.38, now + 0.11);
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.volume * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.13);
  }

  private playCastWindup(element: ElementId, castTime: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const dur = Math.min(0.45, Math.max(0.12, castTime * 0.85));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = element === 'lightning' ? 'sawtooth' : 'sine';
    const f0 = element === 'earth' ? 140 : element === 'ice' ? 520 : 280;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.85, now + dur);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume * 0.11, now + dur * 0.8);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playElementRelease(element: ElementId, power: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const amp = this.volume * (0.24 + (power / 50) * 0.14);

    if (element === 'fire' || element === 'wind') {
      if (!this.noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(element === 'fire' ? 680 : 1250, now);
      filter.frequency.exponentialRampToValueAtTime(element === 'fire' ? 190 : 420, now + 0.24);
      filter.Q.value = element === 'wind' ? 3.5 : 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.28);
      return;
    }

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (element === 'earth') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    } else if (element === 'water') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.22);
    } else if (element === 'ice') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    } else {
      // lightning
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    }

    g.gain.setValueAtTime(amp * 0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  private playClash(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const freqs = [520, 785, 1180];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.jitter(f), now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.24);
      g.gain.setValueAtTime(this.volume * 0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  private playReaction(kind: string): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    if (kind === 'steam') {
      if (!this.noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(this.volume * 0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      src.connect(hp).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.48);
    } else if (kind === 'conduct') {
      const notes = [660, 990, 1480];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const t = now + idx * 0.035;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.14);
        g.gain.setValueAtTime(this.volume * 0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(g).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.16);
      });
    } else if (kind === 'freeze') {
      const notes = [1046, 1318, 1760];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.04;
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(this.volume * 0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.23);
      });
    } else {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      g.gain.setValueAtTime(this.volume * 0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }

  private playFizzle(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);
    g.gain.setValueAtTime(this.volume * 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playDashWhoosh(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (!this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this.jitter(1400), now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    filter.Q.value = 2.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.volume * 0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.19);
  }

  private playGuardSound(broken: boolean): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (broken) {
      // Glassy crystalline shatter + bass drop
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.34);
      g.gain.setValueAtTime(this.volume * 0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    } else {
      // Crisp resonant arcane shield deflect chime
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.jitter(820), now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      g.gain.setValueAtTime(this.volume * 0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    }
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (broken ? 0.38 : 0.18));
  }

  private playFinisherBoom(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    g.gain.setValueAtTime(this.volume * 0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }
}
