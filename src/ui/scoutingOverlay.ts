import { BASIC_ATTACKS } from '../core/basicAttacks';
import type { Entity, MatchState } from '../core/types';

export interface ScoutingCallbacks {
  onSkipScouting: () => void;
  onRematch: () => void;
  onNextRival: () => void;
  onBackPlayground: () => void;
}

export class ScoutingOverlay {
  private readonly el: HTMLElement;
  private readonly cb: ScoutingCallbacks;
  private renderedPhase = '';

  constructor(el: HTMLElement, cb: ScoutingCallbacks) {
    this.el = el;
    this.cb = cb;
  }

  sync(match: MatchState, player: Entity, enemy: Entity): void {
    if (match.mode !== 'duel' || match.phase === 'playing') {
      if (this.renderedPhase !== '') {
        this.el.classList.add('hidden');
        this.el.innerHTML = '';
        this.renderedPhase = '';
      }
      return;
    }

    const phaseKey = `${match.phase}_${match.round}_${match.playerWins}_${match.enemyWins}`;
    if (this.renderedPhase === phaseKey) {
      if (match.phase === 'scouting') {
        const timerEl = this.el.querySelector('#scout-timer');
        if (timerEl) timerEl.textContent = `${Math.ceil(match.phaseTimer)}d`;
      }
      return;
    }

    this.renderedPhase = phaseKey;
    this.el.classList.remove('hidden');

    if (match.phase === 'scouting') {
      const basic = BASIC_ATTACKS[enemy.loadout.basicAttack];
      this.el.innerHTML = `
        <div class="modal-card">
          <div class="modal-title">Fase Scouting (${Math.ceil(match.phaseTimer)}d)</div>
          <p class="modal-sub">
            Lawan: <strong>${enemy.name}</strong><br/>
            Baca tipe bentuk serangan dan pola Basic Attack mereka sebelum duel dimulai. Elemen dan takaran Mana tetap tersembunyi!
          </p>
          <div style="font-size:12.5px;background:#121018;border:1px solid var(--border-subtle);padding:8px;border-radius:5px">
            Basic Attack Lawan: <strong style="color:var(--accent-gold)">${basic.name}</strong>
          </div>
          <div class="scout-grid">
            ${enemy.loadout.skills
              .map(
                (sk, i) => `
              <div class="scout-slot">
                <div style="font-size:10px;color:var(--text-secondary)">SLOT ${i + 1}</div>
                <div class="scout-slot-type">${sk.delivery}</div>
                <div class="scout-slot-cd">CD ~${Math.round(sk.params.cooldown)}s</div>
              </div>`
              )
              .join('')}
          </div>
          <div style="font-size:13px;color:var(--accent-gold);font-weight:700">
            Mulai otomatis dalam <span id="scout-timer">${Math.ceil(match.phaseTimer)}d</span>
          </div>
          <div class="modal-actions">
            <button type="button" class="hud-btn primary" id="btn-skip-scout">Mulai Duel Sekarang</button>
          </div>
        </div>
      `;
      this.el.querySelector('#btn-skip-scout')!.addEventListener('click', () => this.cb.onSkipScouting());
    } else if (match.phase === 'round_over') {
      const playerWonRound = enemy.hp <= 0;
      this.el.innerHTML = `
        <div class="modal-card">
          <div class="modal-title">${playerWonRound ? 'Ronde Dimenangkan!' : 'Ronde Direbut Lawan'}</div>
          <p class="modal-sub">
            Skor Best-of-3: <strong>${match.playerWins} - ${match.enemyWins}</strong><br/>
            Combo Tertinggimu: <strong>${player.maxComboRound} Hit</strong>
            ${match.topReactionLabel ? `<br/>Reaksi Kunci Ronde Ini: <strong style="color:var(--accent-gold)">${match.topReactionLabel}</strong>` : ''}
          </p>
          <div style="font-size:12px;color:var(--text-secondary)">Menyiapkan Ronde ${match.round + 1}...</div>
        </div>
      `;
    } else if (match.phase === 'match_over') {
      const victory = match.playerWins > match.enemyWins;
      this.el.innerHTML = `
        <div class="modal-card">
          <div class="modal-title">${victory ? 'Kemenangan Duel 1v1!' : 'Kekalahan Duel 1v1'}</div>
          <p class="modal-sub">
            Skor Akhir: <strong>${match.playerWins} - ${match.enemyWins}</strong> melawan ${enemy.name}.<br/>
            Combo Tertinggi: <strong>${player.maxComboRound} Hit</strong>
          </p>
          <div class="modal-actions">
            <button type="button" class="hud-btn primary" id="btn-rematch">Duel Lagi</button>
            <button type="button" class="hud-btn" id="btn-next-rival">Ganti Lawan Bot</button>
            <button type="button" class="hud-btn" id="btn-back-play">Kembali ke Playground</button>
          </div>
        </div>
      `;
      this.el.querySelector('#btn-rematch')!.addEventListener('click', () => this.cb.onRematch());
      this.el.querySelector('#btn-next-rival')!.addEventListener('click', () => this.cb.onNextRival());
      this.el.querySelector('#btn-back-play')!.addEventListener('click', () => this.cb.onBackPlayground());
    }
  }
}
