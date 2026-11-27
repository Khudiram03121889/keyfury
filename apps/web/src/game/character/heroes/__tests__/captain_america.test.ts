import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { captainAmericaDefinition } from '../captain_america';
import { HeroBones } from '../types';

describe('Captain America Hero Definition', () => {
  it('should have all valid hero metadata', () => {
    expect(captainAmericaDefinition.id).toBe('captain_america');
    expect(captainAmericaDefinition.name).toBe('Captain America');
    expect(captainAmericaDefinition.modelFile).toBe('/assets/3d/characters/captain_america.glb');
    expect(captainAmericaDefinition.height).toBeCloseTo(1.98);
    expect(captainAmericaDefinition.scale).toBeCloseTo(1.0);
    expect(captainAmericaDefinition.primaryColor).toBe(0x1e40af);
    expect(captainAmericaDefinition.glowColor).toBe('#3b82f6');
    expect(captainAmericaDefinition.durations).toEqual({
      jab: 0.48,
      jabB: 0.48,
      kick: 0.54,
      kickB: 0.66,
      heavy: 0.86,
      heavyB: 0.90,
      weapon: 0.90,
      weaponB: 0.86,
      hitLight: 0.24,
      hitHeavy: 0.46,
    });
    expect(captainAmericaDefinition.impactPeaks).toEqual({
      jabA: 0.38,
      jabB: 0.38,
      kickA: 0.44,
      kickB: 0.50,
      heavyA: 0.56,
      heavyB: 0.48,
      weaponA: 0.48,
      weaponB: 0.56,
    });
  });

  function createMockBones(): HeroBones {
    return {
      root: new THREE.Bone(),
      hips: new THREE.Bone(),
      spine: new THREE.Bone(),
      chest: new THREE.Bone(),
      neck: new THREE.Bone(),
      head: new THREE.Bone(),
      shoulderL: new THREE.Bone(),
      upperArmL: new THREE.Bone(),
      forearmL: new THREE.Bone(),
      handL: new THREE.Bone(),
      shoulderR: new THREE.Bone(),
      upperArmR: new THREE.Bone(),
      forearmR: new THREE.Bone(),
      handR: new THREE.Bone(),
      thighL: new THREE.Bone(),
      shinL: new THREE.Bone(),
      footL: new THREE.Bone(),
      thighR: new THREE.Bone(),
      shinR: new THREE.Bone(),
      footR: new THREE.Bone(),
    };
  }

  it('should link Vibranium shield VFX onto Blender-rigged mesh or fallback cleanly', () => {
    const bones = createMockBones();
    const shieldMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    shieldMesh.name = 'Vibranium_Shield';
    const root = new THREE.Group();
    root.add(shieldMesh);
    const mockFighter: any = { state: 'idle', meshObject: root };

    captainAmericaDefinition.attachProps!(mockFighter, bones);

    expect(mockFighter._captainProps).toBeDefined();
    expect(mockFighter._captainProps.shieldGroup).toBe(shieldMesh);
    expect(shieldMesh.children.some((c) => (c as THREE.PointLight).isLight)).toBe(true);

    // Verify VFX update loop runs without error
    expect(() => {
      captainAmericaDefinition.updateVFX!(mockFighter, 0.016);
      mockFighter.state = 'jab';
      captainAmericaDefinition.updateVFX!(mockFighter, 0.016);
      mockFighter.state = 'kick';
      captainAmericaDefinition.updateVFX!(mockFighter, 0.016);
      mockFighter.state = 'heavy';
      captainAmericaDefinition.updateVFX!(mockFighter, 0.016);
    }).not.toThrow();
  });

  it('should execute all procedural moves across progress 0.0 to 1.0 without NaNs', () => {
    const bones = createMockBones();
    const moves = [
      captainAmericaDefinition.playJabA,
      captainAmericaDefinition.playJabB,
      captainAmericaDefinition.playKickA,
      captainAmericaDefinition.playKickB,
      captainAmericaDefinition.playHeavyA,
      captainAmericaDefinition.playHeavyB,
    ];

    const progressSteps = [0.0, 0.1, 0.35, 0.5, 0.75, 1.0];
    const facingSigns = [1, -1];

    for (const move of moves) {
      for (const p of progressSteps) {
        for (const sign of facingSigns) {
          expect(() => move(bones, p, sign)).not.toThrow();

          // Verify no quaternion or rotation has NaN values
          for (const bone of Object.values(bones)) {
            if (bone) {
              expect(Number.isNaN(bone.quaternion.x)).toBe(false);
              expect(Number.isNaN(bone.quaternion.y)).toBe(false);
              expect(Number.isNaN(bone.quaternion.z)).toBe(false);
              expect(Number.isNaN(bone.quaternion.w)).toBe(false);
            }
          }
        }
      }
    }
  });
});
