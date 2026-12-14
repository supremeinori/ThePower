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

  // Storm Third-Person Camera state
  private currentPos = new THREE.Vector3(-12, 3.8, 4);
  private currentLook = new THREE.Vector3(0, 1.3, 0);
  private lockedDir = new THREE.Vector2(1, 0);
  private kickOffset = new THREE.Vector3(0, 0, 0);
  private kickVel = new THREE.Vector3(0, 0, 0);
  private trauma = 0;
  private shakePhase = 0;
  private finisherOrbit = 0;
  private currentFov = 48;

  // Theme-swappable materials
  private floorMat!: THREE.MeshStandardMaterial;
  private innerFloorMat!: THREE.MeshStandardMaterial;
  private ringMat!: THREE.MeshBasicMaterial;
  private pillarMat!: THREE.MeshStandardMaterial;
  private skyMat!: THREE.ShaderMaterial;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.theme.bgHex, 0.015);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.3, 180);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    container.appendChild(this.renderer.domElement);

    this.setupSkyDome();
    this.setupLights();
    this.buildArena();
    window.addEventListener('resize', this.handleResize);
  }

  private setupSkyDome(): void {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x0c0a14) },
        midColor: { value: new THREE.Color(0x22192b) },
        horizonColor: { value: new THREE.Color(0x52362d) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.24, 0.82, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(95, 24, 16), this.skyMat);
    this.scene.add(dome);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xeae6ff, 0x2a202c, 0.9);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffe8c7, 1.45);
    dir.position.set(14, 22, 10);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 1024;
    dir.shadow.mapSize.height = 1024;
    dir.shadow.camera.near = 4;
    dir.shadow.camera.far = 60;
    const d = 18;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0008;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight(0x7ca8f0, 0.65);
    rim.position.set(-16, 10, -14);
    this.scene.add(rim);
  }

  private buildArena(): void {
    // Main colosseum floor slab
    this.floorMat = new THREE.MeshStandardMaterial({
      color: this.theme.floorHex,
      roughness: 0.85,
      metalness: 0.1,
    });
    const arenaBase = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.6, ARENA_RADIUS + 1.5, 1.2, 64),
      this.floorMat
    );
    arenaBase.position.y = -0.6;
    arenaBase.receiveShadow = true;
    this.scene.add(arenaBase);

    // Inner sanctum disc
    this.innerFloorMat = new THREE.MeshStandardMaterial({
      color: this.theme.floorInnerHex,
      roughness: 0.82,
      metalness: 0.12,
    });
    const innerDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS * 0.56, ARENA_RADIUS * 0.56, 0.02, 48),
      this.innerFloorMat
    );
    innerDisc.position.y = 0.002;
    innerDisc.receiveShadow = true;
    this.scene.add(innerDisc);

    // Carved stone ring lines + radial spokes (gives strong speed & strafe reference in third-person!)
    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.theme.ringAccentHex,
      transparent: true,
      opacity: 0.36,
    });

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS - 0.14, ARENA_RADIUS + 0.08, 72),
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

    const centerRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.25, 36), this.ringMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.015;
    this.scene.add(centerRing);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.08, ARENA_RADIUS - 1.3), this.ringMat);
      spoke.rotation.x = -Math.PI / 2;
      spoke.rotation.z = -ang;
      const midR = (ARENA_RADIUS + 1.3) * 0.5;
      spoke.position.set(Math.sin(ang) * midR, 0.014, Math.cos(ang) * midR);
      this.scene.add(spoke);
    }

    // Perimeter Storm-style monumental stone pillars & distant horizon monoliths
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: this.theme.pillarHex,
      roughness: 0.78,
      metalness: 0.14,
    });
    const pillarCount = 12;
    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2;
      const dist = ARENA_RADIUS + 1.35;
      const isTall = i % 2 === 0;
      const h = isTall ? 4.4 : 2.1;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 1.1), this.pillarMat);
      pillar.position.set(Math.cos(ang) * dist, h * 0.5 - 0.2, Math.sin(ang) * dist);
      pillar.rotation.y = -ang;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);

      // Subtle glowing rune cap on tall pillars
      if (isTall) {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(1.24, 0.18, 1.24),
          this.ringMat
        );
        cap.position.set(Math.cos(ang) * dist, h - 0.55, Math.sin(ang) * dist);
        cap.rotation.y = -ang;
        this.scene.add(cap);
      }
    }

    // Distant floating arcane monoliths for rich horizon depth in Third-Person!
    const monoMat = new THREE.MeshStandardMaterial({ color: 0x1e1c27, roughness: 0.9 });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + 0.25;
      const dist = 36 + (i % 3) * 9;
      const h = 11 + (i % 4) * 4.5;
      const mono = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 2.4), monoMat);
      mono.position.set(Math.cos(ang) * dist, h * 0.4 - 2.5, Math.sin(ang) * dist);
      mono.rotation.y = -ang + 0.2;
      this.scene.add(mono);
    }
  }

  setTheme(themeId: VisualThemeId): void {
    this.theme = VISUAL_THEMES[themeId];
    this.scene.background = new THREE.Color(this.theme.bgHex);
    this.scene.fog = new THREE.FogExp2(this.theme.bgHex, 0.015);
    this.floorMat.color.setHex(this.theme.floorHex);
    this.innerFloorMat.color.setHex(this.theme.floorInnerHex);
    this.ringMat.color.setHex(this.theme.ringAccentHex);
    this.pillarMat.color.setHex(this.theme.pillarHex);

    if (themeId === 'void_azure') {
      this.skyMat.uniforms.topColor.value.setHex(0x060b16);
      this.skyMat.uniforms.midColor.value.setHex(0x102138);
      this.skyMat.uniforms.horizonColor.value.setHex(0x1f4966);
    } else {
      this.skyMat.uniforms.topColor.value.setHex(0x0c0a14);
      this.skyMat.uniforms.midColor.value.setHex(0x22192b);
      this.skyMat.uniforms.horizonColor.value.setHex(0x52362d);
    }
  }

  /**
   * Returns normalized horizontal camera basis vectors on XZ plane for Storm camera-relative WASD!
   */
  getCameraBasisXZ(): { forward: Vec2; right: Vec2 } {
    const fx = this.currentLook.x - this.camera.position.x;
    const fz = this.currentLook.z - this.camera.position.z;
    const len = Math.max(1e-4, Math.hypot(fx, fz));
    const forward = { x: fx / len, z: fz / len };
    // Right vector in Three.js XZ (forward x up(0,1,0) = (-fz, fx))
    const right = { x: -forward.z, z: forward.x };
    return { forward, right };
  }

  addImpactKick(dir: Vec2, comboCount: number, isHeavy: boolean): void {
    const comboMult = 1 + Math.min(comboCount, 10) * 0.14;
    const baseKick = isHeavy ? 0.55 : 0.24;
    const kickMag = Math.min(1.15, baseKick * comboMult);
    this.kickVel.x += dir.x * kickMag * 12;
    this.kickVel.z += dir.z * kickMag * 12;

    const traumaAdd = (isHeavy ? 0.44 : 0.18) * (1 + Math.min(comboCount, 10) * 0.13);
    this.trauma = Math.min(1.0, this.trauma + traumaAdd);
  }

  addClashShake(intensity = 0.55): void {
    this.trauma = Math.min(1.0, this.trauma + intensity);
  }

  /**
   * Naruto: Ultimate Ninja Storm Dynamic Lock-On Third-Person Camera:
   * - Sits behind and slightly right of the player's shoulder, continuously framing the locked enemy.
   * - Dynamically pulls higher & wider at long range or when active Zones are nearby.
   * - Shifts to Showcase framing when the Skill Crafter drawer is open.
   */
  updateStormCamera(opts: {
    dt: number;
    playerPos: Vec2;
    enemyPos: Vec2;
    drawerOpen: boolean;
    isDashing: boolean;
    comboCount: number;
    hasActiveZone: boolean;
    isSlowMoFinisher: boolean;
  }): void {
    const { dt, playerPos, enemyPos, drawerOpen, isDashing, comboCount, hasActiveZone, isSlowMoFinisher } =
      opts;

    const rawDx = enemyPos.x - playerPos.x;
    const rawDz = enemyPos.z - playerPos.z;
    const duelDist = Math.hypot(rawDx, rawDz);

    // Smoothly track player->enemy lock axis (keep previous axis if overlapping)
    if (duelDist > 0.35) {
      const nx = rawDx / duelDist;
      const nz = rawDz / duelDist;
      const rotSmooth = 1 - Math.exp(-9.0 * dt);
      this.lockedDir.x += (nx - this.lockedDir.x) * rotSmooth;
      this.lockedDir.y += (nz - this.lockedDir.y) * rotSmooth;
      this.lockedDir.normalize();
    }

    const fwdX = this.lockedDir.x;
    const fwdZ = this.lockedDir.y;
    // Right of player->enemy line
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Distance factor: 0 (melee close) -> 1 (far zoning)
    const distT = Math.max(0, Math.min(1, (duelDist - 4.0) / 10.5));
    const backDist = 5.6 + distT * 2.4;
    const height = 2.85 + distT * 1.45 + (hasActiveZone ? 0.95 : 0);
    // Shift camera slightly right (over-the-shoulder); shift further right when Skill Crafter sits on left
    const shoulderRight = drawerOpen ? 2.4 : 0.95;

    let desiredPosX = playerPos.x - fwdX * backDist + rightX * shoulderRight;
    let desiredPosZ = playerPos.z - fwdZ * backDist + rightZ * shoulderRight;
    let desiredPosY = height;

    // Dramatic Finisher Orbit around impact during round-end slow-mo!
    if (isSlowMoFinisher) {
      this.finisherOrbit += dt * 1.3;
      const orbitAng = Math.atan2(desiredPosZ - enemyPos.z, desiredPosX - enemyPos.x) + this.finisherOrbit * 0.55;
      const orbitR = 6.2;
      desiredPosX = enemyPos.x + Math.cos(orbitAng) * orbitR;
      desiredPosZ = enemyPos.z + Math.sin(orbitAng) * orbitR;
      desiredPosY = 2.5;
    } else {
      this.finisherOrbit = 0;
    }

    // Clamp camera softly inside outer monument ring so pillars never block the lens
    const camRad = Math.hypot(desiredPosX, desiredPosZ);
    const maxCamRad = ARENA_RADIUS + 4.2;
    if (camRad > maxCamRad) {
      desiredPosX = (desiredPosX / camRad) * maxCamRad;
      desiredPosZ = (desiredPosZ / camRad) * maxCamRad;
      desiredPosY += 0.9;
    }

    // LookAt weighted 62% toward enemy + 38% player so BOTH wizards stay framed cleanly!
    const lookWeight = drawerOpen ? 0.42 : 0.62;
    const desiredLookX =
      playerPos.x + (enemyPos.x - playerPos.x) * lookWeight - (drawerOpen ? rightX * 1.6 : 0);
    const desiredLookZ =
      playerPos.z + (enemyPos.z - playerPos.z) * lookWeight - (drawerOpen ? rightZ * 1.6 : 0);
    const desiredLookY = 1.25 + distT * 0.2;

    const posSmooth = 1 - Math.exp(-8.5 * dt);
    const lookSmooth = 1 - Math.exp(-11.0 * dt);
    this.currentPos.x += (desiredPosX - this.currentPos.x) * posSmooth;
    this.currentPos.y += (desiredPosY - this.currentPos.y) * posSmooth;
    this.currentPos.z += (desiredPosZ - this.currentPos.z) * posSmooth;

    this.currentLook.x += (desiredLookX - this.currentLook.x) * lookSmooth;
    this.currentLook.y += (desiredLookY - this.currentLook.y) * lookSmooth;
    this.currentLook.z += (desiredLookZ - this.currentLook.z) * lookSmooth;

    // Damped spring for directional hit kick
    const stiffness = 190;
    const damping = 18;
    this.kickVel.x += (-stiffness * this.kickOffset.x - damping * this.kickVel.x) * dt;
    this.kickVel.z += (-stiffness * this.kickOffset.z - damping * this.kickVel.z) * dt;
    this.kickOffset.x += this.kickVel.x * dt;
    this.kickOffset.z += this.kickVel.z * dt;

    // Combo-scaled trauma shake
    this.trauma = Math.max(0, this.trauma - 2.4 * dt);
    this.shakePhase += dt * 48;
    const shakeAmp = this.trauma * this.trauma * 0.42;
    const shakeX = Math.sin(this.shakePhase * 1.13) * shakeAmp;
    const shakeY = Math.cos(this.shakePhase * 1.37) * shakeAmp * 0.65;
    const shakeZ = Math.sin(this.shakePhase * 1.51) * shakeAmp;

    // Dynamic FOV: widens subtly on Rush Dash or high combo streaks, tightens on finisher!
    const targetFov = isSlowMoFinisher
      ? 42
      : isDashing
        ? 55
        : 48 + Math.min(comboCount, 8) * 0.45;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-10 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(
      this.currentPos.x + this.kickOffset.x * 0.55 + shakeX,
      Math.max(1.8, this.currentPos.y + shakeY),
      this.currentPos.z + this.kickOffset.z * 0.55 + shakeZ
    );
    this.camera.lookAt(
      this.currentLook.x + this.kickOffset.x * 0.35,
      this.currentLook.y,
      this.currentLook.z + this.kickOffset.z * 0.35
    );
  }

  projectToScreen(pos: Vec2, y = 1.9): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(pos.x, y, pos.z);
    v.project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1 && v.z > -1,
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
