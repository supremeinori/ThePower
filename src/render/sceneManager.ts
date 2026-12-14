import * as THREE from 'three';
import { ARENA_RADIUS } from '../core/world';
import type { Vec2 } from '../core/types';
import { VISUAL_THEMES, type VisualTheme, type VisualThemeId } from './themes';

export class SceneManager {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly container: HTMLElement;

  theme: VisualTheme = VISUAL_THEMES.classic_arcane;

  // Camera dynamics: look-ahead + directional kick + combo-scaled trauma shake + finisher zoom
  private camFocus = new THREE.Vector3(0, 0, 0);
  private kickOffset = new THREE.Vector3(0, 0, 0);
  private kickVel = new THREE.Vector3(0, 0, 0);
  private trauma = 0;
  private shakePhase = 0;
  private zoomOffset = 0;

  // Arena mesh references so theme swaps cleanly without rebuilding scene
  private floorMat!: THREE.MeshStandardMaterial;
  private innerFloorMat!: THREE.MeshStandardMaterial;
  private ringMat!: THREE.MeshBasicMaterial;
  private pillarMat!: THREE.MeshStandardMaterial;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.theme.bgHex, 0.014);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 120);
    this.camera.position.set(0, 21, 17);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildArena();
    window.addEventListener('resize', this.handleResize);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x262030, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff1dc, 1.35);
    dir.position.set(10, 24, 12);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 1024;
    dir.shadow.mapSize.height = 1024;
    dir.shadow.camera.near = 4;
    dir.shadow.camera.far = 55;
    const d = 18;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0008;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight(0x7ca6e8, 0.45);
    rim.position.set(-14, 12, -14);
    this.scene.add(rim);
  }

  private buildArena(): void {
    // Outer pedestal slab
    this.floorMat = new THREE.MeshStandardMaterial({
      color: this.theme.floorHex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const arenaBase = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.5, ARENA_RADIUS + 1.1, 0.9, 64),
      this.floorMat
    );
    arenaBase.position.y = -0.45;
    arenaBase.receiveShadow = true;
    this.scene.add(arenaBase);

    // Inner sanctum disc (gives clear spatial reference without noisy grid lines)
    this.innerFloorMat = new THREE.MeshStandardMaterial({
      color: this.theme.floorInnerHex,
      roughness: 0.84,
      metalness: 0.1,
    });
    const innerDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS * 0.56, ARENA_RADIUS * 0.56, 0.02, 48),
      this.innerFloorMat
    );
    innerDisc.position.y = 0.002;
    innerDisc.receiveShadow = true;
    this.scene.add(innerDisc);

    // Engraved arcane border rings
    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.theme.ringAccentHex,
      transparent: true,
      opacity: 0.34,
    });

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS - 0.12, ARENA_RADIUS + 0.08, 72),
      this.ringMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.015;
    this.scene.add(outerRing);

    const midRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS * 0.56 - 0.05, ARENA_RADIUS * 0.56 + 0.05, 64),
      this.ringMat
    );
    midRing.rotation.x = -Math.PI / 2;
    midRing.position.y = 0.015;
    this.scene.add(midRing);

    // Center compass emblem
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.24, 36), this.ringMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.015;
    this.scene.add(centerRing);

    // Perimeter low stone obelisks (placed outside arena boundary so they never occlude play)
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: this.theme.pillarHex,
      roughness: 0.78,
      metalness: 0.15,
    });
    const pillarCount = 12;
    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2;
      const dist = ARENA_RADIUS + 1.05;
      const h = i % 2 === 0 ? 1.65 : 1.05;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.95, h, 0.95), this.pillarMat);
      pillar.position.set(Math.cos(ang) * dist, h * 0.5 - 0.2, Math.sin(ang) * dist);
      pillar.rotation.y = -ang;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
    }
  }

  setTheme(themeId: VisualThemeId): void {
    this.theme = VISUAL_THEMES[themeId];
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.theme.bgHex, 0.014);
    this.floorMat.color.setHex(this.theme.floorHex);
    this.innerFloorMat.color.setHex(this.theme.floorInnerHex);
    this.ringMat.color.setHex(this.theme.ringAccentHex);
    this.pillarMat.color.setHex(this.theme.pillarHex);
  }

  /**
   * Directional Camera Kick + Combo-Scaled Trauma Shake
   * Higher comboCount increases punch strength smoothly up to a safe readability cap.
   */
  addImpactKick(dir: Vec2, comboCount: number, isHeavy: boolean): void {
    const comboMult = 1 + Math.min(comboCount, 10) * 0.14;
    const baseKick = isHeavy ? 0.55 : 0.24;
    const kickMag = Math.min(1.25, baseKick * comboMult);
    this.kickVel.x += dir.x * kickMag * 12;
    this.kickVel.z += dir.z * kickMag * 12;

    const traumaAdd = (isHeavy ? 0.42 : 0.17) * (1 + Math.min(comboCount, 10) * 0.12);
    this.trauma = Math.min(1.0, this.trauma + traumaAdd);
  }

  addClashShake(intensity = 0.55): void {
    this.trauma = Math.min(1.0, this.trauma + intensity);
  }

  updateCamera(
    dt: number,
    playerPos: Vec2,
    aimTarget: Vec2,
    drawerOpen: boolean,
    isSlowMoFinisher: boolean
  ): void {
    // 15% cursor look-ahead toward mouse aim, capped gently so arena stays centered
    const lookX = Math.max(-2.6, Math.min(2.6, (aimTarget.x - playerPos.x) * 0.16));
    const lookZ = Math.max(-2.2, Math.min(2.2, (aimTarget.z - playerPos.z) * 0.16));

    // When split-screen Skill Crafter drawer is open on left, shift target slightly left so arena sits nicely on right
    const drawerShiftX = drawerOpen ? -2.8 : 0;

    const targetX = playerPos.x * 0.36 + lookX + drawerShiftX;
    const targetZ = playerPos.z * 0.36 + lookZ;

    const smooth = 1 - Math.exp(-7.5 * dt);
    this.camFocus.x += (targetX - this.camFocus.x) * smooth;
    this.camFocus.z += (targetZ - this.camFocus.z) * smooth;

    // Damped spring for directional impact kick
    const stiffness = 180;
    const damping = 18;
    this.kickVel.x += (-stiffness * this.kickOffset.x - damping * this.kickVel.x) * dt;
    this.kickVel.z += (-stiffness * this.kickOffset.z - damping * this.kickVel.z) * dt;
    this.kickOffset.x += this.kickVel.x * dt;
    this.kickOffset.z += this.kickVel.z * dt;

    // Trauma decay + smooth multi-frequency shake (never harsh pure random jitter)
    this.trauma = Math.max(0, this.trauma - 2.4 * dt);
    this.shakePhase += dt * 46;
    const shakeAmp = this.trauma * this.trauma * 0.55;
    const shakeX = Math.sin(this.shakePhase * 1.13) * shakeAmp;
    const shakeZ = Math.cos(this.shakePhase * 1.47) * shakeAmp;

    // Finisher slow-mo slight zoom-in (6%)
    const desiredZoom = isSlowMoFinisher ? -1.8 : 0;
    this.zoomOffset += (desiredZoom - this.zoomOffset) * (1 - Math.exp(-8 * dt));

    const fx = this.camFocus.x + this.kickOffset.x + shakeX;
    const fz = this.camFocus.z + this.kickOffset.z + shakeZ;

    // Angled top-down ~52 degrees
    this.camera.position.set(fx, 20.5 + this.zoomOffset, fz + 16.2 + this.zoomOffset * 0.78);
    this.camera.lookAt(fx, 0, fz);
  }

  projectToScreen(pos: Vec2, y = 1.6): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(pos.x, y, pos.z);
    v.project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1,
    };
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };
}
