export * from './types';
export { ironmanDefinition } from './ironman';
export { captainAmericaDefinition } from './captain_america';
export { thorDefinition } from './thor';
export { hulkDefinition } from './hulk';

import { ironmanDefinition } from './ironman';
import { captainAmericaDefinition } from './captain_america';
import { thorDefinition } from './thor';
import { hulkDefinition } from './hulk';
import type { HeroDefinition } from './types';

export type AvengerHeroId = 'ironman' | 'captain_america' | 'thor' | 'hulk';

export const HERO_DEFINITIONS: Record<AvengerHeroId, HeroDefinition> = {
  ironman: ironmanDefinition,
  captain_america: captainAmericaDefinition,
  thor: thorDefinition,
  hulk: hulkDefinition,
};

export function getHeroDefinition(id: string): HeroDefinition | undefined {
  return HERO_DEFINITIONS[id as AvengerHeroId];
}

export function isHeroId(id: string): id is AvengerHeroId {
  return id in HERO_DEFINITIONS;
}
