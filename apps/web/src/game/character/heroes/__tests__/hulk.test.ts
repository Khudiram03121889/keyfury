import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { hulkDefinition } from '../hulk';
import { HeroBones } from '../types';

describe('Hulk Hero Definition', () => {
  it('should match the expected HeroDefinition schema and values', () => {
    expect(hulkDefinition.id).toBe('hulk');
    expect(hulkDefinition.name).toBe('Hulk');
    expect(hulkDefinition.modelFile).toBe('/assets/3d/characters/hulk.glb');
    expect(hulkDefinition.scale).toBe(1.25);
    expect(hulkDefinition.height).toBe(2.45);
    expect(hulkDefinition.primaryColor).toBe(0x15803d);
    expect(hulkDefinition.glowColor).toBe('#22c55e');
    expect(hulkDefinition.durations).toEqual({
      jab: 0.46,
      jabB: 0.46,
      kick: 0.56,
      kickB: 0.60,
      heavy: 0.84,
      heavyB: 0.86,
      weapon: 0.86,
      weaponB: 0.84,
      hitLight: 0.26,
      hitHeavy: 0.50,
    });
    expect(hulkDefinition.impactPeaks).toEqual({
      jabA: 0.34,
      jabB: 0.41,
      kickA: 0.42,
      kickB: 0.42,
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
    const progressSteps = [0.0, 0.2, 0.36, 0.5, 0.72, 1.0];

    for (const p of progressSteps) {
      expect(() => hulkDefinition.playJabA(bones, p, 1)).not.toThrow();
      expect(() => hulkDefinition.playJabB(bones, p, 1)).not.toThrow();
      expect(() => hulkDefinition.playKickA(bones, p, 1)).not.toThrow();
      expect(() => hulkDefinition.playKickB(bones, p, 1)).not.toThrow();
      expect(() => hulkDefinition.playHeavyA(bones, p, 1)).not.toThrow();
      expect(() => hulkDefinition.playHeavyB(bones, p, 1)).not.toThrow();
    }
  });

  it('should attach props and update VFX smoothly', () => {
    const bones = createMockBones();
    const mockFighter: any = { state: 'idle' };

    expect(() => hulkDefinition.attachProps?.(mockFighter, bones)).not.toThrow();
    expect(mockFighter._hulkProps).toBeDefined();

    // Check chest prop attachment
    expect(bones.chest?.children.length).toBeGreaterThan(0);
    // Check hands attachment
    expect(bones.handR?.children.length).toBeGreaterThan(0);
    expect(bones.handL?.children.length).toBeGreaterThan(0);

    // Test VFX updates across states
    const states = ['idle', 'jab', 'kick', 'heavy'];
    for (const state of states) {
      mockFighter.state = state;
      expect(() => hulkDefinition.updateVFX?.(mockFighter, 0.016)).not.toThrow();
    }
  });
});
