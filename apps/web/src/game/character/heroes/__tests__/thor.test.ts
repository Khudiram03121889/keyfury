import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { thorDefinition } from '../thor';
import { HeroBones } from '../types';

describe('Thor Hero Definition', () => {
  it('should match the expected HeroDefinition schema and values', () => {
    expect(thorDefinition.id).toBe('thor');
    expect(thorDefinition.name).toBe('Thor');
    expect(thorDefinition.title).toBe('God of Thunder');
    expect(thorDefinition.modelFile).toBe('/assets/3d/characters/thor.glb');
    expect(thorDefinition.scale).toBe(1.0);
    expect(thorDefinition.height).toBe(2.00);
    expect(thorDefinition.primaryColor).toBe(0x94a3b8);
    expect(thorDefinition.glowColor).toBe('#38bdf8');
    expect(thorDefinition.durations).toEqual({
      jab: 0.53,
      jabB: 0.60,
      kick: 0.73,
      kickB: 0.80,
      heavy: 0.86,
      heavyB: 0.86,
      weapon: 0.86,
      weaponB: 0.86,
      hitLight: 0.33,
      hitHeavy: 0.53,
    });
    expect(thorDefinition.impactPeaks).toEqual({
      jabA: 0.34,
      jabB: 0.41,
      kickA: 0.45,
      kickB: 0.48,
      heavyA: 0.52,
      heavyB: 0.48,
      weaponA: 0.48,
      weaponB: 0.52,
    });
  });

  function createMockBones(): HeroBones {
    const createBone = (name: string) => {
      const b = new THREE.Bone();
      b.name = name;
      return b;
    };
    return {
      root: createBone('root'),
      hips: createBone('hips'),
      spine: createBone('spine'),
      chest: createBone('chest'),
      neck: createBone('neck'),
      head: createBone('head'),
      shoulderL: createBone('shoulderL'),
      upperArmL: createBone('upperArmL'),
      forearmL: createBone('forearmL'),
      handL: createBone('handL'),
      shoulderR: createBone('shoulderR'),
      upperArmR: createBone('upperArmR'),
      forearmR: createBone('forearmR'),
      handR: createBone('handR'),
      thighL: createBone('thighL'),
      shinL: createBone('shinL'),
      footL: createBone('footL'),
      thighR: createBone('thighR'),
      shinR: createBone('shinR'),
      footR: createBone('footR'),
    };
  }

  it('should execute procedural moves across progress ranges without error', () => {
    const bones = createMockBones();
    const progressSteps = [0.0, 0.2, 0.35, 0.5, 0.75, 1.0];

    for (const p of progressSteps) {
      expect(() => thorDefinition.playJabA(bones, p, 1)).not.toThrow();
      expect(() => thorDefinition.playJabB(bones, p, 1)).not.toThrow();
      expect(() => thorDefinition.playKickA(bones, p, 1)).not.toThrow();
      expect(() => thorDefinition.playKickB(bones, p, 1)).not.toThrow();
      expect(() => thorDefinition.playHeavyA(bones, p, 1)).not.toThrow();
      expect(() => thorDefinition.playHeavyB(bones, p, 1)).not.toThrow();
    }
  });

  it('should attach procedural Mjolnir hammer to bones.handR and update VFX smoothly', () => {
    const bones = createMockBones();
    const mockFighter: any = { state: 'idle' };

    expect(() => thorDefinition.attachProps?.(mockFighter, bones)).not.toThrow();
    expect(mockFighter._thorProps).toBeDefined();

    // Check Mjolnir attached to handR
    expect(bones.handR?.children.length).toBeGreaterThan(0);
    const mjolnir = bones.handR?.children[0];
    expect(mjolnir?.name).toBe('mjolnir_hammer');

    // Test VFX updates across combat states & alternate variants (including electric cyclone & skyward lightning bolt)
    const states = ['idle', 'jab', 'kick', 'heavy', 'weapon', 'victory', 'ko'];
    for (const state of states) {
      mockFighter.state = state;
      mockFighter.currentAttackIsAlt = false;
      mockFighter.stateDuration = 0.86;
      mockFighter.stateTimer = 0.43;
      expect(() => thorDefinition.updateVFX?.(mockFighter, 0.016)).not.toThrow();
      mockFighter.currentAttackIsAlt = true;
      expect(() => thorDefinition.updateVFX?.(mockFighter, 0.016)).not.toThrow();
    }
  });

  it('should link Blender Mjolnir_Hammer VFX onto loaded GLB meshObject when present', () => {
    const bones = createMockBones();
    const root = new THREE.Group();
    const mjolnirRoot = new THREE.Bone();
    mjolnirRoot.name = 'Mjolnir_Root';
    const mjolnirMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      [
        new THREE.MeshStandardMaterial({ name: 'Mjolnir_Runes_Glow', emissive: 0x38bdf8 }),
        new THREE.MeshStandardMaterial({ name: 'Mjolnir_Electric_Arcs_Glow', emissive: 0x7dd3fc }),
      ]
    );
    mjolnirMesh.name = 'Mjolnir_Hammer';
    root.add(mjolnirRoot, mjolnirMesh);
    const fighterGroup = new THREE.Group();
    fighterGroup.add(root);

    const mockFighter: any = { state: 'heavy', currentAttackIsAlt: true, stateDuration: 0.86, stateTimer: 0.42, hasGlbAnimations: true, meshObject: root, group: fighterGroup };
    thorDefinition.attachProps?.(mockFighter, bones);
    expect(mockFighter._thorProps.mjolnirNode).toBe(mjolnirRoot);
    expect(mockFighter._thorProps.filaments.length).toBe(4);
    expect(mockFighter._thorProps.cycloneRings.length).toBe(3);

    thorDefinition.updateVFX?.(mockFighter, 0.016);
    expect(mockFighter._thorProps.skyBoltGroup.visible).toBe(true);
  });
});
