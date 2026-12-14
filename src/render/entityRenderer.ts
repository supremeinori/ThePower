import * as THREE from 'three';
import type { ActiveSpell, Entity, SurfaceObject } from '../core/types';
import type { VisualTheme } from './themes';

interface WizardRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  bodyMeshes: { mesh: THREE.Mesh; baseMat: THREE.Material }[];
  footRing: THREE.Mesh;
  manaArc: THREE.Mesh;
  cdPips: THREE.Mesh[];
  statusRing: THREE.Mesh;
  staffGroup: THREE.Group;
  staffOrb: THREE.Mesh;
  guardDome: THREE.Mesh;
  lockReticle: THREE.Mesh;
}

interface SpellRig {
  mesh: THREE.Group;
  kind: ActiveSpell['kind'];
}

interface SurfaceRig {
  group: THREE.Group;
  disc: THREE.Mesh;
  rim: THREE.Mesh;
  puffs: THREE.Group;
  electricRing: THREE.Mesh;
  kind: SurfaceObject['kind'];
}

export class EntityRenderer {
  private readonly scene: THREE.Scene;
  private readonly wizards = new Map<string, WizardRig>();
  private readonly spells = new Map<string, SpellRig>();
  private readonly surfaces = new Map<string, SurfaceRig>();

  // Pure unlit white material for exact 2-frame hit-flash
  private readonly whiteFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  sync(
    dt: number,
    entities: Entity[],
    activeSpells: ActiveSpell[],
    activeSurfaces: SurfaceObject[],
    theme: VisualTheme,
    cameraPos?: THREE.Vector3
  ): void {
    this.time += dt;
    this.syncEntities(entities, theme);
    this.syncSpells(activeSpells, theme, cameraPos);
    this.syncSurfaces(activeSurfaces, theme);
  }

  rebuildTheme(theme: VisualTheme): void {
    for (const [id, rig] of this.wizards) {
      const isPlayer = id === 'player';
      const cloakHex = isPlayer ? theme.playerCloakHex : theme.enemyCloakHex;
      const accentHex = isPlayer ? theme.playerAccentHex : theme.enemyAccentHex;
      if (rig.bodyMeshes[0]) (rig.bodyMeshes[0].baseMat as THREE.MeshStandardMaterial).color.setHex(cloakHex);
      if (rig.bodyMeshes[1]) (rig.bodyMeshes[1].baseMat as THREE.MeshStandardMaterial).color.setHex(accentHex);
      (rig.footRing.material as THREE.MeshBasicMaterial).color.setHex(accentHex);
      (rig.staffOrb.material as THREE.MeshBasicMaterial).color.setHex(accentHex);
    }
  }

  private syncEntities(entities: Entity[], theme: VisualTheme): void {
    const aliveIds = new Set<string>();

    for (const ent of entities) {
      aliveIds.add(ent.id);
      let rig = this.wizards.get(ent.id);
      if (!rig) {
        rig = this.createWizardRig(ent, theme);
        this.wizards.set(ent.id, rig);
      }

      rig.root.position.set(ent.pos.x, 0, ent.pos.z);

      // Facing rotation
      const yaw = Math.atan2(ent.facing.x, ent.facing.z);
      rig.bodyGroup.rotation.y = yaw;

      // Subtle idle bob + squash & stretch + hit-flinch tilt
      const speed = Math.hypot(ent.vel.x, ent.vel.z);
      const bob = Math.sin(this.time * (speed > 0.6 ? 13 : 3.2)) * (speed > 0.6 ? 0.06 : 0.03);
      rig.bodyGroup.position.y = bob;

      if (ent.squashTimer > 0) {
        const t = ent.squashTimer / 0.14;
        const sxz = 1 + 0.2 * t;
        const sy = 1 - 0.17 * t;
        rig.bodyGroup.scale.set(sxz, sy, sxz);
      } else if (ent.dash) {
        rig.bodyGroup.scale.set(0.86, 0.94, 1.24);
      } else {
        rig.bodyGroup.scale.set(1, 1, 1);
      }

      if (ent.flinchTimer > 0) {
        const tilt = (ent.flinchTimer / 0.14) * 0.28;
        rig.bodyGroup.rotation.x = -tilt;
      } else {
        rig.bodyGroup.rotation.x = ent.dash ? 0.34 : speed > 1.2 ? 0.14 : 0;
      }

      // Dynamic staff swing & torso twist during Basic Attack 3-hit combo!
      if (ent.basic) {
        const p = Math.min(1, ent.basic.elapsed / Math.max(0.01, ent.basic.total));
        const swingDir = ent.basic.comboStep === 1 ? -1 : 1;
        rig.staffGroup.rotation.y = Math.sin(p * Math.PI) * 1.45 * swingDir;
        rig.staffGroup.rotation.x = Math.sin(p * Math.PI) * 0.65;
      } else {
        rig.staffGroup.rotation.y *= 0.78;
        rig.staffGroup.rotation.x *= 0.78;
      }

      // Arcane Guard hexagonal barrier dome (color shifts to crimson when guard < 30%)
      rig.guardDome.visible = ent.guarding;
      if (ent.guarding) {
        rig.guardDome.rotation.y = this.time * 1.6;
        const gMat = rig.guardDome.material as THREE.MeshBasicMaterial;
        const lowGuard = ent.guardGauge < 32;
        gMat.color.setHex(lowGuard ? 0xff4d4d : ent.team === 'player' ? theme.playerAccentHex : 0xff7878);
        gMat.opacity = lowGuard ? 0.32 + Math.sin(this.time * 24) * 0.14 : 0.28;
      }

      // Storm Lock-On Reticle rotating above enemy chest
      if (ent.team === 'enemy') {
        rig.lockReticle.visible = true;
        rig.lockReticle.rotation.z = this.time * 2.2;
      } else {
        rig.lockReticle.visible = false;
      }

      // 2-Frame Pure White Hit-Flash!
      const isFlashing = ent.hitFlashFrames > 0;
      for (const item of rig.bodyMeshes) {
        item.mesh.material = isFlashing ? this.whiteFlashMat : item.baseMat;
      }

      // Diegetic Micro-HUD under player's feet: Mana arc + 3 cooldown pips
      if (ent.team === 'player') {
        const manaPct = Math.max(0.02, ent.mana / ent.maxMana);
        rig.manaArc.visible = true;
        rig.manaArc.geometry.dispose();
        rig.manaArc.geometry = new THREE.RingGeometry(0.88, 0.98, 28, 1, 0, Math.PI * 2 * manaPct);

        for (let i = 0; i < 3; i++) {
          const pip = rig.cdPips[i];
          const ready = ent.cooldowns[i] <= 0 && ent.mana >= ent.loadout.skills[i].computed.manaCost;
          const elemCol = theme.elementColors[ent.loadout.skills[i].element];
          (pip.material as THREE.MeshBasicMaterial).color.setHex(ready ? elemCol : 0x444854);
          (pip.material as THREE.MeshBasicMaterial).opacity = ready ? 0.95 : 0.45;
          pip.scale.setScalar(ready ? 1.05 : 0.72);
        }
      } else {
        rig.manaArc.visible = false;
        for (const pip of rig.cdPips) pip.visible = false;
      }

      // Status effect aura ring
      const stMat = rig.statusRing.material as THREE.MeshBasicMaterial;
      if (ent.statuses.shocked > 0) {
        rig.statusRing.visible = true;
        stMat.color.setHex(theme.elementColors.lightning);
        stMat.opacity = 0.85;
      } else if (ent.statuses.burn > 0) {
        rig.statusRing.visible = true;
        stMat.color.setHex(theme.elementColors.fire);
        stMat.opacity = 0.72;
      } else if (ent.statuses.chill > 0) {
        rig.statusRing.visible = true;
        stMat.color.setHex(theme.elementColors.ice);
        stMat.opacity = 0.72;
      } else if (ent.statuses.wet > 0) {
        rig.statusRing.visible = true;
        stMat.color.setHex(theme.elementColors.water);
        stMat.opacity = 0.58;
      } else {
        rig.statusRing.visible = false;
      }

      // Staff orb floats & pulses during cast
      const castGlow = ent.cast ? 1.45 : 1.0;
      rig.staffOrb.scale.setScalar(castGlow);
      rig.staffOrb.position.y = 1.65 + Math.sin(this.time * 5.2) * 0.08;
      if (ent.cast) {
        (rig.staffOrb.material as THREE.MeshBasicMaterial).color.setHex(
          theme.elementColors[ent.cast.skill.element]
        );
      } else {
        (rig.staffOrb.material as THREE.MeshBasicMaterial).color.setHex(
          ent.team === 'player' ? theme.playerAccentHex : theme.enemyAccentHex
        );
      }
    }

    for (const [id, rig] of this.wizards) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.root);
        this.wizards.delete(id);
      }
    }
  }

  private createWizardRig(ent: Entity, theme: VisualTheme): WizardRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const isPlayer = ent.team === 'player';
    const cloakHex = isPlayer ? theme.playerCloakHex : theme.enemyCloakHex;
    const accentHex = isPlayer ? theme.playerAccentHex : theme.enemyAccentHex;

    const cloakMat = new THREE.MeshStandardMaterial({
      color: cloakHex,
      roughness: 0.65,
      metalness: 0.15,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.35,
      metalness: 0.5,
    });
    const hoodMat = new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x1e2c3a : 0x3b1720,
      roughness: 0.7,
    });
    const staffMat = new THREE.MeshStandardMaterial({
      color: 0x5c4632,
      roughness: 0.8,
    });

    const bodyMeshes: { mesh: THREE.Mesh; baseMat: THREE.Material }[] = [];

    // Layered arcane robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 1.35, 12), cloakMat);
    robe.position.y = 0.68;
    robe.castShadow = true;
    bodyGroup.add(robe);
    bodyMeshes.push({ mesh: robe, baseMat: cloakMat });

    // Mantle shoulders
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 0.28, 10), trimMat);
    mantle.position.y = 1.24;
    mantle.castShadow = true;
    bodyGroup.add(mantle);
    bodyMeshes.push({ mesh: mantle, baseMat: trimMat });

    // Wizard head + pointed arcane hat (Dummy has target crest)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), hoodMat);
    head.position.y = 1.56;
    head.castShadow = true;
    bodyGroup.add(head);
    bodyMeshes.push({ mesh: head, baseMat: hoodMat });

    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.72, 10), cloakMat);
    hat.position.set(0, 1.96, -0.05);
    hat.rotation.x = -0.14;
    hat.castShadow = true;
    bodyGroup.add(hat);
    bodyMeshes.push({ mesh: hat, baseMat: cloakMat });

    // Forward visor/eye marker so facing direction is unmistakable
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.08, 0.12),
      new THREE.MeshBasicMaterial({ color: accentHex })
    );
    visor.position.set(0, 1.56, 0.22);
    bodyGroup.add(visor);

    // Staff on right hand + floating arcane orb inside pivot group for swing animation
    const staffGroup = new THREE.Group();
    bodyGroup.add(staffGroup);

    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.55, 6), staffMat);
    staff.position.set(0.48, 0.85, 0.25);
    staff.rotation.x = 0.18;
    staffGroup.add(staff);
    bodyMeshes.push({ mesh: staff, baseMat: staffMat });

    const staffOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshBasicMaterial({ color: accentHex })
    );
    staffOrb.position.set(0.48, 1.65, 0.4);
    staffGroup.add(staffOrb);

    // Arcane Guard 3D hexagonal barrier dome
    const guardDome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.28,
        wireframe: true,
        depthWrite: false,
      })
    );
    guardDome.position.y = 1.05;
    guardDome.visible = false;
    root.add(guardDome);

    // Storm Lock-On diamond reticle around enemy torso
    const lockReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffd36e,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    );
    lockReticle.position.y = 1.25;
    lockReticle.visible = !isPlayer;
    root.add(lockReticle);

    // Ground identity ring (Priority 1 readability layer)
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.79, 32),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.03;
    root.add(footRing);

    // Diegetic Mana Arc
    const manaArc = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 0.98, 28),
      new THREE.MeshBasicMaterial({
        color: 0x5bc8ff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    manaArc.rotation.x = -Math.PI / 2;
    manaArc.position.y = 0.032;
    root.add(manaArc);

    // 3 Diegetic Cooldown Pips along bottom arc of player's feet
    const cdPips: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const pip = new THREE.Mesh(
        new THREE.CircleGeometry(0.11, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false })
      );
      pip.rotation.x = -Math.PI / 2;
      const ang = Math.PI * 0.5 + (i - 1) * 0.36;
      pip.position.set(Math.cos(ang) * 1.18, 0.036, Math.sin(ang) * 1.18);
      root.add(pip);
      cdPips.push(pip);
    }

    // Status effect outer ring
    const statusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 0.95, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })
    );
    statusRing.rotation.x = -Math.PI / 2;
    statusRing.position.y = 0.038;
    statusRing.visible = false;
    root.add(statusRing);

    this.scene.add(root);
    return {
      root,
      bodyGroup,
      bodyMeshes,
      footRing,
      manaArc,
      cdPips,
      statusRing,
      staffGroup,
      staffOrb,
      guardDome,
      lockReticle,
    };
  }

  private syncSpells(
    activeSpells: ActiveSpell[],
    theme: VisualTheme,
    cameraPos?: THREE.Vector3
  ): void {
    const aliveIds = new Set<string>();

    for (const sp of activeSpells) {
      aliveIds.add(sp.id);
      let rig = this.spells.get(sp.id);
      if (!rig) {
        rig = this.createSpellRig(sp, theme);
        this.spells.set(sp.id, rig);
      }

      if (sp.kind === 'wall') {
        rig.mesh.position.set(sp.pos.x, 0, sp.pos.z);
        rig.mesh.rotation.y = Math.atan2(sp.dir.x, sp.dir.z);
        const age = sp.maxTtl - sp.ttl;
        const rise = Math.min(1, age / 0.14);
        const fadeOut = sp.ttl < 0.35 ? sp.ttl / 0.35 : 1;
        rig.mesh.scale.set(1, Math.max(0.08, rise * fadeOut), 1);

        // Anti-occlusion: fade towering wall semi-transparent when very close to camera lens!
        if (cameraPos) {
          const camD = Math.hypot(cameraPos.x - sp.pos.x, cameraPos.z - sp.pos.z);
          const nearCam = camD < 4.2;
          rig.mesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const m = obj.material as THREE.MeshStandardMaterial;
              m.transparent = nearCam || sp.element === 'water' || sp.element === 'wind' || sp.element === 'fire';
              m.opacity = nearCam ? 0.32 : sp.element === 'earth' || sp.element === 'ice' ? 0.96 : 0.68;
            }
          });
        }
      } else {
        rig.mesh.position.set(sp.pos.x, 1.05, sp.pos.z);
        rig.mesh.rotation.y += 0.18;
        rig.mesh.rotation.x += 0.1;
        const sc = Math.max(0.45, sp.radius / 0.42);
        rig.mesh.scale.setScalar(sc);
      }
    }

    for (const [id, rig] of this.spells) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.mesh);
        this.spells.delete(id);
      }
    }
  }

  private createSpellRig(sp: ActiveSpell, theme: VisualTheme): SpellRig {
    const group = new THREE.Group();
    const colorHex = sp.kind === 'basic_bolt' ? theme.elementColors.arcane : theme.elementColors[sp.element];

    if (sp.kind === 'wall') {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: sp.element === 'ice' || sp.element === 'water' ? 0.2 : 0.85,
        metalness: 0.12,
        transparent: sp.element === 'water' || sp.element === 'wind' || sp.element === 'fire',
        opacity: sp.element === 'earth' || sp.element === 'ice' ? 0.96 : 0.68,
        emissive: sp.element === 'fire' || sp.element === 'lightning' ? colorHex : 0x000000,
        emissiveIntensity: 0.45,
      });

      // Storm-scale towering stone/elemental wall pillars (2.6m - 3.2m tall, Doton style!)
      const pillars = 5;
      const segW = sp.width / pillars;
      for (let i = 0; i < pillars; i++) {
        const h = 2.65 + (i % 2 === 0 ? 0.58 : 0.18);
        const block = new THREE.Mesh(new THREE.BoxGeometry(segW * 0.94, h, 0.72), mat);
        block.position.set(-sp.width * 0.5 + segW * (i + 0.5), h * 0.5, 0);
        block.castShadow = true;
        block.receiveShadow = true;
        group.add(block);
      }
    } else {
      const geo =
        sp.element === 'earth'
          ? new THREE.DodecahedronGeometry(0.42, 0)
          : sp.element === 'lightning'
            ? new THREE.OctahedronGeometry(0.38, 0)
            : new THREE.SphereGeometry(0.38, 12, 10);

      const core = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: sp.element === 'earth' ? 0.12 : 0.85,
          roughness: 0.35,
        })
      );
      core.castShadow = true;
      group.add(core);

      // Subtle outer halo ring for readability
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.52, 18),
        new THREE.MeshBasicMaterial({
          color: sp.team === 'enemy' ? 0xff5a5a : 0xffffff,
          transparent: true,
          opacity: 0.6,
          side: THREE.DoubleSide,
        })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.82;
      group.add(halo);
    }

    this.scene.add(group);
    return { mesh: group, kind: sp.kind };
  }

  private syncSurfaces(activeSurfaces: SurfaceObject[], theme: VisualTheme): void {
    const aliveIds = new Set<string>();

    for (const surf of activeSurfaces) {
      aliveIds.add(surf.id);
      let rig = this.surfaces.get(surf.id);
      if (!rig || rig.kind !== surf.kind) {
        if (rig) this.scene.remove(rig.group);
        rig = this.createSurfaceRig(surf, theme);
        this.surfaces.set(surf.id, rig);
      }

      rig.group.position.set(surf.pos.x, 0.02, surf.pos.z);
      const fade = surf.ttl < 0.6 ? surf.ttl / 0.6 : 1;
      rig.disc.scale.set(surf.radius, surf.radius, 1);
      rig.rim.scale.set(surf.radius, surf.radius, 1);
      rig.puffs.scale.setScalar(surf.radius * 0.55);

      const baseOpacity = surf.kind === 'steam' ? 0.5 : surf.kind === 'ice' ? 0.65 : 0.52;
      (rig.disc.material as THREE.MeshBasicMaterial).opacity = baseOpacity * fade;
      (rig.rim.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;

      // Steam & fire vertical drift
      if (surf.kind === 'steam' || surf.kind === 'fire') {
        rig.puffs.rotation.y = this.time * (surf.kind === 'fire' ? 1.8 : 0.45);
      }

      // Electrified conductive surface pulsing arc ring!
      if (surf.electrifiedTimer > 0) {
        rig.electricRing.visible = true;
        const pulse = surf.radius * (0.95 + Math.sin(this.time * 38) * 0.08);
        rig.electricRing.scale.set(pulse, pulse, 1);
        (rig.electricRing.material as THREE.MeshBasicMaterial).color.setHex(
          theme.elementColors.lightning
        );
      } else {
        rig.electricRing.visible = false;
      }
    }

    for (const [id, rig] of this.surfaces) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.group);
        this.surfaces.delete(id);
      }
    }
  }

  private createSurfaceRig(surf: SurfaceObject, theme: VisualTheme): SurfaceRig {
    const group = new THREE.Group();
    const colorHex = theme.surfaceColors[surf.kind];

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    group.add(disc);

    const rim = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: surf.kind === 'ice' ? 0xffffff : colorHex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.005;
    group.add(rim);

    // 3D volumetric height for Storm Third-Person Steam (Kirigakure 2.5m mist!) and Fire flames
    const puffs = new THREE.Group();
    if (surf.kind === 'steam') {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe6eff5,
        transparent: true,
        opacity: 0.64,
        roughness: 1,
        depthWrite: false,
      });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), mat);
        puff.position.set(Math.cos(ang) * 0.78, 1.15 + (i % 3) * 0.6, Math.sin(ang) * 0.78);
        puffs.add(puff);
      }
    } else if (surf.kind === 'fire') {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78 });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.35, 5), mat);
        flame.position.set(Math.cos(ang) * 0.85, 0.68, Math.sin(ang) * 0.85);
        puffs.add(flame);
      }
    }
    group.add(puffs);

    const electricRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.04, 28),
      new THREE.MeshBasicMaterial({
        color: theme.elementColors.lightning,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    electricRing.rotation.x = -Math.PI / 2;
    electricRing.position.y = 0.015;
    electricRing.visible = false;
    group.add(electricRing);

    this.scene.add(group);
    return { group, disc, rim, puffs, electricRing, kind: surf.kind };
  }
}
