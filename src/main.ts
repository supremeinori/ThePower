import './styles.css';
import { BgmManager } from './audio/bgmManager';
import { SfxSynth } from './audio/sfxSynth';
import { makeQuickLabSkill, PRESET_LOADOUTS } from './core/presets';
import type { ElementId } from './core/types';
import { WorldSimulation } from './core/world';
import { EntityRenderer } from './render/entityRenderer';
import { InputRaycaster } from './render/inputRaycaster';
import { SceneManager } from './render/sceneManager';
import { TelegraphRenderer } from './render/telegraphRenderer';
import type { VisualThemeId } from './render/themes';
import { VfxSystem } from './render/vfxSystem';
import { HudView } from './ui/hud';
import { ScoutingOverlay } from './ui/scoutingOverlay';
import { SkillCrafterDrawer } from './ui/skillCrafter';

const canvasRoot = document.getElementById('canvas-root')!;
const floatLayer = document.getElementById('floating-layer')!;
const hudRoot = document.getElementById('hud-root')!;
const crafterEl = document.getElementById('crafter-drawer')!;
const scoutingEl = document.getElementById('scouting-overlay')!;

// Core Simulation (Headless 2D XZ)
const world = new WorldSimulation(PRESET_LOADOUTS[0].loadout);

// Three.js Render Pipeline (3D Angled Top-Down)
const sceneMgr = new SceneManager(canvasRoot);
const raycaster = new InputRaycaster(sceneMgr.scene);
const entityRenderer = new EntityRenderer(sceneMgr.scene);
const telegraphRenderer = new TelegraphRenderer(sceneMgr.scene);
const vfx = new VfxSystem(sceneMgr.scene);

// Audio Layer (Web Audio SFX + Procedural/Google Flow BGM with Ducking)
const sfx = new SfxSynth();
const bgm = new BgmManager();
let audioUnlocked = false;
let currentThemeId: VisualThemeId = 'classic_arcane';
let botPresetIdx = 1;

function ensureAudioUnlocked(): void {
  if (audioUnlocked) return;
  audioUnlocked = true;
  const ctx = sfx.unlock();
  bgm.start(ctx);
}

// UI Layer
const crafter = new SkillCrafterDrawer(crafterEl, PRESET_LOADOUTS[0].loadout, sceneMgr.theme, {
  onLoadoutChange: (loadout) => {
    world.setPlayerLoadout(loadout);
  },
  onTestCast: (skill) => {
    ensureAudioUnlocked();
    const p = world.getPlayer();
    const e = world.getEnemy();
    const target = e ? { ...e.pos } : { x: p.pos.x + 4, z: p.pos.z };
    world.castAdhocSkill(p, skill, target);
  },
  onClose: () => {},
});

const hud = new HudView(hudRoot, floatLayer, {
  onModeChange: (mode) => {
    ensureAudioUnlocked();
    if (mode === 'duel') crafter.toggle(false);
    world.setupMode(mode, botPresetIdx);
    bgm.setIntensity(mode === 'duel' ? 'duel' : 'calm');
  },
  onToggleCrafter: () => {
    ensureAudioUnlocked();
    crafter.toggle();
  },
  onToggleTheme: () => {
    currentThemeId = currentThemeId === 'classic_arcane' ? 'void_azure' : 'classic_arcane';
    sceneMgr.setTheme(currentThemeId);
    entityRenderer.rebuildTheme(sceneMgr.theme);
    crafter.setTheme(sceneMgr.theme);
  },
  onToggleMute: () => {
    ensureAudioUnlocked();
    const nextMuted = !sfx.muted;
    sfx.muted = nextMuted;
    bgm.setMuted(nextMuted);
  },
  onToggleDummyFire: () => {
    world.match.dummyAutoFire = !world.match.dummyAutoFire;
  },
  onClearArena: () => {
    world.clearArena();
  },
  onQuickLabCast: (el) => {
    ensureAudioUnlocked();
    const target =
      Math.hypot(raycaster.aimTarget.x, raycaster.aimTarget.z) > 0.1
        ? raycaster.aimTarget
        : world.getEnemy().pos;
    world.castAdhocSkill(world.getPlayer(), makeQuickLabSkill(el), target);
  },
  onClickSkillSlot: (slot) => {
    ensureAudioUnlocked();
    world.queuePlayerSkill(slot, world.getEnemy().pos);
  },
  onClickDash: () => {
    ensureAudioUnlocked();
    const move = getMoveInput();
    const p = world.getPlayer();
    const dir =
      Math.hypot(move.x, move.z) > 0.05
        ? move
        : { x: raycaster.aimTarget.x - p.pos.x, z: raycaster.aimTarget.z - p.pos.z };
    world.queuePlayerEvadeDash(dir);
  },
});

const scouting = new ScoutingOverlay(scoutingEl, {
  onSkipScouting: () => {
    ensureAudioUnlocked();
    world.skipScouting();
  },
  onRematch: () => {
    ensureAudioUnlocked();
    world.setupMode('duel', botPresetIdx);
  },
  onNextRival: () => {
    ensureAudioUnlocked();
    botPresetIdx = (botPresetIdx + 1) % PRESET_LOADOUTS.length;
    world.setupMode('duel', botPresetIdx);
  },
  onBackPlayground: () => {
    world.setupMode('playground');
    bgm.setIntensity('calm');
  },
});

// Keyboard & Pointer Controls
const keys = new Set<string>();
const LAB_KEY_MAP: Record<string, ElementId> = {
  Digit1: 'water',
  Digit2: 'fire',
  Digit3: 'earth',
  Digit4: 'wind',
  Digit5: 'ice',
  Digit6: 'lightning',
};

function isTypingInField(ev: KeyboardEvent): boolean {
  const tag = (ev.target as HTMLElement | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Escape' && crafter.isOpen) {
    crafter.toggle(false);
    return;
  }
  if (isTypingInField(ev)) return;

  if (ev.code === 'Tab') {
    ev.preventDefault();
    ensureAudioUnlocked();
    crafter.toggle();
    return;
  }

  ensureAudioUnlocked();
  keys.add(ev.code);

  if (ev.code === 'Space') {
    ev.preventDefault();
    const move = getMoveInput();
    const p = world.getPlayer();
    const dir =
      Math.hypot(move.x, move.z) > 0.05
        ? move
        : { x: raycaster.aimTarget.x - p.pos.x, z: raycaster.aimTarget.z - p.pos.z };
    world.queuePlayerEvadeDash(dir);
    return;
  }

  if (ev.code === 'KeyQ') world.queuePlayerSkill(0, raycaster.aimTarget);
  if (ev.code === 'KeyE') world.queuePlayerSkill(1, raycaster.aimTarget);
  if (ev.code === 'KeyX') world.queuePlayerSkill(2, raycaster.aimTarget);

  if (world.match.mode === 'playground' && LAB_KEY_MAP[ev.code]) {
    world.castAdhocSkill(world.getPlayer(), makeQuickLabSkill(LAB_KEY_MAP[ev.code]), raycaster.aimTarget);
  }
});

window.addEventListener('keyup', (ev) => {
  keys.delete(ev.code);
});

sceneMgr.renderer.domElement.addEventListener('pointermove', (ev) => {
  raycaster.updateFromPointer(ev.clientX, ev.clientY, sceneMgr.renderer.domElement, sceneMgr.camera);
});

sceneMgr.renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  ensureAudioUnlocked();
  raycaster.updateFromPointer(ev.clientX, ev.clientY, sceneMgr.renderer.domElement, sceneMgr.camera);
  world.queuePlayerBasic(raycaster.aimTarget);
});

// Fixed-Timestep 60Hz Game Loop
const FIXED_DT = 1 / 60;
let accumulator = 0;
let lastFrame = performance.now();

function getMoveInput(): { x: number; z: number } {
  let x = 0;
  let z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  const len = Math.hypot(x, z);
  return len > 0 ? { x: x / len, z: z / len } : { x: 0, z: 0 };
}

function tick(now: number): void {
  const frameDt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  accumulator += frameDt;

  const moveInput = getMoveInput();

  while (accumulator >= FIXED_DT) {
    const events = world.step(FIXED_DT, moveInput, raycaster.aimTarget);
    for (const ev of events) {
      vfx.handleEvent(ev, sceneMgr.theme);
      sfx.handleEvent(ev, () => bgm.duck());
      hud.spawnFloatingEvent(ev, (pos, y) => sceneMgr.projectToScreen(pos, y));

      if (ev.type === 'hit') {
        sceneMgr.addImpactKick(ev.dir, ev.comboCount, ev.isHeavy);
      } else if (ev.type === 'clash') {
        sceneMgr.addClashShake(0.55);
      } else if (ev.type === 'reaction' && ev.kind === 'conduct') {
        sceneMgr.addClashShake(0.65);
      }
    }
    accumulator -= FIXED_DT;
  }

  const player = world.getPlayer();
  const enemy = world.getEnemy();

  // Camera & VFX keep updating smoothly even during 2-frame Hitstop so impacts feel weighty, not laggy!
  sceneMgr.updateCamera(
    frameDt,
    player.pos,
    raycaster.aimTarget,
    crafter.isOpen,
    world.slowMoTimer > 0
  );
  vfx.update(frameDt);
  entityRenderer.sync(frameDt, world.entities, world.spells, world.surfaces, sceneMgr.theme);

  const previewSkill = crafter.getPreviewSkill();
  telegraphRenderer.sync(
    world.entities,
    sceneMgr.theme,
    previewSkill
      ? { skill: previewSkill, origin: player.pos, target: raycaster.aimTarget }
      : null
  );

  hud.update(player, enemy, world.match, sceneMgr.theme, sfx.muted, crafter.isOpen);
  scouting.sync(world.match, player, enemy);

  sceneMgr.render();
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
