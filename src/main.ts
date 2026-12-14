import './styles.css';
import { BgmManager } from './audio/bgmManager';
import { SfxSynth } from './audio/sfxSynth';
import { makeQuickLabSkill, PRESET_LOADOUTS } from './core/presets';
import type { ElementId, Vec2 } from './core/types';
import { WorldSimulation } from './core/world';
import { EntityRenderer } from './render/entityRenderer';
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

// Three.js Render Pipeline (Naruto Storm Third-Person Lock-On Arena)
const sceneMgr = new SceneManager(canvasRoot);
const entityRenderer = new EntityRenderer(sceneMgr.scene);
const telegraphRenderer = new TelegraphRenderer(sceneMgr.scene);
const vfx = new VfxSystem(sceneMgr.scene);

// Audio Layer (Web Audio SFX + Google Flow Arcane Duel BGM with Ducking)
const sfx = new SfxSynth();
const bgm = new BgmManager();
let audioUnlocked = false;
let currentThemeId: VisualThemeId = 'classic_arcane';
let botPresetIdx = 1;
let rightMouseHeld = false;

function ensureAudioUnlocked(): void {
  if (audioUnlocked) return;
  audioUnlocked = true;
  const ctx = sfx.unlock();
  bgm.start(ctx);
}

/**
 * Lock-On Target in Storm Third-Person:
 * Aims automatically at the opponent with subtle velocity lead for responsive jutsus.
 */
function getLockedTarget(leadSec = 0.14): Vec2 {
  const e = world.getEnemy();
  if (!e) return { x: 4, z: 0 };
  return {
    x: e.pos.x + e.vel.x * leadSec,
    z: e.pos.z + e.vel.z * leadSec,
  };
}

// UI Layer
const crafter = new SkillCrafterDrawer(crafterEl, PRESET_LOADOUTS[0].loadout, sceneMgr.theme, {
  onLoadoutChange: (loadout) => {
    world.setPlayerLoadout(loadout);
  },
  onTestCast: (skill) => {
    ensureAudioUnlocked();
    world.castAdhocSkill(world.getPlayer(), skill, getLockedTarget(0));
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
    world.castAdhocSkill(world.getPlayer(), makeQuickLabSkill(el), getLockedTarget(0));
  },
  onClickSkillSlot: (slot) => {
    ensureAudioUnlocked();
    world.queuePlayerSkill(slot, getLockedTarget());
  },
  onClickDash: () => {
    ensureAudioUnlocked();
    triggerStormDash();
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

// Keyboard & Pointer Controls (Camera-Relative WASD + Lock-On + RMB Guard)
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

/**
 * Converts WASD into Camera-Relative XZ world vector (W = toward enemy, A/D = circular strafe, S = retreat)
 */
function getCameraRelativeMove(): Vec2 {
  let fwdInput = 0;
  let rightInput = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) fwdInput += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) fwdInput -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;

  if (fwdInput === 0 && rightInput === 0) return { x: 0, z: 0 };

  const { forward, right } = sceneMgr.getCameraBasisXZ();
  const vx = forward.x * fwdInput + right.x * rightInput;
  const vz = forward.z * fwdInput + right.z * rightInput;
  const len = Math.hypot(vx, vz);
  return len > 1e-4 ? { x: vx / len, z: vz / len } : { x: 0, z: 0 };
}

/**
 * Storm-style Space Dash (2 MP, No CD):
 * - Holding A/D/S -> Ninja Side-Step / Back-Dash evade
 * - Holding W or Neutral -> Chakra Rush straight toward locked opponent!
 */
function triggerStormDash(): void {
  const move = getCameraRelativeMove();
  if (Math.hypot(move.x, move.z) > 0.05) {
    world.queuePlayerEvadeDash(move);
  } else {
    const p = world.getPlayer();
    const target = getLockedTarget(0);
    world.queuePlayerEvadeDash({ x: target.x - p.pos.x, z: target.z - p.pos.z });
  }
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
    triggerStormDash();
    return;
  }

  if (ev.code === 'KeyQ') world.queuePlayerSkill(0, getLockedTarget());
  if (ev.code === 'KeyE') world.queuePlayerSkill(1, getLockedTarget());
  if (ev.code === 'KeyX') world.queuePlayerSkill(2, getLockedTarget());

  if (world.match.mode === 'playground' && LAB_KEY_MAP[ev.code]) {
    world.castAdhocSkill(world.getPlayer(), makeQuickLabSkill(LAB_KEY_MAP[ev.code]), getLockedTarget(0));
  }
});

window.addEventListener('keyup', (ev) => {
  keys.delete(ev.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  rightMouseHeld = false;
});

sceneMgr.renderer.domElement.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
});

sceneMgr.renderer.domElement.addEventListener('pointerdown', (ev) => {
  ensureAudioUnlocked();
  if (ev.button === 0) {
    world.queuePlayerBasic(getLockedTarget(0.05));
  } else if (ev.button === 2) {
    rightMouseHeld = true;
  }
});

window.addEventListener('pointerup', (ev) => {
  if (ev.button === 2) {
    rightMouseHeld = false;
  }
});

// Fixed-Timestep 60Hz Game Loop
const FIXED_DT = 1 / 60;
let accumulator = 0;
let lastFrame = performance.now();

function tick(now: number): void {
  const frameDt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  accumulator += frameDt;

  const moveInput = getCameraRelativeMove();
  const lockedTarget = getLockedTarget(0);

  while (accumulator >= FIXED_DT) {
    const events = world.step(FIXED_DT, moveInput, lockedTarget, rightMouseHeld);
    for (const ev of events) {
      vfx.handleEvent(ev, sceneMgr.theme);
      sfx.handleEvent(ev, () => bgm.duck());
      hud.spawnFloatingEvent(ev, (pos, y) => sceneMgr.projectToScreen(pos, y));

      if (ev.type === 'hit') {
        sceneMgr.addImpactKick(ev.dir, ev.comboCount, ev.isHeavy);
      } else if (ev.type === 'clash') {
        sceneMgr.addClashShake(0.55);
      } else if (ev.type === 'guard_block') {
        sceneMgr.addClashShake(ev.broken ? 0.72 : 0.25);
      } else if (ev.type === 'reaction' && ev.kind === 'conduct') {
        sceneMgr.addClashShake(0.68);
      }
    }
    accumulator -= FIXED_DT;
  }

  const player = world.getPlayer();
  const enemy = world.getEnemy();
  const hasActiveZone =
    world.entities.some((e) => e.cast?.skill.delivery === 'zone') || world.surfaces.length > 0;

  sceneMgr.updateStormCamera({
    dt: frameDt,
    playerPos: player.pos,
    enemyPos: enemy.pos,
    drawerOpen: crafter.isOpen,
    isDashing: Boolean(player.dash),
    comboCount: player.comboCount,
    hasActiveZone,
    isSlowMoFinisher: world.slowMoTimer > 0,
  });

  vfx.update(frameDt);
  entityRenderer.sync(
    frameDt,
    world.entities,
    world.spells,
    world.surfaces,
    sceneMgr.theme,
    sceneMgr.camera.position
  );

  const previewSkill = crafter.getPreviewSkill();
  telegraphRenderer.sync(
    world.entities,
    sceneMgr.theme,
    previewSkill
      ? { skill: previewSkill, origin: player.pos, target: lockedTarget }
      : null
  );

  hud.update(player, enemy, world.match, sceneMgr.theme, sfx.muted, crafter.isOpen);
  scouting.sync(world.match, player, enemy);

  sceneMgr.render();
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
