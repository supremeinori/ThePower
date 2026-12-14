import { BASIC_ATTACKS } from './basicAttacks';
import { dist, normalize } from './reactionEngine';
import type { ActiveSpell, Entity, SurfaceObject, Vec2 } from './types';

export interface BotDecision {
  moveDir: Vec2;
  aimTarget: Vec2;
  castSlot: 0 | 1 | 2 | null;
  basicAttack: boolean;
  guard: boolean;
}

export class BotAI {
  private strafeSign = 1;
  private strafeTimer = 1.6;
  private thinkTimer = 0.22;

  update(
    dt: number,
    bot: Entity,
    player: Entity,
    spells: ActiveSpell[],
    surfaces: SurfaceObject[]
  ): BotDecision {
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = 1.3 + Math.random() * 1.4;
      this.strafeSign = Math.random() > 0.5 ? 1 : -1;
    }

    const toPlayer = { x: player.pos.x - bot.pos.x, z: player.pos.z - bot.pos.z };
    const d = Math.max(0.01, dist(bot.pos, player.pos));
    const dirToPlayer = normalize(toPlayer);
    const perp = { x: -dirToPlayer.z * this.strafeSign, z: dirToPlayer.x * this.strafeSign };

    // Lead aim slightly based on player velocity
    const aimTarget: Vec2 = {
      x: player.pos.x + player.vel.x * 0.22,
      z: player.pos.z + player.vel.z * 0.22,
    };

    const basicSpec = BASIC_ATTACKS[bot.loadout.basicAttack];
    const preferredDist = basicSpec.kind === 'bolt' ? 7.0 : 4.2;

    // Movement vector: dodge incoming projectiles + avoid harmful fire/electrified surfaces + maintain spacing
    let moveX = perp.x * 0.85;
    let moveZ = perp.z * 0.85;

    if (d > preferredDist + 1.8) {
      moveX += dirToPlayer.x * 0.75;
      moveZ += dirToPlayer.z * 0.75;
    } else if (d < preferredDist - 1.4) {
      moveX -= dirToPlayer.x * 0.7;
      moveZ -= dirToPlayer.z * 0.7;
    }

    // Threat detection: incoming player projectile
    let incomingThreat: ActiveSpell | null = null;
    for (const sp of spells) {
      if (sp.team === bot.team || sp.kind === 'wall') continue;
      const toBot = { x: bot.pos.x - sp.pos.x, z: bot.pos.z - sp.pos.z };
      const spDist = Math.hypot(toBot.x, toBot.z);
      if (spDist < 6.5) {
        const dot = (toBot.x * sp.dir.x + toBot.z * sp.dir.z) / Math.max(0.01, spDist);
        if (dot > 0.72) {
          incomingThreat = sp;
          // Sidestep perpendicular to projectile
          const side = sp.dir.x * toBot.z - sp.dir.z * toBot.x >= 0 ? 1 : -1;
          moveX += -sp.dir.z * side * 1.6;
          moveZ += sp.dir.x * side * 1.6;
          break;
        }
      }
    }

    // Avoid standing in fire or electrified puddles
    for (const surf of surfaces) {
      const dangerous = surf.kind === 'fire' || surf.electrifiedTimer > 0;
      if (!dangerous) continue;
      const sd = dist(bot.pos, surf.pos);
      if (sd < surf.radius + 1.0) {
        const away = normalize({ x: bot.pos.x - surf.pos.x, z: bot.pos.z - surf.pos.z });
        moveX += away.x * 1.7;
        moveZ += away.z * 1.7;
      }
    }

    // Pull back from arena edge
    const edgeDist = Math.hypot(bot.pos.x, bot.pos.z);
    if (edgeDist > 11.2) {
      moveX -= (bot.pos.x / edgeDist) * 1.3;
      moveZ -= (bot.pos.z / edgeDist) * 1.3;
    }

    const moveDir = normalize({ x: moveX, z: moveZ });

    this.thinkTimer -= dt;
    if (this.thinkTimer > 0 || bot.cast || bot.dash) {
      return { moveDir, aimTarget, castSlot: null, basicAttack: false, guard: Boolean(incomingThreat && bot.guardGauge > 30) };
    }
    this.thinkTimer = 0.24 + Math.random() * 0.16;

    // 1. Defensive Wall or Dash if projectile incoming, else Arcane Guard!
    if (incomingThreat) {
      const defSlot = this.findReadySlot(bot, (s) => s.delivery === 'wall' || s.delivery === 'dash');
      if (defSlot !== null) {
        return {
          moveDir,
          aimTarget:
            bot.loadout.skills[defSlot].delivery === 'wall'
              ? { ...incomingThreat.pos }
              : { x: bot.pos.x + moveDir.x * 4, z: bot.pos.z + moveDir.z * 4 },
          castSlot: defSlot,
          basicAttack: false,
          guard: false,
        };
      }
      if (bot.guardGauge > 28 && bot.guardBrokenTimer <= 0) {
        return { moveDir: { x: 0, z: 0 }, aimTarget, castSlot: null, basicAttack: false, guard: true };
      }
    }

    // 2. Chemistry combo trigger: if conductive surface near player, fire lightning!
    const conductiveNearPlayer = surfaces.find(
      (s) => s.tags.conductive && dist(s.pos, player.pos) <= s.radius + 2.2
    );
    if (conductiveNearPlayer) {
      const elecSlot = this.findReadySlot(bot, (s) => s.tags.force === 'electric');
      if (elecSlot !== null) {
        return { moveDir, aimTarget: { ...conductiveNearPlayer.pos }, castSlot: elecSlot, basicAttack: false, guard: false };
      }
    }

    // 3. Chemistry combo trigger: if fire/steam nearby, blow Wind!
    const gasNear = surfaces.find(
      (s) => s.tags.state === 'gas' && dist(s.pos, bot.pos) <= 5.5
    );
    if (gasNear) {
      const windSlot = this.findReadySlot(bot, (s) => s.tags.force === 'push');
      if (windSlot !== null) {
        return { moveDir, aimTarget, castSlot: windSlot, basicAttack: false, guard: false };
      }
    }

    // 4. General offensive skill casting (zones, projectiles, nova when close)
    const readyOffensive = this.findReadySlot(bot, (s) => {
      if (s.delivery === 'nova') return d <= 4.2;
      if (s.delivery === 'wall') return false;
      if (s.delivery === 'dash') return d > 7.5 || d < 2.2;
      return d <= 12.5;
    });
    if (readyOffensive !== null && Math.random() < 0.72) {
      return { moveDir, aimTarget, castSlot: readyOffensive, basicAttack: false, guard: false };
    }

    // 5. Basic Attack to deal damage & recover Mana
    const basicRange = basicSpec.kind === 'bolt' ? 9.5 : basicSpec.range + 0.8;
    if (d <= basicRange && bot.basicCooldown <= 0) {
      return { moveDir, aimTarget, castSlot: null, basicAttack: true, guard: false };
    }

    return { moveDir, aimTarget, castSlot: null, basicAttack: false, guard: false };
  }

  private findReadySlot(
    bot: Entity,
    predicate: (skill: Entity['loadout']['skills'][number]) => boolean
  ): 0 | 1 | 2 | null {
    for (let i = 0; i < 3; i++) {
      const skill = bot.loadout.skills[i];
      if (
        bot.cooldowns[i] <= 0 &&
        bot.mana >= skill.computed.manaCost &&
        skill.computed.isValid &&
        predicate(skill)
      ) {
        return i as 0 | 1 | 2;
      }
    }
    return null;
  }
}
