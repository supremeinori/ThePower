import { BASIC_ATTACKS } from './basicAttacks';
import { BotAI } from './botAI';
import { elementToSurfaceKind, getSurfaceTags } from './elements';
import { InputBuffer } from './inputBuffer';
import { cloneLoadout, PRESET_LOADOUTS } from './presets';
import {
  dist,
  normalize,
  pointToWallDist,
  reactTagsWithSurface,
  resolveSpellClash,
  triggerElectricChain,
} from './reactionEngine';
import type {
  ActiveSpell,
  CombatEvent,
  ElementId,
  Entity,
  GameMode,
  MatchState,
  PlayerLoadout,
  SkillBlueprint,
  SurfaceKind,
  SurfaceObject,
  Team,
  Vec2,
} from './types';

export const ARENA_RADIUS = 13.5;
export const EVADE_DASH_MANA_COST = 2;
const COMBO_WINDOW_SEC = 2.2;

export class WorldSimulation {
  entities: Entity[] = [];
  spells: ActiveSpell[] = [];
  surfaces: SurfaceObject[] = [];
  events: CombatEvent[] = [];
  match: MatchState;

  simTime = 0;
  hitstopFrames = 0;
  slowMoTimer = 0;
  slowMoScale = 1;

  private idSeq = 1;
  private readonly botAI = new BotAI();
  readonly playerInputBuffer = new InputBuffer(0.12);
  private playerSavedLoadout: PlayerLoadout;
  private botPresetIndex = 1;

  constructor(initialLoadout?: PlayerLoadout) {
    this.playerSavedLoadout = cloneLoadout(initialLoadout ?? PRESET_LOADOUTS[0].loadout);
    this.match = {
      mode: 'playground',
      phase: 'playing',
      round: 1,
      playerWins: 0,
      enemyWins: 0,
      phaseTimer: 0,
      topReactionLabel: '',
      dummyAutoFire: false,
      dummyFireTimer: 2.0,
    };
    this.setupMode('playground');
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.idSeq++}`;
  }

  getPlayer(): Entity {
    return this.entities[0];
  }

  getEnemy(): Entity {
    return this.entities[1];
  }

  setPlayerLoadout(loadout: PlayerLoadout): void {
    this.playerSavedLoadout = cloneLoadout(loadout);
    const p = this.getPlayer();
    if (p) {
      p.loadout = cloneLoadout(loadout);
      p.cast = null;
    }
  }

  setupMode(mode: GameMode, botPresetIdx?: number): void {
    if (typeof botPresetIdx === 'number') {
      this.botPresetIndex = botPresetIdx % PRESET_LOADOUTS.length;
    }
    this.spells = [];
    this.surfaces = [];
    this.events = [];
    this.hitstopFrames = 0;
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.playerInputBuffer.clear();

    const player = this.createEntity({
      id: 'player',
      name: 'Archmage',
      team: 'player',
      kind: 'player',
      pos: { x: -5.5, z: 0 },
      facing: { x: 1, z: 0 },
      loadout: cloneLoadout(this.playerSavedLoadout),
      maxHp: 220,
    });

    const botLoadout = cloneLoadout(PRESET_LOADOUTS[this.botPresetIndex].loadout);
    const enemy = this.createEntity({
      id: mode === 'duel' ? 'bot' : 'dummy',
      name: mode === 'duel' ? `Rival (${PRESET_LOADOUTS[this.botPresetIndex].label})` : 'Training Dummy',
      team: 'enemy',
      kind: mode === 'duel' ? 'bot' : 'dummy',
      pos: { x: 5.5, z: 0 },
      facing: { x: -1, z: 0 },
      loadout: botLoadout,
      maxHp: mode === 'duel' ? 220 : 9999,
    });

    this.entities = [player, enemy];

    this.match = {
      mode,
      phase: mode === 'duel' ? 'scouting' : 'playing',
      round: 1,
      playerWins: 0,
      enemyWins: 0,
      phaseTimer: mode === 'duel' ? 5.0 : 0,
      topReactionLabel: '',
      dummyAutoFire: this.match?.dummyAutoFire ?? false,
      dummyFireTimer: 2.0,
    };
  }

  startNextRound(): void {
    this.spells = [];
    this.surfaces = [];
    this.hitstopFrames = 0;
    this.slowMoTimer = 0;
    this.slowMoScale = 1;
    this.playerInputBuffer.clear();

    const p = this.getPlayer();
    const e = this.getEnemy();
    this.resetEntityForRound(p, { x: -5.5, z: 0 }, { x: 1, z: 0 });
    this.resetEntityForRound(e, { x: 5.5, z: 0 }, { x: -1, z: 0 });

    this.match.phase = 'playing';
    this.match.phaseTimer = 0;
    this.match.topReactionLabel = '';
  }

  skipScouting(): void {
    if (this.match.phase === 'scouting') {
      this.match.phase = 'playing';
      this.match.phaseTimer = 0;
    }
  }

  clearArena(): void {
    this.spells = [];
    this.surfaces = [];
    const e = this.getEnemy();
    if (e && e.kind === 'dummy') {
      e.hp = e.maxHp;
      e.pos = { x: 5.5, z: 0 };
      e.vel = { x: 0, z: 0 };
      e.statuses = { wet: 0, burn: 0, chill: 0, shocked: 0 };
    }
    const p = this.getPlayer();
    if (p) {
      p.mana = p.maxMana;
      p.cooldowns = [0, 0, 0];
      p.evadeCooldown = 0;
    }
  }

  /**
   * Direct quick-cast for Playground Lab buttons (bypasses slots so user can test all 6 elements instantly)
   */
  castAdhocSkill(entity: Entity, skill: SkillBlueprint, target: Vec2): void {
    if (this.match.phase !== 'playing') return;
    entity.cast = {
      slot: -1,
      skill,
      elapsed: 0,
      total: skill.params.castTime,
      target: this.clampToArena(target),
      dir: normalize({ x: target.x - entity.pos.x, z: target.z - entity.pos.z }),
      origin: { ...entity.pos },
    };
    entity.facing = { ...entity.cast.dir };
    this.events.push({
      type: 'cast_start',
      entityId: entity.id,
      team: entity.team,
      delivery: skill.delivery,
      element: skill.element,
      pos: { ...entity.pos },
      target: { ...entity.cast.target },
      castTime: skill.params.castTime,
    });
  }

  queuePlayerBasic(target: Vec2): void {
    this.playerInputBuffer.pushBasic(this.simTime, target);
  }

  queuePlayerSkill(slot: 0 | 1 | 2, target: Vec2): void {
    this.playerInputBuffer.pushSkill(this.simTime, slot, target);
  }

  queuePlayerEvadeDash(dir: Vec2): void {
    this.playerInputBuffer.pushEvade(this.simTime, dir);
  }

  step(rawDt: number, playerMoveInput: Vec2, playerAimTarget: Vec2, playerGuarding = false): CombatEvent[] {
    this.events = [];

    // Hitstop freezes simulation while keeping visual camera/particles alive in render loop
    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      for (const ent of this.entities) {
        if (ent.hitFlashFrames > 0) ent.hitFlashFrames--;
      }
      return this.events;
    }

    // Round-winning slow motion
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      if (this.slowMoTimer <= 0) this.slowMoScale = 1;
    }
    const dt = rawDt * this.slowMoScale;
    this.simTime += dt;

    // Match phase timers
    if (this.match.phase === 'scouting') {
      this.match.phaseTimer -= rawDt;
      if (this.match.phaseTimer <= 0) {
        this.match.phase = 'playing';
        this.match.phaseTimer = 0;
      }
      return this.events;
    }
    if (this.match.phase === 'round_over') {
      this.match.phaseTimer -= rawDt;
      if (this.match.phaseTimer <= 0) {
        this.match.round++;
        this.startNextRound();
      }
      return this.events;
    }
    if (this.match.phase === 'match_over') {
      return this.events;
    }

    const player = this.getPlayer();
    const enemy = this.getEnemy();

    // Arcane Guard (RMB): active when holding guard and not locked in another action
    player.guarding =
      playerGuarding &&
      !player.cast &&
      !player.basic &&
      !player.dash &&
      player.guardBrokenTimer <= 0 &&
      player.guardGauge > 2 &&
      player.statuses.shocked <= 0;

    // Face locked target smoothly when idle or guarding
    if (!player.cast && !player.basic && !player.dash) {
      const aimDir = { x: playerAimTarget.x - player.pos.x, z: playerAimTarget.z - player.pos.z };
      if (Math.hypot(aimDir.x, aimDir.z) > 0.15) {
        player.facing = normalize(aimDir);
      }
    }

    // Consume buffered player input (120ms window + Dash Cancel priority!)
    this.processPlayerBuffer(player);

    // Move player
    this.updateEntityMovement(player, playerMoveInput, dt);

    // Enemy behavior
    if (enemy.kind === 'bot') {
      const decision = this.botAI.update(dt, enemy, player, this.spells, this.surfaces);
      enemy.guarding =
        decision.guard &&
        !enemy.cast &&
        !enemy.basic &&
        !enemy.dash &&
        enemy.guardBrokenTimer <= 0 &&
        enemy.guardGauge > 2 &&
        enemy.statuses.shocked <= 0;
      if (!enemy.cast && !enemy.basic && !enemy.dash) {
        enemy.facing = normalize({
          x: decision.aimTarget.x - enemy.pos.x,
          z: decision.aimTarget.z - enemy.pos.z,
        });
      }
      if (!enemy.guarding) {
        if (decision.castSlot !== null) {
          this.tryStartSkill(enemy, decision.castSlot, decision.aimTarget);
        } else if (decision.basicAttack) {
          this.tryStartBasic(enemy, decision.aimTarget);
        }
      }
      this.updateEntityMovement(enemy, decision.moveDir, dt);
    } else if (enemy.kind === 'dummy') {
      this.updateEntityMovement(enemy, { x: 0, z: 0 }, dt);
      // Dummy auto-heals quickly after combo drops so player can keep testing
      if (enemy.hp < enemy.maxHp && player.comboTimer <= 0) {
        enemy.hp = Math.min(enemy.maxHp, enemy.hp + 120 * dt);
      }
      // Optional Dummy Counter-Fire to test Spell Clash & Wall blocking!
      if (this.match.dummyAutoFire) {
        this.match.dummyFireTimer -= dt;
        if (this.match.dummyFireTimer <= 0) {
          this.match.dummyFireTimer = 2.6;
          const fireDir = normalize({ x: player.pos.x - enemy.pos.x, z: player.pos.z - enemy.pos.z });
          enemy.facing = fireDir;
          this.spawnProjectileSpell(
            enemy,
            enemy.loadout.skills[0].element === 'water' ? 'fire' : 'water',
            22,
            1.1,
            28,
            fireDir,
            true,
            3.5
          );
        }
      }
    }

    // Visual timers: decrement hitFlashFrames at start of frame so hits inflicted this tick keep full 2 frames!
    for (const ent of this.entities) {
      if (ent.hitFlashFrames > 0) ent.hitFlashFrames--;
    }

    // Update entities (regen, cooldowns, cast progress, basic attack, dash, statuses)
    for (const ent of this.entities) {
      this.updateEntitySystems(ent, dt);
    }

    // Update active spells & resolve Spell Clash + Wall + Surface + Entity hits
    this.updateSpells(dt);

    // Update surfaces (motion, sliding friction, burn/electric ticks, TTL)
    this.updateSurfaces(dt);

    // Check duel win condition
    if (this.match.mode === 'duel' && this.match.phase === 'playing') {
      if (enemy.hp <= 0 || player.hp <= 0) {
        const winnerTeam: Team = enemy.hp <= 0 ? 'player' : 'enemy';
        const loserPos = enemy.hp <= 0 ? enemy.pos : player.pos;
        if (winnerTeam === 'player') this.match.playerWins++;
        else this.match.enemyWins++;

        this.slowMoTimer = 0.45;
        this.slowMoScale = 0.25;
        this.events.push({ type: 'round_end', winnerTeam, pos: { ...loserPos } });

        if (this.match.playerWins >= 2 || this.match.enemyWins >= 2) {
          this.match.phase = 'match_over';
          this.match.phaseTimer = 0;
        } else {
          this.match.phase = 'round_over';
          this.match.phaseTimer = 2.8;
        }
      }
    }

    // Track notable reaction for post-round recap
    for (const ev of this.events) {
      if (ev.type === 'reaction' && ev.kind !== 'solid_block') {
        this.match.topReactionLabel = ev.label;
      }
    }

    return this.events;
  }

  private processPlayerBuffer(player: Entity): void {
    const buffered = this.playerInputBuffer.peek(this.simTime);
    if (!buffered) return;

    if (buffered.kind === 'evade') {
      if (!player.dash && player.statuses.shocked <= 0 && player.guardBrokenTimer <= 0) {
        if (player.mana >= EVADE_DASH_MANA_COST) {
          // Spacebar Evade Dash has no cooldown, costs 2 Mana, and cancels basic/cast/guard for snappy dodge feel
          player.mana = Math.max(0, player.mana - EVADE_DASH_MANA_COST);
          player.basic = null;
          player.cast = null;
          player.guarding = false;
          this.startEvadeDash(player, buffered.dir);
        } else {
          this.events.push({ type: 'low_mana', entityId: player.id, pos: { ...player.pos }, reason: 'mana' });
        }
        this.playerInputBuffer.consume();
      }
      return;
    }

    if (buffered.kind === 'skill') {
      const skill = player.loadout.skills[buffered.slot];
      // Dash Cancel Priority: a Dash skill can cancel Basic Attack recovery!
      const canDashCancel =
        skill.delivery === 'dash' &&
        player.basic !== null &&
        player.basic.didTrigger &&
        !player.cast &&
        !player.dash;

      if (canDashCancel) {
        player.basic = null;
      }
      if (!player.cast && !player.basic && !player.dash && player.statuses.shocked <= 0 && player.guardBrokenTimer <= 0) {
        player.guarding = false;
        this.tryStartSkill(player, buffered.slot, buffered.target);
        this.playerInputBuffer.consume();
      }
    } else if (buffered.kind === 'basic') {
      if (
        !player.cast &&
        !player.basic &&
        !player.dash &&
        player.basicCooldown <= 0 &&
        player.statuses.shocked <= 0 &&
        player.guardBrokenTimer <= 0
      ) {
        player.guarding = false;
        this.tryStartBasic(player, buffered.target);
        this.playerInputBuffer.consume();
      }
    }
  }

  private startEvadeDash(entity: Entity, rawDir: Vec2): void {
    const dir = Math.hypot(rawDir.x, rawDir.z) > 0.05 ? normalize(rawDir) : { ...entity.facing };
    entity.facing = dir;
    entity.evadeCooldown = 0;
    entity.invulnTimer = 0.17;
    entity.dash = {
      dir,
      remaining: 0.18,
      speed: 24.0,
      element: 'wind',
      tags: { temperature: 0, state: 'gas', conductive: false, force: 'none' },
      power: 0,
      scale: 1,
      leavesSurface: false,
      duration: 0,
      trailTimer: 0,
      hitIds: new Set(),
      isEvade: true,
    };
    this.events.push({
      type: 'evade_dash',
      entityId: entity.id,
      team: entity.team,
      pos: { ...entity.pos },
      dir,
    });
  }

  private tryStartBasic(entity: Entity, target: Vec2): void {
    const spec = BASIC_ATTACKS[entity.loadout.basicAttack];
    const dir = normalize({ x: target.x - entity.pos.x, z: target.z - entity.pos.z });
    entity.facing = dir;

    // Storm-style Soft Homing Lunge: melee attacks step smoothly forward toward locked target!
    if (spec.kind === 'melee_arc') {
      const d = dist(entity.pos, target);
      if (d > 1.35 && d <= 5.4) {
        const lungeSpeed = Math.min(11.5, (d - 1.0) * 3.6);
        entity.vel.x += dir.x * lungeSpeed;
        entity.vel.z += dir.z * lungeSpeed;
      }
    }

    entity.basic = {
      attackId: spec.id,
      elapsed: 0,
      windup: spec.windup,
      total: spec.totalTime,
      didTrigger: false,
      dir,
      comboStep: entity.basicComboStep,
    };
    entity.basicCooldown = spec.cooldown;
    entity.basicComboReset = 1.1;
  }

  private tryStartSkill(entity: Entity, slot: 0 | 1 | 2, target: Vec2): void {
    const skill = entity.loadout.skills[slot];
    if (!skill.computed.isValid) return;

    if (entity.cooldowns[slot] > 0) {
      if (entity.team === 'player') {
        this.events.push({ type: 'low_mana', entityId: entity.id, pos: { ...entity.pos }, reason: 'cooldown' });
      }
      return;
    }
    if (entity.mana < skill.computed.manaCost) {
      if (entity.team === 'player') {
        this.events.push({ type: 'low_mana', entityId: entity.id, pos: { ...entity.pos }, reason: 'mana' });
      }
      return;
    }

    const clampedTarget = this.clampToArena(target);
    const dir = normalize({ x: clampedTarget.x - entity.pos.x, z: clampedTarget.z - entity.pos.z });
    entity.facing = dir;
    entity.cast = {
      slot,
      skill,
      elapsed: 0,
      total: skill.params.castTime,
      target: clampedTarget,
      dir,
      origin: { ...entity.pos },
    };

    this.events.push({
      type: 'cast_start',
      entityId: entity.id,
      team: entity.team,
      delivery: skill.delivery,
      element: skill.element,
      pos: { ...entity.pos },
      target: clampedTarget,
      castTime: skill.params.castTime,
    });
  }

  private updateEntityMovement(entity: Entity, inputDir: Vec2, dt: number): void {
    const onIce = this.surfaces.some(
      (s) => s.kind === 'ice' && dist(entity.pos, s.pos) <= s.radius + entity.radius * 0.4
    );
    const onMud = this.surfaces.some(
      (s) => s.kind === 'mud' && dist(entity.pos, s.pos) <= s.radius + entity.radius * 0.4
    );

    if (entity.dash) {
      entity.pos.x += entity.dash.dir.x * entity.dash.speed * dt;
      entity.pos.z += entity.dash.dir.z * entity.dash.speed * dt;
    } else {
      let speed = 6.8;
      if (entity.guarding) speed *= 0.28;
      if (entity.cast) speed *= 0.35;
      if (entity.basic) speed *= 0.55;
      if (onMud) speed *= 0.52;
      if (entity.statuses.chill > 0) speed *= 0.68;
      if (entity.statuses.shocked > 0 || entity.guardBrokenTimer > 0) speed = 0;

      const hasInput = Math.hypot(inputDir.x, inputDir.z) > 0.05;
      const desiredVx = hasInput ? inputDir.x * speed : 0;
      const desiredVz = hasInput ? inputDir.z * speed : 0;

      // Ice floor reduces friction significantly so movement slides!
      const accel = onIce ? 2.4 : 16.0;
      const blend = Math.min(1, accel * dt);
      entity.vel.x += (desiredVx - entity.vel.x) * blend;
      entity.vel.z += (desiredVz - entity.vel.z) * blend;

      entity.pos.x += entity.vel.x * dt;
      entity.pos.z += entity.vel.z * dt;
    }

    // Solid Wall physical blocking
    for (const sp of this.spells) {
      if (sp.kind !== 'wall' || sp.tags.state !== 'solid') continue;
      const d = pointToWallDist(entity.pos, sp.pos, sp.dir, sp.width);
      const minSep = entity.radius + 0.38;
      if (d < minSep) {
        const side =
          (entity.pos.x - sp.pos.x) * sp.dir.x + (entity.pos.z - sp.pos.z) * sp.dir.z >= 0 ? 1 : -1;
        const push = minSep - d;
        entity.pos.x += sp.dir.x * side * push;
        entity.pos.z += sp.dir.z * side * push;
      }
    }

    // Clamp inside circular arena
    const clamped = this.clampToArena(entity.pos, entity.radius);
    entity.pos.x = clamped.x;
    entity.pos.z = clamped.z;
  }

  private updateEntitySystems(entity: Entity, dt: number): void {
    // Mana regen (faster in playground so testing feels effortless)
    const regenRate = this.match.mode === 'playground' ? entity.manaRegen * 2.1 : entity.manaRegen;
    entity.mana = Math.min(entity.maxMana, entity.mana + regenRate * dt);

    // Cooldowns
    for (let i = 0; i < 3; i++) {
      if (entity.cooldowns[i] > 0) entity.cooldowns[i] = Math.max(0, entity.cooldowns[i] - dt);
    }
    if (entity.evadeCooldown > 0) entity.evadeCooldown = Math.max(0, entity.evadeCooldown - dt);
    if (entity.invulnTimer > 0) entity.invulnTimer = Math.max(0, entity.invulnTimer - dt);
    if (entity.guardBrokenTimer > 0) entity.guardBrokenTimer = Math.max(0, entity.guardBrokenTimer - dt);
    if (!entity.guarding && entity.guardBrokenTimer <= 0 && entity.guardGauge < entity.maxGuard) {
      entity.guardGauge = Math.min(entity.maxGuard, entity.guardGauge + 22 * dt);
    }
    if (entity.basicCooldown > 0) entity.basicCooldown = Math.max(0, entity.basicCooldown - dt);
    if (entity.basicComboReset > 0) {
      entity.basicComboReset -= dt;
      if (entity.basicComboReset <= 0) entity.basicComboStep = 0;
    }

    // Combo timer decay
    if (entity.comboTimer > 0) {
      entity.comboTimer -= dt;
      if (entity.comboTimer <= 0) entity.comboCount = 0;
    }

    // Visual timers
    if (entity.flinchTimer > 0) entity.flinchTimer = Math.max(0, entity.flinchTimer - dt);
    if (entity.squashTimer > 0) entity.squashTimer = Math.max(0, entity.squashTimer - dt);

    // Status timers
    if (entity.statuses.wet > 0) entity.statuses.wet = Math.max(0, entity.statuses.wet - dt);
    if (entity.statuses.chill > 0) entity.statuses.chill = Math.max(0, entity.statuses.chill - dt);
    if (entity.statuses.shocked > 0) entity.statuses.shocked = Math.max(0, entity.statuses.shocked - dt);
    if (entity.statuses.burn > 0) {
      entity.statuses.burn = Math.max(0, entity.statuses.burn - dt);
      entity.burnTickTimer -= dt;
      if (entity.burnTickTimer <= 0) {
        entity.burnTickTimer = 0.65;
        entity.hp = Math.max(0, entity.hp - 4);
      }
    }

    // Basic Attack execution
    if (entity.basic) {
      entity.basic.elapsed += dt;
      if (!entity.basic.didTrigger && entity.basic.elapsed >= entity.basic.windup) {
        entity.basic.didTrigger = true;
        this.executeBasicAttack(entity, entity.basic);
        entity.basicComboStep = ((entity.basicComboStep + 1) % 3) as 0 | 1 | 2;
      }
      if (entity.basic.elapsed >= entity.basic.total) {
        entity.basic = null;
      }
    }

    // Dash state
    if (entity.dash) {
      entity.dash.remaining -= dt;
      entity.dash.trailTimer -= dt;
      if (entity.dash.leavesSurface && entity.dash.trailTimer <= 0) {
        entity.dash.trailTimer = 0.085;
        const surfKind = elementToSurfaceKind(entity.dash.element);
        if (surfKind) {
          this.spawnSurface({
            ownerId: entity.id,
            team: entity.team,
            kind: surfKind,
            pos: { ...entity.pos },
            radius: 1.05 * entity.dash.scale,
            power: Math.round(entity.dash.power * 0.4),
            duration: Math.max(2.5, entity.dash.duration),
          });
        }
      }
      // Dash contact damage & surface interaction (skip for pure evade dash)
      if (!entity.dash.isEvade) {
        for (const target of this.entities) {
          if (target.team === entity.team || entity.dash.hitIds.has(target.id)) continue;
          if (dist(entity.pos, target.pos) <= entity.radius + target.radius + 0.5 * entity.dash.scale) {
            entity.dash.hitIds.add(target.id);
            this.applyElementalHit(
              target,
              entity,
              entity.dash.element,
              entity.dash.tags,
              entity.dash.power,
              entity.dash.dir,
              false
            );
          }
        }
        for (const surf of this.surfaces) {
          if (dist(entity.pos, surf.pos) <= surf.radius + entity.radius + 0.6) {
            reactTagsWithSurface(
              entity.dash.tags,
              entity.dash.dir,
              entity.id,
              entity.team,
              entity.dash.power,
              surf,
              this.makeReactionCtx()
            );
          }
        }
      }
      if (entity.dash.remaining <= 0) {
        entity.dash = null;
      }
    }

    // Skill cast completion
    if (entity.cast) {
      entity.cast.elapsed += dt;
      if (entity.cast.elapsed >= entity.cast.total) {
        const cast = entity.cast;
        entity.cast = null;
        this.releaseSkill(entity, cast.slot, cast.skill, cast.target, cast.dir);
      }
    }
  }

  private executeBasicAttack(attacker: Entity, state: NonNullable<Entity['basic']>): void {
    const spec = BASIC_ATTACKS[state.attackId];
    const isThirdHit = state.comboStep === 2;
    const damage = Math.round(spec.damage * (isThirdHit ? spec.combo3Multiplier : 1));
    const knockback = spec.knockback * (isThirdHit ? 1.55 : 1);

    this.events.push({
      type: 'basic_swing',
      entityId: attacker.id,
      team: attacker.team,
      attackId: spec.id,
      pos: { ...attacker.pos },
      dir: { ...state.dir },
      comboStep: state.comboStep,
      range: spec.range,
      arcRad: spec.arcRad,
    });

    if (spec.kind === 'bolt') {
      const speed = spec.projectileSpeed ?? 21;
      this.spells.push({
        id: this.nextId('bolt'),
        ownerId: attacker.id,
        team: attacker.team,
        kind: 'basic_bolt',
        element: attacker.loadout.skills[0].element,
        tags: { temperature: 0, state: 'gas', conductive: false, force: 'none' },
        pos: {
          x: attacker.pos.x + state.dir.x * (attacker.radius + 0.35),
          z: attacker.pos.z + state.dir.z * (attacker.radius + 0.35),
        },
        vel: { x: state.dir.x * speed, z: state.dir.z * speed },
        dir: { ...state.dir },
        radius: 0.28,
        width: 0,
        power: damage,
        initialPower: damage,
        manaPower: 8,
        ttl: spec.range / speed,
        maxTtl: spec.range / speed,
        scale: 0.75,
        leavesSurface: false,
        surfaceDuration: 0,
        hitIds: new Set(),
      });
      return;
    }

    // Melee arc hit detection
    const halfArc = spec.arcRad * 0.5;
    for (const target of this.entities) {
      if (target.team === attacker.team) continue;
      const d = dist(attacker.pos, target.pos);
      if (d > spec.range + target.radius) continue;
      const toT = normalize({ x: target.pos.x - attacker.pos.x, z: target.pos.z - attacker.pos.z });
      const dot = toT.x * state.dir.x + toT.z * state.dir.z;
      if (dot >= Math.cos(halfArc) || d < attacker.radius + target.radius + 0.3) {
        attacker.mana = Math.min(attacker.maxMana, attacker.mana + spec.manaOnHit);
        this.applyDamage({
          target,
          attackerId: attacker.id,
          attackerTeam: attacker.team,
          damage,
          dir: toT,
          element: 'arcane',
          isHeavy: isThirdHit || spec.id === 'pulse_palm',
          isBasic: true,
          hitstopFrames: isThirdHit ? spec.hitstopFrames + 1 : spec.hitstopFrames,
          knockback,
        });
      }
    }

    // Pulse Palm clears small opposing bolts
    if (spec.clearsSmallBolt) {
      for (const sp of this.spells) {
        if (sp.team === attacker.team || sp.kind === 'wall') continue;
        if (dist(attacker.pos, sp.pos) <= spec.range + sp.radius && sp.manaPower <= 16) {
          sp.ttl = 0;
          this.events.push({
            type: 'clash',
            pos: { ...sp.pos },
            winnerTeam: attacker.team,
            remainingPower: 10,
            aElement: 'wind',
            bElement: sp.element,
          });
        }
      }
    }

    // Elemental Lash & Pulse Palm push nearby liquid/gas surfaces slightly!
    if (spec.pushesSurface) {
      for (const surf of this.surfaces) {
        if (dist(attacker.pos, surf.pos) <= spec.range + surf.radius) {
          if (surf.tags.state !== 'solid') {
            surf.vel.x += state.dir.x * 4.0;
            surf.vel.z += state.dir.z * 4.0;
          }
        }
      }
    }
  }

  private releaseSkill(
    caster: Entity,
    slot: number,
    skill: SkillBlueprint,
    target: Vec2,
    dir: Vec2
  ): void {
    if (slot >= 0) {
      if (caster.mana < skill.computed.manaCost) return;
      caster.mana = Math.max(0, caster.mana - skill.computed.manaCost);
      caster.cooldowns[slot] = skill.params.cooldown;
    }

    this.events.push({
      type: 'cast_release',
      entityId: caster.id,
      team: caster.team,
      delivery: skill.delivery,
      element: skill.element,
      pos: { ...caster.pos },
      dir: { ...dir },
      power: skill.params.power,
      scale: skill.params.scale,
    });

    const p = skill.params;
    const manaPower = skill.computed.manaCost;

    switch (skill.delivery) {
      case 'projectile': {
        this.spawnProjectileSpell(
          caster,
          skill.element,
          p.power,
          p.scale,
          manaPower,
          dir,
          p.leavesSurface,
          p.duration
        );
        break;
      }

      case 'zone': {
        const radius = 2.0 * p.scale;
        const maxRange = 10.5;
        const rawDist = dist(caster.pos, target);
        const zonePos =
          rawDist > maxRange
            ? { x: caster.pos.x + dir.x * maxRange, z: caster.pos.z + dir.z * maxRange }
            : { ...target };

        // Instant burst damage inside zone
        for (const ent of this.entities) {
          if (ent.team === caster.team) continue;
          if (dist(zonePos, ent.pos) <= radius + ent.radius) {
            const pushDir = normalize({ x: ent.pos.x - zonePos.x, z: ent.pos.z - zonePos.z });
            this.applyElementalHit(ent, caster, skill.element, skill.tags, p.power, pushDir, p.power >= 35);
          }
        }

        // React with existing surfaces inside zone
        const ctx = this.makeReactionCtx();
        for (const surf of [...this.surfaces]) {
          if (dist(zonePos, surf.pos) <= radius + surf.radius) {
            reactTagsWithSurface(skill.tags, dir, caster.id, caster.team, p.power, surf, ctx);
          }
        }

        // Spawn persistent surface if element forms one
        const surfKind = elementToSurfaceKind(skill.element);
        if (surfKind) {
          this.spawnSurface({
            ownerId: caster.id,
            team: caster.team,
            kind: surfKind,
            pos: zonePos,
            radius,
            power: Math.round(p.power * 0.45),
            duration: Math.max(2.5, p.duration),
          });
        }
        break;
      }

      case 'wall': {
        const wallDist = Math.min(4.8, Math.max(2.0, dist(caster.pos, target)));
        const wallPos = this.clampToArena({
          x: caster.pos.x + dir.x * wallDist,
          z: caster.pos.z + dir.z * wallDist,
        });
        const wallWidth = 3.2 * p.scale;
        const wallDur = Math.max(2.5, p.duration);

        this.spells.push({
          id: this.nextId('wall'),
          ownerId: caster.id,
          team: caster.team,
          kind: 'wall',
          element: skill.element,
          tags: { ...skill.tags },
          pos: wallPos,
          vel: { x: 0, z: 0 },
          dir: { ...dir },
          radius: 0.45,
          width: wallWidth,
          power: p.power,
          initialPower: p.power,
          manaPower: manaPower * 1.15,
          ttl: wallDur,
          maxTtl: wallDur,
          scale: p.scale,
          leavesSurface: p.leavesSurface,
          surfaceDuration: p.duration,
          hitIds: new Set(),
        });

        // Push enemies standing on spawn line
        for (const ent of this.entities) {
          if (ent.team === caster.team) continue;
          if (pointToWallDist(ent.pos, wallPos, dir, wallWidth) < ent.radius + 0.65) {
            this.applyElementalHit(ent, caster, skill.element, skill.tags, Math.round(p.power * 0.6), dir, false);
          }
        }
        break;
      }

      case 'dash': {
        caster.dash = {
          dir: { ...dir },
          remaining: 0.22,
          speed: 22.0 * (0.85 + 0.15 * p.scale),
          element: skill.element,
          tags: { ...skill.tags },
          power: p.power,
          scale: p.scale,
          leavesSurface: p.leavesSurface,
          duration: p.duration,
          trailTimer: 0,
          hitIds: new Set(),
        };
        break;
      }

      case 'nova': {
        const novaRadius = 3.0 * p.scale;
        for (const ent of this.entities) {
          if (ent.team === caster.team) continue;
          if (dist(caster.pos, ent.pos) <= novaRadius + ent.radius) {
            const away = normalize({ x: ent.pos.x - caster.pos.x, z: ent.pos.z - caster.pos.z });
            this.applyElementalHit(ent, caster, skill.element, skill.tags, p.power, away, p.power >= 32);
          }
        }
        const ctx = this.makeReactionCtx();
        for (const surf of [...this.surfaces]) {
          if (dist(caster.pos, surf.pos) <= novaRadius + surf.radius) {
            const away = normalize({ x: surf.pos.x - caster.pos.x, z: surf.pos.z - caster.pos.z });
            reactTagsWithSurface(skill.tags, away, caster.id, caster.team, p.power, surf, ctx);
          }
        }
        if (p.leavesSurface) {
          const surfKind = elementToSurfaceKind(skill.element);
          if (surfKind) {
            this.spawnSurface({
              ownerId: caster.id,
              team: caster.team,
              kind: surfKind,
              pos: { ...caster.pos },
              radius: novaRadius * 0.85,
              power: Math.round(p.power * 0.4),
              duration: Math.max(2.5, p.duration),
            });
          }
        }
        break;
      }
    }
  }

  private spawnProjectileSpell(
    caster: Entity,
    element: ElementId,
    power: number,
    scale: number,
    manaPower: number,
    dir: Vec2,
    leavesSurface: boolean,
    surfaceDuration: number
  ): void {
    const speed = element === 'lightning' ? 26 : element === 'wind' ? 20 : element === 'earth' ? 13 : 16.5;
    const tags = {
      water: { temperature: 0 as const, state: 'liquid' as const, conductive: true, force: 'none' as const },
      fire: { temperature: 1 as const, state: 'gas' as const, conductive: false, force: 'none' as const },
      earth: { temperature: 0 as const, state: 'solid' as const, conductive: false, force: 'none' as const },
      wind: { temperature: 0 as const, state: 'gas' as const, conductive: false, force: 'push' as const },
      ice: { temperature: -1 as const, state: 'solid' as const, conductive: false, force: 'none' as const },
      lightning: { temperature: 0 as const, state: 'gas' as const, conductive: false, force: 'electric' as const },
    }[element];

    this.spells.push({
      id: this.nextId('proj'),
      ownerId: caster.id,
      team: caster.team,
      kind: 'projectile',
      element,
      tags,
      pos: {
        x: caster.pos.x + dir.x * (caster.radius + 0.55),
        z: caster.pos.z + dir.z * (caster.radius + 0.55),
      },
      vel: { x: dir.x * speed, z: dir.z * speed },
      dir: { ...dir },
      radius: 0.42 * scale,
      width: 0,
      power,
      initialPower: power,
      manaPower,
      ttl: 1.5,
      maxTtl: 1.5,
      scale,
      leavesSurface,
      surfaceDuration,
      hitIds: new Set(),
    });
  }

  private updateSpells(dt: number): void {
    const ctx = this.makeReactionCtx();

    for (const sp of this.spells) {
      if (sp.ttl <= 0) continue;
      sp.ttl -= dt;

      if (sp.kind === 'projectile' || sp.kind === 'basic_bolt') {
        sp.pos.x += sp.vel.x * dt;
        sp.pos.z += sp.vel.z * dt;

        // Out of arena bounds
        if (Math.hypot(sp.pos.x, sp.pos.z) > ARENA_RADIUS - 0.2) {
          this.onProjectileEnd(sp);
          sp.ttl = 0;
          continue;
        }

        // React with surfaces along path
        for (const surf of [...this.surfaces]) {
          if (surf.ttl <= 0 || sp.hitIds.has(surf.id)) continue;
          if (dist(sp.pos, surf.pos) <= sp.radius + surf.radius) {
            sp.hitIds.add(surf.id);
            const didReact = reactTagsWithSurface(
              sp.tags,
              sp.dir,
              sp.ownerId,
              sp.team,
              sp.power,
              surf,
              ctx
            );
            // Electric bolt stops after igniting a conductive network
            if (didReact && sp.tags.force === 'electric') {
              sp.ttl = 0;
              break;
            }
          }
        }
        if (sp.ttl <= 0) continue;

        // Entity hit detection
        for (const target of this.entities) {
          if (target.team === sp.team || sp.hitIds.has(target.id)) continue;
          if (dist(sp.pos, target.pos) <= sp.radius + target.radius) {
            sp.hitIds.add(target.id);
            const attacker = this.entities.find((e) => e.id === sp.ownerId);
            if (sp.kind === 'basic_bolt' && attacker) {
              const spec = BASIC_ATTACKS.wand_bolt;
              attacker.mana = Math.min(attacker.maxMana, attacker.mana + spec.manaOnHit);
              this.applyDamage({
                target,
                attackerId: attacker.id,
                attackerTeam: attacker.team,
                damage: sp.power,
                dir: sp.dir,
                element: 'arcane',
                isHeavy: false,
                isBasic: true,
                hitstopFrames: spec.hitstopFrames,
                knockback: spec.knockback,
              });
            } else if (attacker) {
              this.applyElementalHit(
                target,
                attacker,
                sp.element,
                sp.tags,
                sp.power,
                sp.dir,
                sp.power >= 34
              );
              this.onProjectileEnd(sp);
            }
            sp.ttl = 0;
            break;
          }
        }
      }
    }

    // Spell vs Spell & Projectile vs Wall Clash resolution
    for (let i = 0; i < this.spells.length; i++) {
      const a = this.spells[i];
      if (a.ttl <= 0) continue;
      for (let j = i + 1; j < this.spells.length; j++) {
        const b = this.spells[j];
        if (b.ttl <= 0 || a.team === b.team) continue;

        let colliding = false;
        if (a.kind === 'wall' && b.kind !== 'wall') {
          colliding = pointToWallDist(b.pos, a.pos, a.dir, a.width) <= b.radius + 0.42;
        } else if (b.kind === 'wall' && a.kind !== 'wall') {
          colliding = pointToWallDist(a.pos, b.pos, b.dir, b.width) <= a.radius + 0.42;
        } else if (a.kind !== 'wall' && b.kind !== 'wall') {
          colliding = dist(a.pos, b.pos) <= a.radius + b.radius + 0.15;
        }

        if (colliding) {
          const clashed = resolveSpellClash(a, b, ctx);
          if (clashed) {
            this.hitstopFrames = Math.max(this.hitstopFrames, 3);
          }
        }
      }
    }

    // Spawn surface when a projectile expires naturally
    for (const sp of this.spells) {
      if (sp.ttl <= 0 && sp.ttl > -50 && sp.kind === 'projectile' && sp.hitIds.size === 0) {
        this.onProjectileEnd(sp);
      }
    }

    this.spells = this.spells.filter((s) => s.ttl > 0);
  }

  private onProjectileEnd(sp: ActiveSpell): void {
    if (!sp.leavesSurface || sp.surfaceDuration <= 0) return;
    const surfKind = elementToSurfaceKind(sp.element);
    if (!surfKind) return;
    this.spawnSurface({
      ownerId: sp.ownerId,
      team: sp.team,
      kind: surfKind,
      pos: this.clampToArena(sp.pos, 1.0),
      radius: 1.55 * sp.scale,
      power: Math.round(sp.power * 0.4),
      duration: Math.max(2.0, sp.surfaceDuration),
    });
  }

  private updateSurfaces(dt: number): void {
    for (const surf of this.surfaces) {
      surf.ttl -= dt;
      if (surf.ttl <= 0) continue;

      // Surface sliding velocity (e.g. pushed by Wind!)
      if (Math.hypot(surf.vel.x, surf.vel.z) > 0.05) {
        surf.pos.x += surf.vel.x * dt;
        surf.pos.z += surf.vel.z * dt;
        const damp = Math.exp(-3.2 * dt);
        surf.vel.x *= damp;
        surf.vel.z *= damp;
        const clamped = this.clampToArena(surf.pos, surf.radius * 0.5);
        surf.pos.x = clamped.x;
        surf.pos.z = clamped.z;
      }

      // Electrified surface tick
      if (surf.electrifiedTimer > 0) {
        surf.electrifiedTimer = Math.max(0, surf.electrifiedTimer - dt);
        surf.electrifiedTick -= dt;
        if (surf.electrifiedTick <= 0) {
          surf.electrifiedTick = 0.55;
          for (const ent of this.entities) {
            if (ent.team === surf.team) continue;
            if (dist(surf.pos, ent.pos) <= surf.radius + ent.radius) {
              this.applyDamage({
                target: ent,
                attackerId: surf.ownerId,
                attackerTeam: surf.team,
                damage: 7,
                dir: normalize({ x: ent.pos.x - surf.pos.x, z: ent.pos.z - surf.pos.z }),
                element: 'lightning',
                isHeavy: false,
                isBasic: false,
                hitstopFrames: 0,
                knockback: 0.6,
              });
            }
          }
        }
      }

      // Surface status & DoT ticks
      surf.tickTimer -= dt;
      if (surf.tickTimer <= 0) {
        surf.tickTimer = 0.5;
        for (const ent of this.entities) {
          if (dist(surf.pos, ent.pos) > surf.radius + ent.radius * 0.6) continue;
          if (surf.kind === 'water' || surf.kind === 'mud') {
            ent.statuses.wet = Math.max(ent.statuses.wet, 3.0);
          } else if (surf.kind === 'ice') {
            ent.statuses.chill = Math.max(ent.statuses.chill, 1.5);
          } else if (surf.kind === 'fire' && ent.team !== surf.team) {
            ent.statuses.burn = Math.max(ent.statuses.burn, 2.5);
            this.applyDamage({
              target: ent,
              attackerId: surf.ownerId,
              attackerTeam: surf.team,
              damage: Math.max(4, Math.round(surf.power * 0.35)),
              dir: normalize({ x: ent.pos.x - surf.pos.x, z: ent.pos.z - surf.pos.z }),
              element: 'fire',
              isHeavy: false,
              isBasic: false,
              hitstopFrames: 0,
              knockback: 0.4,
            });
          }
        }
      }
    }

    this.surfaces = this.surfaces.filter((s) => s.ttl > 0);
  }

  private applyElementalHit(
    target: Entity,
    attacker: Entity,
    element: ElementId,
    tags: SkillBlueprint['tags'],
    power: number,
    dir: Vec2,
    isHeavy: boolean
  ): void {
    let damage = power;
    let hitstop = isHeavy ? 3 : 2;
    let knockback = tags.force === 'push' ? 7.5 : isHeavy ? 5.2 : 2.8;

    // Wet target + Electric = bonus Shock damage & chain!
    if (tags.force === 'electric' && target.statuses.wet > 0) {
      damage = Math.round(damage * 1.4);
      target.statuses.shocked = Math.max(target.statuses.shocked, 0.55);
      hitstop = 4;
      this.events.push({
        type: 'reaction',
        pos: { ...target.pos },
        kind: 'conduct',
        label: 'WET SHOCK +40%!',
        radius: 1.6,
      });
      // Also chain to any conductive puddle under target
      for (const surf of this.surfaces) {
        if (surf.tags.conductive && dist(target.pos, surf.pos) <= surf.radius + 1.5) {
          triggerElectricChain(surf, attacker.id, attacker.team, power, this.makeReactionCtx());
        }
      }
    }

    // Apply elemental status
    if (tags.state === 'liquid') target.statuses.wet = Math.max(target.statuses.wet, 4.0);
    if (tags.temperature >= 1) target.statuses.burn = Math.max(target.statuses.burn, 3.0);
    if (tags.temperature <= -1) target.statuses.chill = Math.max(target.statuses.chill, 2.5);

    this.applyDamage({
      target,
      attackerId: attacker.id,
      attackerTeam: attacker.team,
      damage,
      dir,
      element,
      isHeavy,
      isBasic: false,
      hitstopFrames: hitstop,
      knockback,
    });
  }

  private applyDamage(opts: {
    target: Entity;
    attackerId: string;
    attackerTeam: Team;
    damage: number;
    dir: Vec2;
    element: ElementId | 'arcane';
    isHeavy: boolean;
    isBasic: boolean;
    hitstopFrames: number;
    knockback?: number;
  }): void {
    const { target, attackerId, attackerTeam, damage, dir, element, isHeavy, isBasic, hitstopFrames } = opts;
    if (target.invulnTimer > 0) return;

    // Arcane Guard (RMB): blocks 75% damage; heavy/lightning drains extra guard and triggers Guard Break!
    if (target.guarding && target.guardBrokenTimer <= 0) {
      const guardDrain = isHeavy || element === 'lightning' ? damage * 1.9 : damage * 0.95;
      target.guardGauge = Math.max(0, target.guardGauge - guardDrain);
      const chipDamage = Math.max(1, Math.round(damage * 0.25));
      target.hp = Math.max(0, target.hp - chipDamage);
      if (opts.knockback && opts.knockback > 0) {
        target.vel.x += dir.x * opts.knockback * 0.35;
        target.vel.z += dir.z * opts.knockback * 0.35;
      }

      const broken = target.guardGauge <= 0;
      if (broken) {
        target.guarding = false;
        target.guardBrokenTimer = 0.78;
        target.statuses.shocked = Math.max(target.statuses.shocked, 0.78);
        this.hitstopFrames = Math.max(this.hitstopFrames, 4);
      } else {
        this.hitstopFrames = Math.max(this.hitstopFrames, 2);
      }

      this.events.push({
        type: 'guard_block',
        targetId: target.id,
        pos: { ...target.pos },
        guardRemaining: Math.round(target.guardGauge),
        broken,
      });
      return;
    }

    target.hp = Math.max(0, target.hp - damage);

    // 2-frame pure white hit flash + squash-stretch + flinch + micro-knockback
    if (hitstopFrames > 0 || isBasic || damage >= 8) {
      target.hitFlashFrames = 2;
      target.hitFlashElement = element === 'arcane' ? null : element;
      target.flinchTimer = 0.14;
      target.flinchDir = { ...dir };
      target.squashTimer = 0.14;
    }

    if (opts.knockback && opts.knockback > 0) {
      target.vel.x += dir.x * opts.knockback;
      target.vel.z += dir.z * opts.knockback;
    }

    // Combo Counter on attacker
    const attacker = this.entities.find((e) => e.id === attackerId);
    let comboCount = 1;
    if (attacker && (hitstopFrames > 0 || isBasic || damage >= 7)) {
      attacker.comboCount += 1;
      attacker.comboTimer = COMBO_WINDOW_SEC;
      attacker.maxComboRound = Math.max(attacker.maxComboRound, attacker.comboCount);
      comboCount = attacker.comboCount;
    }

    if (hitstopFrames > 0) {
      this.hitstopFrames = Math.max(this.hitstopFrames, hitstopFrames);
    }

    this.events.push({
      type: 'hit',
      targetId: target.id,
      attackerId,
      attackerTeam,
      pos: { ...target.pos },
      dir: { ...dir },
      damage,
      element,
      isHeavy,
      isBasic,
      comboCount,
      hitstopFrames,
    });
  }

  spawnSurface(opts: {
    ownerId: string;
    team: Team;
    kind: SurfaceKind;
    pos: Vec2;
    radius: number;
    power: number;
    duration: number;
  }): SurfaceObject {
    const surf: SurfaceObject = {
      id: this.nextId('surf'),
      ownerId: opts.ownerId,
      team: opts.team,
      kind: opts.kind,
      tags: getSurfaceTags(opts.kind),
      pos: this.clampToArena(opts.pos, 0.8),
      vel: { x: 0, z: 0 },
      radius: opts.radius,
      power: opts.power,
      ttl: opts.duration,
      maxTtl: opts.duration,
      tickTimer: 0.25,
      electrifiedTimer: 0,
      electrifiedTick: 0,
    };

    // React newly spawned surface with overlapping existing surfaces immediately
    const ctx = this.makeReactionCtx();
    for (const other of [...this.surfaces]) {
      if (other.ttl <= 0) continue;
      if (dist(surf.pos, other.pos) <= surf.radius + other.radius * 0.85) {
        const reacted = reactTagsWithSurface(
          surf.tags,
          { x: other.pos.x - surf.pos.x, z: other.pos.z - surf.pos.z },
          surf.ownerId,
          surf.team,
          surf.power,
          other,
          ctx
        );
        if (reacted && (other.kind === 'steam' || other.kind === 'mud' || other.kind === 'ice')) {
          return other;
        }
      }
    }

    // Cap max active surfaces for readability & performance
    if (this.surfaces.length >= 16) {
      this.surfaces.shift();
    }
    this.surfaces.push(surf);
    return surf;
  }

  private makeReactionCtx() {
    return {
      entities: this.entities,
      surfaces: this.surfaces,
      events: this.events,
      spawnSurface: this.spawnSurface.bind(this),
      applyDamage: this.applyDamage.bind(this),
    };
  }

  private createEntity(opts: {
    id: string;
    name: string;
    team: Team;
    kind: 'player' | 'dummy' | 'bot';
    pos: Vec2;
    facing: Vec2;
    loadout: PlayerLoadout;
    maxHp: number;
  }): Entity {
    return {
      id: opts.id,
      name: opts.name,
      team: opts.team,
      kind: opts.kind,
      pos: { ...opts.pos },
      vel: { x: 0, z: 0 },
      facing: { ...opts.facing },
      radius: 0.65,
      hp: opts.maxHp,
      maxHp: opts.maxHp,
      mana: 100,
      maxMana: 100,
      manaRegen: 8.5,
      loadout: opts.loadout,
      cooldowns: [0, 0, 0],
      evadeCooldown: 0,
      invulnTimer: 0,
      guarding: false,
      guardGauge: 100,
      maxGuard: 100,
      guardBrokenTimer: 0,
      cast: null,
      basic: null,
      basicCooldown: 0,
      basicComboStep: 0,
      basicComboReset: 0,
      dash: null,
      statuses: { wet: 0, burn: 0, chill: 0, shocked: 0 },
      burnTickTimer: 0.5,
      hitFlashFrames: 0,
      hitFlashElement: null,
      flinchTimer: 0,
      flinchDir: { x: 0, z: 0 },
      squashTimer: 0,
      comboCount: 0,
      comboTimer: 0,
      maxComboRound: 0,
    };
  }

  private resetEntityForRound(e: Entity, pos: Vec2, facing: Vec2): void {
    e.pos = { ...pos };
    e.vel = { x: 0, z: 0 };
    e.facing = { ...facing };
    e.hp = e.maxHp;
    e.mana = e.maxMana;
    e.cooldowns = [0, 0, 0];
    e.evadeCooldown = 0;
    e.invulnTimer = 0;
    e.guarding = false;
    e.guardGauge = e.maxGuard;
    e.guardBrokenTimer = 0;
    e.cast = null;
    e.basic = null;
    e.basicCooldown = 0;
    e.basicComboStep = 0;
    e.dash = null;
    e.statuses = { wet: 0, burn: 0, chill: 0, shocked: 0 };
    e.hitFlashFrames = 0;
    e.flinchTimer = 0;
    e.squashTimer = 0;
    e.comboCount = 0;
    e.comboTimer = 0;
    e.maxComboRound = 0;
  }

  private clampToArena(p: Vec2, pad = 0.65): Vec2 {
    const r = ARENA_RADIUS - pad;
    const len = Math.hypot(p.x, p.z);
    if (len <= r) return { ...p };
    return { x: (p.x / len) * r, z: (p.z / len) * r };
  }
}
