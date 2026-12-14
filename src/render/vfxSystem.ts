import * as THREE from 'three';
import type { CombatEvent, Vec2 } from '../core/types';
import type { VisualTheme } from './themes';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  ttl: number;
  maxTtl: number;
  gravity: number;
  grow: number;
}

interface SlashMesh {
  mesh: THREE.Mesh;
  ttl: number;
  maxTtl: number;
  startScale: number;
}

interface BoltLine {
  line: THREE.Line;
  ttl: number;
  maxTtl: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  ttl: number;
  maxTtl: number;
  maxRadius: number;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly particles: Particle[] = [];
  private readonly slashes: SlashMesh[] = [];
  private readonly bolts: BoltLine[] = [];
  private readonly rings: ShockRing[] = [];

  private readonly sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.34);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.28, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  handleEvent(ev: CombatEvent, theme: VisualTheme): void {
    if (ev.type === 'hit') {
      const col = theme.elementColors[ev.element] ?? 0xffffff;
      // Directional hit sparks flying along impact vector!
      const count = ev.isHeavy ? 14 : 7;
      this.spawnDirectionalSparks(ev.pos, ev.dir, col, count, ev.isHeavy ? 12 : 8);
      if (ev.isHeavy) {
        this.spawnShockRing(ev.pos, col, 2.2, 0.24);
      }
    } else if (ev.type === 'basic_swing') {
      this.spawnSlashArc(ev.pos, ev.dir, ev.range, ev.arcRad, ev.comboStep === 2 ? 0xffe4a0 : theme.playerAccentHex);
    } else if (ev.type === 'clash') {
      this.spawnShockRing(ev.pos, 0xffffff, 2.6, 0.28);
      this.spawnDirectionalSparks(ev.pos, { x: 0, z: 1 }, theme.elementColors[ev.aElement], 8, 9, true);
      this.spawnDirectionalSparks(ev.pos, { x: 0, z: -1 }, theme.elementColors[ev.bElement], 8, 9, true);
    } else if (ev.type === 'cast_release' && ev.delivery === 'nova') {
      this.spawnShockRing(ev.pos, theme.elementColors[ev.element], 3.0 * ev.scale, 0.3);
    } else if (ev.type === 'evade_dash') {
      this.spawnShockRing(ev.pos, theme.playerAccentHex, 1.5, 0.22);
      this.spawnDirectionalSparks(
        ev.pos,
        { x: -ev.dir.x, z: -ev.dir.z },
        theme.elementColors.wind,
        10,
        9.5
      );
    } else if (ev.type === 'guard_block') {
      const col = ev.broken ? 0xff4444 : theme.playerAccentHex;
      this.spawnShockRing(ev.pos, col, ev.broken ? 2.8 : 1.7, ev.broken ? 0.32 : 0.2);
      this.spawnDirectionalSparks(ev.pos, { x: 1, z: 0 }, col, ev.broken ? 16 : 8, ev.broken ? 11 : 7, true);
    } else if (ev.type === 'reaction') {
      if (ev.kind === 'conduct') {
        const col = theme.elementColors.lightning;
        this.spawnShockRing(ev.pos, col, ev.radius + 1.1, 0.35);
        // Dramatic sky-to-ground vertical lightning strike visible in Third-Person!
        this.spawnSkyLightningStrike(ev.pos, col);
        if (ev.chainPoints && ev.chainPoints.length >= 2) {
          for (let i = 0; i < ev.chainPoints.length - 1; i++) {
            this.spawnLightningArc(ev.chainPoints[i], ev.chainPoints[i + 1], col);
          }
        }
        this.spawnDirectionalSparks(ev.pos, { x: 1, z: 0 }, col, 12, 10, true);
      } else if (ev.kind === 'steam') {
        this.spawnPuffs(ev.pos, 0xe8f2fa, 10, ev.radius * 0.7);
        this.spawnShockRing(ev.pos, 0xd8e8f2, ev.radius, 0.32);
      } else if (ev.kind === 'freeze') {
        this.spawnShockRing(ev.pos, theme.elementColors.ice, ev.radius, 0.3);
        this.spawnDirectionalSparks(ev.pos, { x: 1, z: 0 }, theme.elementColors.ice, 10, 7, true);
      } else if (ev.kind === 'melt') {
        this.spawnPuffs(ev.pos, theme.elementColors.water, 7, ev.radius * 0.5);
      } else if (ev.kind === 'fan_flame') {
        this.spawnPuffs(ev.pos, theme.elementColors.fire, 9, ev.radius * 0.6);
      } else if (ev.kind === 'mud') {
        this.spawnPuffs(ev.pos, 0x6b4e34, 7, ev.radius * 0.5);
      }
    }
  }

  private spawnDirectionalSparks(
    pos: Vec2,
    dir: Vec2,
    colorHex: number,
    count: number,
    speed: number,
    radial = false
  ): void {
    const baseAngle = Math.atan2(dir.z, dir.x);
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) break;
      const spread = radial ? Math.random() * Math.PI * 2 : baseAngle + (Math.random() - 0.5) * 1.1;
      const spd = speed * (0.55 + Math.random() * 0.7);
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : colorHex, transparent: true });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, 0.9 + Math.random() * 0.4, pos.z);
      mesh.rotation.y = -spread + Math.PI / 2;
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(spread) * spd, 2.2 + Math.random() * 3.5, Math.sin(spread) * spd),
        ttl: 0.22 + Math.random() * 0.16,
        maxTtl: 0.34,
        gravity: 14,
        grow: -1.4,
      });
    }
  }

  private spawnPuffs(pos: Vec2, colorHex: number, count: number, spreadR: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) break;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * spreadR;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.55 });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(pos.x + Math.cos(ang) * r, 0.4 + Math.random() * 0.5, pos.z + Math.sin(ang) * r);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.8, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 1.8),
        ttl: 0.5 + Math.random() * 0.35,
        maxTtl: 0.85,
        gravity: -0.6,
        grow: 1.5,
      });
    }
  }

  private spawnSlashArc(pos: Vec2, dir: Vec2, range: number, arcRad: number, colorHex: number): void {
    const geo = new THREE.RingGeometry(Math.max(0.5, range * 0.48), range, 20, 1, -arcRad * 0.5, arcRad);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.z, dir.x);
    mesh.position.set(pos.x, 0.85, pos.z);
    this.scene.add(mesh);

    this.slashes.push({ mesh, ttl: 0.14, maxTtl: 0.14, startScale: 0.85 });
  }

  private spawnSkyLightningStrike(pos: Vec2, colorHex: number): void {
    const segs = 10;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 0.55;
      pts.push(
        new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * jitter,
          14 * (1 - t) + 0.1,
          pos.z + (Math.random() - 0.5) * jitter
        )
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.bolts.push({ line, ttl: 0.3, maxTtl: 0.3 });
  }

  private spawnLightningArc(a: Vec2, b: Vec2, colorHex: number): void {
    const segs = 7;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 0.45;
      pts.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t + (Math.random() - 0.5) * jitter,
          0.35 + Math.sin(t * Math.PI) * 0.85 + Math.random() * 0.25,
          a.z + (b.z - a.z) * t + (Math.random() - 0.5) * jitter
        )
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.bolts.push({ line, ttl: 0.26, maxTtl: 0.26 });
  }

  private spawnShockRing(pos: Vec2, colorHex: number, maxRadius: number, duration: number): void {
    const geo = new THREE.RingGeometry(0.76, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.08, pos.z);
    mesh.scale.set(0.2, 0.2, 1);
    this.scene.add(mesh);
    this.rings.push({ mesh, ttl: duration, maxTtl: duration, maxRadius });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vel.y *= -0.35;
      }
      const ratio = p.ttl / p.maxTtl;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, ratio * 1.15);
      const s = Math.max(0.15, p.mesh.scale.x + p.grow * dt);
      p.mesh.scale.set(s, s, s);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.ttl -= dt;
      if (s.ttl <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      const prog = 1 - s.ttl / s.maxTtl;
      const sc = s.startScale + prog * 0.28;
      s.mesh.scale.set(sc, sc, 1);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.9;
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.ttl -= dt;
      if (b.ttl <= 0) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
        continue;
      }
      (b.line.material as THREE.LineBasicMaterial).opacity = b.ttl / b.maxTtl;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.ttl -= dt;
      if (r.ttl <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.ttl / r.maxTtl;
      const curR = 0.3 + prog * r.maxRadius;
      r.mesh.scale.set(curR, curR, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.8;
    }
  }
}
