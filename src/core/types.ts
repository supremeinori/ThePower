export interface Vec2 {
  x: number;
  z: number;
}

export type ElementId = 'water' | 'fire' | 'earth' | 'wind' | 'ice' | 'lightning';

export type MatterState = 'liquid' | 'solid' | 'gas';

export type ForceType = 'none' | 'push' | 'electric';

export interface ElementTags {
  temperature: -1 | 0 | 1 | 2;
  state: MatterState;
  conductive: boolean;
  force: ForceType;
}

export type DeliveryType = 'projectile' | 'zone' | 'wall' | 'dash' | 'nova';

export type BasicAttackId = 'arcane_slash' | 'wand_bolt' | 'elemental_lash' | 'pulse_palm';

export type SurfaceKind = 'water' | 'fire' | 'earth' | 'ice' | 'steam' | 'mud';

export interface SkillParams {
  power: number;      // 10 - 50
  scale: number;      // 0.7 - 1.8
  castTime: number;   // 0.15 - 1.2
  cooldown: number;   // 1.5 - 10.0
  duration: number;   // 0 - 6.0
  leavesSurface: boolean;
}

export interface SkillComputed {
  manaCost: number;
  isValid: boolean;
  errors: string[];
  roleTag: string;
}

export interface SkillBlueprint {
  id: string;
  name: string;
  delivery: DeliveryType;
  element: ElementId;
  tags: ElementTags;
  params: SkillParams;
  computed: SkillComputed;
}

export interface PlayerLoadout {
  basicAttack: BasicAttackId;
  skills: [SkillBlueprint, SkillBlueprint, SkillBlueprint];
}

export interface StatusMap {
  wet: number;
  burn: number;
  chill: number;
  shocked: number;
}

export interface CastState {
  slot: number;
  skill: SkillBlueprint;
  elapsed: number;
  total: number;
  target: Vec2;
  dir: Vec2;
  origin: Vec2;
}

export interface BasicAttackState {
  attackId: BasicAttackId;
  elapsed: number;
  windup: number;
  total: number;
  didTrigger: boolean;
  dir: Vec2;
  comboStep: 0 | 1 | 2;
}

export interface DashState {
  dir: Vec2;
  remaining: number;
  speed: number;
  element: ElementId;
  tags: ElementTags;
  power: number;
  scale: number;
  leavesSurface: boolean;
  duration: number;
  trailTimer: number;
  hitIds: Set<string>;
  isEvade?: boolean;
}

export type Team = 'player' | 'enemy';

export interface Entity {
  id: string;
  name: string;
  team: Team;
  kind: 'player' | 'dummy' | 'bot';
  pos: Vec2;
  vel: Vec2;
  facing: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  manaRegen: number;
  loadout: PlayerLoadout;
  cooldowns: [number, number, number];
  evadeCooldown: number;
  invulnTimer: number;
  guarding: boolean;
  guardGauge: number;
  maxGuard: number;
  guardBrokenTimer: number;
  cast: CastState | null;
  basic: BasicAttackState | null;
  basicCooldown: number;
  basicComboStep: 0 | 1 | 2;
  basicComboReset: number;
  dash: DashState | null;
  statuses: StatusMap;
  burnTickTimer: number;
  hitFlashFrames: number;
  hitFlashElement: ElementId | null;
  flinchTimer: number;
  flinchDir: Vec2;
  squashTimer: number;
  comboCount: number;
  comboTimer: number;
  maxComboRound: number;
}

export interface ActiveSpell {
  id: string;
  ownerId: string;
  team: Team;
  kind: 'projectile' | 'wall' | 'basic_bolt';
  element: ElementId;
  tags: ElementTags;
  pos: Vec2;
  vel: Vec2;
  dir: Vec2;
  radius: number;
  width: number; // for wall segment length
  power: number;
  initialPower: number;
  manaPower: number;
  ttl: number;
  maxTtl: number;
  scale: number;
  leavesSurface: boolean;
  surfaceDuration: number;
  hitIds: Set<string>;
}

export interface SurfaceObject {
  id: string;
  ownerId: string;
  team: Team;
  kind: SurfaceKind;
  tags: ElementTags;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  power: number;
  ttl: number;
  maxTtl: number;
  tickTimer: number;
  electrifiedTimer: number;
  electrifiedTick: number;
}

export type ReactionKind =
  | 'steam'
  | 'freeze'
  | 'melt'
  | 'mud'
  | 'conduct'
  | 'fan_flame'
  | 'push_liquid'
  | 'solid_block';

export type CombatEvent =
  | {
      type: 'hit';
      targetId: string;
      attackerId: string;
      attackerTeam: Team;
      pos: Vec2;
      dir: Vec2;
      damage: number;
      element: ElementId | 'arcane';
      isHeavy: boolean;
      isBasic: boolean;
      comboCount: number;
      hitstopFrames: number;
    }
  | {
      type: 'clash';
      pos: Vec2;
      winnerTeam: Team | 'tie';
      remainingPower: number;
      aElement: ElementId;
      bElement: ElementId;
    }
  | {
      type: 'reaction';
      pos: Vec2;
      kind: ReactionKind;
      label: string;
      radius: number;
      chainPoints?: Vec2[];
    }
  | {
      type: 'cast_start';
      entityId: string;
      team: Team;
      delivery: DeliveryType;
      element: ElementId;
      pos: Vec2;
      target: Vec2;
      castTime: number;
    }
  | {
      type: 'cast_release';
      entityId: string;
      team: Team;
      delivery: DeliveryType;
      element: ElementId;
      pos: Vec2;
      dir: Vec2;
      power: number;
      scale: number;
    }
  | {
      type: 'basic_swing';
      entityId: string;
      team: Team;
      attackId: BasicAttackId;
      pos: Vec2;
      dir: Vec2;
      comboStep: 0 | 1 | 2;
      range: number;
      arcRad: number;
    }
  | {
      type: 'low_mana';
      entityId: string;
      pos: Vec2;
      reason: 'mana' | 'cooldown';
    }
  | {
      type: 'evade_dash';
      entityId: string;
      team: Team;
      pos: Vec2;
      dir: Vec2;
    }
  | {
      type: 'guard_block';
      targetId: string;
      pos: Vec2;
      guardRemaining: number;
      broken: boolean;
    }
  | {
      type: 'round_end';
      winnerTeam: Team;
      pos: Vec2;
    };

export type GameMode = 'playground' | 'duel';

export interface MatchState {
  mode: GameMode;
  phase: 'playing' | 'scouting' | 'round_over' | 'match_over';
  round: number;
  playerWins: number;
  enemyWins: number;
  phaseTimer: number;
  topReactionLabel: string;
  dummyAutoFire: boolean;
  dummyFireTimer: number;
}
