import * as THREE from 'three';
import { createArenaTextureSet } from './textures';
import { createArenaMaterials } from './materials';
import { createSunsetSkyMaterial } from './shaders';
import { buildTempleAndBackdrop } from './templeBackdrop';
import { buildLayer4Props } from './props';
import { buildLayer5Floor } from './arenaFloor';
import type { ProceduralStageInstance } from '../index';

export function createForgottenKingdomStage(isSoftwareGl = false): ProceduralStageInstance {
  const root = new THREE.Group();
  root.name = 'Procedural_Forgotten_Kingdom';

  const textures = createArenaTextureSet(isSoftwareGl ? 1 : 4);
  const materials = createArenaMaterials(textures, isSoftwareGl);

  // Layer 1 Sky dome
  const skyMaterial = createSunsetSkyMaterial('sunset');
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 24), skyMaterial);
  root.add(skyMesh);

  // Layers 2 & 3: Backdrop, temple, waterfalls
  const backdrop = buildTempleAndBackdrop(materials, textures.softGlowMap);
  root.add(backdrop.layer2Mountains);
  root.add(backdrop.layer3Temple);
  root.add(backdrop.birdsGroup);

  // Layer 4: Props (Giant bell, braziers, dragon statues, crystals, lanterns)
  const propBuild = buildLayer4Props(materials, textures.softGlowMap);
  root.add(propBuild.group);

  // Layer 5: Arena floor deck
  const floorBuild = buildLayer5Floor(materials);
  floorBuild.fightersGroup.visible = false;
  root.add(floorBuild.floorGroup);

  let bellPitch = 0.03;
  let bellVel = 0;

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.receiveShadow = !isSoftwareGl;
      child.castShadow = !isSoftwareGl;
    }
  });

  return {
    group: root,
    update: (delta: number, elapsed: number) => {
      // Animate brazier flames & flickering fire
      for (let i = 0; i < propBuild.handles.flameMaterials.length; i++) {
        propBuild.handles.flameMaterials[i].uniforms.uTime.value = elapsed;
      }
      for (let i = 0; i < propBuild.handles.brazierLights.length; i++) {
        const light = propBuild.handles.brazierLights[i];
        light.intensity = 9.5 + Math.sin(elapsed * 11.2 + i * 2.1) * 1.6 + Math.cos(elapsed * 17.5 + i) * 0.9;
      }
      // Ember particle systems
      for (let e = 0; e < propBuild.handles.emberSystems.length; e++) {
        const sys = propBuild.handles.emberSystems[e];
        const pos = sys.points.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < sys.seeds.length; i++) {
          const s = sys.seeds[i];
          const cycle = (elapsed * 0.65 + s * 0.37) % 1;
          pos.setXYZ(
            i,
            Math.sin(elapsed * 2.4 + s * 5.0) * (0.22 + cycle * 0.35),
            sys.originY + cycle * 2.35,
            Math.cos(elapsed * 2.1 + s * 4.3) * (0.22 + cycle * 0.35)
          );
        }
        pos.needsUpdate = true;
      }

      // Energy crystal arcane pulse
      propBuild.handles.crystalLight.intensity = 11.2 + Math.sin(elapsed * 3.1) * 2.2;
      propBuild.handles.crystalMotes.rotation.y = elapsed * 0.35;
      propBuild.handles.crystalMotes.position.y = Math.sin(elapsed * 1.8) * 0.14;

      // Bell pendulum motion
      const springK = 8.5;
      const damping = 0.45;
      const accel = -springK * bellPitch - damping * bellVel;
      bellVel += accel * delta;
      bellPitch += bellVel * delta;
      propBuild.handles.bellPivot.rotation.x = bellPitch;

      // Waterfall foam ripple
      if (backdrop.waterfallMat?.uniforms?.uTime) {
        backdrop.waterfallMat.uniforms.uTime.value = elapsed;
      }
    },
    dispose: () => {
      textures.dispose();
      materials.dispose();
      skyMesh.geometry.dispose();
      skyMaterial.dispose();
    }
  };
}
