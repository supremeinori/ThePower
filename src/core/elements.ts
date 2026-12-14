import type { ElementId, ElementTags, SurfaceKind } from './types';

export interface ElementMeta {
  id: ElementId;
  name: string;
  tier: 1 | 2;
  tags: ElementTags;
  shortDesc: string;
}

export const ELEMENTS: Record<ElementId, ElementMeta> = {
  water: {
    id: 'water',
    name: 'Air',
    tier: 1,
    tags: { temperature: 0, state: 'liquid', conductive: true, force: 'none' },
    shortDesc: 'Cair, konduktor listrik, memberi status Basah.',
  },
  fire: {
    id: 'fire',
    name: 'Api',
    tier: 1,
    tags: { temperature: 1, state: 'gas', conductive: false, force: 'none' },
    shortDesc: 'Panas, membakar, menguapkan Air, mencairkan Es.',
  },
  earth: {
    id: 'earth',
    name: 'Tanah',
    tier: 1,
    tags: { temperature: 0, state: 'solid', conductive: false, force: 'none' },
    shortDesc: 'Padat, menahan dorongan Angin & proyektil, jadi Lumpur bila basah.',
  },
  wind: {
    id: 'wind',
    name: 'Angin',
    tier: 1,
    tags: { temperature: 0, state: 'gas', conductive: false, force: 'push' },
    shortDesc: 'Gaya dorong, memperluas Api/Uap, menggeser genangan Air.',
  },
  ice: {
    id: 'ice',
    name: 'Es',
    tier: 2,
    tags: { temperature: -1, state: 'solid', conductive: false, force: 'none' },
    shortDesc: 'Dingin, membekukan Air jadi lantai Es licin & memperlambat lawan.',
  },
  lightning: {
    id: 'lightning',
    name: 'Petir',
    tier: 2,
    tags: { temperature: 0, state: 'gas', conductive: false, force: 'electric' },
    shortDesc: 'Muatan listrik cepat, menjalar otomatis ke semua objek Konduktor.',
  },
};

export const ELEMENT_LIST: ElementId[] = [
  'water',
  'fire',
  'earth',
  'wind',
  'ice',
  'lightning',
];

export function cloneTags(tags: ElementTags): ElementTags {
  return { ...tags };
}

export function getElementTags(element: ElementId): ElementTags {
  return cloneTags(ELEMENTS[element].tags);
}

export function getSurfaceTags(kind: SurfaceKind): ElementTags {
  switch (kind) {
    case 'water':
      return { temperature: 0, state: 'liquid', conductive: true, force: 'none' };
    case 'fire':
      return { temperature: 1, state: 'gas', conductive: false, force: 'none' };
    case 'earth':
      return { temperature: 0, state: 'solid', conductive: false, force: 'none' };
    case 'ice':
      return { temperature: -1, state: 'solid', conductive: false, force: 'none' };
    case 'steam':
      return { temperature: 0, state: 'gas', conductive: false, force: 'none' };
    case 'mud':
      return { temperature: 0, state: 'liquid', conductive: true, force: 'none' };
  }
}

export function elementToSurfaceKind(element: ElementId): SurfaceKind | null {
  switch (element) {
    case 'water':
      return 'water';
    case 'fire':
      return 'fire';
    case 'earth':
      return 'earth';
    case 'ice':
      return 'ice';
    case 'wind':
    case 'lightning':
      return null;
  }
}
