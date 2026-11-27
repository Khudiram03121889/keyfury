import * as THREE from 'three';
import { HeroBones, HeroDefinition, HeroMotionState } from './types';
import {
  rotateBoneCharSpace,
  attachPropCharSpace,
  applyHandPose,
  getLinearAttackCurve,
  getLinearSlamCurve,
  getLinearTriangleWave,
} from './rigUtils';

interface HulkVFXProps {
  time: number;
  gammaLightChest: THREE.PointLight;
  gammaLightR: THREE.PointLight;
  gammaLightL: THREE.PointLight;
}

export const hulkDefinition: HeroDefinition = {
  id: 'hulk',
  name: 'Hulk',
  title: 'Gamma Goliath',
  modelFile: '/assets/3d/characters/hulk.glb',
  height: 2.45,
  scale: 1.25,
  primaryColor: 0x15803d, // Emerald Green
  glowColor: '#22c55e',   // Gamma Green
  durations: {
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
  },
  impactPeaks: {
    jabA: 0.34,
    jabB: 0.41,
    kickA: 0.42,
    kickB: 0.42,
    heavyA: 0.52,
    heavyB: 0.48,
    weaponA: 0.48,
    weaponB: 0.52,
  },

  /**
   * Attach calibrated Gamma energy lights to chest core and massive fists in character space
   */
  attachProps: (fighter: any, bones: HeroBones) => {
    let gammaLightChest: THREE.PointLight | null = null;
    let gammaLightR: THREE.PointLight | null = null;
    let gammaLightL: THREE.PointLight | null = null;

    if (bones.chest) {
      const coreGroup = new THREE.Group();
      coreGroup.name = 'hulk_gamma_core';
      gammaLightChest = new THREE.PointLight(0x22c55e, 0.06, 1.2, 2);
      coreGroup.add(gammaLightChest);
      attachPropCharSpace(
        bones.chest,
        coreGroup,
        new THREE.Vector3(0, 0.05, 0.58),
        new THREE.Euler(0, 0, 0)
      );
    }

    if (bones.handR) {
      const fistGroupR = new THREE.Group();
      fistGroupR.name = 'hulk_gamma_fist_r';
      gammaLightR = new THREE.PointLight(0x22c55e, 0.02, 0.9, 2);
      fistGroupR.add(gammaLightR);
      attachPropCharSpace(
        bones.handR,
        fistGroupR,
        new THREE.Vector3(0, -0.04, 0.14),
        new THREE.Euler(0, 0, 0)
      );
    }

    if (bones.handL) {
      const fistGroupL = new THREE.Group();
      fistGroupL.name = 'hulk_gamma_fist_l';
      gammaLightL = new THREE.PointLight(0x22c55e, 0.02, 0.9, 2);
      fistGroupL.add(gammaLightL);
      attachPropCharSpace(
        bones.handL,
        fistGroupL,
        new THREE.Vector3(0, -0.04, 0.14),
        new THREE.Euler(0, 0, 0)
      );
    }

    fighter._hulkProps = {
      time: 0,
      gammaLightChest: gammaLightChest ?? new THREE.PointLight(),
      gammaLightR: gammaLightR ?? new THREE.PointLight(),
      gammaLightL: gammaLightL ?? new THREE.PointLight(),
    } as HulkVFXProps;
  },

  updateVFX: (fighter: any, delta: number) => {
    const props = fighter._hulkProps as HulkVFXProps | undefined;
    if (!props) return;

    props.time += delta;
    const t = props.time;
    const state = fighter.state as string;

    if (state === 'heavy' || state === 'weapon') {
      const surge = 0.28 + 0.10 * Math.sin(t * 18.0);
      props.gammaLightChest.intensity = surge * 0.65;
      props.gammaLightR.intensity = surge;
      props.gammaLightL.intensity = surge;
    } else if (state === 'jab' || state === 'kick') {
      const flare = 0.16 + 0.06 * Math.sin(t * 12.0);
      props.gammaLightChest.intensity = flare * 0.6;
      props.gammaLightR.intensity = flare;
      props.gammaLightL.intensity = flare;
    } else {
      const breath = 0.05 + 0.02 * Math.sin(t * 3.5);
      props.gammaLightChest.intensity = breath;
      props.gammaLightR.intensity = 0.02;
      props.gammaLightL.intensity = 0.02;
    }
  },

  /**
   * Jab A: Boulder Cross (Massive straight right punch, arms flared clear of pecs)
   */
  playJabA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.36);

    rotateBoneCharSpace(bones.hips, 0.04 * f, 0.22 * f, 0);
    rotateBoneCharSpace(bones.spine, 0.10 * f, 0.28 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.12 * f, 0.34 * f, 0);
    rotateBoneCharSpace(bones.neck, 0.02 * f, -0.16 * f, 0);
    rotateBoneCharSpace(bones.head, -0.06 * f, -0.28 * f, 0);

    // Right Arm: Straight forward boulder cross, flared outward (-0.22) to clear pecs
    rotateBoneCharSpace(bones.shoulderR, 0.12 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.48 * f, 0, -0.22 * f);
    rotateBoneCharSpace(bones.forearmR, -0.12 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    // Left Arm: Flared brawler guard (+0.24)
    rotateBoneCharSpace(bones.shoulderL, 0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -0.45 * f, 0, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -1.05 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.18 * f, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.22 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.04 * f, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.22 * f, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.24 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04 * f, 0, 0);

    return { verticalBob: -0.03 * f, pitchTilt: 0.05 * f, lungeScale: 0.75 };
  },

  /**
   * Jab B: Rising Heavy Uppercut (Left arm swings up wide of pecs)
   */
  playJabB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.38);

    rotateBoneCharSpace(bones.hips, -0.06 * f, -0.18 * f, 0);
    rotateBoneCharSpace(bones.spine, -0.12 * f, -0.24 * f, 0);
    rotateBoneCharSpace(bones.chest, -0.16 * f, -0.30 * f, 0);
    rotateBoneCharSpace(bones.neck, 0.06 * f, 0.12 * f, 0);
    rotateBoneCharSpace(bones.head, 0.10 * f, 0.18 * f, 0);

    // Left Arm: Explosive upward uppercut flared outward (+0.24) to clear chest/lats
    rotateBoneCharSpace(bones.shoulderL, 0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.35 * f, 0, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -1.25 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    // Right Arm: Cocked back wide (-0.28)
    rotateBoneCharSpace(bones.shoulderR, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, 0.22 * f, 0, -0.28 * f);
    rotateBoneCharSpace(bones.forearmR, -0.85 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.22 * f, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.26 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.thighR, 0.16 * f, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.18 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.04 * f, 0, 0);

    return { verticalBob: 0.04 * f, pitchTilt: -0.04 * f, lungeScale: 0.78 };
  },

  /**
   * Kick A: Earthquake Stomp (High knee raise -> violent downward stomp)
   */
  playKickA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.34, 0.48, 0.68);

    const torsoPitch = -0.14 * windup + 0.28 * impact;
    rotateBoneCharSpace(bones.spine, torsoPitch, 0.06 * (windup + impact), 0);
    rotateBoneCharSpace(bones.chest, torsoPitch * 1.2, 0.08 * (windup + impact), 0);
    rotateBoneCharSpace(bones.head, -torsoPitch * 0.8, -0.04 * (windup + impact), 0);

    rotateBoneCharSpace(bones.thighR, -1.25 * windup + 0.10 * impact, 0, -0.12 * windup);
    rotateBoneCharSpace(bones.shinR, 1.15 * windup + 0.12 * impact, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.25 * windup - 0.10 * impact, 0, 0);

    rotateBoneCharSpace(bones.thighL, 0.12 * windup + 0.22 * impact, 0, 0.12);
    rotateBoneCharSpace(bones.shinL, 0.16 * windup + 0.32 * impact, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.08 * impact, 0, 0);

    const armPitch = -0.45 * windup + 0.35 * impact;
    rotateBoneCharSpace(bones.upperArmL, armPitch, 0, 0.48 * (windup + impact) + 0.18);
    rotateBoneCharSpace(bones.forearmL, -0.55 * windup - 0.75 * impact, 0, 0);
    applyHandPose(bones, 'L', 'fist');
    rotateBoneCharSpace(bones.upperArmR, armPitch, 0, -0.48 * (windup + impact) - 0.18);
    rotateBoneCharSpace(bones.forearmR, -0.55 * windup - 0.75 * impact, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    return {
      verticalBob: 0.18 * windup - 0.06 * impact,
      pitchTilt: -0.06 * windup + 0.10 * impact,
      lungeScale: 0.80,
    };
  },

  /**
   * Kick B: Brute Shoulder Charge (Low forward running tackle)
   */
  playKickB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.42);

    rotateBoneCharSpace(bones.hips, 0.24 * f, 0.22 * f, 0);
    rotateBoneCharSpace(bones.spine, 0.42 * f, 0.26 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.48 * f, 0.32 * f, 0);
    rotateBoneCharSpace(bones.neck, -0.22 * f, -0.14 * f, 0);
    rotateBoneCharSpace(bones.head, -0.32 * f, -0.20 * f, 0);

    // Right Arm: Tucked forward-outward (-0.24) clear of chest
    rotateBoneCharSpace(bones.shoulderR, 0.24 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.45 * f, 0, -0.24 * f);
    rotateBoneCharSpace(bones.forearmR, -1.05 * f, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    // Left Arm: Trailing behind wide (+0.34)
    rotateBoneCharSpace(bones.shoulderL, -0.12 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, 0.55 * f, 0, 0.34 * f);
    rotateBoneCharSpace(bones.forearmL, -0.45 * f, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, -0.46 * f, 0, -0.12);
    rotateBoneCharSpace(bones.shinR, 0.52 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.18 * f, 0, 0);

    rotateBoneCharSpace(bones.thighL, 0.42 * f, 0, 0.12);
    rotateBoneCharSpace(bones.shinL, 0.22 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, 0.28 * f, 0, 0);

    return { verticalBob: -0.08 * f, pitchTilt: 0.14 * f, lungeScale: 0.90 };
  },

  /**
   * Heavy A: Double-Fist Ground Slam (Arms flared wide so zero chest/head clip)
   */
  playHeavyA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.38, 0.52, 0.70);

    const spinePitch = -0.26 * windup + 0.48 * impact;
    const chestPitch = -0.32 * windup + 0.56 * impact;
    rotateBoneCharSpace(bones.spine, spinePitch, 0, 0);
    rotateBoneCharSpace(bones.chest, chestPitch, 0, 0);

    const headPitch = 0.28 * windup - 0.40 * impact;
    rotateBoneCharSpace(bones.neck, headPitch * 0.5, 0, 0);
    rotateBoneCharSpace(bones.head, headPitch, 0, 0);

    const armPitch = -2.45 * windup - 1.45 * impact;
    const forearmPitch = -0.40 * windup - 0.25 * impact;

    rotateBoneCharSpace(bones.shoulderL, 0.12 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmL, armPitch, 0, 0.32 * windup + 0.24 * impact);
    rotateBoneCharSpace(bones.forearmL, forearmPitch, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.shoulderR, 0.12 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmR, armPitch, 0, -0.32 * windup - 0.24 * impact);
    rotateBoneCharSpace(bones.forearmR, forearmPitch, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    const squat = 0.16 * windup + 0.48 * impact;
    rotateBoneCharSpace(bones.thighL, -0.12 * windup - 0.38 * impact, 0, 0.18);
    rotateBoneCharSpace(bones.shinL, squat, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.12 * impact, 0, 0);

    rotateBoneCharSpace(bones.thighR, -0.12 * windup - 0.38 * impact, 0, -0.18);
    rotateBoneCharSpace(bones.shinR, squat, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.12 * impact, 0, 0);

    return {
      verticalBob: 0.32 * windup - 0.06 * impact,
      pitchTilt: -0.12 * windup + 0.20 * impact,
      lungeScale: 0.88,
    };
  },

  /**
   * Heavy B: Iconic Thunderclap (Arms spread wide horizontally -> clap in front of chest with safe clearance)
   */
  playHeavyB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.36, 0.48, 0.72);

    const spinePitch = -0.18 * windup + 0.18 * impact;
    const chestPitch = -0.24 * windup + 0.24 * impact;
    rotateBoneCharSpace(bones.spine, spinePitch, 0, 0);
    rotateBoneCharSpace(bones.chest, chestPitch, 0, 0);
    rotateBoneCharSpace(bones.head, 0.16 * windup - 0.12 * impact, 0, 0);

    // Keep arms flared outward (+0.22 / -0.22 at impact) so forearms/biceps never clip pecs!
    const armPitch = -1.35 * windup - 1.45 * impact;
    const leftSpread = 1.15 * windup + 0.22 * impact;
    const rightSpread = -1.15 * windup - 0.22 * impact;
    const forearmBend = -0.25 * windup - 0.45 * impact;

    rotateBoneCharSpace(bones.shoulderL, 0.08 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, armPitch, 0, leftSpread);
    rotateBoneCharSpace(bones.forearmL, forearmBend, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.shoulderR, 0.08 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, armPitch, 0, rightSpread);
    rotateBoneCharSpace(bones.forearmR, forearmBend, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.18 * (windup + impact), 0, 0.22);
    rotateBoneCharSpace(bones.shinL, 0.26 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.footL, -0.06 * impact, 0, 0);

    rotateBoneCharSpace(bones.thighR, -0.18 * (windup + impact), 0, -0.22);
    rotateBoneCharSpace(bones.shinR, 0.26 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.footR, -0.06 * impact, 0, 0);

    return {
      verticalBob: 0.06 * windup - 0.04 * impact,
      pitchTilt: -0.06 * windup + 0.08 * impact,
      lungeScale: 0.85,
    };
  },

  /**
   * Weapon A: Gamma Meteor Leap Slam
   */
  playWeaponA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.38, 0.50, 0.72);

    rotateBoneCharSpace(bones.spine, -0.28 * windup + 0.52 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.34 * windup + 0.58 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.26 * windup - 0.38 * impact, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.14 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -2.55 * windup - 1.45 * impact, 0, 0.36 * windup + 0.26 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.35 * windup - 0.25 * impact, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.shoulderR, 0.14 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -2.55 * windup - 1.45 * impact, 0, -0.36 * windup - 0.26 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.35 * windup - 0.25 * impact, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.36 * windup - 0.44 * impact, 0, 0.20);
    rotateBoneCharSpace(bones.shinL, 0.58 * windup + 0.68 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.36 * windup - 0.44 * impact, 0, -0.20);
    rotateBoneCharSpace(bones.shinR, 0.58 * windup + 0.68 * impact, 0, 0);

    return {
      verticalBob: 0.52 * windup - 0.08 * impact,
      pitchTilt: -0.16 * windup + 0.26 * impact,
      lungeScale: 0.95,
    };
  },

  /**
   * Weapon B: Worldbreaker Gamma Clap
   */
  playWeaponB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.36, 0.48, 0.72);

    rotateBoneCharSpace(bones.spine, -0.20 * windup + 0.24 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.26 * windup + 0.28 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.18 * windup - 0.16 * impact, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.10 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.40 * (windup + impact), 0, 1.25 * windup + 0.24 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.20 * windup - 0.40 * impact, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.shoulderR, 0.10 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.40 * (windup + impact), 0, -1.25 * windup - 0.24 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.20 * windup - 0.40 * impact, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.28 * windup - 0.22 * impact, 0, 0.24);
    rotateBoneCharSpace(bones.shinL, 0.42 * windup + 0.32 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.28 * windup - 0.22 * impact, 0, -0.24);
    rotateBoneCharSpace(bones.shinR, 0.42 * windup + 0.32 * impact, 0, 0);

    return {
      verticalBob: -0.10 * windup + 0.06 * impact,
      pitchTilt: -0.08 * windup + 0.12 * impact,
      lungeScale: 0.90,
    };
  },

  playHitLight: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.10 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.06 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.06 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.35 - 0.20 * ht, 0, -0.24 - 0.10 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.75 - 0.20 * ht, 0, 0);
    applyHandPose(bones, 'R', 'fist');
    rotateBoneCharSpace(bones.upperArmL, -0.40 - 0.20 * ht, 0, 0.24 + 0.10 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.80 - 0.20 * ht, 0, 0);
    applyHandPose(bones, 'L', 'fist');
    rotateBoneCharSpace(bones.thighR, 0.08 * ht, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.12 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.08 * ht, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.10 * ht, 0, 0);
    return { verticalBob: 0, pitchTilt: -0.05 * ht, lungeScale: -0.18 * ht };
  },

  playHitHeavy: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.18 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.10 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.30 - 0.30 * ht, 0, -0.28 - 0.18 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.65 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'R', 'fist');
    rotateBoneCharSpace(bones.upperArmL, -0.35 - 0.30 * ht, 0, 0.28 + 0.18 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.70 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'L', 'fist');
    rotateBoneCharSpace(bones.thighR, 0.14 * ht, 0, -0.12);
    rotateBoneCharSpace(bones.shinR, 0.20 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.12 * ht, 0, 0.12);
    rotateBoneCharSpace(bones.shinL, 0.16 * ht, 0, 0);
    return { verticalBob: -0.03 * ht, pitchTilt: -0.10 * ht, lungeScale: -0.45 * ht };
  },

  playVictory: (bones: HeroBones, elapsedTotal: number, _facingSign: number): HeroMotionState => {
    const pulse = getLinearTriangleWave((elapsedTotal * 1.6) / (Math.PI * 2));
    rotateBoneCharSpace(bones.spine, -0.10, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.16, 0, 0);
    rotateBoneCharSpace(bones.head, -0.22, 0, 0);

    // Iconic Hulk double-bicep / gamma roar pose, arms flared wide clear of torso
    rotateBoneCharSpace(bones.upperArmR, -1.35, 0, -0.65);
    rotateBoneCharSpace(bones.forearmR, -1.25, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.upperArmL, -1.35, 0, 0.65);
    rotateBoneCharSpace(bones.forearmL, -1.25, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, -0.14, 0, -0.18);
    rotateBoneCharSpace(bones.shinR, 0.22, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.06, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.14, 0, 0.18);
    rotateBoneCharSpace(bones.shinL, 0.22, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.06, 0, 0);

    return { verticalBob: 0.01 + pulse * 0.01 };
  },
};

export default hulkDefinition;
