import type { Vec2 } from './types';

export type BufferedAction =
  | { kind: 'basic'; target: Vec2; expiresAt: number }
  | { kind: 'skill'; slot: 0 | 1 | 2; target: Vec2; expiresAt: number }
  | { kind: 'evade'; dir: Vec2; expiresAt: number };

export class InputBuffer {
  private pending: BufferedAction | null = null;
  private readonly windowSec: number;

  constructor(windowSec = 0.12) {
    this.windowSec = windowSec;
  }

  pushBasic(now: number, target: Vec2): void {
    this.pending = { kind: 'basic', target: { ...target }, expiresAt: now + this.windowSec };
  }

  pushSkill(now: number, slot: 0 | 1 | 2, target: Vec2): void {
    this.pending = { kind: 'skill', slot, target: { ...target }, expiresAt: now + this.windowSec };
  }

  pushEvade(now: number, dir: Vec2): void {
    this.pending = { kind: 'evade', dir: { ...dir }, expiresAt: now + this.windowSec };
  }

  peek(now: number): BufferedAction | null {
    if (!this.pending) return null;
    if (now > this.pending.expiresAt) {
      this.pending = null;
      return null;
    }
    return this.pending;
  }

  consume(): void {
    this.pending = null;
  }

  clear(): void {
    this.pending = null;
  }
}
