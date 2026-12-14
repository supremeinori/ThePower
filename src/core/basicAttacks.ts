import type { BasicAttackId } from './types';

export interface BasicAttackSpec {
  id: BasicAttackId;
  name: string;
  subtitle: string;
  kind: 'melee_arc' | 'bolt';
  damage: number;
  combo3Multiplier: number;
  range: number;
  arcRad: number;
  windup: number;
  totalTime: number;
  cooldown: number;
  manaOnHit: number;
  knockback: number;
  pushesSurface: boolean;
  clearsSmallBolt: boolean;
  hitstopFrames: number;
  projectileSpeed?: number;
}

export const BASIC_ATTACKS: Record<BasicAttackId, BasicAttackSpec> = {
  arcane_slash: {
    id: 'arcane_slash',
    name: 'Arcane Slash',
    subtitle: 'Tebasan 3-hit jarak dekat cepat; hit ke-3 mendorong lebih kuat.',
    kind: 'melee_arc',
    damage: 9,
    combo3Multiplier: 1.45,
    range: 2.35,
    arcRad: Math.PI * 0.72,
    windup: 0.07,
    totalTime: 0.24,
    cooldown: 0.28,
    manaOnHit: 5,
    knockback: 3.4,
    pushesSurface: false,
    clearsSmallBolt: false,
    hitstopFrames: 2,
  },
  wand_bolt: {
    id: 'wand_bolt',
    name: 'Wand Bolt',
    subtitle: 'Proyektil cepat jarak menengah untuk poke & jaga hit combo.',
    kind: 'bolt',
    damage: 7,
    combo3Multiplier: 1.25,
    range: 11.5,
    arcRad: 0.25,
    windup: 0.06,
    totalTime: 0.22,
    cooldown: 0.30,
    manaOnHit: 4,
    knockback: 1.8,
    pushesSurface: false,
    clearsSmallBolt: false,
    hitstopFrames: 2,
    projectileSpeed: 21,
  },
  elemental_lash: {
    id: 'elemental_lash',
    name: 'Elemental Lash',
    subtitle: 'Sapuan cambuk lebar jarak menengah; bisa menggeser genangan/kabut.',
    kind: 'melee_arc',
    damage: 8,
    combo3Multiplier: 1.35,
    range: 3.3,
    arcRad: Math.PI * 0.62,
    windup: 0.10,
    totalTime: 0.30,
    cooldown: 0.36,
    manaOnHit: 5,
    knockback: 3.0,
    pushesSurface: true,
    clearsSmallBolt: false,
    hitstopFrames: 2,
  },
  pulse_palm: {
    id: 'pulse_palm',
    name: 'Pulse Palm',
    subtitle: 'Hantaman energi berat jarak dekat; menangkis bolt & dorongan tinggi.',
    kind: 'melee_arc',
    damage: 13,
    combo3Multiplier: 1.3,
    range: 2.05,
    arcRad: Math.PI * 0.52,
    windup: 0.15,
    totalTime: 0.36,
    cooldown: 0.44,
    manaOnHit: 6,
    knockback: 6.4,
    pushesSurface: true,
    clearsSmallBolt: true,
    hitstopFrames: 3,
  },
};

export const BASIC_ATTACK_LIST: BasicAttackId[] = [
  'arcane_slash',
  'wand_bolt',
  'elemental_lash',
  'pulse_palm',
];
