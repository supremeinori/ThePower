import * as THREE from 'three';
import type { Entity, SkillBlueprint, Vec2 } from '../core/types';
import { dist } from '../core/reactionEngine';
import type { VisualTheme } from './themes';

interface TelegraphSlot {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerFill: THREE.Mesh;
  verticalRim: THREE.Mesh;
  lineRect: THREE.Mesh;
  lineFill: THREE.Mesh;
  wallBox: THREE.Mesh;
  wallFill: THREE.Mesh;
}

/**
 * Renders standardized floor telegraphs (y = 0.04) for casting entities
 * AND live preview footprint while editing a skill in the Skill Crafter.
 */
export class TelegraphRenderer {
  private readonly slots = new Map<string, TelegraphSlot>();
  private readonly previewSlot: TelegraphSlot;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.previewSlot = this.createSlot(0xe6bf73, 0.35);
    this.previewSlot.group.visible = false;
  }

  private createSlot(colorHex: number, baseOpacity: number): TelegraphSlot {
    const group = new THREE.Group();
    group.position.y = 0.045;

    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: baseOpacity + 0.32,
      depthWrite: false,
    });
    const fillMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    });

    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.0, 40), ringMat);
    outerRing.rotation.x = -Math.PI / 2;

    const innerFill = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), fillMat);
    innerFill.rotation.x = -Math.PI / 2;

    // Vertical translucent danger rim (height 0.58m) so low third-person camera reads Zone depth cleanly!
    const verticalRim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.0, 0.58, 36, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: baseOpacity * 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    verticalRim.position.y = 0.29;

    const lineRect = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMat.clone());
    lineRect.rotation.x = -Math.PI / 2;

    const lineFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat.clone());
    lineFill.rotation.x = -Math.PI / 2;

    const wallBox = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMat.clone());
    wallBox.rotation.x = -Math.PI / 2;

    const wallFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat.clone());
    wallFill.rotation.x = -Math.PI / 2;

    group.add(outerRing, innerFill, verticalRim, lineRect, lineFill, wallBox, wallFill);
    this.scene.add(group);

    return { group, outerRing, innerFill, verticalRim, lineRect, lineFill, wallBox, wallFill };
  }

  sync(
    entities: Entity[],
    theme: VisualTheme,
    crafterPreview: { skill: SkillBlueprint; origin: Vec2; target: Vec2 } | null
  ): void {
    const activeIds = new Set<string>();

    for (const ent of entities) {
      if (!ent.cast) continue;
      activeIds.add(ent.id);

      let slot = this.slots.get(ent.id);
      const colorHex = ent.team === 'enemy' ? 0xff4949 : theme.elementColors[ent.cast.skill.element];
      if (!slot) {
        slot = this.createSlot(colorHex, ent.team === 'enemy' ? 0.28 : 0.22);
        this.slots.set(ent.id, slot);
      }

      const progress = Math.min(1, ent.cast.elapsed / Math.max(0.01, ent.cast.total));
      this.applyTelegraph(
        slot,
        ent.cast.skill,
        ent.pos,
        ent.cast.target,
        ent.cast.dir,
        progress,
        colorHex
      );
      slot.group.visible = true;
    }

    for (const [id, slot] of this.slots) {
      if (!activeIds.has(id)) {
        slot.group.visible = false;
      }
    }

    // Live Split-Screen Skill Crafter Hitbox Preview!
    if (crafterPreview) {
      const { skill, origin, target } = crafterPreview;
      const dx = target.x - origin.x;
      const dz = target.z - origin.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const dir = { x: dx / len, z: dz / len };
      const previewColor = skill.computed.isValid ? theme.elementColors[skill.element] : 0xff4444;
      this.applyTelegraph(this.previewSlot, skill, origin, target, dir, 0.45, previewColor);
      this.previewSlot.group.visible = true;
    } else {
      this.previewSlot.group.visible = false;
    }
  }

  private applyTelegraph(
    slot: TelegraphSlot,
    skill: SkillBlueprint,
    origin: Vec2,
    target: Vec2,
    dir: Vec2,
    progress: number,
    colorHex: number
  ): void {
    slot.outerRing.visible = false;
    slot.innerFill.visible = false;
    slot.verticalRim.visible = false;
    slot.lineRect.visible = false;
    slot.lineFill.visible = false;
    slot.wallBox.visible = false;
    slot.wallFill.visible = false;

    const setCol = (mesh: THREE.Mesh) => {
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    };
    setCol(slot.outerRing);
    setCol(slot.innerFill);
    setCol(slot.verticalRim);
    setCol(slot.lineRect);
    setCol(slot.lineFill);
    setCol(slot.wallBox);
    setCol(slot.wallFill);

    const p = skill.params;
    const angle = Math.atan2(dir.x, dir.z);

    if (skill.delivery === 'zone') {
      const radius = 2.0 * p.scale;
      const maxRange = 10.5;
      const d = dist(origin, target);
      const tx = d > maxRange ? origin.x + dir.x * maxRange : target.x;
      const tz = d > maxRange ? origin.z + dir.z * maxRange : target.z;

      slot.group.position.set(tx, 0.045, tz);
      slot.group.rotation.y = 0;

      slot.outerRing.visible = true;
      slot.outerRing.scale.set(radius, radius, 1);

      slot.verticalRim.visible = true;
      slot.verticalRim.scale.set(radius, 1, radius);

      slot.innerFill.visible = true;
      const fillR = Math.max(0.08, radius * progress);
      slot.innerFill.scale.set(fillR, fillR, 1);
    } else if (skill.delivery === 'nova') {
      const radius = 3.0 * p.scale;
      slot.group.position.set(origin.x, 0.045, origin.z);
      slot.group.rotation.y = 0;

      slot.outerRing.visible = true;
      slot.outerRing.scale.set(radius, radius, 1);

      slot.verticalRim.visible = true;
      slot.verticalRim.scale.set(radius, 1, radius);

      slot.innerFill.visible = true;
      const fillR = Math.max(0.1, radius * progress);
      slot.innerFill.scale.set(fillR, fillR, 1);
    } else if (skill.delivery === 'projectile' || skill.delivery === 'dash') {
      const length = skill.delivery === 'dash' ? 4.8 * (0.85 + 0.15 * p.scale) : 9.0;
      const width = skill.delivery === 'dash' ? 1.0 * p.scale : 0.85 * p.scale;

      slot.group.position.set(origin.x, 0.045, origin.z);
      slot.group.rotation.y = angle;

      slot.lineRect.visible = true;
      slot.lineRect.scale.set(width, length, 1);
      slot.lineRect.position.set(0, 0, length * 0.5);
      (slot.lineRect.material as THREE.MeshBasicMaterial).opacity = 0.2;

      slot.lineFill.visible = true;
      const fillLen = Math.max(0.2, length * progress);
      slot.lineFill.scale.set(width * 0.72, fillLen, 1);
      slot.lineFill.position.set(0, 0.004, fillLen * 0.5);
      (slot.lineFill.material as THREE.MeshBasicMaterial).opacity = 0.48;
    } else if (skill.delivery === 'wall') {
      const wallDist = Math.min(4.8, Math.max(2.0, dist(origin, target)));
      const wallWidth = 3.2 * p.scale;
      const wx = origin.x + dir.x * wallDist;
      const wz = origin.z + dir.z * wallDist;

      slot.group.position.set(wx, 0.045, wz);
      slot.group.rotation.y = angle;

      slot.wallBox.visible = true;
      slot.wallBox.scale.set(wallWidth, 0.85, 1);
      slot.wallBox.position.set(0, 0, 0);
      (slot.wallBox.material as THREE.MeshBasicMaterial).opacity = 0.28;

      slot.wallFill.visible = true;
      slot.wallFill.scale.set(wallWidth * progress, 0.55, 1);
      slot.wallFill.position.set(0, 0.004, 0);
      (slot.wallFill.material as THREE.MeshBasicMaterial).opacity = 0.55;
    }
  }
}
