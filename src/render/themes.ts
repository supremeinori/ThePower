import type { ElementId, SurfaceKind } from '../core/types';

export type VisualThemeId = 'classic_arcane' | 'void_azure';

export interface VisualTheme {
  id: VisualThemeId;
  name: string;
  bgHex: number;
  floorHex: number;
  floorInnerHex: number;
  ringAccentHex: number;
  pillarHex: number;
  playerCloakHex: number;
  playerAccentHex: number;
  enemyCloakHex: number;
  enemyAccentHex: number;
  elementColors: Record<ElementId | 'arcane', number>;
  surfaceColors: Record<SurfaceKind, number>;
}

export const VISUAL_THEMES: Record<VisualThemeId, VisualTheme> = {
  classic_arcane: {
    id: 'classic_arcane',
    name: 'Classic Arcane',
    bgHex: 0x111014,
    floorHex: 0x1f1d24,
    floorInnerHex: 0x28242e,
    ringAccentHex: 0xc9a15b,
    pillarHex: 0x35303d,
    playerCloakHex: 0x2a4d69,
    playerAccentHex: 0xe6bf73,
    enemyCloakHex: 0x6e2733,
    enemyAccentHex: 0xff6b57,
    elementColors: {
      water: 0x2c9ee0,
      fire: 0xf46a25,
      earth: 0xb68a4c,
      wind: 0x89dec6,
      ice: 0x88e1ff,
      lightning: 0xf7df5c,
      arcane: 0xe6bf73,
    },
    surfaceColors: {
      water: 0x2084c4,
      fire: 0xe65217,
      earth: 0x8a693d,
      ice: 0x9ce8ff,
      steam: 0xd9e4ec,
      mud: 0x5c4632,
    },
  },
  void_azure: {
    id: 'void_azure',
    name: 'Blue Flame / Astral',
    bgHex: 0x0b0f17,
    floorHex: 0x151c28,
    floorInnerHex: 0x1b2535,
    ringAccentHex: 0x6eb8d6,
    pillarHex: 0x253247,
    playerCloakHex: 0x1b5c6e,
    playerAccentHex: 0x7ef2e6,
    enemyCloakHex: 0x5c2647,
    enemyAccentHex: 0xff5f8a,
    elementColors: {
      water: 0x36c7d9,
      fire: 0x389bff, // Blue flame! Same hitbox/telegraph, different cosmetic theme
      earth: 0x7d8a9c,
      wind: 0xd1f5ff,
      ice: 0x99f2ff,
      lightning: 0xc299ff,
      arcane: 0x7ef2e6,
    },
    surfaceColors: {
      water: 0x219eb3,
      fire: 0x267be0,
      earth: 0x5f6b7a,
      ice: 0xaef7ff,
      steam: 0xc9daf0,
      mud: 0x3d4854,
    },
  },
};
