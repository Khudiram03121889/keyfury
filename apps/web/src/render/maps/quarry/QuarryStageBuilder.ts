import * as THREE from 'three';
import { createQuarryTextures } from './textures';
import { createQuarryMaterials } from './materials';
import { createTerrainAndCliffs } from './terrainAndCliffs';
import { createQuarryStructures } from './structures';
import { createQuarryVehicles } from './vehicles';
import { createQuarryHazards } from './hazards';
import type { ProceduralStageInstance } from '../index';

export function createQuarryStage(isSoftwareGl = false): ProceduralStageInstance {
  const root = new THREE.Group();
  root.name = 'Procedural_Quarry_3D';

  const textures = createQuarryTextures(isSoftwareGl ? 1 : 4);
  const materials = createQuarryMaterials(textures, isSoftwareGl);

  const terrain = createTerrainAndCliffs(materials);
  root.add(terrain.group);

  const structures = createQuarryStructures(materials, textures.smokeSprite);
  structures.fightersGroup.visible = false;
  root.add(structures.group);

  const vehicles = createQuarryVehicles(materials, textures.smokeSprite);
  root.add(vehicles.group);

  const hazards = createQuarryHazards(
    materials,
    textures.smokeSprite,
    { playExplosion: () => {}, playChainClick: () => {}, playWarning: () => {} } as any,
    () => {},
    () => {}
  );
  root.add(hazards.group);

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.receiveShadow = !isSoftwareGl;
      child.castShadow = !isSoftwareGl;
    }
  });

  return {
    group: root,
    update: (delta: number, elapsed: number) => {
      const genFlicker = hazards.getGeneratorFlicker ? hazards.getGeneratorFlicker() : 0;
      structures.update(elapsed, delta, 0.24, genFlicker);
      vehicles.update(elapsed, delta, 1.0, 0.24);
      hazards.update(delta);
    },
    dispose: () => {
      terrain.dispose();
      structures.dispose();
      vehicles.dispose();
      hazards.dispose();
      materials.dispose();
      textures.dispose();
    }
  };
}
