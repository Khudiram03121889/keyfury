import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  CharacterId,
  resolveCharacterId,
  CHARACTER_PROFILES,
  Character3DFighter,
} from '../Character3DController';
import {
  HERO_DEFINITIONS,
  getHeroDefinition,
  isHeroId,
  ironmanDefinition,
  captainAmericaDefinition,
  thorDefinition,
  hulkDefinition,
} from '../heroes';

describe('KeyFury Avengers Roster Integration & QA Verification', () => {
  it('should resolve all 4 Avengers CharacterIds and their aliases correctly', () => {
    expect(resolveCharacterId('ironman')).toBe('ironman');
    expect(resolveCharacterId('tony_stark')).toBe('ironman');
    expect(resolveCharacterId('captain_america')).toBe('captain_america');
    expect(resolveCharacterId('steve_rogers')).toBe('captain_america');
    expect(resolveCharacterId('thor')).toBe('thor');
    expect(resolveCharacterId('thor_odinson')).toBe('thor');
    expect(resolveCharacterId('hulk')).toBe('hulk');
    expect(resolveCharacterId('bruce_banner')).toBe('hulk');
  });

  it('should have complete CHARACTER_PROFILES for all four Avengers models in /assets/3d/characters/*.glb', () => {
    const avengers: CharacterId[] = ['ironman', 'captain_america', 'thor', 'hulk'];
    for (const id of avengers) {
      const profile = CHARACTER_PROFILES[id];
      expect(profile).toBeDefined();
      expect(profile.id).toBe(id);
      expect(profile.modelFile).toMatch(new RegExp(`^/assets/3d/characters/${id}\\.glb$`));
      expect(profile.height).toBeGreaterThan(1.8);
      expect(profile.scale).toBeGreaterThan(0.8);
      expect(profile.primaryColor).toBeDefined();
      expect(profile.glowColor).toBeDefined();
    }
  });

  it('should re-export all 4 hero definitions in heroes/index.ts with HeroDefinition schema compliance', () => {
    expect(isHeroId('ironman')).toBe(true);
    expect(isHeroId('captain_america')).toBe(true);
    expect(isHeroId('thor')).toBe(true);
    expect(isHeroId('hulk')).toBe(true);
    expect(isHeroId('ronin')).toBe(false);

    expect(getHeroDefinition('ironman')).toBe(ironmanDefinition);
    expect(getHeroDefinition('captain_america')).toBe(captainAmericaDefinition);
    expect(getHeroDefinition('thor')).toBe(thorDefinition);
    expect(getHeroDefinition('hulk')).toBe(hulkDefinition);

    for (const hero of [ironmanDefinition, captainAmericaDefinition, thorDefinition, hulkDefinition]) {
      expect(hero.durations.jab).toBeGreaterThan(0);
      expect(hero.durations.kick).toBeGreaterThan(hero.durations.jab);
      expect(hero.durations.heavy).toBeGreaterThan(hero.durations.kick);
      expect(hero.impactPeaks.jabA).toBeGreaterThan(0);
      expect(hero.impactPeaks.heavyA).toBeGreaterThan(0);
    }
  });

  it('should cycle altAttackToggle dynamically between Shot A and Shot B on Jabs, Kicks, and Heavy Slams', () => {
    // Mock GLTFLoader
    const mockLoader: any = {
      load: () => {},
    };

    const fighter = new Character3DFighter('ironman', 'left', mockLoader);
    expect(fighter.altAttackToggle).toBe(false);

    // Call Jab 1 -> toggles altAttackToggle to true
    fighter.playJab();
    expect(fighter.altAttackToggle).toBe(true);

    // Call Jab 2 -> toggles altAttackToggle to false
    fighter.playJab();
    expect(fighter.altAttackToggle).toBe(false);

    // Call Kick 1 -> toggles altAttackToggle to true
    fighter.playKick();
    expect(fighter.altAttackToggle).toBe(true);

    // Call Heavy 1 -> toggles altAttackToggle to false
    fighter.playHeavy();
    expect(fighter.altAttackToggle).toBe(false);

    // Call Heavy 2 -> toggles altAttackToggle to true
    fighter.playHeavy();
    expect(fighter.altAttackToggle).toBe(true);
  });

  it('should wire bone mapping to support mixamorig:* joint naming conventions', () => {
    const mockLoader: any = {
      load: (_url: string, onLoad: (gltf: any) => void) => {
        const scene = new THREE.Group();
        const createMixamoBone = (name: string) => {
          const b = new THREE.Bone();
          b.name = name;
          (b as any).isBone = true;
          return b;
        };

        const hips = createMixamoBone('mixamorig:Hips');
        const spine = createMixamoBone('mixamorig:Spine');
        const chest = createMixamoBone('mixamorig:Spine2');
        const neck = createMixamoBone('mixamorig:Neck');
        const head = createMixamoBone('mixamorig:Head');
        const shoulderL = createMixamoBone('mixamorig:LeftShoulder');
        const upperArmL = createMixamoBone('mixamorig:LeftArm');
        const forearmL = createMixamoBone('mixamorig:LeftForeArm');
        const handL = createMixamoBone('mixamorig:LeftHand');
        const shoulderR = createMixamoBone('mixamorig:RightShoulder');
        const upperArmR = createMixamoBone('mixamorig:RightArm');
        const forearmR = createMixamoBone('mixamorig:RightForeArm');
        const handR = createMixamoBone('mixamorig:RightHand');
        const thighL = createMixamoBone('mixamorig:LeftUpLeg');
        const shinL = createMixamoBone('mixamorig:LeftLeg');
        const footL = createMixamoBone('mixamorig:LeftFoot');
        const thighR = createMixamoBone('mixamorig:RightUpLeg');
        const shinR = createMixamoBone('mixamorig:RightLeg');
        const footR = createMixamoBone('mixamorig:RightFoot');

        scene.add(
          hips,
          spine,
          chest,
          neck,
          head,
          shoulderL,
          upperArmL,
          forearmL,
          handL,
          shoulderR,
          upperArmR,
          forearmR,
          handR,
          thighL,
          shinL,
          footL,
          thighR,
          shinR,
          footR
        );

        onLoad({ scene });
      },
    };

    let loaded = false;
    const fighter = new Character3DFighter('captain_america', 'left', mockLoader, () => {
      loaded = true;
    });

    expect(loaded).toBe(true);
    expect(fighter.bones.hips?.name).toBe('mixamorig:Hips');
    expect(fighter.bones.spine?.name).toBe('mixamorig:Spine');
    expect(fighter.bones.chest?.name).toBe('mixamorig:Spine2');
    expect(fighter.bones.neck?.name).toBe('mixamorig:Neck');
    expect(fighter.bones.head?.name).toBe('mixamorig:Head');
    expect(fighter.bones.shoulderL?.name).toBe('mixamorig:LeftShoulder');
    expect(fighter.bones.upperArmL?.name).toBe('mixamorig:LeftArm');
    expect(fighter.bones.forearmL?.name).toBe('mixamorig:LeftForeArm');
    expect(fighter.bones.handL?.name).toBe('mixamorig:LeftHand');
    expect(fighter.bones.shoulderR?.name).toBe('mixamorig:RightShoulder');
    expect(fighter.bones.upperArmR?.name).toBe('mixamorig:RightArm');
    expect(fighter.bones.forearmR?.name).toBe('mixamorig:RightForeArm');
    expect(fighter.bones.handR?.name).toBe('mixamorig:RightHand');
    expect(fighter.bones.thighL?.name).toBe('mixamorig:LeftUpLeg');
    expect(fighter.bones.shinL?.name).toBe('mixamorig:LeftLeg');
    expect(fighter.bones.footL?.name).toBe('mixamorig:LeftFoot');
    expect(fighter.bones.thighR?.name).toBe('mixamorig:RightUpLeg');
    expect(fighter.bones.shinR?.name).toBe('mixamorig:RightLeg');
    expect(fighter.bones.footR?.name).toBe('mixamorig:RightFoot');
  });

  it('should execute hero procedural moves across update frames without throwing errors', () => {
    const mockLoader: any = {
      load: (_url: string, onLoad: (gltf: any) => void) => {
        const scene = new THREE.Group();
        const createBone = (name: string) => {
          const b = new THREE.Bone();
          b.name = name;
          (b as any).isBone = true;
          return b;
        };
        scene.add(
          createBone('mixamorig:Hips'),
          createBone('mixamorig:Spine'),
          createBone('mixamorig:Spine2'),
          createBone('mixamorig:Neck'),
          createBone('mixamorig:Head'),
          createBone('mixamorig:LeftArm'),
          createBone('mixamorig:LeftForeArm'),
          createBone('mixamorig:LeftHand'),
          createBone('mixamorig:RightArm'),
          createBone('mixamorig:RightForeArm'),
          createBone('mixamorig:RightHand'),
          createBone('mixamorig:LeftUpLeg'),
          createBone('mixamorig:LeftLeg'),
          createBone('mixamorig:LeftFoot'),
          createBone('mixamorig:RightUpLeg'),
          createBone('mixamorig:RightLeg'),
          createBone('mixamorig:RightFoot')
        );
        onLoad({ scene });
      },
    };

    const fighter = new Character3DFighter('thor', 'left', mockLoader);
    fighter.playJab();
    fighter.update(0.016, 0.1);
    expect(fighter.getState()).toBe('jab');

    fighter.playKick();
    fighter.update(0.016, 0.2);
    expect(fighter.getState()).toBe('kick');

    fighter.playHeavy();
    fighter.update(0.016, 0.3);
    expect(fighter.getState()).toBe('heavy');
  });

  it('should apply linear motion curves and align Idle -> Animate -> Completed durations with word-length tiers for all 4 Avengers', () => {
    const createMockLoader = () => ({
      load: (_url: string, onLoad: (gltf: any) => void) => {
        const scene = new THREE.Group();
        const createBone = (name: string) => {
          const b = new THREE.Bone();
          b.name = name;
          (b as any).isBone = true;
          return b;
        };
        scene.add(
          createBone('mixamorig:Hips'),
          createBone('mixamorig:Spine'),
          createBone('mixamorig:Spine2'),
          createBone('mixamorig:Neck'),
          createBone('mixamorig:Head'),
          createBone('mixamorig:LeftShoulder'),
          createBone('mixamorig:LeftArm'),
          createBone('mixamorig:LeftForeArm'),
          createBone('mixamorig:LeftHand'),
          createBone('mixamorig:RightShoulder'),
          createBone('mixamorig:RightArm'),
          createBone('mixamorig:RightForeArm'),
          createBone('mixamorig:RightHand'),
          createBone('mixamorig:LeftUpLeg'),
          createBone('mixamorig:LeftLeg'),
          createBone('mixamorig:LeftFoot'),
          createBone('mixamorig:RightUpLeg'),
          createBone('mixamorig:RightLeg'),
          createBone('mixamorig:RightFoot')
        );
        onLoad({ scene });
      },
    });

    const avengers: CharacterId[] = ['ironman', 'captain_america', 'thor', 'hulk'];
    for (const id of avengers) {
      const fighter = new Character3DFighter(id, 'left', createMockLoader() as any);
      fighter.setEntranceProgress(1.0);
      expect(fighter.getState()).toBe('idle');

      // Verify word-length tier duration ordering: jab (1-4) < kick (5-7) < heavy (8+) <= weapon (11+)
      fighter.playJab();
      const jabDur = (fighter as any).stateDuration as number;
      fighter.playKick();
      const kickDur = (fighter as any).stateDuration as number;
      fighter.playHeavy();
      const heavyDur = (fighter as any).stateDuration as number;
      fighter.playWeapon();
      const weaponDur = (fighter as any).stateDuration as number;

      expect(jabDur).toBeLessThan(kickDur);
      expect(kickDur).toBeLessThan(heavyDur);
      expect(heavyDur).toBeLessThanOrEqual(weaponDur);

      // Verify linear lunge progression during Jab (peak at p = 0.35)
      fighter.playIdle();
      fighter.playJab('A');
      const peakTime = jabDur * 0.35;
      fighter.update(peakTime * 0.5, 1.0);
      const halfLunge = fighter.meshObject!.position.x;
      fighter.update(peakTime * 0.5, 1.0 + peakTime * 0.5);
      const peakLunge = fighter.meshObject!.position.x;
      expect(halfLunge).toBeCloseTo(peakLunge * 0.5, 4);

      // Verify Idle -> Animate -> Completed transition ends cleanly at jabDur
      fighter.update(jabDur - peakTime, 1.0 + jabDur);
      expect(fighter.getState()).toBe('idle');
      expect(fighter.meshObject!.position.x).toBeCloseTo(0, 5);
    }
  });

  it('should interpolate bone rotations linearly in hero definitions', () => {
    const makeBones = () => {
      const b = () => new THREE.Bone();
      return {
        root: b(), hips: b(), spine: b(), chest: b(), neck: b(), head: b(),
        shoulderL: b(), upperArmL: b(), forearmL: b(), handL: b(),
        shoulderR: b(), upperArmR: b(), forearmR: b(), handR: b(),
        thighL: b(), shinL: b(), footL: b(),
        thighR: b(), shinR: b(), footR: b(),
      };
    };

    // Iron Man Jab A peak is 0.35: angle at 0.175 must be exactly half of angle at 0.35
    const bonesHalf = makeBones();
    const bonesPeak = makeBones();
    const bonesEnd = makeBones();
    ironmanDefinition.playJabA(bonesHalf, 0.175, 1);
    ironmanDefinition.playJabA(bonesPeak, 0.35, 1);
    ironmanDefinition.playJabA(bonesEnd, 1.0, 1);

    const angleHalf = new THREE.Euler().setFromQuaternion(bonesHalf.upperArmR!.quaternion, 'YXZ').x;
    const anglePeak = new THREE.Euler().setFromQuaternion(bonesPeak.upperArmR!.quaternion, 'YXZ').x;
    const angleEnd = new THREE.Euler().setFromQuaternion(bonesEnd.upperArmR!.quaternion, 'YXZ').x;
    expect(angleHalf).toBeCloseTo(anglePeak * 0.5, 5);
    expect(angleEnd).toBeCloseTo(0, 5);

    // Hulk Jab A peak is 0.36: angle at 0.18 must be exactly half of angle at 0.36
    const hHalf = makeBones();
    const hPeak = makeBones();
    hulkDefinition.playJabA(hHalf, 0.18, 1);
    hulkDefinition.playJabA(hPeak, 0.36, 1);
    const hAngleHalf = new THREE.Euler().setFromQuaternion(hHalf.upperArmR!.quaternion, 'YXZ').x;
    const hAnglePeak = new THREE.Euler().setFromQuaternion(hPeak.upperArmR!.quaternion, 'YXZ').x;
    expect(hAngleHalf).toBeCloseTo(hAnglePeak * 0.5, 5);
  });

  it('should alternate Shot A and Shot B per tier across all 4 Avengers without back-to-back repeats', () => {
    const mockLoader: any = { load: () => {} };
    const avengers: CharacterId[] = ['ironman', 'captain_america', 'thor', 'hulk'];

    for (const id of avengers) {
      const fighter = new Character3DFighter(id, 'left', mockLoader);
      const tiers = ['jab', 'kick', 'heavy', 'weapon'] as const;
      for (const tier of tiers) {
        const trigger = () => {
          if (tier === 'jab') fighter.playJab();
          else if (tier === 'kick') fighter.playKick();
          else if (tier === 'heavy') fighter.playHeavy();
          else fighter.playWeapon();
        };

        trigger();
        expect(fighter.currentAttackIsAlt).toBe(false); // Shot A
        trigger();
        expect(fighter.currentAttackIsAlt).toBe(true);  // Shot B
        trigger();
        expect(fighter.currentAttackIsAlt).toBe(false); // Back to Shot A
      }
    }
  });

  it('should persistently push and clamp fighters within arena bounds during tug-of-war hits', () => {
    const mockLoader: any = { load: () => {} };
    const p1 = new Character3DFighter('ironman', 'left', mockLoader);
    const p2 = new Character3DFighter('thor', 'right', mockLoader);
    p1.setEntranceProgress(1.0);
    p2.setEntranceProgress(1.0);

    expect(p1.targetX).toBe(-1.5);
    expect(p2.targetX).toBe(1.5);

    // Simulate P1 pushing P2 toward the right edge (+5.0)
    for (let i = 0; i < 20; i++) {
      p2.applyArenaPush(0.6, Character3DFighter.ARENA_MIN_X + Character3DFighter.MIN_DUEL_GAP, Character3DFighter.ARENA_MAX_X);
      p1.applyArenaPush(0.6, Character3DFighter.ARENA_MIN_X, p2.desiredTargetX - Character3DFighter.MIN_DUEL_GAP);
    }

    expect(p2.desiredTargetX).toBe(Character3DFighter.ARENA_MAX_X);
    expect(p1.desiredTargetX).toBe(Character3DFighter.ARENA_MAX_X - Character3DFighter.MIN_DUEL_GAP);

    // Advance simulation frames so targetX glides to desiredTargetX
    for (let f = 0; f < 60; f++) {
      p1.update(1 / 60, f / 60);
      p2.update(1 / 60, f / 60);
    }
    expect(p2.targetX).toBeGreaterThan(4.8);
    expect(p1.targetX).toBeGreaterThan(2.4);
    expect(p2.targetX - p1.targetX).toBeCloseTo(Character3DFighter.MIN_DUEL_GAP, 1);

    p1.resetArenaPosition();
    p2.resetArenaPosition();
    expect(p1.targetX).toBe(-1.5);
    expect(p2.targetX).toBe(1.5);
  });
});
