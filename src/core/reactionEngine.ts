import { getSurfaceTags } from './elements';
import type {
  ActiveSpell,
  CombatEvent,
  ElementTags,
  Entity,
  SurfaceKind,
  SurfaceObject,
  Team,
  Vec2,
} from './types';

export interface ReactionContext {
  entities: Entity[];
  surfaces: SurfaceObject[];
  events: CombatEvent[];
  spawnSurface: (opts: {
    ownerId: string;
    team: Team;
    kind: SurfaceKind;
    pos: Vec2;
    radius: number;
    power: number;
    duration: number;
  }) => SurfaceObject;
  applyDamage: (opts: {
    target: Entity;
    attackerId: string;
    attackerTeam: Team;
    damage: number;
    dir: Vec2;
    element: 'water' | 'fire' | 'earth' | 'wind' | 'ice' | 'lightning' | 'arcane';
    isHeavy: boolean;
    isBasic: boolean;
    hitstopFrames: number;
    knockback?: number;
  }) => void;
}

export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.z);
  if (len < 1e-5) return { x: 1, z: 0 };
  return { x: v.x / len, z: v.z / len };
}

/**
 * Property-Tag Chemistry Engine:
 * Evaluates all physics interactions solely via the 4 tags:
 * temperature, state, conductive, and force.
 */
export function reactTagsWithSurface(
  sourceTags: ElementTags,
  sourceDir: Vec2,
  sourceOwnerId: string,
  sourceTeam: Team,
  sourcePower: number,
  surface: SurfaceObject,
  ctx: ReactionContext
): boolean {
  let reacted = false;

  // Rule 3: Electric + Conductive -> BFS flood-fill across all connected conductive surfaces & wet entities
  if (sourceTags.force === 'electric' && surface.tags.conductive) {
    triggerElectricChain(surface, sourceOwnerId, sourceTeam, sourcePower, ctx);
    return true;
  }

  // Rule 1: Temperature + State transformations
  // Liquid + Hot (>= +1) -> Steam cloud (gas)
  if (surface.tags.state === 'liquid' && sourceTags.temperature >= 1) {
    transformSurface(surface, 'steam', Math.min(surface.radius * 1.32, 4.4), 4.5);
    ctx.events.push({
      type: 'reaction',
      pos: { ...surface.pos },
      kind: 'steam',
      label: 'STEAM CLOUD!',
      radius: surface.radius,
    });
    reacted = true;
  }
  // Liquid + Cold (<= -1) -> Freeze into slippery Ice floor (solid)
  else if (surface.tags.state === 'liquid' && sourceTags.temperature <= -1) {
    transformSurface(surface, 'ice', surface.radius * 1.06, 5.5);
    ctx.events.push({
      type: 'reaction',
      pos: { ...surface.pos },
      kind: 'freeze',
      label: 'FROZEN SLICK!',
      radius: surface.radius,
    });
    reacted = true;
  }
  // Cold Solid (Ice) + Hot (>= +1) -> Melt back into conductive Water puddle
  else if (
    surface.tags.state === 'solid' &&
    surface.tags.temperature <= -1 &&
    sourceTags.temperature >= 1
  ) {
    transformSurface(surface, 'water', surface.radius * 1.08, 5.0);
    ctx.events.push({
      type: 'reaction',
      pos: { ...surface.pos },
      kind: 'melt',
      label: 'MELTED WATER!',
      radius: surface.radius,
    });
    reacted = true;
  }
  // Neutral Solid (Earth) + Liquid (Water) OR Liquid + Neutral Solid -> Mud slow zone
  else if (
    (surface.tags.state === 'solid' &&
      surface.tags.temperature === 0 &&
      sourceTags.state === 'liquid') ||
    (surface.tags.state === 'liquid' &&
      surface.kind !== 'mud' &&
      sourceTags.state === 'solid' &&
      sourceTags.temperature === 0)
  ) {
    transformSurface(surface, 'mud', Math.min(surface.radius * 1.12, 4.0), 5.5);
    ctx.events.push({
      type: 'reaction',
      pos: { ...surface.pos },
      kind: 'mud',
      label: 'MUD SNARE!',
      radius: surface.radius,
    });
    reacted = true;
  }

  // Rule 2: Force Push + State
  if (sourceTags.force === 'push') {
    const pushDir = normalize(sourceDir);
    if (surface.tags.state === 'gas') {
      surface.vel.x += pushDir.x * 7.8;
      surface.vel.z += pushDir.z * 7.8;
      surface.radius = Math.min(surface.radius * 1.24, 4.6);
      surface.ttl = Math.min(surface.maxTtl + 1.5, surface.ttl + 1.2);
      ctx.events.push({
        type: 'reaction',
        pos: { ...surface.pos },
        kind: 'fan_flame',
        label: surface.tags.temperature >= 1 ? 'FANNED FLAME!' : 'GUST SPREAD!',
        radius: surface.radius,
      });
      reacted = true;
    } else if (surface.tags.state === 'liquid') {
      surface.vel.x += pushDir.x * 5.2;
      surface.vel.z += pushDir.z * 5.2;
      ctx.events.push({
        type: 'reaction',
        pos: { ...surface.pos },
        kind: 'push_liquid',
        label: 'WAVE PUSH!',
        radius: surface.radius,
      });
      reacted = true;
    } else if (surface.tags.state === 'solid') {
      ctx.events.push({
        type: 'reaction',
        pos: { ...surface.pos },
        kind: 'solid_block',
        label: 'SOLID HOLD',
        radius: surface.radius,
      });
    }
  }

  return reacted;
}

export function triggerElectricChain(
  startSurface: SurfaceObject,
  attackerId: string,
  attackerTeam: Team,
  sourcePower: number,
  ctx: ReactionContext
): void {
  const visited = new Set<string>();
  const queue: SurfaceObject[] = [startSurface];
  const chainPoints: Vec2[] = [];
  visited.add(startSurface.id);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    cur.electrifiedTimer = Math.max(cur.electrifiedTimer, 1.8);
    cur.electrifiedTick = 0.01;
    cur.ownerId = attackerId;
    cur.team = attackerTeam;
    chainPoints.push({ ...cur.pos });

    for (const other of ctx.surfaces) {
      if (visited.has(other.id) || !other.tags.conductive || other.ttl <= 0) continue;
      const touchDist = cur.radius + other.radius + 0.85;
      if (dist(cur.pos, other.pos) <= touchDist) {
        visited.add(other.id);
        queue.push(other);
      }
    }
  }

  // Shock every enemy standing in any electrified puddle OR wet near the network
  const hitEntityIds = new Set<string>();
  for (const surf of ctx.surfaces) {
    if (!visited.has(surf.id)) continue;
    for (const ent of ctx.entities) {
      if (ent.team === attackerTeam || hitEntityIds.has(ent.id)) continue;
      const reach = surf.radius + ent.radius + (ent.statuses.wet > 0 ? 1.1 : 0.2);
      if (dist(surf.pos, ent.pos) <= reach) {
        hitEntityIds.add(ent.id);
        ent.statuses.shocked = Math.max(ent.statuses.shocked, 0.55);
        chainPoints.push({ ...ent.pos });
        ctx.applyDamage({
          target: ent,
          attackerId,
          attackerTeam,
          damage: Math.round(sourcePower * 0.72),
          dir: normalize({ x: ent.pos.x - surf.pos.x, z: ent.pos.z - surf.pos.z }),
          element: 'lightning',
          isHeavy: true,
          isBasic: false,
          hitstopFrames: 3,
          knockback: 2.2,
        });
      }
    }
  }

  ctx.events.push({
    type: 'reaction',
    pos: { ...startSurface.pos },
    kind: 'conduct',
    label: visited.size > 1 ? `CONDUCTED x${visited.size}!` : 'CONDUCTED!',
    radius: startSurface.radius,
    chainPoints,
  });
}

/**
 * Rule 4: Spell Clash (Mana Power Comparison + Elemental Collision Reaction)
 * Returns true if a clash occurred and was resolved.
 */
export function resolveSpellClash(
  a: ActiveSpell,
  b: ActiveSpell,
  ctx: ReactionContext
): boolean {
  if (a.team === b.team) return false;
  if (a.ttl <= 0 || b.ttl <= 0) return false;

  const mid: Vec2 = { x: (a.pos.x + b.pos.x) * 0.5, z: (a.pos.z + b.pos.z) * 0.5 };

  // Elemental tag clash side effects before Mana cancellation
  const hasLiquid = a.tags.state === 'liquid' || b.tags.state === 'liquid';
  const hasHot = a.tags.temperature >= 1 || b.tags.temperature >= 1;
  const hasCold = a.tags.temperature <= -1 || b.tags.temperature <= -1;

  if (hasLiquid && hasHot) {
    ctx.spawnSurface({
      ownerId: a.ownerId,
      team: a.team,
      kind: 'steam',
      pos: mid,
      radius: 2.3,
      power: 4,
      duration: 4.0,
    });
    ctx.events.push({
      type: 'reaction',
      pos: mid,
      kind: 'steam',
      label: 'STEAM CLASH!',
      radius: 2.3,
    });
  } else if (hasLiquid && hasCold) {
    ctx.spawnSurface({
      ownerId: a.ownerId,
      team: a.team,
      kind: 'ice',
      pos: mid,
      radius: 1.9,
      power: 5,
      duration: 4.5,
    });
    ctx.events.push({
      type: 'reaction',
      pos: mid,
      kind: 'freeze',
      label: 'FLASH FREEZE!',
      radius: 1.9,
    });
  }

  // Wind push against solid Earth wall cannot break solid wall without exceeding mana
  if (a.tags.force === 'push' && b.kind === 'wall' && b.tags.state === 'solid') {
    a.ttl = 0;
    ctx.events.push({
      type: 'reaction',
      pos: mid,
      kind: 'solid_block',
      label: 'WALL BLOCKED!',
      radius: 1.2,
    });
    ctx.events.push({
      type: 'clash',
      pos: mid,
      winnerTeam: b.team,
      remainingPower: Math.round(b.manaPower),
      aElement: a.element,
      bElement: b.element,
    });
    return true;
  }
  if (b.tags.force === 'push' && a.kind === 'wall' && a.tags.state === 'solid') {
    b.ttl = 0;
    ctx.events.push({
      type: 'reaction',
      pos: mid,
      kind: 'solid_block',
      label: 'WALL BLOCKED!',
      radius: 1.2,
    });
    ctx.events.push({
      type: 'clash',
      pos: mid,
      winnerTeam: a.team,
      remainingPower: Math.round(a.manaPower),
      aElement: a.element,
      bElement: b.element,
    });
    return true;
  }

  // Mana Clash arithmetic: bigger manaPower wins and keeps remaining difference
  const diff = a.manaPower - b.manaPower;
  if (Math.abs(diff) <= 2) {
    a.ttl = 0;
    b.ttl = 0;
    ctx.events.push({
      type: 'clash',
      pos: mid,
      winnerTeam: 'tie',
      remainingPower: 0,
      aElement: a.element,
      bElement: b.element,
    });
    return true;
  }

  if (diff > 0) {
    const ratio = diff / Math.max(1, a.manaPower);
    a.manaPower = diff;
    a.power = Math.max(5, Math.round(a.power * (0.45 + 0.55 * ratio)));
    a.radius = Math.max(0.32, a.radius * (0.65 + 0.35 * ratio));
    b.ttl = 0;
    ctx.events.push({
      type: 'clash',
      pos: mid,
      winnerTeam: a.team,
      remainingPower: Math.round(diff),
      aElement: a.element,
      bElement: b.element,
    });
  } else {
    const rem = -diff;
    const ratio = rem / Math.max(1, b.manaPower);
    b.manaPower = rem;
    b.power = Math.max(5, Math.round(b.power * (0.45 + 0.55 * ratio)));
    b.radius = Math.max(0.32, b.radius * (0.65 + 0.35 * ratio));
    a.ttl = 0;
    ctx.events.push({
      type: 'clash',
      pos: mid,
      winnerTeam: b.team,
      remainingPower: Math.round(rem),
      aElement: a.element,
      bElement: b.element,
    });
  }

  return true;
}

export function transformSurface(
  surface: SurfaceObject,
  newKind: SurfaceKind,
  newRadius: number,
  newTtl: number
): void {
  surface.kind = newKind;
  surface.tags = getSurfaceTags(newKind);
  surface.radius = newRadius;
  surface.ttl = Math.max(surface.ttl, newTtl);
  surface.maxTtl = Math.max(surface.maxTtl, newTtl);
  if (!surface.tags.conductive) {
    surface.electrifiedTimer = 0;
  }
}

/**
 * Distance from point p to a finite wall segment centered at wallPos along perpendicular to wallDir.
 */
export function pointToWallDist(p: Vec2, wallPos: Vec2, wallDir: Vec2, wallWidth: number): number {
  const tx = -wallDir.z;
  const tz = wallDir.x;
  const half = wallWidth * 0.5;
  const dx = p.x - wallPos.x;
  const dz = p.z - wallPos.z;
  const along = Math.max(-half, Math.min(half, dx * tx + dz * tz));
  const cx = wallPos.x + tx * along;
  const cz = wallPos.z + tz * along;
  return Math.hypot(p.x - cx, p.z - cz);
}
