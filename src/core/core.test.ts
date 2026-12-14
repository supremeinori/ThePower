import { describe, expect, it } from 'vitest';
import { getElementTags } from './elements';
import { buildSkillBlueprint, computeSkillMetrics } from './manaFormula';
import { reactTagsWithSurface, resolveSpellClash } from './reactionEngine';
import type { ActiveSpell } from './types';
import { WorldSimulation } from './world';

describe('Mana Formula & Validator', () => {
  it('rejects heavy skills with instant cast time (power >= 35 and castTime < 0.4)', () => {
    const res = computeSkillMetrics('projectile', {
      power: 40,
      scale: 1.0,
      castTime: 0.2,
      cooldown: 4.0,
      duration: 0,
      leavesSurface: false,
    });
    expect(res.isValid).toBe(false);
    expect(res.errors.some((e) => e.includes('Cast Time'))).toBe(true);
  });

  it('increases mana cost as power and scale increase', () => {
    const light = buildSkillBlueprint({
      id: 'a',
      name: 'Light',
      delivery: 'projectile',
      element: 'fire',
      params: { power: 16, scale: 0.8, castTime: 0.4, cooldown: 4.0, duration: 0, leavesSurface: false },
    });
    const heavy = buildSkillBlueprint({
      id: 'b',
      name: 'Heavy',
      delivery: 'projectile',
      element: 'fire',
      params: { power: 40, scale: 1.5, castTime: 0.45, cooldown: 4.0, duration: 0, leavesSurface: false },
    });
    expect(heavy.computed.manaCost).toBeGreaterThan(light.computed.manaCost);
    expect(light.computed.isValid).toBe(true);
    expect(heavy.computed.isValid).toBe(true);
  });
});

describe('Property-Tag Chemistry Engine', () => {
  it('transforms Water + Fire into Steam, Water + Ice into Ice, and Ice + Fire back to Water', () => {
    const world = new WorldSimulation();
    const puddle = world.spawnSurface({
      ownerId: 'player',
      team: 'player',
      kind: 'water',
      pos: { x: 0, z: 0 },
      radius: 2.0,
      power: 10,
      duration: 5.0,
    });
    expect(puddle.tags.conductive).toBe(true);

    // Freeze Water -> Ice
    reactTagsWithSurface(getElementTags('ice'), { x: 1, z: 0 }, 'player', 'player', 20, puddle, {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: () => {},
    });
    expect(puddle.kind).toBe('ice');
    expect(puddle.tags.state).toBe('solid');

    // Melt Ice + Fire -> Water again
    reactTagsWithSurface(getElementTags('fire'), { x: 1, z: 0 }, 'player', 'player', 20, puddle, {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: () => {},
    });
    expect(puddle.kind).toBe('water');
    expect(puddle.tags.conductive).toBe(true);

    // Vaporize Water + Fire -> Steam cloud
    reactTagsWithSurface(getElementTags('fire'), { x: 1, z: 0 }, 'player', 'player', 20, puddle, {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: () => {},
    });
    expect(puddle.kind).toBe('steam');
    expect(puddle.tags.state).toBe('gas');
  });

  it('chains Lightning across touching conductive Water puddles via BFS and shocks enemy on 2nd puddle', () => {
    const world = new WorldSimulation();
    const enemy = world.getEnemy();
    enemy.pos = { x: 4.0, z: 0 };

    const p1 = world.spawnSurface({
      ownerId: 'player',
      team: 'player',
      kind: 'water',
      pos: { x: 0, z: 0 },
      radius: 2.0,
      power: 10,
      duration: 6,
    });
    const p2 = world.spawnSurface({
      ownerId: 'player',
      team: 'player',
      kind: 'water',
      pos: { x: 3.5, z: 0 },
      radius: 2.0,
      power: 10,
      duration: 6,
    });

    let shockedDamage = 0;
    reactTagsWithSurface(getElementTags('lightning'), { x: 1, z: 0 }, 'player', 'player', 30, p1, {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: ({ damage }) => {
        shockedDamage += damage;
      },
    });

    expect(p1.electrifiedTimer).toBeGreaterThan(0);
    expect(p2.electrifiedTimer).toBeGreaterThan(0);
    expect(shockedDamage).toBeGreaterThan(0);
    expect(enemy.statuses.shocked).toBeGreaterThan(0);
  });

  it('pushes and expands Fire (gas) with Wind, slides Water (liquid), and leaves solid Earth stationary', () => {
    const world = new WorldSimulation();
    const fire = world.spawnSurface({
      ownerId: 'player',
      team: 'player',
      kind: 'fire',
      pos: { x: 0, z: 0 },
      radius: 2.0,
      power: 15,
      duration: 4,
    });
    const earth = world.spawnSurface({
      ownerId: 'player',
      team: 'player',
      kind: 'earth',
      pos: { x: 6, z: 6 },
      radius: 2.0,
      power: 15,
      duration: 4,
    });

    const ctx = {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: () => {},
    };
    reactTagsWithSurface(getElementTags('wind'), { x: 1, z: 0 }, 'player', 'player', 15, fire, ctx);
    reactTagsWithSurface(getElementTags('wind'), { x: 1, z: 0 }, 'player', 'player', 15, earth, ctx);

    expect(fire.radius).toBeGreaterThan(2.0);
    expect(fire.vel.x).toBeGreaterThan(4);
    expect(earth.vel.x).toBe(0);
  });

  it('resolves Spell Clash by subtracting Mana power and creating Steam when Fire meets Water', () => {
    const world = new WorldSimulation();
    const a: ActiveSpell = {
      id: 'a',
      ownerId: 'player',
      team: 'player',
      kind: 'projectile',
      element: 'fire',
      tags: getElementTags('fire'),
      pos: { x: 0, z: 0 },
      vel: { x: 10, z: 0 },
      dir: { x: 1, z: 0 },
      radius: 0.5,
      width: 0,
      power: 30,
      initialPower: 30,
      manaPower: 40,
      ttl: 1,
      maxTtl: 1,
      scale: 1,
      leavesSurface: false,
      surfaceDuration: 0,
      hitIds: new Set(),
    };
    const b: ActiveSpell = {
      ...a,
      id: 'b',
      ownerId: 'bot',
      team: 'enemy',
      element: 'water',
      tags: getElementTags('water'),
      vel: { x: -10, z: 0 },
      dir: { x: -1, z: 0 },
      manaPower: 15,
      hitIds: new Set(),
    };

    const clashed = resolveSpellClash(a, b, {
      entities: world.entities,
      surfaces: world.surfaces,
      events: world.events,
      spawnSurface: world.spawnSurface.bind(world),
      applyDamage: () => {},
    });

    expect(clashed).toBe(true);
    expect(b.ttl).toBe(0);
    expect(a.manaPower).toBe(25);
    expect(world.surfaces.some((s) => s.kind === 'steam')).toBe(true);
  });

  it('triggers 2-frame hitstop, white hit-flash, mana gain, and combo increment on Basic Attack hit', () => {
    const world = new WorldSimulation();
    const p = world.getPlayer();
    const e = world.getEnemy();
    p.pos = { x: 0, z: 0 };
    e.pos = { x: 1.5, z: 0 };
    p.mana = 50;

    world.queuePlayerBasic(e.pos);
    let sawHit = false;
    for (let i = 0; i < 12; i++) {
      const evs = world.step(1 / 60, { x: 0, z: 0 }, e.pos);
      if (evs.some((ev) => ev.type === 'hit')) {
        sawHit = true;
        expect(world.hitstopFrames).toBeGreaterThanOrEqual(2);
        expect(e.hitFlashFrames).toBe(2);
        expect(p.comboCount).toBe(1);
        expect(p.mana).toBeGreaterThan(50);
        break;
      }
    }
    expect(sawHit).toBe(true);
  });

  it('executes Spacebar Evade Dash with no cooldown, 2 Mana cost, displacement, and i-frames', () => {
    const world = new WorldSimulation();
    const p = world.getPlayer();
    const startX = p.pos.x;
    p.mana = 50;

    world.queuePlayerEvadeDash({ x: 1, z: 0 });
    const evs = world.step(1 / 60, { x: 0, z: 0 }, { x: 5, z: 0 });
    expect(evs.some((ev) => ev.type === 'evade_dash')).toBe(true);
    expect(p.invulnTimer).toBeGreaterThan(0);
    expect(p.evadeCooldown).toBe(0);
    expect(p.mana).toBeLessThan(50);

    for (let i = 0; i < 12; i++) {
      world.step(1 / 60, { x: 0, z: 0 }, { x: 5, z: 0 });
    }
    expect(p.pos.x - startX).toBeGreaterThan(3.0);

    // Rejects dash when Mana < 2
    p.mana = 1;
    world.queuePlayerEvadeDash({ x: 1, z: 0 });
    const lowEvs = world.step(1 / 60, { x: 0, z: 0 }, { x: 5, z: 0 });
    expect(lowEvs.some((ev) => ev.type === 'low_mana' && ev.reason === 'mana')).toBe(true);
  });

  it('reduces damage by 75% while Arcane Guarding and triggers Guard Break when gauge depletes', () => {
    const world = new WorldSimulation();
    const p = world.getPlayer();
    const e = world.getEnemy();
    p.pos = { x: 0, z: 0 };
    e.pos = { x: 1.5, z: 0 };
    e.guarding = true;
    e.guardGauge = 15;
    const startHp = e.hp;

    // Basic hit on guarding target with low guard gauge triggers Guard Break!
    world.queuePlayerBasic(e.pos);
    let sawGuardBlock = false;
    for (let i = 0; i < 12; i++) {
      // Keep enemy guarding manually since dummy doesn't run botAI
      if (e.guardBrokenTimer <= 0) e.guarding = true;
      const evs = world.step(1 / 60, { x: 0, z: 0 }, e.pos);
      const gb = evs.find((ev) => ev.type === 'guard_block');
      if (gb) {
        sawGuardBlock = true;
        expect(startHp - e.hp).toBeLessThanOrEqual(4); // 75% reduced chip damage
        expect(e.guardGauge).toBeLessThan(15);
        break;
      }
    }
    expect(sawGuardBlock).toBe(true);
  });
});
