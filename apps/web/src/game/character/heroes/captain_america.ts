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

interface CaptainVFXProps {
  time: number;
  shieldGroup: THREE.Group;
  shieldLight: THREE.PointLight;
  starMat: THREE.MeshStandardMaterial;
  blueCenterMat: THREE.MeshStandardMaterial;
  outerRedMat: THREE.MeshStandardMaterial;
  innerRedMat: THREE.MeshStandardMaterial;
  silverMat: THREE.MeshStandardMaterial;
}

export const captainAmericaDefinition: HeroDefinition = {
  id: 'captain_america',
  name: 'Captain America',
  title: 'The First Avenger',
  modelFile: '/assets/3d/characters/captain_america.glb',
  height: 1.98,
  scale: 1.0,
  primaryColor: 0x1e40af, // Stealth Navy
  glowColor: '#3b82f6',   // Vibranium Blue
  durations: {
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
  },
  impactPeaks: {
    jabA: 0.38,
    jabB: 0.38,
    kickA: 0.44,
    kickB: 0.50,
    heavyA: 0.56,
    heavyB: 0.48,
    weaponA: 0.48,
    weaponB: 0.56,
  },

  /**
   * Links dynamic Vibranium glow VFX onto the Blender-rigged Vibranium_Shield mesh inside
   * captain_america.glb (modeled, strapped, and weighted to Shield_Root in Blender).
   */
  attachProps: (fighter: any, bones: HeroBones) => {
    if (!bones.forearmL) return;

    const shieldLight = new THREE.PointLight(0x3b82f6, 0.55, 2.4, 2);
    let shieldMesh: THREE.Object3D | null = null;
    let starMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x3b82f6, emissiveIntensity: 0.25 });
    let blueCenterMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, emissive: 0x1d4ed8, emissiveIntensity: 0.15 });
    let outerRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c });
    let innerRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c });
    let silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });

    if (fighter?.meshObject) {
      fighter.meshObject.traverse((child: THREE.Object3D) => {
        if (child.name === 'Vibranium_Shield') {
          shieldMesh = child;
        }
        if ((child as THREE.Mesh).isMesh && child.name.includes('Vibranium_Shield')) {
          const mats = Array.isArray((child as THREE.Mesh).material)
            ? ((child as THREE.Mesh).material as THREE.Material[])
            : [(child as THREE.Mesh).material as THREE.Material];
          mats.forEach((m) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.name) return;
            if (std.name.includes('Shield_Silver')) silverMat = std;
            else if (std.name.includes('Shield_Blue')) blueCenterMat = std;
            else if (std.name.includes('Shield_Red')) outerRedMat = std;
            else if (std.name.includes('Shield_Rim')) innerRedMat = std;
          });
        }
      });
    }

    const shieldGroup = new THREE.Group();
    shieldGroup.name = 'captain_vibranium_shield';
    if (shieldMesh) {
      (shieldMesh as THREE.Object3D).add(shieldLight);
      shieldLight.position.set(0, 0, 0.08);
    } else {
      shieldGroup.add(shieldLight);
      bones.forearmL.add(shieldGroup);
    }

    if (fighter) {
      fighter._captainProps = {
        time: 0,
        shieldGroup: (shieldMesh as any) || shieldGroup,
        shieldLight,
        starMat,
        blueCenterMat,
        outerRedMat,
        innerRedMat,
        silverMat,
      } as CaptainVFXProps;
    }
  },

  updateVFX: (fighter: any, delta: number) => {
    const props = fighter?._captainProps as CaptainVFXProps | undefined;
    if (!props) return;

    props.time += delta;
    const t = props.time;
    const combatState = fighter.state as string | undefined;

    if (combatState === 'heavy' || combatState === 'weapon') {
      props.shieldLight.intensity = 1.9 + 0.5 * Math.sin(t * 28.0);
      props.starMat.emissiveIntensity = 1.5;
      props.blueCenterMat.emissiveIntensity = 0.9;
    } else if (combatState === 'jab') {
      props.shieldLight.intensity = 1.2 + 0.3 * Math.sin(t * 22.0);
      props.starMat.emissiveIntensity = 0.9;
      props.blueCenterMat.emissiveIntensity = 0.5;
    } else if (combatState === 'kick') {
      props.shieldLight.intensity = 0.8;
      props.starMat.emissiveIntensity = 0.5;
      props.blueCenterMat.emissiveIntensity = 0.3;
    } else {
      props.shieldLight.intensity = 0.55 + 0.15 * Math.sin(t * 3.5);
      props.starMat.emissiveIntensity = 0.35 + 0.1 * Math.sin(t * 3.5);
      props.blueCenterMat.emissiveIntensity = 0.15 + 0.05 * Math.sin(t * 3.5);
    }
  },

  /**
   * Jab A: Shield Rim Bash (Left forearm drives shield edge forward horizontally)
   */
  playJabA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.35);

    rotateBoneCharSpace(bones.spine, 0.08 * f, -0.22 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.10 * f, -0.28 * f, 0);
    rotateBoneCharSpace(bones.head, -0.04 * f, 0.24 * f, 0);

    // Left Arm: Drives shield forward across center line, flared clear of chest
    rotateBoneCharSpace(bones.shoulderL, 0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.35 * f, -0.25 * f, 0.22 * f);
    rotateBoneCharSpace(bones.forearmL, -0.55 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'grip');

    // Right Arm: Defensive chin guard
    rotateBoneCharSpace(bones.shoulderR, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.55 * f, 0.35 * f, -0.14 * f);
    rotateBoneCharSpace(bones.forearmR, -1.25 * f, 0.55 * f, 0);
    rotateBoneCharSpace(bones.handR, 0, 0.35 * f, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.22 * f, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.24 * f, 0, 0);
    rotateBoneCharSpace(bones.thighR, 0.16 * f, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.16 * f, 0, 0);

    return { verticalBob: -0.02 * f, pitchTilt: 0.04 * f, lungeScale: 0.75 };
  },

  /**
   * Jab B: Orthodox Right Cross behind High Shield Guard
   */
  playJabB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.35);

    // Left Arm: High defensive shield guard held clear in front of left shoulder
    rotateBoneCharSpace(bones.shoulderL, 0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -0.95 * f, -0.35 * f, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -1.05 * f, -0.35 * f, 0);
    rotateBoneCharSpace(bones.handL, 0, -0.25 * f, 0);
    applyHandPose(bones, 'L', 'grip');

    // Right Arm: Straight orthodox cross punch
    rotateBoneCharSpace(bones.shoulderR, 0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.50 * f, 0, -0.10 * f);
    rotateBoneCharSpace(bones.forearmR, -0.08 * f, 0.65 * f, 0);
    rotateBoneCharSpace(bones.handR, 0, 0.45 * f, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.spine, 0.08 * f, 0.22 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.10 * f, 0.32 * f, 0);
    rotateBoneCharSpace(bones.head, -0.04 * f, -0.28 * f, 0);

    rotateBoneCharSpace(bones.thighR, 0.18 * f, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.20 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.22 * f, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.22 * f, 0, 0);

    return { verticalBob: -0.02 * f, pitchTilt: 0.04 * f, lungeScale: 0.75 };
  },

  /**
   * Kick A: Spartan Front Kick
   */
  playKickA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.38);

    rotateBoneCharSpace(bones.hips, -0.10 * f, 0.08 * f, 0);
    rotateBoneCharSpace(bones.spine, -0.18 * f, 0.06 * f, 0);
    rotateBoneCharSpace(bones.chest, -0.22 * f, 0.08 * f, 0);
    rotateBoneCharSpace(bones.head, 0.20 * f, -0.08 * f, 0);

    rotateBoneCharSpace(bones.thighR, -1.45 * f, 0, -0.06 * f);
    rotateBoneCharSpace(bones.shinR, 0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.30 * f, 0, 0);

    rotateBoneCharSpace(bones.thighL, 0.14 * f, 0, 0.08 * f);
    rotateBoneCharSpace(bones.shinL, 0.20 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.06 * f, 0, 0);

    rotateBoneCharSpace(bones.upperArmL, -0.65 * f, -0.25 * f, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -0.95 * f, 0, 0);
    applyHandPose(bones, 'L', 'grip');
    rotateBoneCharSpace(bones.upperArmR, 0.35 * f, 0, -0.24 * f);
    rotateBoneCharSpace(bones.forearmR, -0.45 * f, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    return { verticalBob: 0.04 * f, pitchTilt: -0.05 * f, lungeScale: 0.80 };
  },

  /**
   * Kick B: Spinning Heel Hook Kick
   */
  playKickB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const kickExt = getLinearAttackCurve(progress, 0.50);

    rotateBoneCharSpace(bones.hips, -0.08 * kickExt, -0.55 * kickExt, 0.18 * kickExt);
    rotateBoneCharSpace(bones.spine, -0.06 * kickExt, -0.65 * kickExt, -0.15 * kickExt);
    rotateBoneCharSpace(bones.chest, -0.08 * kickExt, -0.75 * kickExt, -0.18 * kickExt);
    rotateBoneCharSpace(bones.head, 0.06 * kickExt, 0.45 * kickExt, 0);

    rotateBoneCharSpace(bones.thighR, -1.25 * kickExt, 0, -0.45 * kickExt);
    rotateBoneCharSpace(bones.shinR, 0.12 * kickExt, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.25 * kickExt, 0, 0);

    rotateBoneCharSpace(bones.thighL, 0.14 * kickExt, 0.25 * kickExt, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.24 * kickExt, 0, 0);

    rotateBoneCharSpace(bones.upperArmL, -0.55 * kickExt, -0.25 * kickExt, 0.26 * kickExt);
    rotateBoneCharSpace(bones.forearmL, -1.00 * kickExt, 0, 0);
    applyHandPose(bones, 'L', 'grip');
    rotateBoneCharSpace(bones.upperArmR, 0.20 * kickExt, 0, -0.35 * kickExt);
    rotateBoneCharSpace(bones.forearmR, -0.55 * kickExt, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    return { verticalBob: 0.06 * kickExt, rotationSway: -0.25 * kickExt, lungeScale: 0.82 };
  },

  /**
   * Heavy A: Overhead Shield Vault Smash
   */
  playHeavyA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.38, 0.52, 0.70);

    rotateBoneCharSpace(bones.spine, -0.22 * windup + 0.36 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.28 * windup + 0.42 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.20 * windup - 0.24 * impact, 0, 0);

    const armPitch = -2.35 * windup - 0.85 * impact;
    const forearmPitch = -0.45 * windup - 0.65 * impact;

    rotateBoneCharSpace(bones.shoulderL, 0.10 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmL, armPitch, -0.10 * (windup + impact), 0.34 * windup + 0.24 * impact);
    rotateBoneCharSpace(bones.forearmL, forearmPitch, 0, 0);
    applyHandPose(bones, 'L', 'grip');

    rotateBoneCharSpace(bones.shoulderR, 0.10 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmR, armPitch, 0.10 * (windup + impact), -0.34 * windup - 0.24 * impact);
    rotateBoneCharSpace(bones.forearmR, forearmPitch, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.28 * windup - 0.32 * impact, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.45 * windup + 0.52 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.28 * windup - 0.32 * impact, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.45 * windup + 0.52 * impact, 0, 0);

    return {
      verticalBob: 0.32 * windup - 0.04 * impact,
      pitchTilt: -0.12 * windup + 0.18 * impact,
      lungeScale: 0.85,
    };
  },

  /**
   * Heavy B: Shield Ricochet Whip Strike
   */
  playHeavyB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup: w, impact: s } = getLinearSlamCurve(progress, 0.35, 0.50, 0.70);

    rotateBoneCharSpace(bones.spine, 0.05 * w + 0.12 * s, 0.35 * w - 0.35 * s, 0);
    rotateBoneCharSpace(bones.chest, 0.08 * w + 0.16 * s, 0.45 * w - 0.48 * s, 0);
    rotateBoneCharSpace(bones.head, -0.06 * s, 0.32 * s, 0);

    rotateBoneCharSpace(bones.shoulderL, -0.08 * w + 0.12 * s, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, 0.45 * w - 1.52 * s, 0.45 * w - 0.20 * s, 0.42 * w + 0.22 * s);
    rotateBoneCharSpace(bones.forearmL, -0.85 * w - 0.15 * s, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'grip');

    rotateBoneCharSpace(bones.upperArmR, -0.45 * w + 0.30 * s, 0, -0.20 * w - 0.24 * s);
    rotateBoneCharSpace(bones.forearmR, -0.75 * w - 0.45 * s, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.22 * s, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.28 * s, 0, 0);
    rotateBoneCharSpace(bones.thighR, 0.18 * s, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.20 * s, 0, 0);

    return {
      verticalBob: 0.06 * w - 0.02 * s,
      rotationSway: 0.18 * w - 0.22 * s,
      lungeScale: 0.88,
    };
  },

  /**
   * Weapon A: Stars & Stripes Shield Charge
   */
  playWeaponA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.48);

    rotateBoneCharSpace(bones.spine, 0.18 * f, -0.28 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.22 * f, -0.34 * f, 0);
    rotateBoneCharSpace(bones.head, -0.16 * f, 0.30 * f, 0);

    // Left arm drives shield straight forward like a battering ram
    rotateBoneCharSpace(bones.shoulderL, 0.12 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.42 * f, -0.20 * f, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -0.45 * f, 0, 0);
    applyHandPose(bones, 'L', 'grip');

    // Right arm cocked back ready to follow through
    rotateBoneCharSpace(bones.upperArmR, 0.45 * f, 0, -0.28 * f);
    rotateBoneCharSpace(bones.forearmR, -1.15 * f, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.38 * f, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.48 * f, 0, 0);
    rotateBoneCharSpace(bones.thighR, 0.32 * f, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.24 * f, 0, 0);

    return { verticalBob: 0.16 * f, pitchTilt: 0.12 * f, lungeScale: 0.95 };
  },

  /**
   * Weapon B: Vibranium Meteor Leap Slam
   */
  playWeaponB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.36, 0.48, 0.72);

    rotateBoneCharSpace(bones.spine, -0.24 * windup + 0.42 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.28 * windup + 0.46 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.22 * windup - 0.28 * impact, 0, 0);

    rotateBoneCharSpace(bones.upperArmL, -2.45 * windup - 1.15 * impact, -0.15 * windup, 0.36 * windup + 0.26 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.45 * windup - 0.55 * impact, 0, 0);
    applyHandPose(bones, 'L', 'grip');

    rotateBoneCharSpace(bones.upperArmR, -2.35 * windup - 1.15 * impact, 0.15 * windup, -0.36 * windup - 0.26 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.45 * windup - 0.55 * impact, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.36 * windup - 0.42 * impact, 0, 0.14);
    rotateBoneCharSpace(bones.shinL, 0.58 * windup + 0.68 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.36 * windup + 0.24 * impact, 0, -0.14);
    rotateBoneCharSpace(bones.shinR, 0.58 * windup + 0.48 * impact, 0, 0);

    return {
      verticalBob: 0.42 * windup - 0.05 * impact,
      pitchTilt: -0.14 * windup + 0.22 * impact,
      lungeScale: 0.92,
    };
  },

  playHitLight: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.12 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.35 - 0.25 * ht, 0, -0.16 - 0.10 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.75 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'R', 'fist');
    rotateBoneCharSpace(bones.upperArmL, -0.65 - 0.25 * ht, -0.25, 0.24 + 0.10 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.95 - 0.20 * ht, 0, 0);
    applyHandPose(bones, 'L', 'grip');
    rotateBoneCharSpace(bones.thighR, 0.10 * ht, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.10 * ht, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.12 * ht, 0, 0);
    return { verticalBob: 0, pitchTilt: -0.08 * ht, lungeScale: -0.24 * ht };
  },

  playHitHeavy: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.22 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.10 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.18 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.30 - 0.35 * ht, 0, -0.20 - 0.18 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.65 - 0.30 * ht, 0, 0);
    applyHandPose(bones, 'R', 'fist');
    rotateBoneCharSpace(bones.upperArmL, -0.45 - 0.35 * ht, -0.15, 0.28 + 0.18 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.75 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'L', 'grip');
    rotateBoneCharSpace(bones.thighR, 0.16 * ht, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.22 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.14 * ht, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.18 * ht, 0, 0);
    return { verticalBob: -0.04 * ht, pitchTilt: -0.14 * ht, lungeScale: -0.65 * ht };
  },

  playVictory: (bones: HeroBones, elapsedTotal: number, _facingSign: number): HeroMotionState => {
    const pulse = getLinearTriangleWave((elapsedTotal * 1.8) / (Math.PI * 2));
    rotateBoneCharSpace(bones.spine, -0.04, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.06, 0, 0);
    rotateBoneCharSpace(bones.head, -0.04, 0, 0);

    // Left arm holds Vibranium Shield proudly forward/outward, right fist raised in salute
    rotateBoneCharSpace(bones.upperArmL, -0.75, -0.35, 0.28);
    rotateBoneCharSpace(bones.forearmL, -0.95, -0.25, 0);
    applyHandPose(bones, 'L', 'grip');

    rotateBoneCharSpace(bones.upperArmR, -2.15, 0, -0.24);
    rotateBoneCharSpace(bones.forearmR, -0.35, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.08, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.10, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.04, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.10, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.12, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04, 0, 0);

    return { verticalBob: 0.02 + pulse * 0.012 };
  },
};

export default captainAmericaDefinition;
