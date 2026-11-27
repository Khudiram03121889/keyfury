import * as THREE from 'three';
import type { HeroBones } from './types';

/**
 * Rotates a bone in normalized character space (+X = character left, +Y = up, +Z = forward),
 * independent of the GLB rig's arbitrary Mixamo rest bone orientation.
 *
 * Falls back cleanly to standard local/parent rotation for standalone mock bones in unit tests.
 */
export function rotateBoneCharSpace(
  bone: THREE.Bone | undefined,
  x: number,
  y: number,
  z: number,
  space: 'parent' | 'local' = 'parent'
): void {
  if (!bone) return;
  if (!bone.userData.restQuat) {
    bone.userData.restQuat = bone.quaternion.clone();
  }
  const rest = bone.userData.restQuat as THREE.Quaternion;
  const qChar = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

  const charRestWorldQuat = bone.userData.charRestWorldQuat as THREE.Quaternion | undefined;
  if (charRestWorldQuat) {
    const invW = charRestWorldQuat.clone().invert();
    const qLocalDelta = invW.multiply(qChar).multiply(charRestWorldQuat);
    bone.quaternion.copy(rest).multiply(qLocalDelta);
    return;
  }

  if (space === 'parent') {
    bone.quaternion.copy(qChar).multiply(rest);
  } else {
    bone.quaternion.copy(rest).multiply(qChar);
  }
}

/**
 * Rotates a bone around an arbitrary unit axis in character space.
 */
export function rotateBoneAxisCharSpace(
  bone: THREE.Bone | undefined,
  axisChar: THREE.Vector3,
  angle: number
): void {
  if (!bone || Math.abs(angle) < 1e-6) return;
  if (!bone.userData.restQuat) {
    bone.userData.restQuat = bone.quaternion.clone();
  }
  const rest = bone.userData.restQuat as THREE.Quaternion;
  const qChar = new THREE.Quaternion().setFromAxisAngle(axisChar, angle);

  const charRestWorldQuat = bone.userData.charRestWorldQuat as THREE.Quaternion | undefined;
  if (charRestWorldQuat) {
    const invW = charRestWorldQuat.clone().invert();
    const qLocalDelta = invW.multiply(qChar).multiply(charRestWorldQuat);
    bone.quaternion.copy(rest).multiply(qLocalDelta);
    return;
  }

  bone.quaternion.copy(qChar).multiply(rest);
}

export type HandPoseMode = 'fist' | 'grip' | 'open' | 'guard';

const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'] as const;

/**
 * Applies a natural anatomical hand pose ('fist' | 'grip' | 'open' | 'guard')
 * across all 15 finger bones of the specified hand using calibrated character-space flexion axes.
 */
export function applyHandPose(
  bones: HeroBones,
  side: 'L' | 'R',
  mode: HandPoseMode
): void {
  const handBone = side === 'L' ? bones.handL : bones.handR;
  const flexAxis =
    (handBone?.userData?.fingerFlexAxis as THREE.Vector3 | undefined) ||
    new THREE.Vector3(0, 0, side === 'L' ? -1 : 1);
  const thumbAxis =
    (handBone?.userData?.thumbFlexAxis as THREE.Vector3 | undefined) ||
    new THREE.Vector3(side === 'L' ? 0.7 : 0.7, side === 'L' ? -0.7 : 0.7, 0).normalize();

  let targetMcp = 0.6;
  let targetPip = 0.75;
  let targetDip = 0.5;
  let thumb1Ang = 0.3;
  let thumb2Ang = 0.35;
  let thumb3Ang = 0.25;

  if (mode === 'fist') {
    targetMcp = 1.35;
    targetPip = 1.55;
    targetDip = 1.05;
    thumb1Ang = 0.55;
    thumb2Ang = 0.65;
    thumb3Ang = 0.55;
  } else if (mode === 'grip') {
    targetMcp = 1.05;
    targetPip = 1.25;
    targetDip = 0.85;
    thumb1Ang = 0.45;
    thumb2Ang = 0.55;
    thumb3Ang = 0.45;
  } else if (mode === 'guard') {
    targetMcp = 0.65;
    targetPip = 0.80;
    targetDip = 0.55;
    thumb1Ang = 0.28;
    thumb2Ang = 0.35;
    thumb3Ang = 0.25;
  } else {
    // 'open'
    targetMcp = 0.05;
    targetPip = 0.08;
    targetDip = 0.05;
    thumb1Ang = -0.15;
    thumb2Ang = -0.05;
    thumb3Ang = 0.0;
  }

  for (const fname of FINGER_NAMES) {
    const b1 = bones[`${fname}${side}1` as keyof HeroBones] as THREE.Bone | undefined;
    const b2 = bones[`${fname}${side}2` as keyof HeroBones] as THREE.Bone | undefined;
    const b3 = bones[`${fname}${side}3` as keyof HeroBones] as THREE.Bone | undefined;

    const restMcp = (b1?.userData?.restMcpBend as number | undefined) ?? 0;
    const restPip = (b2?.userData?.restPipBend as number | undefined) ?? 0;

    const d1 = Math.max(-0.6, Math.min(1.5, targetMcp - restMcp));
    const d2 = Math.max(-0.6, Math.min(1.6, targetPip - restPip));
    const d3 = targetDip;

    rotateBoneAxisCharSpace(b1, flexAxis, d1);
    rotateBoneAxisCharSpace(b2, flexAxis, d2);
    rotateBoneAxisCharSpace(b3, flexAxis, d3);
  }

  const t1 = bones[`thumb${side}1` as keyof HeroBones] as THREE.Bone | undefined;
  const t2 = bones[`thumb${side}2` as keyof HeroBones] as THREE.Bone | undefined;
  const t3 = bones[`thumb${side}3` as keyof HeroBones] as THREE.Bone | undefined;
  rotateBoneAxisCharSpace(t1, thumbAxis, thumb1Ang);
  rotateBoneAxisCharSpace(t2, thumbAxis, thumb2Ang);
  rotateBoneAxisCharSpace(t3, thumbAxis, thumb3Ang);
}

/**
 * Attaches a procedural prop (in real-world meters, character space) to a bone,
 * compensating for the bone's rest world orientation and the GLB's normalization scale.
 */
export function attachPropCharSpace(
  bone: THREE.Bone,
  prop: THREE.Object3D,
  offsetCharMeters: THREE.Vector3,
  rotCharEuler: THREE.Euler
): void {
  const normScale = (bone.userData.charNormScale as number | undefined) || 1.0;
  const propWorldQuat =
    (bone.userData.charPropWorldQuat as THREE.Quaternion | undefined) ||
    (bone.userData.charRestWorldQuat as THREE.Quaternion | undefined);

  if (propWorldQuat) {
    const invW = propWorldQuat.clone().invert();
    prop.position.copy(offsetCharMeters).applyQuaternion(invW).divideScalar(normScale);
    prop.quaternion.copy(invW).multiply(new THREE.Quaternion().setFromEuler(rotCharEuler));
    prop.scale.setScalar(1 / normScale);
  } else {
    prop.position.copy(offsetCharMeters);
    prop.quaternion.setFromEuler(rotCharEuler);
    prop.scale.setScalar(1);
  }

  bone.add(prop);
}

/**
 * Standard linear attack curve: 0 -> 1 at `peak`, then 1 -> 0 at 1.0.
 */
export function getLinearAttackCurve(progress: number, peak = 0.35): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= peak) {
    return peak > 0 ? p / peak : 1;
  }
  return peak < 1 ? 1 - (p - peak) / (1 - peak) : 0;
}

/**
 * Linear sustained hold curve: 0 -> 1 over [0, attack), 1 over [attack, holdUntil], 1 -> 0 over (holdUntil, 1].
 */
export function getLinearHoldCurve(progress: number, attack = 0.25, holdUntil = 0.75): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p < attack) {
    return attack > 0 ? p / attack : 1;
  } else if (p <= holdUntil) {
    return 1.0;
  }
  return holdUntil < 1 ? 1 - (p - holdUntil) / (1 - holdUntil) : 0;
}

/**
 * Linear multi-stage curve for two-phase moves (windup -> slam -> hold -> recover).
 */
export function getLinearSlamCurve(
  progress: number,
  windupEnd = 0.38,
  impactEnd = 0.50,
  holdEnd = 0.70
): { windup: number; impact: number; recovery: number } {
  const p = Math.max(0, Math.min(1, progress));
  if (p < windupEnd) {
    return {
      windup: windupEnd > 0 ? p / windupEnd : 1,
      impact: 0,
      recovery: 0,
    };
  } else if (p < impactEnd) {
    const t = (p - windupEnd) / (impactEnd - windupEnd);
    return {
      windup: 1.0 - t,
      impact: t,
      recovery: 0,
    };
  } else if (p <= holdEnd) {
    return {
      windup: 0,
      impact: 1.0,
      recovery: 0,
    };
  }
  const t = holdEnd < 1 ? (p - holdEnd) / (1 - holdEnd) : 1;
  return {
    windup: 0,
    impact: 1.0 - t,
    recovery: t,
  };
}

/**
 * Linear triangle wave in [-1, 1] over cycle phase [0, 1).
 */
export function getLinearTriangleWave(phase: number): number {
  const wrapped = ((phase % 1) + 1) % 1;
  if (wrapped < 0.25) return wrapped * 4;
  if (wrapped < 0.75) return 2 - wrapped * 4;
  return wrapped * 4 - 4;
}
