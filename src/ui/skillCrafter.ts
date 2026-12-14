import { BASIC_ATTACK_LIST, BASIC_ATTACKS } from '../core/basicAttacks';
import { ELEMENT_LIST, ELEMENTS } from '../core/elements';
import { buildSkillBlueprint, PARAM_BOUNDS } from '../core/manaFormula';
import { cloneLoadout, PRESET_LOADOUTS } from '../core/presets';
import type {
  BasicAttackId,
  DeliveryType,
  ElementId,
  PlayerLoadout,
  SkillBlueprint,
} from '../core/types';
import type { VisualTheme } from '../render/themes';

const STORAGE_KEY = 'thepower_custom_loadout_v1';

const DELIVERIES: { id: DeliveryType; label: string }[] = [
  { id: 'projectile', label: 'Projectile' },
  { id: 'zone', label: 'Zone (AoE)' },
  { id: 'wall', label: 'Wall' },
  { id: 'dash', label: 'Dash' },
  { id: 'nova', label: 'Nova' },
];

type CrafterTab = 'basic' | '0' | '1' | '2' | 'presets';

export interface SkillCrafterCallbacks {
  onLoadoutChange: (loadout: PlayerLoadout) => void;
  onTestCast: (skill: SkillBlueprint) => void;
  onClose: () => void;
}

export class SkillCrafterDrawer {
  private readonly el: HTMLElement;
  private readonly cb: SkillCrafterCallbacks;
  private activeTab: CrafterTab = '0';
  private loadout: PlayerLoadout;
  private theme!: VisualTheme;
  isOpen = false;

  constructor(el: HTMLElement, initialLoadout: PlayerLoadout, theme: VisualTheme, cb: SkillCrafterCallbacks) {
    this.el = el;
    this.cb = cb;
    this.theme = theme;
    this.loadout = this.loadFromStorage() ?? cloneLoadout(initialLoadout);
    this.cb.onLoadoutChange(cloneLoadout(this.loadout));
    this.render();
  }

  setTheme(theme: VisualTheme): void {
    this.theme = theme;
    if (this.isOpen) this.render();
  }

  getLoadout(): PlayerLoadout {
    return cloneLoadout(this.loadout);
  }

  getPreviewSkill(): SkillBlueprint | null {
    if (!this.isOpen) return null;
    if (this.activeTab === '0' || this.activeTab === '1' || this.activeTab === '2') {
      return this.loadout.skills[Number(this.activeTab)];
    }
    return null;
  }

  toggle(force?: boolean): void {
    this.isOpen = typeof force === 'boolean' ? force : !this.isOpen;
    this.el.classList.toggle('open', this.isOpen);
    document.body.classList.toggle('crafter-open', this.isOpen);
    if (this.isOpen) this.render();
  }

  private saveToStorage(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.loadout));
    } catch {
      // Ignore storage quota errors in sandboxed contexts
    }
  }

  private loadFromStorage(): PlayerLoadout | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PlayerLoadout;
      return this.sanitizeLoadout(parsed);
    } catch {
      return null;
    }
  }

  private sanitizeLoadout(raw: Partial<PlayerLoadout>): PlayerLoadout | null {
    if (!raw || !Array.isArray(raw.skills) || raw.skills.length !== 3) return null;
    const basic: BasicAttackId = BASIC_ATTACKS[raw.basicAttack as BasicAttackId]
      ? (raw.basicAttack as BasicAttackId)
      : 'arcane_slash';

    const skills = raw.skills.map((s, idx) =>
      buildSkillBlueprint({
        id: s.id || `custom_${idx}`,
        name: s.name || `Mantra ${idx + 1}`,
        delivery: DELIVERIES.some((d) => d.id === s.delivery) ? s.delivery : 'projectile',
        element: ELEMENTS[s.element] ? s.element : 'water',
        params: s.params,
      })
    ) as [SkillBlueprint, SkillBlueprint, SkillBlueprint];

    return { basicAttack: basic, skills };
  }

  private commitChange(): void {
    this.saveToStorage();
    this.cb.onLoadoutChange(cloneLoadout(this.loadout));
  }

  private render(): void {
    this.el.innerHTML = `
      <div class="drawer-header">
        <span class="drawer-title">Sandbox Skill Crafter</span>
        <button type="button" class="hud-btn" id="drawer-close" style="min-height:30px;padding:4px 10px">Tutup</button>
      </div>
      <div class="drawer-tabs" role="tablist">
        <button type="button" class="tab-btn ${this.activeTab === 'basic' ? 'active' : ''}" data-tab="basic">Basic</button>
        <button type="button" class="tab-btn ${this.activeTab === '0' ? 'active' : ''}" data-tab="0">Skill Q</button>
        <button type="button" class="tab-btn ${this.activeTab === '1' ? 'active' : ''}" data-tab="1">Skill E</button>
        <button type="button" class="tab-btn ${this.activeTab === '2' ? 'active' : ''}" data-tab="2">Skill X</button>
        <button type="button" class="tab-btn ${this.activeTab === 'presets' ? 'active' : ''}" data-tab="presets">Preset</button>
      </div>
      <div class="drawer-body" id="drawer-body"></div>
      <div class="drawer-footer" id="drawer-footer"></div>
    `;

    this.el.querySelector('#drawer-close')!.addEventListener('click', () => {
      this.toggle(false);
      this.cb.onClose();
    });

    this.el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as CrafterTab;
        this.render();
      });
    });

    const body = this.el.querySelector('#drawer-body') as HTMLElement;
    const footer = this.el.querySelector('#drawer-footer') as HTMLElement;

    if (this.activeTab === 'basic') {
      this.renderBasicTab(body, footer);
    } else if (this.activeTab === 'presets') {
      this.renderPresetsTab(body, footer);
    } else {
      this.renderSkillTab(Number(this.activeTab) as 0 | 1 | 2, body, footer);
    }
  }

  private renderBasicTab(body: HTMLElement, footer: HTMLElement): void {
    body.innerHTML = `
      <div class="field-group">
        <div class="field-label"><span>Pilih Gaya Basic Attack (Klik Kiri / LMB)</span><strong>0 MP</strong></div>
        <p style="font-size:12px;color:var(--text-secondary);line-height:1.45">
          Setiap hit Basic Attack memulihkan Mana dan menaikkan Hit Combo agar duel tetap agresif.
        </p>
      </div>
      ${BASIC_ATTACK_LIST.map((id) => {
        const spec = BASIC_ATTACKS[id];
        const sel = this.loadout.basicAttack === id;
        return `
          <button type="button" class="basic-choice ${sel ? 'selected' : ''}" data-basic="${id}">
            <div class="basic-choice-head">
              <span>${spec.name}</span>
              <span style="color:#6be09a;font-size:11.5px">+${spec.manaOnHit} MP / hit | ${spec.damage} DMG</span>
            </div>
            <div class="basic-choice-desc">${spec.subtitle}</div>
          </button>`;
      }).join('')}
    `;

    body.querySelectorAll<HTMLButtonElement>('[data-basic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadout.basicAttack = btn.dataset.basic as BasicAttackId;
        this.commitChange();
        this.render();
      });
    });

    footer.innerHTML = `<button type="button" class="hud-btn primary" id="btn-to-slot1">Atur Skill 1</button>`;
    footer.querySelector('#btn-to-slot1')!.addEventListener('click', () => {
      this.activeTab = '0';
      this.render();
    });
  }

  private renderSkillTab(slot: 0 | 1 | 2, body: HTMLElement, footer: HTMLElement): void {
    const sk = this.loadout.skills[slot];
    const p = sk.params;
    const comp = sk.computed;
    const manaClass = !comp.isValid ? 'invalid' : comp.manaCost >= 50 ? 'warn' : 'ok';

    body.innerHTML = `
      <div class="mana-summary">
        <div class="mana-summary-head">
          <div>
            <div style="font-size:11px;color:var(--text-secondary)">Biaya Mana (Maks 80 / 100 MP)</div>
            <div class="mana-big ${manaClass}">${comp.manaCost} MP</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:11px;color:var(--text-secondary)">Peran Otomatis</div>
            <div style="font-size:12.5px;font-weight:700;color:var(--accent-gold)">${comp.roleTag}</div>
          </div>
        </div>
        <div class="bar-track" style="margin:0">
          <div class="bar-fill mana" style="width:${Math.min(100, comp.manaCost)}%;background:${
      !comp.isValid ? 'var(--danger)' : comp.manaCost >= 50 ? '#e3a23c' : '#3d9de0'
    }"></div>
        </div>
        ${
          comp.errors.length > 0
            ? `<div class="error-list">${comp.errors.join('<br/>')}</div>`
            : `<div style="font-size:11px;color:#78d99b">Valid secara matematis. Preview hitbox aktif di arena 3D.</div>`
        }
      </div>

      <div class="field-group">
        <label class="field-label" for="inp-name"><span>Nama Mantra</span></label>
        <input id="inp-name" class="text-input" type="text" maxlength="24" value="${sk.name.replace(/"/g, '&quot;')}" />
      </div>

      <div class="field-group">
        <div class="field-label"><span>Bentuk Serangan (Delivery)</span></div>
        <div class="option-grid">
          ${DELIVERIES.map(
            (d) => `
            <button type="button" class="opt-btn ${sk.delivery === d.id ? 'selected' : ''}" data-delivery="${d.id}">
              ${d.label}
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="field-group">
        <div class="field-label"><span>Elemen (6 Elemen Chemistry)</span></div>
        <div class="option-grid">
          ${ELEMENT_LIST.map((el) => {
            const hex = `#${this.theme.elementColors[el].toString(16).padStart(6, '0')}`;
            return `
              <button type="button" class="opt-btn ${sk.element === el ? 'selected' : ''}" data-elem="${el}">
                <span class="elem-dot" style="background:${hex}"></span>
                <span>${ELEMENTS[el].name}</span>
              </button>`;
          }).join('')}
        </div>
        <div class="tags-line">
          Tags Fisik: Temp <strong>${sk.tags.temperature > 0 ? `+${sk.tags.temperature}` : sk.tags.temperature}</strong> |
          State <strong>${sk.tags.state}</strong> |
          Conductive <strong>${sk.tags.conductive ? 'Ya' : 'Tidak'}</strong> |
          Force <strong>${sk.tags.force}</strong>
        </div>
      </div>

      ${this.sliderRow('power', 'Power / Clash', p.power, '', PARAM_BOUNDS.power)}
      ${this.sliderRow('scale', 'Ukuran / Radius', p.scale, 'x', PARAM_BOUNDS.scale)}
      ${this.sliderRow('castTime', 'Cast Time (Telegraph)', p.castTime, 's', PARAM_BOUNDS.castTime)}
      ${this.sliderRow('cooldown', 'Cooldown', p.cooldown, 's', PARAM_BOUNDS.cooldown)}
      ${this.sliderRow('duration', 'Durasi Surface / Wall', p.duration, 's', PARAM_BOUNDS.duration)}

      <label class="checkbox-row">
        <input type="checkbox" id="chk-surface" ${p.leavesSurface || sk.delivery === 'zone' ? 'checked' : ''} ${
      sk.delivery === 'zone' ? 'disabled' : ''
    } />
        <span>Tinggalkan Surface di lantai (pemicu kombo Chemistry)</span>
      </label>
    `;

    const updateSkill = (patch: Partial<{ name: string; delivery: DeliveryType; element: ElementId }> & { params?: Partial<SkillBlueprint['params']> }) => {
      const cur = this.loadout.skills[slot];
      this.loadout.skills[slot] = buildSkillBlueprint({
        id: cur.id,
        name: patch.name ?? cur.name,
        delivery: patch.delivery ?? cur.delivery,
        element: patch.element ?? cur.element,
        params: { ...cur.params, ...(patch.params ?? {}) },
      });
      this.commitChange();
      this.render();
    };

    const nameInput = body.querySelector('#inp-name') as HTMLInputElement;
    nameInput.addEventListener('change', () => updateSkill({ name: nameInput.value }));

    body.querySelectorAll<HTMLButtonElement>('[data-delivery]').forEach((btn) => {
      btn.addEventListener('click', () => updateSkill({ delivery: btn.dataset.delivery as DeliveryType }));
    });

    body.querySelectorAll<HTMLButtonElement>('[data-elem]').forEach((btn) => {
      btn.addEventListener('click', () => updateSkill({ element: btn.dataset.elem as ElementId }));
    });

    (['power', 'scale', 'castTime', 'cooldown', 'duration'] as const).forEach((key) => {
      const inp = body.querySelector(`#sl-${key}`) as HTMLInputElement;
      inp.addEventListener('input', () => {
        updateSkill({ params: { [key]: Number(inp.value) } });
      });
    });

    const chk = body.querySelector('#chk-surface') as HTMLInputElement;
    chk.addEventListener('change', () => updateSkill({ params: { leavesSurface: chk.checked } }));

    footer.innerHTML = `
      <button type="button" class="hud-btn primary" id="btn-test-cast" ${!comp.isValid ? 'disabled' : ''}>
        Test Cast di Arena
      </button>
    `;
    footer.querySelector('#btn-test-cast')!.addEventListener('click', () => {
      const latest = this.loadout.skills[slot];
      if (latest.computed.isValid) this.cb.onTestCast(latest);
    });
  }

  private renderPresetsTab(body: HTMLElement, footer: HTMLElement): void {
    body.innerHTML = `
      <div class="field-group">
        <div class="field-label"><span>Prebuilt Decks (Siap Pakai)</span></div>
        ${PRESET_LOADOUTS.map(
          (pr) => `
          <button type="button" class="basic-choice" data-preset="${pr.id}">
            <div class="basic-choice-head">
              <span>${pr.label}</span>
              <span style="color:var(--accent-gold);font-size:11px">${BASIC_ATTACKS[pr.loadout.basicAttack].name}</span>
            </div>
            <div class="basic-choice-desc">${pr.desc}</div>
          </button>`
        ).join('')}
      </div>

      <div class="field-group">
        <div class="field-label"><span>Export / Import Loadout JSON</span></div>
        <textarea class="json-box" id="json-io">${JSON.stringify(this.loadout, null, 2)}</textarea>
        <div id="json-msg" style="font-size:11.5px;color:var(--text-secondary)"></div>
      </div>
    `;

    body.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = PRESET_LOADOUTS.find((p) => p.id === btn.dataset.preset);
        if (!found) return;
        this.loadout = cloneLoadout(found.loadout);
        this.commitChange();
        this.render();
      });
    });

    footer.innerHTML = `
      <button type="button" class="hud-btn" id="btn-copy-json">Copy JSON</button>
      <button type="button" class="hud-btn primary" id="btn-import-json">Import JSON</button>
    `;

    const msgEl = body.querySelector('#json-msg') as HTMLElement;
    const textEl = body.querySelector('#json-io') as HTMLTextAreaElement;

    footer.querySelector('#btn-copy-json')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(textEl.value);
        msgEl.textContent = 'JSON berhasil disalin ke clipboard.';
        msgEl.style.color = '#78d99b';
      } catch {
        textEl.select();
        msgEl.textContent = 'Teks JSON dipilih, tekan Ctrl+C untuk menyalin.';
      }
    });

    footer.querySelector('#btn-import-json')!.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(textEl.value) as Partial<PlayerLoadout>;
        const sanitized = this.sanitizeLoadout(parsed);
        if (!sanitized) throw new Error('Struktur JSON harus berisi basicAttack dan 3 skills.');
        this.loadout = sanitized;
        this.commitChange();
        this.render();
      } catch (err) {
        msgEl.textContent = `Gagal import: ${(err as Error).message}`;
        msgEl.style.color = '#ff8a8a';
      }
    });
  }

  private sliderRow(
    key: string,
    label: string,
    value: number,
    unit: string,
    bounds: { min: number; max: number; step: number }
  ): string {
    return `
      <div class="field-group">
        <label class="field-label" for="sl-${key}">
          <span>${label}</span>
          <strong>${value}${unit}</strong>
        </label>
        <input id="sl-${key}" class="slider" type="range" min="${bounds.min}" max="${bounds.max}" step="${bounds.step}" value="${value}" />
      </div>
    `;
  }
}
