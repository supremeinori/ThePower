import { getElementTags } from './elements';
import type { DeliveryType, ElementId, SkillBlueprint, SkillComputed, SkillParams } from './types';

export const DELIVERY_BASE_COST: Record<DeliveryType, number> = {
  projectile: 15,
  zone: 20,
  wall: 18,
  dash: 16,
  nova: 17,
};

export const PARAM_BOUNDS = {
  power: { min: 10, max: 50, step: 2 },
  scale: { min: 0.7, max: 1.8, step: 0.1 },
  castTime: { min: 0.15, max: 1.2, step: 0.05 },
  cooldown: { min: 1.5, max: 10.0, step: 0.5 },
  duration: { min: 0, max: 6.0, step: 0.5 },
} as const;

export function clampParams(params: SkillParams): SkillParams {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  return {
    power: Math.round(clamp(params.power, PARAM_BOUNDS.power.min, PARAM_BOUNDS.power.max)),
    scale: Number(clamp(params.scale, PARAM_BOUNDS.scale.min, PARAM_BOUNDS.scale.max).toFixed(2)),
    castTime: Number(clamp(params.castTime, PARAM_BOUNDS.castTime.min, PARAM_BOUNDS.castTime.max).toFixed(2)),
    cooldown: Number(clamp(params.cooldown, PARAM_BOUNDS.cooldown.min, PARAM_BOUNDS.cooldown.max).toFixed(2)),
    duration: Number(clamp(params.duration, PARAM_BOUNDS.duration.min, PARAM_BOUNDS.duration.max).toFixed(2)),
    leavesSurface: Boolean(params.leavesSurface),
  };
}

export function computeSkillMetrics(delivery: DeliveryType, rawParams: SkillParams): SkillComputed {
  const p = clampParams(rawParams);
  const base = DELIVERY_BASE_COST[delivery];
  const fPower = p.power / 20;
  const fScale = 1 + (p.scale - 1) * 0.65;
  const fCast = 1 + (0.6 - p.castTime) * 0.5;
  const fCd = 1 + Math.max(0, 4.0 - p.cooldown) * 0.12;
  const effectiveDuration = delivery === 'wall' ? Math.max(2.0, p.duration) : p.duration;
  const surfaceCost =
    delivery === 'wall'
      ? effectiveDuration * 1.6
      : p.leavesSurface || delivery === 'zone'
        ? effectiveDuration * 2.5
        : 0;

  const manaCost = Math.round(base * fPower * fScale * fCast * fCd + surfaceCost);

  const errors: string[] = [];
  if (manaCost < 10) errors.push('Biaya Mana terlalu rendah (minimal 10).');
  if (manaCost > 80) errors.push(`Biaya Mana ${manaCost} melebihi batas maksimum 80.`);
  if (p.power >= 35 && p.castTime < 0.4) {
    errors.push('Power >= 35 wajib memiliki Cast Time minimal 0.40s agar lawan bisa bereaksi.');
  }

  const roleTag = deriveRoleTag(delivery, p, manaCost);

  return {
    manaCost,
    isValid: errors.length === 0,
    errors,
    roleTag,
  };
}

function deriveRoleTag(delivery: DeliveryType, p: SkillParams, manaCost: number): string {
  if (delivery === 'wall') return manaCost >= 45 ? 'Benteng Berat' : 'Perisai Taktis';
  if (delivery === 'dash') return p.leavesSurface ? 'Dash + Jejak Elemen' : 'Mobilitas Cepat';
  if (delivery === 'zone') return p.duration >= 4 ? 'Perangkap Area' : 'Ledakan Area';
  if (p.power >= 36) return 'Finisher Berat';
  if (p.castTime <= 0.3 && manaCost <= 26) return 'Poke Cepat';
  if (p.scale >= 1.4) return 'Kontrol Luas';
  return 'Serangan Seimbang';
}

export function buildSkillBlueprint(input: {
  id: string;
  name: string;
  delivery: DeliveryType;
  element: ElementId;
  params: SkillParams;
}): SkillBlueprint {
  const params = clampParams(input.params);
  if (input.delivery === 'zone') {
    params.leavesSurface = true;
    params.duration = Math.max(2.0, params.duration);
  }
  if (input.delivery === 'wall') {
    params.duration = Math.max(2.0, params.duration);
  }
  return {
    id: input.id,
    name: input.name.trim() || 'Mantra Kustom',
    delivery: input.delivery,
    element: input.element,
    tags: getElementTags(input.element),
    params,
    computed: computeSkillMetrics(input.delivery, params),
  };
}
