import * as THREE from 'three';
import type { ArenaTextureSet } from './textures';

export interface ArenaMaterialLibrary {
  floorFlagstone: THREE.MeshStandardMaterial;
  floorMedallion: THREE.MeshStandardMaterial;
  templeStone: THREE.MeshStandardMaterial;
  templeStoneDark: THREE.MeshStandardMaterial;
  lionStone: THREE.MeshStandardMaterial;
  lionManeStone: THREE.MeshStandardMaterial;
  lionCreviceStone: THREE.MeshStandardMaterial;
  distantTempleStone: THREE.MeshStandardMaterial;
  mountainSilhouette: THREE.MeshStandardMaterial;
  antiqueBronze: THREE.MeshPhysicalMaterial;
  ironChain: THREE.MeshStandardMaterial;
  bannerCloth: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  mossFoliage: THREE.MeshStandardMaterial;
  vineLeaf: THREE.MeshStandardMaterial;
  energyCrystal: THREE.MeshPhysicalMaterial;
  energyCore: THREE.MeshBasicMaterial;
  templeWarmWindow: THREE.MeshBasicMaterial;
  petalRed: THREE.MeshStandardMaterial;
  fighterP1: THREE.MeshStandardMaterial;
  fighterP2: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createArenaMaterials(
  textures: ArenaTextureSet,
  isSoftwareGl: boolean,
): ArenaMaterialLibrary {
  // Floor flagstones: slightly lower roughness so sunset reflects warmly across arena center
  const floorFlagstone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.flagstoneMap,
    bumpMap: textures.flagstoneBump,
    bumpScale: 0.09,
    roughnessMap: textures.flagstoneRoughness,
    roughness: 0.58,
    metalness: 0.1,
    envMapIntensity: 0.55,
  });

  // Flush-inlaid Sun Medallion with polygonOffset to avoid Z-fighting
  const floorMedallion = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.medallionMap,
    bumpMap: textures.medallionBump,
    bumpScale: 0.12,
    roughness: 0.42,
    metalness: 0.2,
    envMapIntensity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Main weathered sandstone for pillars, arches, porticos, ruin walls
  const templeStone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stoneBlockMap,
    bumpMap: textures.stoneBlockBump,
    bumpScale: 0.13,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.35,
  });

  // Deeper recessed stone / cliff masonry below arena deck
  const templeStoneDark = new THREE.MeshStandardMaterial({
    color: 0x62504c,
    map: textures.stoneBlockMap,
    bumpMap: textures.stoneBlockBump,
    bumpScale: 0.15,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });

  // Guardian Lion monolithic carved weathered sandstone (no brick seams!)
  const lionStone = new THREE.MeshStandardMaterial({
    color: 0xdec4a4,
    map: textures.sculptedStoneMap,
    bumpMap: textures.sculptedStoneBump,
    bumpScale: 0.085,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });

  // Slightly deeper ochre-umber carved sandstone for the flowing layered mane locks
  const lionManeStone = new THREE.MeshStandardMaterial({
    color: 0xb79674,
    map: textures.sculptedStoneMap,
    bumpMap: textures.sculptedStoneBump,
    bumpScale: 0.11,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 0.34,
  });

  // Deep weathered shadow stone for recessed eyes, nostrils, open mouth, and claw creases
  const lionCreviceStone = new THREE.MeshStandardMaterial({
    color: 0x564236,
    map: textures.sculptedStoneMap,
    bumpMap: textures.sculptedStoneBump,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });

  // Distant grand temple sandstone (atmospheric cool-warm twilight stone)
  const distantTempleStone = new THREE.MeshStandardMaterial({
    color: 0x8f7c7e,
    map: textures.stoneBlockMap,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.32,
  });

  // Distant mountain & city silhouettes (deep indigo-violet matching Layer 2)
  const mountainSilhouette = new THREE.MeshStandardMaterial({
    color: 0x3b2d58,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });

  // Giant Temple Bell & Brazier rims: brushed antique bronze
  const antiqueBronze = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.bronzeMap,
    roughnessMap: textures.bronzeRoughness,
    roughness: 0.34,
    metalness: 0.86,
    clearcoat: isSoftwareGl ? 0 : 0.25,
    clearcoatRoughness: 0.4,
  });

  // Heavy wrought iron chains
  const ironChain = new THREE.MeshStandardMaterial({
    color: 0x3a3234,
    roughness: 0.56,
    metalness: 0.78,
  });

  // Crimson Sun Banner woven fabric
  const bannerCloth = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.bannerMap,
    roughness: 0.86,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  // Ornamental gold finials, rings, portal trim
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xd9a853,
    roughness: 0.3,
    metalness: 0.88,
  });

  // Lush moss pads & shrubs
  const mossFoliage = new THREE.MeshStandardMaterial({
    color: 0x38662d,
    roughness: 0.88,
    metalness: 0.0,
  });

  // Hanging ivy vines (slightly lighter olive-emerald contrast)
  const vineLeaf = new THREE.MeshStandardMaterial({
    color: 0x4b7c34,
    roughness: 0.8,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Electric cyan Energy Crystals (magic accents #15D5FF)
  const energyCrystal = new THREE.MeshPhysicalMaterial({
    color: 0x24dcff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.55,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: isSoftwareGl ? 0 : 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.92,
  });

  // Main Temple central glowing Energy Portal Core
  const energyCore = new THREE.MeshBasicMaterial({
    color: 0x4be8ff,
  });

  // Warm golden temple arch lanterns & interior sanctuary glow
  const templeWarmWindow = new THREE.MeshBasicMaterial({
    color: 0xffb85c,
  });

  // Scattered fallen crimson petals on the arena floor
  const petalRed = new THREE.MeshStandardMaterial({
    color: 0x9e1b26,
    roughness: 0.75,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Toggleable 1.8m Fighting Game Scale Reference Silhouettes (P1 gold-ivory, P2 cyan-silver)
  const fighterP1 = new THREE.MeshStandardMaterial({
    color: 0xf2c88b,
    emissive: 0x613e14,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    metalness: 0.25,
  });

  const fighterP2 = new THREE.MeshStandardMaterial({
    color: 0x9adff7,
    emissive: 0x0f4d66,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    metalness: 0.25,
  });

  const allMaterials: THREE.Material[] = [
    floorFlagstone,
    floorMedallion,
    templeStone,
    templeStoneDark,
    lionStone,
    lionManeStone,
    lionCreviceStone,
    distantTempleStone,
    mountainSilhouette,
    antiqueBronze,
    ironChain,
    bannerCloth,
    goldTrim,
    mossFoliage,
    vineLeaf,
    energyCrystal,
    energyCore,
    templeWarmWindow,
    petalRed,
    fighterP1,
    fighterP2,
  ];

  return {
    floorFlagstone,
    floorMedallion,
    templeStone,
    templeStoneDark,
    lionStone,
    lionManeStone,
    lionCreviceStone,
    distantTempleStone,
    mountainSilhouette,
    antiqueBronze,
    ironChain,
    bannerCloth,
    goldTrim,
    mossFoliage,
    vineLeaf,
    energyCrystal,
    energyCore,
    templeWarmWindow,
    petalRed,
    fighterP1,
    fighterP2,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
