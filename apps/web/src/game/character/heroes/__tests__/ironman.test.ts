import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ironmanDefinition } from '../ironman';
import { HeroBones } from '../types';

describe('Iron Man Hero Definition', () => {
  it('should match the expected HeroDefinition schema and values', () => {
    expect(ironmanDefinition.id).toBe('ironman');
    expect(ironmanDefinition.name).toBe('Iron Man');
    expect(ironmanDefinition.modelFile).toBe('/assets/3d/characters/ironman.glb');
    expect(ironmanDefinition.scale).toBe(1.0);
    expect(ironmanDefinition.height).toBe(1.95);
    expect(ironmanDefinition.primaryColor).toBe(0xef4444);
    expect(ironmanDefinition.glowColor).toBe('#00f0ff');
    expect(ironmanDefinition.durations.jab).toBeLessThan(ironmanDefinition.durations.kick);
    expect(ironmanDefinition.durations.kick).toBeLessThan(ironmanDefinition.durations.heavy);
    expect(ironmanDefinition.durations.heavy).toBeLessThanOrEqual(ironmanDefinition.durations.weapon);
    expect(ironmanDefinition.impactPeaks).toBeDefined();
  });

  it('should link Blender-rigged Mark 85 device meshes without duplicate fallback groups when present', () => {
    const bones = createMockBones();
    const mockGlbRoot = new THREE.Group();
    const reactorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshStandardMaterial({ name: 'IronMan_Reactor_Core', emissiveIntensity: 1.0 })
    );
    reactorMesh.name = 'IronMan_Arc_Reactor';
    const flameMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.2),
      new THREE.MeshStandardMaterial({ name: 'IronMan_Flame_Core', emissiveIntensity: 1.0 })
    );
    flameMesh.name = 'IronMan_BackJet_Flame_Left';
    mockGlbRoot.add(reactorMesh, flameMesh);

    const mockFighter: any = { meshObject: mockGlbRoot, state: 'heavy', currentAttackIsAlt: false };
    ironmanDefinition.attachProps?.(mockFighter, bones);
    expect(mockFighter._ironmanProps?.hasGlbDevices).toBe(true);
    expect(bones.chest?.getObjectByName('ironman_arc_reactor')).toBeUndefined();
    expect((flameMesh.material as THREE.MeshStandardMaterial).blending).toBe(THREE.AdditiveBlending);

    ironmanDefinition.updateVFX?.(mockFighter, 0.016);
    expect(mockFighter._ironmanProps.arcReactorLight.intensity).toBeGreaterThan(2.0);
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
      expect(() => ironmanDefinition.playJabA(bones, p, 1)).not.toThrow();
      expect(() => ironmanDefinition.playJabB(bones, p, 1)).not.toThrow();
      expect(() => ironmanDefinition.playKickA(bones, p, 1)).not.toThrow();
      expect(() => ironmanDefinition.playKickB(bones, p, 1)).not.toThrow();
      expect(() => ironmanDefinition.playHeavyA(bones, p, 1)).not.toThrow();
      expect(() => ironmanDefinition.playHeavyB(bones, p, 1)).not.toThrow();
    }
  });

  it('should attach props and update VFX smoothly', () => {
    const bones = createMockBones();
    const mockFighter: any = { state: 'idle' };

    expect(() => ironmanDefinition.attachProps?.(mockFighter, bones)).not.toThrow();
    expect(mockFighter._ironmanProps).toBeDefined();

    // Check chest prop attachment
    expect(bones.chest?.children.length).toBeGreaterThan(0);
    // Check hands attachment
    expect(bones.handR?.children.length).toBeGreaterThan(0);
    expect(bones.handL?.children.length).toBeGreaterThan(0);

    // Test VFX updates across states
    const states = ['idle', 'jab', 'kick', 'heavy'];
    for (const state of states) {
      mockFighter.state = state;
      expect(() => ironmanDefinition.updateVFX?.(mockFighter, 0.016)).not.toThrow();
    }
  });
});
