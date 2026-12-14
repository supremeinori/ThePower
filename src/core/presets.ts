import { buildSkillBlueprint } from './manaFormula';
import type { ElementId, PlayerLoadout, SkillBlueprint } from './types';

export interface PresetLoadout {
  id: string;
  label: string;
  desc: string;
  loadout: PlayerLoadout;
}

export const PRESET_LOADOUTS: PresetLoadout[] = [
  {
    id: 'storm_conductor',
    label: 'Storm Conductor',
    desc: 'Tebar genangan Air lalu sambar dengan Petir + kabur cepat pakai Wind Dash.',
    loadout: {
      basicAttack: 'arcane_slash',
      skills: [
        buildSkillBlueprint({
          id: 'preset_water_zone',
          name: 'Tidal Pool',
          delivery: 'zone',
          element: 'water',
          params: { power: 16, scale: 1.35, castTime: 0.35, cooldown: 3.5, duration: 5.5, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_lightning_bolt',
          name: 'Volt Lance',
          delivery: 'projectile',
          element: 'lightning',
          params: { power: 26, scale: 0.95, castTime: 0.25, cooldown: 3.0, duration: 0, leavesSurface: false },
        }),
        buildSkillBlueprint({
          id: 'preset_wind_dash',
          name: 'Gale Step',
          delivery: 'dash',
          element: 'wind',
          params: { power: 14, scale: 1.15, castTime: 0.15, cooldown: 4.0, duration: 0, leavesSurface: false },
        }),
      ],
    },
  },
  {
    id: 'pyro_tempest',
    label: 'Pyro Tempest',
    desc: 'Kobarkan Api di tanah lalu tiup dengan Angin Nova, tahan lawan dengan Dinding Tanah.',
    loadout: {
      basicAttack: 'elemental_lash',
      skills: [
        buildSkillBlueprint({
          id: 'preset_fire_zone',
          name: 'Cinder Ring',
          delivery: 'zone',
          element: 'fire',
          params: { power: 22, scale: 1.25, castTime: 0.4, cooldown: 4.0, duration: 4.5, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_wind_nova',
          name: 'Tempest Burst',
          delivery: 'nova',
          element: 'wind',
          params: { power: 18, scale: 1.4, castTime: 0.2, cooldown: 3.5, duration: 0, leavesSurface: false },
        }),
        buildSkillBlueprint({
          id: 'preset_earth_wall',
          name: 'Basalt Wall',
          delivery: 'wall',
          element: 'earth',
          params: { power: 28, scale: 1.2, castTime: 0.25, cooldown: 5.0, duration: 4.5, leavesSurface: false },
        }),
      ],
    },
  },
  {
    id: 'frost_shatter',
    label: 'Frost & Steam',
    desc: 'Bekukan Air jadi Es licin lalu lelehkan dengan Bola Api berat untuk kombo uap.',
    loadout: {
      basicAttack: 'wand_bolt',
      skills: [
        buildSkillBlueprint({
          id: 'preset_water_proj',
          name: 'Hydro Surge',
          delivery: 'projectile',
          element: 'water',
          params: { power: 18, scale: 1.15, castTime: 0.25, cooldown: 2.5, duration: 4.5, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_ice_zone',
          name: 'Glacial Snap',
          delivery: 'zone',
          element: 'ice',
          params: { power: 20, scale: 1.2, castTime: 0.35, cooldown: 4.0, duration: 4.5, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_fire_heavy',
          name: 'Solar Flare',
          delivery: 'projectile',
          element: 'fire',
          params: { power: 38, scale: 1.25, castTime: 0.5, cooldown: 5.0, duration: 3.0, leavesSurface: true },
        }),
      ],
    },
  },
  {
    id: 'iron_brawler',
    label: 'Quake Brawler',
    desc: 'Duel jarak dekat agresif memakai Pulse Palm, Lumpur, dan Benteng Tanah.',
    loadout: {
      basicAttack: 'pulse_palm',
      skills: [
        buildSkillBlueprint({
          id: 'preset_earth_proj',
          name: 'Boulder Toss',
          delivery: 'projectile',
          element: 'earth',
          params: { power: 32, scale: 1.25, castTime: 0.4, cooldown: 3.5, duration: 3.5, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_water_nova',
          name: 'Deluge Pulse',
          delivery: 'nova',
          element: 'water',
          params: { power: 18, scale: 1.35, castTime: 0.2, cooldown: 4.0, duration: 4.0, leavesSurface: true },
        }),
        buildSkillBlueprint({
          id: 'preset_lightning_dash',
          name: 'Spark Blink',
          delivery: 'dash',
          element: 'lightning',
          params: { power: 22, scale: 1.0, castTime: 0.15, cooldown: 4.5, duration: 0, leavesSurface: false },
        }),
      ],
    },
  },
];

export function cloneLoadout(loadout: PlayerLoadout): PlayerLoadout {
  return {
    basicAttack: loadout.basicAttack,
    skills: [
      cloneSkill(loadout.skills[0]),
      cloneSkill(loadout.skills[1]),
      cloneSkill(loadout.skills[2]),
    ],
  };
}

export function cloneSkill(skill: SkillBlueprint): SkillBlueprint {
  return buildSkillBlueprint({
    id: skill.id,
    name: skill.name,
    delivery: skill.delivery,
    element: skill.element,
    params: { ...skill.params },
  });
}

/**
 * Quick-test sandbox spells for Playground Element Lab (keys Q/E/R/F/T/G or bar clicks)
 */
export function makeQuickLabSkill(element: ElementId): SkillBlueprint {
  switch (element) {
    case 'water':
      return buildSkillBlueprint({
        id: 'lab_water',
        name: 'Lab: Genangan Air',
        delivery: 'zone',
        element: 'water',
        params: { power: 14, scale: 1.35, castTime: 0.2, cooldown: 1.5, duration: 6.0, leavesSurface: true },
      });
    case 'fire':
      return buildSkillBlueprint({
        id: 'lab_fire',
        name: 'Lab: Bola Api',
        delivery: 'projectile',
        element: 'fire',
        params: { power: 24, scale: 1.1, castTime: 0.2, cooldown: 1.5, duration: 4.5, leavesSurface: true },
      });
    case 'earth':
      return buildSkillBlueprint({
        id: 'lab_earth',
        name: 'Lab: Dinding Tanah',
        delivery: 'wall',
        element: 'earth',
        params: { power: 30, scale: 1.3, castTime: 0.2, cooldown: 1.5, duration: 5.5, leavesSurface: false },
      });
    case 'wind':
      return buildSkillBlueprint({
        id: 'lab_wind',
        name: 'Lab: Hembusan Angin',
        delivery: 'projectile',
        element: 'wind',
        params: { power: 14, scale: 1.45, castTime: 0.15, cooldown: 1.5, duration: 0, leavesSurface: false },
      });
    case 'ice':
      return buildSkillBlueprint({
        id: 'lab_ice',
        name: 'Lab: Beku Es',
        delivery: 'zone',
        element: 'ice',
        params: { power: 18, scale: 1.25, castTime: 0.2, cooldown: 1.5, duration: 5.5, leavesSurface: true },
      });
    case 'lightning':
      return buildSkillBlueprint({
        id: 'lab_lightning',
        name: 'Lab: Sambaran Petir',
        delivery: 'projectile',
        element: 'lightning',
        params: { power: 24, scale: 0.95, castTime: 0.2, cooldown: 1.5, duration: 0, leavesSurface: false },
      });
  }
}
