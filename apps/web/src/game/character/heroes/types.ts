import * as THREE from 'three';

export interface HeroBones {
  root?: THREE.Bone;
  hips?: THREE.Bone;
  spine?: THREE.Bone;
  spine1?: THREE.Bone;
  chest?: THREE.Bone;
  neck?: THREE.Bone;
  head?: THREE.Bone;
  shoulderL?: THREE.Bone;
  upperArmL?: THREE.Bone;
  forearmL?: THREE.Bone;
  handL?: THREE.Bone;
  shoulderR?: THREE.Bone;
  upperArmR?: THREE.Bone;
  forearmR?: THREE.Bone;
  handR?: THREE.Bone;
  thighL?: THREE.Bone;
  shinL?: THREE.Bone;
  footL?: THREE.Bone;
  toeBaseL?: THREE.Bone;
  thighR?: THREE.Bone;
  shinR?: THREE.Bone;
  footR?: THREE.Bone;
  toeBaseR?: THREE.Bone;
  // 65-bone Mixamo finger joints (3 segments per finger)
  thumbL1?: THREE.Bone;
  thumbL2?: THREE.Bone;
  thumbL3?: THREE.Bone;
  indexL1?: THREE.Bone;
  indexL2?: THREE.Bone;
  indexL3?: THREE.Bone;
  middleL1?: THREE.Bone;
  middleL2?: THREE.Bone;
  middleL3?: THREE.Bone;
  ringL1?: THREE.Bone;
  ringL2?: THREE.Bone;
  ringL3?: THREE.Bone;
  pinkyL1?: THREE.Bone;
  pinkyL2?: THREE.Bone;
  pinkyL3?: THREE.Bone;
  thumbR1?: THREE.Bone;
  thumbR2?: THREE.Bone;
  thumbR3?: THREE.Bone;
  indexR1?: THREE.Bone;
  indexR2?: THREE.Bone;
  indexR3?: THREE.Bone;
  middleR1?: THREE.Bone;
  middleR2?: THREE.Bone;
  middleR3?: THREE.Bone;
  ringR1?: THREE.Bone;
  ringR2?: THREE.Bone;
  ringR3?: THREE.Bone;
  pinkyR1?: THREE.Bone;
  pinkyR2?: THREE.Bone;
  pinkyR3?: THREE.Bone;
}

export interface HeroMotionState {
  verticalBob?: number;
  pitchTilt?: number;
  rotationSway?: number;
  lungeScale?: number;
}

export interface HeroDefinition {
  id: 'ironman' | 'captain_america' | 'thor' | 'hulk';
  name: string;
  title: string;
  modelFile: string;
  height: number;
  scale: number;
  primaryColor: number;
  glowColor: string;
  durations: {
    jab: number;
    jabB?: number;
    kick: number;
    kickB?: number;
    heavy: number;
    heavyB?: number;
    weapon: number;
    weaponB?: number;
    hitLight: number;
    hitHeavy: number;
  };
  impactPeaks: {
    jabA: number;
    jabB: number;
    kickA: number;
    kickB: number;
    heavyA: number;
    heavyB: number;
    weaponA: number;
    weaponB: number;
  };
  attachProps?: (fighter: any, bones: HeroBones) => void;
  updateVFX?: (fighter: any, delta: number) => void;
  // Alternating Procedural Moves (Shot A and Shot B)
  playJabA: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playJabB: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playKickA: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playKickB: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playHeavyA: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playHeavyB: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playWeaponA: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playWeaponB: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playHitLight: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playHitHeavy: (bones: HeroBones, progress: number, facingSign: number) => HeroMotionState | void;
  playVictory: (bones: HeroBones, elapsedTotal: number, facingSign: number) => HeroMotionState | void;
}
