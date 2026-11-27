import { CharacterDefinition, CharacterId } from './CharacterTypes.js';

export const CHARACTER_REGISTRY: Record<CharacterId, CharacterDefinition> = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man',
    codename: 'Mark 85',
    title: 'Armored Genius of Stark Industries',
    archetype: 'armored_striker',
    archetypeLabel: 'Armored Repulsor Striker',
    tagline: 'Precision nanotech firepower at supersonic speed.',
    lore: 'Tony Stark enters the arena in the bleeding-edge Mark 85 nanotech armor, channeling concentrated Arc Reactor energy into rapid repulsor blasts and unibeam finishers.',
    element: 'Arc Repulsor',
    attributes: {
      speed: 9,
      power: 8,
      defense: 7,
      comboMastery: 9
    },
    theme: {
      primaryColor: '#ef4444',
      secondaryColor: '#f59e0b',
      accentColor: '#38bdf8',
      bodyColor: 0x991b1b,
      gloveColor: 0xf59e0b,
      eyeColor: 0x38bdf8,
      glowColor: 'rgba(239, 68, 68, 0.6)',
      particlePalette: ['#ef4444', '#f59e0b', '#38bdf8', '#fef08a']
    },
    gear: {
      headType: 'mark85_helm',
      shoulderType: 'nanotech_pauldrons',
      gauntletType: 'repulsor_gauntlets',
      accessoryType: 'arc_reactor',
      waistType: 'nanotech_belt'
    },
    signatureMove: 'Unibeam Repulsor Overdrive',
    signatureQuote: 'I am Iron Man.',
    portraitAssetKey: 'ironman',
    avatarIcon: 'Zap'
  },
  captain_america: {
    id: 'captain_america',
    name: 'Captain America',
    codename: 'First Avenger',
    title: 'Super-Soldier Tactical Sentinel',
    archetype: 'tactical_brawler',
    archetypeLabel: 'Tactical Shield Brawler',
    tagline: 'Unbreakable vibranium defense, relentless martial discipline.',
    lore: 'Steve Rogers commands the battlefield with peak super-soldier agility and his iconic star-spangled vibranium shield, turning every keystroke into a disciplined kinetic strike.',
    element: 'Vibranium Kinetic',
    attributes: {
      speed: 8,
      power: 7,
      defense: 10,
      comboMastery: 8
    },
    theme: {
      primaryColor: '#3b82f6',
      secondaryColor: '#ef4444',
      accentColor: '#e2e8f0',
      bodyColor: 0x1e3a8a,
      gloveColor: 0xb91c1c,
      eyeColor: 0x60a5fa,
      glowColor: 'rgba(59, 130, 246, 0.6)',
      particlePalette: ['#3b82f6', '#ef4444', '#f8fafc', '#93c5fd']
    },
    gear: {
      headType: 'stealth_cowl',
      shoulderType: 'tactical_pads',
      gauntletType: 'vibranium_shield',
      accessoryType: 'star_emblem',
      waistType: 'utility_belt'
    },
    signatureMove: 'Vibranium Shield Ricochet',
    signatureQuote: 'I can do this all day.',
    portraitAssetKey: 'captain_america',
    avatarIcon: 'Shield'
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    codename: 'Odinson',
    title: 'Asgardian God of Thunder',
    archetype: 'thunder_god',
    archetypeLabel: 'Asgardian Thunder Striker',
    tagline: 'Summon the Bifrost storm with every thunderous strike.',
    lore: 'Wielding the enchanted uru hammer Mjolnir, Thor Odinson channels the raw fury of Asgardian lightning to shatter defenses and overwhelm rivals in storm-charged combos.',
    element: 'Asgardian Thunder',
    attributes: {
      speed: 7,
      power: 10,
      defense: 8,
      comboMastery: 8
    },
    theme: {
      primaryColor: '#38bdf8',
      secondaryColor: '#dc2626',
      accentColor: '#fde047',
      bodyColor: 0x1e293b,
      gloveColor: 0x94a3b8,
      eyeColor: 0x7dd3fc,
      glowColor: 'rgba(56, 189, 248, 0.65)',
      particlePalette: ['#38bdf8', '#7dd3fc', '#fde047', '#e0f2fe']
    },
    gear: {
      headType: 'asgardian_helm',
      shoulderType: 'asgardian_cape',
      gauntletType: 'mjolnir_hammer',
      accessoryType: 'thunder_cloak',
      waistType: 'asgardian_belt'
    },
    signatureMove: 'Mjolnir Bifrost Thunderstrike',
    signatureQuote: 'Bring me Thanos!',
    portraitAssetKey: 'thor',
    avatarIcon: 'Flame'
  },
  hulk: {
    id: 'hulk',
    name: 'Hulk',
    codename: 'Gamma Goliath',
    title: 'Unstoppable Gamma-Powered Titan',
    archetype: 'gamma_juggernaut',
    archetypeLabel: 'Gamma Heavy Juggernaut',
    tagline: 'Pure seismic gamma force that crushes everything in its path.',
    lore: 'Fueled by boundless gamma radiation, the Hulk unleashes earth-shattering thunderclaps and devastating heavy slams that shake the entire arena.',
    element: 'Gamma Radiation',
    attributes: {
      speed: 6,
      power: 10,
      defense: 10,
      comboMastery: 6
    },
    theme: {
      primaryColor: '#22c55e',
      secondaryColor: '#7c3aed',
      accentColor: '#86efac',
      bodyColor: 0x15803d,
      gloveColor: 0x16a34a,
      eyeColor: 0x4ade80,
      glowColor: 'rgba(34, 197, 94, 0.6)',
      particlePalette: ['#22c55e', '#4ade80', '#86efac', '#a855f7']
    },
    gear: {
      headType: 'gamma_brow',
      shoulderType: 'gamma_traps',
      gauntletType: 'gamma_fists',
      accessoryType: 'gamma_aura',
      waistType: 'torn_shorts'
    },
    signatureMove: 'Gamma Worldbreaker Smash',
    signatureQuote: 'Hulk smash!',
    portraitAssetKey: 'hulk',
    avatarIcon: 'Skull'
  }
};

export const DEFAULT_CHARACTER_ID: CharacterId = 'ironman';

export function getCharacterDefinition(id?: string | null): CharacterDefinition {
  if (id && Object.prototype.hasOwnProperty.call(CHARACTER_REGISTRY, id)) {
    return CHARACTER_REGISTRY[id as CharacterId];
  }
  return CHARACTER_REGISTRY[DEFAULT_CHARACTER_ID];
}

export function getAllCharacters(): CharacterDefinition[] {
  return Object.values(CHARACTER_REGISTRY);
}

export function isValidCharacterId(id: unknown): id is CharacterId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(CHARACTER_REGISTRY, id);
}
