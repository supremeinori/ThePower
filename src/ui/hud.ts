import { BASIC_ATTACKS } from '../core/basicAttacks';
import { ELEMENT_LIST, ELEMENTS } from '../core/elements';
import type { CombatEvent, ElementId, Entity, GameMode, MatchState, Vec2 } from '../core/types';
import type { VisualTheme, VisualThemeId } from '../render/themes';

export interface HudCallbacks {
  onModeChange: (mode: GameMode) => void;
  onToggleCrafter: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onToggleDummyFire: () => void;
  onClearArena: () => void;
  onQuickLabCast: (element: ElementId) => void;
  onClickSkillSlot: (slot: 0 | 1 | 2) => void;
  onClickDash: () => void;
}

const SKILL_KEYS = ['Q', 'E', 'X'] as const;

const LAB_KEYS: Record<ElementId, string> = {
  water: '1',
  fire: '2',
  earth: '3',
  wind: '4',
  ice: '5',
  lightning: '6',
};

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export class HudView {
  private readonly root: HTMLElement;
  private readonly floatLayer: HTMLElement;
  private readonly cb: HudCallbacks;

  private lastCombo = 0;

  // Cached DOM refs for smooth 60fps updates without re-rendering DOM tree
  private playerHpFill!: HTMLElement;
  private playerHpText!: HTMLElement;
  private playerManaFill!: HTMLElement;
  private playerManaText!: HTMLElement;
  private playerGuardFill!: HTMLElement;
  private playerStatuses!: HTMLElement;
  private enemyNameEl!: HTMLElement;
  private enemyHpFill!: HTMLElement;
  private enemyHpText!: HTMLElement;
  private enemyGuardFill!: HTMLElement;
  private enemyStatuses!: HTMLElement;
  private comboBox!: HTMLElement;
  private comboNum!: HTMLElement;
  private skillCards: HTMLElement[] = [];
  private basicCard!: HTMLElement;
  private guardCard!: HTMLElement;
  private dashCard!: HTMLElement;
  private labStrip!: HTMLElement;
  private duelScoreEl!: HTMLElement;
  private dummyBtn!: HTMLButtonElement;
  private clearBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private themeBtn!: HTMLButtonElement;
  private modePlaygroundBtn!: HTMLButtonElement;
  private modeDuelBtn!: HTMLButtonElement;
  private crafterBtn!: HTMLButtonElement;

  constructor(root: HTMLElement, floatLayer: HTMLElement, cb: HudCallbacks) {
    this.root = root;
    this.floatLayer = floatLayer;
    this.cb = cb;
    this.mount();
  }

  private mount(): void {
    this.root.innerHTML = `
      <div>
        <header class="top-bar">
          <div class="brand-group">
            <span class="brand-title">THEPOWER</span>
            <div class="segmented" role="group" aria-label="Mode Permainan">
              <button type="button" class="seg-btn active" id="btn-mode-playground">Playground</button>
              <button type="button" class="seg-btn" id="btn-mode-duel">1v1 Duel</button>
            </div>
          </div>

          <div class="duel-score" id="duel-score" style="display:none">
            <span>Archmage <strong class="score-num" id="score-p">0</strong></span>
            <span>Ronde <strong id="score-r">1</strong> (Bo3)</span>
            <span><strong class="score-num" id="score-e">0</strong> Rival</span>
          </div>

          <div class="top-actions">
            <button type="button" class="hud-btn primary" id="btn-crafter">Skill Crafter [Tab]</button>
            <button type="button" class="hud-btn" id="btn-dummy-fire">Dummy Counter-Fire: OFF</button>
            <button type="button" class="hud-btn" id="btn-clear">Reset Arena</button>
            <button type="button" class="hud-btn" id="btn-theme">Tema: Classic Arcane</button>
            <button type="button" class="hud-btn" id="btn-mute">Audio: ON</button>
          </div>
        </header>

        <div class="fighter-bars">
          <div class="fighter-panel">
            <div class="unit-head">
              <span>Archmage (Kamu)</span>
              <span class="unit-val" id="p-hp-val">220 / 220</span>
            </div>
            <div class="bar-track hp-thick"><div class="bar-fill hp-player" id="p-hp-fill" style="width:100%"></div></div>
            <div class="unit-head" style="margin-top:3px">
              <span>Mana</span>
              <span class="unit-val" id="p-mana-val">100 / 100</span>
            </div>
            <div class="bar-track"><div class="bar-fill mana" id="p-mana-fill" style="width:100%"></div></div>
            <div class="bar-track guard-slim" title="Guard Gauge"><div class="bar-fill guard" id="p-guard-fill" style="width:100%"></div></div>
            <div class="status-row" id="p-statuses"></div>
          </div>

          <div class="fighter-panel enemy-side">
            <div class="unit-head">
              <span id="e-name">Training Dummy</span>
              <span class="unit-val" id="e-hp-val">DMG: 0</span>
            </div>
            <div class="bar-track hp-thick"><div class="bar-fill hp-enemy" id="e-hp-fill" style="width:100%"></div></div>
            <div class="bar-track guard-slim" style="margin-top:6px" title="Enemy Guard Gauge"><div class="bar-fill guard" id="e-guard-fill" style="width:100%"></div></div>
            <div class="status-row" id="e-statuses"></div>
          </div>
        </div>
      </div>

      <div class="combo-box" id="combo-box">
        <div class="combo-num" id="combo-num">0</div>
        <div class="combo-label">HIT COMBO</div>
      </div>

      <section class="bottom-dock">
        <div class="lab-strip" id="lab-strip">
          <span class="lab-title">Element Lab (6 Elemen):</span>
          ${ELEMENT_LIST.map(
            (el) => `
            <button type="button" class="lab-btn" data-lab="${el}">
              <span class="elem-dot" data-dot="${el}"></span>
              <span>[${LAB_KEYS[el]}] ${ELEMENTS[el].name}</span>
            </button>`
          ).join('')}
        </div>

        <div class="skill-bar" id="skill-bar">
          <button type="button" class="skill-card basic-card" id="card-basic">
            <div class="skill-top">
              <span class="key-cap">LMB</span>
              <span class="mana-tag gain">+5 MP</span>
            </div>
            <div class="skill-name" id="basic-name">Arcane Slash</div>
            <div class="skill-sub">Basic Attack</div>
          </button>
          <button type="button" class="skill-card basic-card" id="card-guard" title="Tahan Klik Kanan untuk bertahan">
            <div class="skill-top">
              <span class="key-cap">RMB</span>
              <span class="mana-tag" style="color:#e5b85c">HOLD</span>
            </div>
            <div class="skill-name">Arcane Guard</div>
            <div class="skill-sub">Block 75% DMG</div>
          </button>
          <button type="button" class="skill-card basic-card" id="card-dash">
            <div class="skill-top">
              <span class="key-cap">SPACE</span>
              <span class="mana-tag">2 MP</span>
            </div>
            <div class="skill-name">Arcane Dash</div>
            <div class="skill-sub">Rush / Evade</div>
          </button>
          ${[0, 1, 2]
            .map(
              (i) => `
            <button type="button" class="skill-card" id="card-skill-${i}">
              <div class="skill-top">
                <span class="key-cap">${SKILL_KEYS[i]}</span>
                <span class="mana-tag" id="sk-mana-${i}">20 MP</span>
              </div>
              <div class="skill-name" id="sk-name-${i}">Skill ${i + 1}</div>
              <div class="skill-sub">
                <span class="elem-dot" id="sk-dot-${i}"></span>
                <span id="sk-sub-${i}">Projectile</span>
              </div>
              <div class="cd-mask" id="sk-cd-${i}" style="display:none"></div>
            </button>`
            )
            .join('')}
        </div>

        <div class="controls-hint">
          WASD Gerak (Lock-On) | Space Rush/Evade Dash (2 MP) | Klik Kiri Combo | Tahan Klik Kanan Guard | Q / E / X Custom Skill | Tab Crafter
        </div>
      </section>
    `;

    this.playerHpFill = this.root.querySelector('#p-hp-fill')!;
    this.playerHpText = this.root.querySelector('#p-hp-val')!;
    this.playerManaFill = this.root.querySelector('#p-mana-fill')!;
    this.playerManaText = this.root.querySelector('#p-mana-val')!;
    this.playerGuardFill = this.root.querySelector('#p-guard-fill')!;
    this.playerStatuses = this.root.querySelector('#p-statuses')!;
    this.enemyNameEl = this.root.querySelector('#e-name')!;
    this.enemyHpFill = this.root.querySelector('#e-hp-fill')!;
    this.enemyHpText = this.root.querySelector('#e-hp-val')!;
    this.enemyGuardFill = this.root.querySelector('#e-guard-fill')!;
    this.enemyStatuses = this.root.querySelector('#e-statuses')!;
    this.comboBox = this.root.querySelector('#combo-box')!;
    this.comboNum = this.root.querySelector('#combo-num')!;
    this.basicCard = this.root.querySelector('#card-basic')!;
    this.guardCard = this.root.querySelector('#card-guard')!;
    this.dashCard = this.root.querySelector('#card-dash')!;
    this.skillCards = [0, 1, 2].map((i) => this.root.querySelector(`#card-skill-${i}`)!);
    this.labStrip = this.root.querySelector('#lab-strip')!;
    this.duelScoreEl = this.root.querySelector('#duel-score')!;
    this.dummyBtn = this.root.querySelector('#btn-dummy-fire')!;
    this.clearBtn = this.root.querySelector('#btn-clear')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.themeBtn = this.root.querySelector('#btn-theme')!;
    this.modePlaygroundBtn = this.root.querySelector('#btn-mode-playground')!;
    this.modeDuelBtn = this.root.querySelector('#btn-mode-duel')!;
    this.crafterBtn = this.root.querySelector('#btn-crafter')!;

    this.modePlaygroundBtn.addEventListener('click', () => this.cb.onModeChange('playground'));
    this.modeDuelBtn.addEventListener('click', () => this.cb.onModeChange('duel'));
    this.crafterBtn.addEventListener('click', () => this.cb.onToggleCrafter());
    this.themeBtn.addEventListener('click', () => this.cb.onToggleTheme());
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute());
    this.dummyBtn.addEventListener('click', () => this.cb.onToggleDummyFire());
    this.clearBtn.addEventListener('click', () => this.cb.onClearArena());

    this.root.querySelectorAll<HTMLButtonElement>('[data-lab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const el = btn.dataset.lab as ElementId;
        this.cb.onQuickLabCast(el);
      });
    });

    this.dashCard.addEventListener('click', () => this.cb.onClickDash());
    this.skillCards.forEach((card, i) => {
      card.addEventListener('click', () => this.cb.onClickSkillSlot(i as 0 | 1 | 2));
    });
  }

  update(
    player: Entity,
    enemy: Entity,
    match: MatchState,
    theme: VisualTheme,
    muted: boolean,
    crafterOpen: boolean
  ): void {
    // Mode buttons & visibility
    const isPlayground = match.mode === 'playground';
    this.modePlaygroundBtn.classList.toggle('active', isPlayground);
    this.modeDuelBtn.classList.toggle('active', !isPlayground);
    this.labStrip.style.display = isPlayground ? 'flex' : 'none';
    this.dummyBtn.style.display = isPlayground ? 'inline-block' : 'none';
    this.clearBtn.style.display = isPlayground ? 'inline-block' : 'none';
    this.duelScoreEl.style.display = isPlayground ? 'none' : 'flex';

    this.dummyBtn.textContent = `Dummy Counter-Fire: ${match.dummyAutoFire ? 'ON' : 'OFF'}`;
    this.dummyBtn.classList.toggle('active-toggle', match.dummyAutoFire);
    this.crafterBtn.textContent = crafterOpen ? 'Tutup Crafter [Esc]' : 'Skill Crafter [Tab]';
    this.themeBtn.textContent = `Tema: ${theme.name}`;
    this.muteBtn.textContent = muted ? 'Audio: OFF' : 'Audio: ON';

    if (!isPlayground) {
      this.root.querySelector('#score-p')!.textContent = String(match.playerWins);
      this.root.querySelector('#score-e')!.textContent = String(match.enemyWins);
      this.root.querySelector('#score-r')!.textContent = String(match.round);
    }

    // Lab dots reflect active visual theme
    this.root.querySelectorAll<HTMLElement>('[data-dot]').forEach((dot) => {
      const el = dot.dataset.dot as ElementId;
      dot.style.background = hexToCss(theme.elementColors[el]);
    });

    // Player stats
    const pHpPct = Math.max(0, (player.hp / player.maxHp) * 100);
    this.playerHpFill.style.width = `${pHpPct}%`;
    this.playerHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;

    const pManaPct = Math.max(0, (player.mana / player.maxMana) * 100);
    this.playerManaFill.style.width = `${pManaPct}%`;
    this.playerManaText.textContent = `${Math.floor(player.mana)} / ${player.maxMana}`;

    const pGuardPct = Math.max(0, (player.guardGauge / player.maxGuard) * 100);
    this.playerGuardFill.style.width = `${pGuardPct}%`;
    this.playerGuardFill.classList.toggle('low', player.guardGauge < 32 || player.guardBrokenTimer > 0);
    this.renderStatuses(this.playerStatuses, player);

    // Enemy stats
    this.enemyNameEl.textContent = enemy.name;
    const eHpPct = Math.max(0, (enemy.hp / enemy.maxHp) * 100);
    this.enemyHpFill.style.width = `${eHpPct}%`;
    this.enemyHpText.textContent =
      enemy.kind === 'dummy'
        ? `DMG: ${Math.max(0, Math.round(enemy.maxHp - enemy.hp))}`
        : `${Math.ceil(enemy.hp)} / ${enemy.maxHp}`;
    const eGuardPct = Math.max(0, (enemy.guardGauge / enemy.maxGuard) * 100);
    this.enemyGuardFill.style.width = `${eGuardPct}%`;
    this.enemyGuardFill.classList.toggle('low', enemy.guardGauge < 32 || enemy.guardBrokenTimer > 0);
    this.renderStatuses(this.enemyStatuses, enemy);

    // Basic Attack, Guard & Spacebar Dash Cards
    const basicSpec = BASIC_ATTACKS[player.loadout.basicAttack];
    this.basicCard.querySelector('#basic-name')!.textContent = basicSpec.name;
    this.basicCard.querySelector('.mana-tag')!.textContent = `+${basicSpec.manaOnHit} MP`;
    this.guardCard.classList.toggle('guard-active', player.guarding);
    this.guardCard.classList.toggle('insufficient', player.guardBrokenTimer > 0);

    this.dashCard.classList.toggle('insufficient', player.mana < 2);

    // 3 Skill Cards
    for (let i = 0; i < 3; i++) {
      const sk = player.loadout.skills[i];
      const card = this.skillCards[i];
      card.querySelector(`#sk-name-${i}`)!.textContent = sk.name;
      card.querySelector(`#sk-mana-${i}`)!.textContent = `${sk.computed.manaCost} MP`;
      card.querySelector(`#sk-sub-${i}`)!.textContent = `${ELEMENTS[sk.element].name} | ${sk.delivery}`;
      (card.querySelector(`#sk-dot-${i}`) as HTMLElement).style.background = hexToCss(
        theme.elementColors[sk.element]
      );

      const cd = player.cooldowns[i];
      const cdMask = card.querySelector(`#sk-cd-${i}`) as HTMLElement;
      if (cd > 0.05) {
        cdMask.style.display = 'flex';
        cdMask.textContent = cd.toFixed(1);
      } else {
        cdMask.style.display = 'none';
      }
      card.classList.toggle('insufficient', player.mana < sk.computed.manaCost || !sk.computed.isValid);
    }

    // Combo Counter escalation
    if (player.comboCount >= 2) {
      this.comboBox.classList.add('visible');
      this.comboNum.textContent = `${player.comboCount}`;
      if (player.comboCount !== this.lastCombo) {
        this.comboBox.classList.remove('pop');
        void this.comboBox.offsetWidth;
        this.comboBox.classList.add('pop');
        window.setTimeout(() => this.comboBox.classList.remove('pop'), 110);
      }
    } else {
      this.comboBox.classList.remove('visible');
    }
    this.lastCombo = player.comboCount;
  }

  private renderStatuses(container: HTMLElement, ent: Entity): void {
    const chips: string[] = [];
    if (ent.statuses.wet > 0) chips.push(`<span class="status-chip" style="color:#6bc4ff">BASAH</span>`);
    if (ent.statuses.burn > 0) chips.push(`<span class="status-chip" style="color:#ff8a4c">TERBAKAR</span>`);
    if (ent.statuses.chill > 0) chips.push(`<span class="status-chip" style="color:#99ecff">DINGIN</span>`);
    if (ent.statuses.shocked > 0) chips.push(`<span class="status-chip" style="color:#ffe45e">TERSETRUM</span>`);
    container.innerHTML = chips.join('');
  }

  spawnFloatingEvent(
    ev: CombatEvent,
    project: (pos: Vec2, y?: number) => { x: number; y: number; visible: boolean }
  ): void {
    if (ev.type === 'hit') {
      const p = project(ev.pos, 2.2);
      if (!p.visible) return;
      this.addFloat(
        `-${ev.damage}`,
        p.x + (Math.random() - 0.5) * 26,
        p.y,
        ev.isHeavy ? 'dmg-heavy' : 'dmg'
      );
    } else if (ev.type === 'reaction') {
      const p = project(ev.pos, 1.5);
      if (!p.visible) return;
      this.addFloat(ev.label, p.x, p.y, 'reaction');
    } else if (ev.type === 'clash') {
      const p = project(ev.pos, 1.8);
      if (!p.visible) return;
      const text =
        ev.winnerTeam === 'tie'
          ? 'SPELL CANCEL!'
          : `CLASH WIN (+${ev.remainingPower} MP)`;
      this.addFloat(text, p.x, p.y, 'reaction');
    } else if (ev.type === 'guard_block') {
      const p = project(ev.pos, 2.0);
      if (!p.visible) return;
      this.addFloat(
        ev.broken ? 'GUARD BREAK!' : 'GUARD!',
        p.x,
        p.y,
        ev.broken ? 'warn' : 'reaction'
      );
    } else if (ev.type === 'low_mana') {
      const p = project(ev.pos, 2.3);
      if (p.visible) {
        this.addFloat(ev.reason === 'mana' ? 'MANA KURANG' : 'COOLDOWN', p.x, p.y, 'warn');
      }
      this.skillCards.forEach((c) => {
        c.classList.remove('shake');
        void c.offsetWidth;
        c.classList.add('shake');
      });
    }
  }

  private addFloat(text: string, x: number, y: number, cls: string): void {
    if (this.floatLayer.childElementCount > 24) {
      this.floatLayer.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `float-text ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floatLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 940);
  }

  setThemeLabel(_id: VisualThemeId): void {
    // Synced automatically in update()
  }
}
