import * as THREE from 'three';
import { createProceduralTextures } from './textures';
import { createPropMaterials } from './props';
import {
  buildSkyWeatherLayer,
  buildCityLayer,
  buildHarborLayer,
  buildFightingFloorLayer
} from './harborAndCity';
import { buildMidStructuresLayer } from './structures';
import type { ProceduralStageInstance } from '../index';

export function createCyberDockyardStage(isSoftwareGl = false): ProceduralStageInstance {
  const root = new THREE.Group();
  root.name = 'Procedural_Cyber_Dockyard';

  const textures = createProceduralTextures(isSoftwareGl ? 1 : 4);
  const propMats = createPropMaterials(textures);

  const layer1Sky = buildSkyWeatherLayer(textures);
  const layer2City = buildCityLayer(textures, propMats);
  const layer3Harbor = buildHarborLayer(textures, propMats);
  const layer4Structures = buildMidStructuresLayer(textures, propMats);
  const layer5Floor = buildFightingFloorLayer(textures, propMats);

  root.add(layer1Sky.group);
  root.add(layer2City.group);
  root.add(layer3Harbor.group);
  root.add(layer4Structures.group);
  root.add(layer5Floor.group);

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.receiveShadow = !isSoftwareGl;
      child.castShadow = !isSoftwareGl;
    }
  });

  return {
    group: root,
    update: (delta: number, elapsed: number) => {
      // Harbor Water Ripples
      layer3Harbor.waterUniforms.uTime.value = elapsed;

      // Vessel swell
      layer3Harbor.vesselGroup.position.y = -2.2 + Math.sin(elapsed * 0.72) * 0.14;
      layer3Harbor.vesselGroup.rotation.z = Math.sin(elapsed * 0.55) * 0.012;

      // Crane hook sway
      layer4Structures.craneHookPivot.rotation.z = Math.sin(elapsed * 1.15) * 0.065;
      layer4Structures.craneHookPivot.rotation.x = Math.cos(elapsed * 0.85) * 0.032;

      // Banner wind ripple
      for (const banner of layer4Structures.banners) {
        const posAttr = banner.clothGeo.attributes.position as THREE.BufferAttribute;
        const base = banner.basePositions;
        for (let i = 0; i < posAttr.count; i++) {
          const bx = base[i * 3];
          const by = base[i * 3 + 1];
          const pinFactor = Math.min(1, Math.abs(by) / 4.2);
          const waveZ =
            Math.sin(elapsed * 3.4 + by * 1.45 + bx * 0.9) * 0.14 * pinFactor +
            Math.cos(elapsed * 2.1 + by * 2.2) * 0.05 * pinFactor;
          posAttr.setZ(i, waveZ);
        }
        posAttr.needsUpdate = true;
      }

      // Billboard shimmer & ring rotation
      const holoMat = layer2City.hologramMesh.material as THREE.MeshBasicMaterial;
      holoMat.opacity = 0.82 + Math.sin(elapsed * 6.5) * 0.06 + Math.sin(elapsed * 19.0) * 0.025;
      layer2City.ringHalo.rotation.z = elapsed * 0.18;

      // Airship cruise
      layer2City.airshipGroup.position.x = -28 + Math.sin(elapsed * 0.08) * 18;
      layer2City.airshipGroup.position.y = 38 + Math.sin(elapsed * 0.45) * 1.1;

      // Rain streaks
      if (layer1Sky.rainLines.visible) {
        const rArr = layer1Sky.rainPositions;
        const count = rArr.length / 6;
        const fallSpeed = 24.0 * delta;
        const windX = -3.4 * delta;
        for (let i = 0; i < count; i++) {
          const idx = i * 6;
          rArr[idx] += windX;
          rArr[idx + 1] -= fallSpeed;
          rArr[idx + 3] += windX;
          rArr[idx + 4] -= fallSpeed;

          if (rArr[idx + 1] < -0.5) {
            const resetY = 24 + (i % 17) * 0.25;
            const dx = rArr[idx + 3] - rArr[idx];
            const dy = rArr[idx + 4] - rArr[idx + 1];
            rArr[idx] = ((i * 37.13) % 54) - 27;
            rArr[idx + 1] = resetY;
            rArr[idx + 3] = rArr[idx] + dx;
            rArr[idx + 4] = resetY + dy;
          }
        }
        (layer1Sky.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose: () => {
      textures.dispose();
      Object.values(propMats).forEach((m) => {
        if (m && typeof (m as any).dispose === 'function') {
          (m as any).dispose();
        }
      });
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    }
  };
}
