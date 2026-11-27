export type CharacterId =
  | 'ironman'
  | 'captain_america'
  | 'thor'
  | 'hulk';

export type CombatArchetype =
  | 'armored_striker'
  | 'tactical_brawler'
  | 'thunder_god'
  | 'gamma_juggernaut';

export interface CharacterAttributes {
  speed: number;       // 1 - 10
  power: number;       // 1 - 10
  defense: number;     // 1 - 10
  comboMastery: number;// 1 - 10
}

export interface CharacterVisualTheme {
  primaryColor: string;      // e.g. '#ef4444'
  secondaryColor: string;    // e.g. '#f59e0b'
  accentColor: string;       // e.g. '#38bdf8'
  bodyColor: number;         // Hex number for Phaser Graphics (e.g. 0x991b1b)
  gloveColor: number;        // Hex number for Phaser Graphics (e.g. 0xf59e0b)
  eyeColor: number;          // Hex number for Phaser Graphics (e.g. 0x38bdf8)
  glowColor: string;         // CSS glow / particle aura
  particlePalette: string[]; // List of hex color strings for ObjectPool particles
}

export interface CharacterGearSpec {
  headType: 'mark85_helm' | 'stealth_cowl' | 'asgardian_helm' | 'gamma_brow';
  shoulderType: 'nanotech_pauldrons' | 'tactical_pads' | 'asgardian_cape' | 'gamma_traps';
  gauntletType: 'repulsor_gauntlets' | 'vibranium_shield' | 'mjolnir_hammer' | 'gamma_fists';
  accessoryType: 'arc_reactor' | 'star_emblem' | 'thunder_cloak' | 'gamma_aura';
  waistType: 'nanotech_belt' | 'utility_belt' | 'asgardian_belt' | 'torn_shorts';
}

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  codename: string;
  title: string;
  archetype: CombatArchetype;
  archetypeLabel: string;
  tagline: string;
  lore: string;
  element: 'Arc Repulsor' | 'Vibranium Kinetic' | 'Asgardian Thunder' | 'Gamma Radiation';
  attributes: CharacterAttributes;
  theme: CharacterVisualTheme;
  gear: CharacterGearSpec;
  signatureMove: string;
  signatureQuote: string;
  portraitAssetKey: string;
  avatarIcon: string;
}
