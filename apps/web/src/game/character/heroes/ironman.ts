import * as THREE from 'three';
import { HeroBones, HeroDefinition, HeroMotionState } from './types';
import {
  rotateBoneCharSpace,
  attachPropCharSpace,
  applyHandPose,
  getLinearAttackCurve,
  getLinearHoldCurve,
  getLinearSlamCurve,
  getLinearTriangleWave,
} from './rigUtils';

interface IronmanVFXProps {
  time: number;
  hasGlbDevices: boolean;
  arcReactorLight: THREE.PointLight;
  arcReactorMat: THREE.MeshStandardMaterial;
  repulsorLightR: THREE.PointLight;
  repulsorMatR: THREE.MeshStandardMaterial;
  repulsorLightL: THREE.PointLight;
  repulsorMatL: THREE.MeshStandardMaterial;
  thrusterLightR: THREE.PointLight;
  thrusterLightL: THREE.PointLight;
  flameCoreMat: THREE.MeshStandardMaterial | null;
  flameOuterMat: THREE.MeshStandardMaterial | null;
  thrusterGlowMat: THREE.MeshStandardMaterial | null;
  missileExhaustMat: THREE.MeshStandardMaterial | null;
  unibeamBone: THREE.Object3D | null;
  palmBlastBone: THREE.Object3D | null;
}

export const ironmanDefinition: HeroDefinition = {
  id: 'ironman',
  name: 'Iron Man',
  title: 'Armored Avenger',
  modelFile: '/assets/3d/characters/ironman.glb',
  height: 1.95,
  scale: 1.0,
  primaryColor: 0xef4444, // Hot-rod crimson
  glowColor: '#00f0ff',   // Cyan Arc Reactor glow
  durations: {
    jab: 0.48,
    kick: 0.86,
    heavy: 0.90,
    weapon: 0.96,
    hitLight: 0.28,
    hitHeavy: 0.48,
  },
  impactPeaks: {
    jabA: 0.34,
    jabB: 0.54,
    kickA: 0.40,
    kickB: 0.48,
    heavyA: 0.44,
    heavyB: 0.42,
    weaponA: 0.42,
    weaponB: 0.44,
  },

  /**
   * Link Blender-rigged Mark 85 mechanical devices & additive plasma emitters (Arc Reactor,
   * Palm Repulsors, Knuckle Flash, Back Jets, Boot Thrusters, Shoulder Micro-Missiles,
   * Unibeam Laser, Shockwave Ring), falling back cleanly to minimal mock lights/meshes for unit tests.
   */
  attachProps: (fighter: any, bones: HeroBones) => {
    let arcReactorLight: THREE.PointLight | null = null;
    let arcReactorMat: THREE.MeshStandardMaterial | null = null;
    let repulsorLightR: THREE.PointLight | null = null;
    let repulsorMatR: THREE.MeshStandardMaterial | null = null;
    let repulsorLightL: THREE.PointLight | null = null;
    let repulsorMatL: THREE.MeshStandardMaterial | null = null;
    let thrusterLightR: THREE.PointLight | null = null;
    let thrusterLightL: THREE.PointLight | null = null;
    let flameCoreMat: THREE.MeshStandardMaterial | null = null;
    let flameOuterMat: THREE.MeshStandardMaterial | null = null;
    let thrusterGlowMat: THREE.MeshStandardMaterial | null = null;
    let missileExhaustMat: THREE.MeshStandardMaterial | null = null;

    const meshRoot: THREE.Object3D | undefined = fighter?.meshObject;
    const hasGlbDevices = Boolean(
      meshRoot &&
        (meshRoot.getObjectByName('IronMan_Arc_Reactor') ||
          meshRoot.getObjectByName('ArcReactor_Root'))
    );

    if (hasGlbDevices && meshRoot) {
      meshRoot.traverse((child: any) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!m || !m.name) continue;
          if (m.name.startsWith('IronMan_Reactor_Core')) {
            arcReactorMat = m as THREE.MeshStandardMaterial;
            arcReactorMat.emissiveIntensity = 1.8;
          } else if (m.name.startsWith('IronMan_Repulsor_Glow')) {
            repulsorMatR = m as THREE.MeshStandardMaterial;
            repulsorMatL = m as THREE.MeshStandardMaterial;
            m.emissiveIntensity = 2.0;
          } else if (m.name.startsWith('IronMan_Thruster_Glow')) {
            thrusterGlowMat = m as THREE.MeshStandardMaterial;
            m.emissiveIntensity = 2.2;
          } else if (m.name.startsWith('IronMan_Flame_Core')) {
            flameCoreMat = m as THREE.MeshStandardMaterial;
            m.color.setHex(0x99f6ff);
            m.emissive.setHex(0x00d8ff);
            m.transparent = true;
            m.opacity = 0.42;
            m.blending = THREE.AdditiveBlending;
            m.depthWrite = false;
            m.emissiveIntensity = 1.05;
            m.needsUpdate = true;
          } else if (m.name.startsWith('IronMan_Flame_Outer')) {
            flameOuterMat = m as THREE.MeshStandardMaterial;
            m.color.setHex(0x0284c7);
            m.emissive.setHex(0x0077ff);
            m.transparent = true;
            m.opacity = 0.16;
            m.blending = THREE.AdditiveBlending;
            m.depthWrite = false;
            m.emissiveIntensity = 0.85;
            m.needsUpdate = true;
          } else if (m.name.startsWith('IronMan_Missile_Exhaust')) {
            missileExhaustMat = m as THREE.MeshStandardMaterial;
            m.color.setHex(0xf97316);
            m.emissive.setHex(0xff6b00);
            m.transparent = true;
            m.opacity = 0.48;
            m.blending = THREE.AdditiveBlending;
            m.depthWrite = false;
            m.emissiveIntensity = 1.25;
            m.needsUpdate = true;
          }
        }
      });

      const attachGlowLight = (
        anchor: THREE.Object3D | null | undefined,
        name: string,
        intensity: number,
        distance: number
      ) => {
        if (!anchor) return new THREE.PointLight(0x00f0ff, intensity, distance, 2);
        const existing = anchor.getObjectByName(name) as THREE.PointLight | undefined;
        if (existing) return existing;
        const light = new THREE.PointLight(0x00f0ff, intensity, distance, 2);
        light.name = name;
        light.position.set(0, 0.04, 0.04);
        anchor.add(light);
        return light;
      };

      const arcAnchor = meshRoot.getObjectByName('ArcReactor_Root') || bones.chest;
      arcReactorLight = attachGlowLight(arcAnchor, 'ironman_arc_reactor_light', 0.9, 2.5);

      const repRAnchor = meshRoot.getObjectByName('Repulsor_R_Root') || bones.handR;
      repulsorLightR = attachGlowLight(repRAnchor, 'ironman_repulsor_r_light', 0.45, 1.6);

      const repLAnchor = meshRoot.getObjectByName('Repulsor_L_Root') || bones.handL;
      repulsorLightL = attachGlowLight(repLAnchor, 'ironman_repulsor_l_light', 0.45, 1.6);

      const bootRAnchor = meshRoot.getObjectByName('BootThruster_R_Root') || bones.footR;
      thrusterLightR = attachGlowLight(bootRAnchor, 'ironman_thruster_r_light', 0.0, 1.5);

      const bootLAnchor = meshRoot.getObjectByName('BootThruster_L_Root') || bones.footL;
      thrusterLightL = attachGlowLight(bootLAnchor, 'ironman_thruster_l_light', 0.0, 1.5);
    } else {
      // Fallback procedural props for headless/mock unit tests without Blender GLB
      if (bones.chest) {
        const reactorGroup = new THREE.Group();
        reactorGroup.name = 'ironman_arc_reactor';

        const bezelGeo = new THREE.TorusGeometry(0.046, 0.007, 16, 32);
        const bezelMat = new THREE.MeshStandardMaterial({
          color: 0xd4d4d8,
          metalness: 0.95,
          roughness: 0.18,
        });
        reactorGroup.add(new THREE.Mesh(bezelGeo, bezelMat));

        const coreGeo = new THREE.CircleGeometry(0.033, 32);
        arcReactorMat = new THREE.MeshStandardMaterial({
          color: 0x00f0ff,
          emissive: 0x00f0ff,
          emissiveIntensity: 1.2,
          metalness: 0.2,
          roughness: 0.15,
          side: THREE.DoubleSide,
        });
        const coreMesh = new THREE.Mesh(coreGeo, arcReactorMat);
        coreMesh.position.z = 0.003;
        reactorGroup.add(coreMesh);

        arcReactorLight = new THREE.PointLight(0x00f0ff, 0.85, 2.4, 2);
        arcReactorLight.position.set(0, 0, 0.07);
        reactorGroup.add(arcReactorLight);

        attachPropCharSpace(
          bones.chest,
          reactorGroup,
          new THREE.Vector3(-0.0038, 0.020, 0.189),
          new THREE.Euler(-0.38, 0, 0)
        );
      }

      if (bones.handR) {
        const repulsorGroupR = new THREE.Group();
        repulsorGroupR.name = 'ironman_repulsor_r';
        const ringGeo = new THREE.TorusGeometry(0.018, 0.003, 12, 24);
        const ringMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.2 });
        repulsorGroupR.add(new THREE.Mesh(ringGeo, ringMat));
        const repGeo = new THREE.CircleGeometry(0.016, 20);
        repulsorMatR = new THREE.MeshStandardMaterial({
          color: 0x00f0ff,
          emissive: 0x00f0ff,
          emissiveIntensity: 1.6,
          metalness: 0.2,
          roughness: 0.12,
          side: THREE.DoubleSide,
        });
        const repMeshR = new THREE.Mesh(repGeo, repulsorMatR);
        repMeshR.position.z = 0.002;
        repulsorGroupR.add(repMeshR);
        repulsorLightR = new THREE.PointLight(0x00f0ff, 0.35, 1.5, 2);
        repulsorLightR.position.set(0, 0, 0.04);
        repulsorGroupR.add(repulsorLightR);
        attachPropCharSpace(bones.handR, repulsorGroupR, new THREE.Vector3(0.0387, -0.0044, 0.0118), new THREE.Euler(0, Math.PI * 0.5, 0));
      }

      if (bones.handL) {
        const repulsorGroupL = new THREE.Group();
        repulsorGroupL.name = 'ironman_repulsor_l';
        const ringGeo = new THREE.TorusGeometry(0.018, 0.003, 12, 24);
        const ringMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.2 });
        repulsorGroupL.add(new THREE.Mesh(ringGeo, ringMat));
        const repGeo = new THREE.CircleGeometry(0.016, 20);
        repulsorMatL = new THREE.MeshStandardMaterial({
          color: 0x00f0ff,
          emissive: 0x00f0ff,
          emissiveIntensity: 1.6,
          metalness: 0.2,
          roughness: 0.12,
          side: THREE.DoubleSide,
        });
        const repMeshL = new THREE.Mesh(repGeo, repulsorMatL);
        repMeshL.position.z = 0.002;
        repulsorGroupL.add(repMeshL);
        repulsorLightL = new THREE.PointLight(0x00f0ff, 0.35, 1.5, 2);
        repulsorLightL.position.set(0, 0, 0.04);
        repulsorGroupL.add(repulsorLightL);
        attachPropCharSpace(bones.handL, repulsorGroupL, new THREE.Vector3(-0.0447, -0.0375, 0.0142), new THREE.Euler(0, -Math.PI * 0.5, 0));
      }

      if (bones.footR) {
        const thrusterR = new THREE.Group();
        thrusterR.name = 'ironman_thruster_r';
        const discGeo = new THREE.CircleGeometry(0.034, 20);
        const discMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00f0ff, emissiveIntensity: 1.8, side: THREE.DoubleSide });
        thrusterR.add(new THREE.Mesh(discGeo, discMat));
        thrusterLightR = new THREE.PointLight(0x00f0ff, 0.4, 1.4, 2);
        thrusterLightR.position.set(0, 0, 0.04);
        thrusterR.add(thrusterLightR);
        attachPropCharSpace(bones.footR, thrusterR, new THREE.Vector3(0, -0.1253, 0.0686), new THREE.Euler(Math.PI * 0.5, 0, 0));
      }

      if (bones.footL) {
        const thrusterL = new THREE.Group();
        thrusterL.name = 'ironman_thruster_l';
        const discGeo = new THREE.CircleGeometry(0.034, 20);
        const discMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00f0ff, emissiveIntensity: 1.8, side: THREE.DoubleSide });
        thrusterL.add(new THREE.Mesh(discGeo, discMat));
        thrusterLightL = new THREE.PointLight(0x00f0ff, 0.4, 1.4, 2);
        thrusterLightL.position.set(0, 0, 0.04);
        thrusterL.add(thrusterLightL);
        attachPropCharSpace(bones.footL, thrusterL, new THREE.Vector3(0, -0.1322, 0.0686), new THREE.Euler(Math.PI * 0.5, 0, 0));
      }
    }

    if (fighter) {
      fighter._ironmanProps = {
        time: 0,
        hasGlbDevices,
        arcReactorLight: arcReactorLight ?? new THREE.PointLight(),
        arcReactorMat: arcReactorMat ?? new THREE.MeshStandardMaterial(),
        repulsorLightR: repulsorLightR ?? new THREE.PointLight(),
        repulsorMatR: repulsorMatR ?? new THREE.MeshStandardMaterial(),
        repulsorLightL: repulsorLightL ?? new THREE.PointLight(),
        repulsorMatL: repulsorMatL ?? new THREE.MeshStandardMaterial(),
        thrusterLightR: thrusterLightR ?? new THREE.PointLight(),
        thrusterLightL: thrusterLightL ?? new THREE.PointLight(),
        flameCoreMat,
        flameOuterMat,
        thrusterGlowMat,
        missileExhaustMat,
        unibeamBone: meshRoot?.getObjectByName('Unibeam_Beam_Root') ?? null,
        palmBlastBone: meshRoot?.getObjectByName('PalmBlast_R_Root') ?? null,
      } as IronmanVFXProps;
    }
  },

  updateVFX: (fighter: any, delta: number) => {
    const props = fighter?._ironmanProps as IronmanVFXProps | undefined;
    if (!props) return;

    props.time += delta;
    const t = props.time;

    const baseReactor = 0.85 + 0.15 * Math.sin(t * 6.5);
    const combatState = fighter.state as string | undefined;
    const isAlt = Boolean(fighter?.currentAttackIsAlt);

    const clampBeamBone = (beamBone: THREE.Object3D | null, baseLength: number, shieldOffset: number) => {
      const opp = fighter?.opponent;
      const facing = Number(fighter?.facingSign || 1);
      if (!beamBone || !opp?.group || !fighter?.group || beamBone.scale.z <= 0.02) return;
      fighter.group.updateMatrixWorld(true);
      const origin = new THREE.Vector3();
      const wScale = new THREE.Vector3();
      beamBone.getWorldPosition(origin);
      beamBone.getWorldScale(wScale);
      const curWorldLen = baseLength * Math.max(0.001, wScale.z);
      const stopPlaneX = opp.group.position.x - facing * shieldOffset;
      const maxWorldLen = Math.max(0.22, (stopPlaneX - origin.x) * facing);
      if (curWorldLen > maxWorldLen) {
        beamBone.scale.z *= maxWorldLen / curWorldLen;
        beamBone.updateMatrixWorld(true);
      }
    };

    if (combatState === 'heavy' || combatState === 'weapon') {
      const isUnibeam = (combatState === 'heavy' && !isAlt) || (combatState === 'weapon' && isAlt);
      props.arcReactorLight.intensity = isUnibeam ? 3.2 + 0.6 * Math.sin(t * 32.0) : 2.1 + 0.4 * Math.sin(t * 28.0);
      props.arcReactorMat.emissiveIntensity = isUnibeam ? 4.2 : 2.8;
      props.repulsorLightR.intensity = 1.6;
      props.repulsorMatR.emissiveIntensity = 2.8;
      props.repulsorLightL.intensity = 1.6;
      props.repulsorMatL.emissiveIntensity = 2.8;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
      if (props.flameCoreMat) props.flameCoreMat.emissiveIntensity = 1.15 + 0.18 * Math.sin(t * 34.0);
      if (props.flameOuterMat) props.flameOuterMat.emissiveIntensity = 0.90;
      if (props.thrusterGlowMat) props.thrusterGlowMat.emissiveIntensity = 2.4;
      if (isUnibeam) clampBeamBone(props.unibeamBone, 0.84, 0.42);
    } else if (combatState === 'jab') {
      props.arcReactorLight.intensity = baseReactor * 1.3;
      props.arcReactorMat.emissiveIntensity = 2.0;
      props.repulsorLightR.intensity = 1.6 + 0.4 * Math.sin(t * 26.0);
      props.repulsorMatR.emissiveIntensity = 2.6;
      props.repulsorLightL.intensity = 1.0;
      props.repulsorMatL.emissiveIntensity = 2.0;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
      if (props.flameCoreMat) props.flameCoreMat.emissiveIntensity = 1.10;
      if (props.flameOuterMat) props.flameOuterMat.emissiveIntensity = 0.88;
      if (isAlt) clampBeamBone(props.palmBlastBone, 0.52, 0.44);
    } else if (combatState === 'kick') {
      props.arcReactorLight.intensity = baseReactor * 1.25;
      props.arcReactorMat.emissiveIntensity = 2.0;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
      if (props.flameCoreMat) props.flameCoreMat.emissiveIntensity = 1.10;
      if (props.flameOuterMat) props.flameOuterMat.emissiveIntensity = 0.85;
      if (props.missileExhaustMat) props.missileExhaustMat.emissiveIntensity = 1.35 + 0.25 * Math.sin(t * 30.0);
    } else if (combatState === 'victory') {
      props.arcReactorLight.intensity = 1.2;
      props.arcReactorMat.emissiveIntensity = 2.2;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
    } else if (combatState === 'ko') {
      props.arcReactorLight.intensity = 0.12;
      props.arcReactorMat.emissiveIntensity = 0.2;
      props.repulsorLightR.intensity = 0.05;
      props.repulsorLightL.intensity = 0.05;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
    } else {
      props.arcReactorLight.intensity = baseReactor;
      props.arcReactorMat.emissiveIntensity = 1.5 + 0.25 * Math.sin(t * 6.5);
      props.repulsorLightR.intensity = 0.4 + 0.1 * Math.sin(t * 4.0);
      props.repulsorMatR.emissiveIntensity = 1.8;
      props.repulsorLightL.intensity = 0.4 + 0.1 * Math.sin(t * 4.0 + 1.2);
      props.repulsorMatL.emissiveIntensity = 1.8;
      props.thrusterLightR.intensity = 0.0;
      props.thrusterLightL.intensity = 0.0;
      if (props.flameCoreMat) props.flameCoreMat.emissiveIntensity = 1.15;
      if (props.flameOuterMat) props.flameOuterMat.emissiveIntensity = 0.90;
      if (props.thrusterGlowMat) props.thrusterGlowMat.emissiveIntensity = 2.0;
    }
  },

  /**
   * Jab A: Repulsor Straight Punch (Right fist drives forward, left hand in guard)
   */
  playJabA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.35);

    rotateBoneCharSpace(bones.spine, 0.08 * f, 0.18 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.10 * f, 0.24 * f, 0);
    rotateBoneCharSpace(bones.head, -0.06 * f, -0.32 * f, 0);

    rotateBoneCharSpace(bones.shoulderR, 0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.48 * f, 0, -0.10 * f);
    rotateBoneCharSpace(bones.forearmR, -0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, -1.25 * f, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.shoulderL, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -0.45 * f, 0, 0.16 * f);
    rotateBoneCharSpace(bones.forearmL, -1.10 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'guard');

    rotateBoneCharSpace(bones.thighR, 0.18 * f, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.18 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.24 * f, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.26 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04 * f, 0, 0);

    return { verticalBob: -0.02 * f, pitchTilt: 0.04 * f, lungeScale: 0.75 };
  },

  /**
   * Jab B: Left Repulsor Palm Blast (Open palm repulsor aimed straight forward)
   */
  playJabB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.38);

    rotateBoneCharSpace(bones.hips, 0, -0.18 * f, 0);
    rotateBoneCharSpace(bones.spine, 0.08 * f, -0.28 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.10 * f, -0.36 * f, 0);
    rotateBoneCharSpace(bones.head, -0.04 * f, 0.42 * f, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.45 * f, 0, 0.10 * f);
    rotateBoneCharSpace(bones.forearmL, -0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 1.35 * f, 0);
    applyHandPose(bones, 'L', 'open');

    rotateBoneCharSpace(bones.shoulderR, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.40 * f, 0, -0.16 * f);
    rotateBoneCharSpace(bones.forearmR, -1.05 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'guard');

    rotateBoneCharSpace(bones.thighL, 0.16 * f, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.16 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04 * f, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.22 * f, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.24 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.04 * f, 0, 0);

    return { verticalBob: -0.02 * f, pitchTilt: 0.04 * f, lungeScale: 0.75 };
  },

  /**
   * Kick A: Thruster Side-Kick
   */
  playKickA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.40);

    rotateBoneCharSpace(bones.hips, -0.12 * f, 0.25 * f, 0.18 * f);
    rotateBoneCharSpace(bones.spine, -0.14 * f, 0, -0.16 * f);
    rotateBoneCharSpace(bones.chest, -0.16 * f, 0, -0.18 * f);
    rotateBoneCharSpace(bones.head, 0.12 * f, -0.18 * f, 0);

    rotateBoneCharSpace(bones.thighR, -1.35 * f, 0, -0.22 * f);
    rotateBoneCharSpace(bones.shinR, 0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.35 * f, 0, 0);

    rotateBoneCharSpace(bones.thighL, 0.12 * f, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.18 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.06 * f, 0, 0);

    rotateBoneCharSpace(bones.upperArmR, 0.35 * f, 0, -0.35 * f);
    rotateBoneCharSpace(bones.forearmR, -0.45 * f, 0, 0);
    applyHandPose(bones, 'R', 'fist');
    rotateBoneCharSpace(bones.upperArmL, -0.55 * f, 0, 0.25 * f);
    rotateBoneCharSpace(bones.forearmL, -0.85 * f, 0, 0);
    applyHandPose(bones, 'L', 'guard');

    return { verticalBob: 0.08 * f, pitchTilt: -0.06 * f, lungeScale: 0.80 };
  },

  /**
   * Kick B: Hovering Micro-Missile Barrage Stance
   */
  playKickB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearHoldCurve(progress, 0.24, 0.74);

    rotateBoneCharSpace(bones.spine, -0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.16 * f, 0, 0);
    rotateBoneCharSpace(bones.head, 0.14 * f, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.10 * f, 0, 0.24 * f);
    rotateBoneCharSpace(bones.shoulderR, 0.10 * f, 0, -0.24 * f);

    rotateBoneCharSpace(bones.upperArmL, 0.35 * f, 0, 0.36 * f);
    rotateBoneCharSpace(bones.forearmL, -0.65 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.upperArmR, 0.35 * f, 0, -0.36 * f);
    rotateBoneCharSpace(bones.forearmR, -0.65 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'fist');

    rotateBoneCharSpace(bones.thighL, -0.38 * f, 0, 0.24 * f);
    rotateBoneCharSpace(bones.shinL, 0.65 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.22 * f, 0, 0);

    rotateBoneCharSpace(bones.thighR, -0.38 * f, 0, -0.24 * f);
    rotateBoneCharSpace(bones.shinR, 0.65 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.22 * f, 0, 0);

    return { verticalBob: 0.22 * f, pitchTilt: -0.05 * f, lungeScale: 0.65 };
  },

  /**
   * Heavy A: Unibeam Overdrive (Chest arches forward aiming Arc Reactor, arms pull back wide)
   */
  playHeavyA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearHoldCurve(progress, 0.26, 0.72);

    rotateBoneCharSpace(bones.spine, -0.24 * f, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.32 * f, 0, 0);
    rotateBoneCharSpace(bones.head, 0.28 * f, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, -0.10 * f, 0, 0.12 * f);
    rotateBoneCharSpace(bones.upperArmL, 0.65 * f, 0, 0.55 * f);
    rotateBoneCharSpace(bones.forearmL, -0.95 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'open');

    rotateBoneCharSpace(bones.shoulderR, -0.10 * f, 0, -0.12 * f);
    rotateBoneCharSpace(bones.upperArmR, 0.65 * f, 0, -0.55 * f);
    rotateBoneCharSpace(bones.forearmR, -0.95 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'open');

    rotateBoneCharSpace(bones.thighL, -0.24 * f, 0, 0.12 * f);
    rotateBoneCharSpace(bones.shinL, 0.38 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.14 * f, 0, 0);

    rotateBoneCharSpace(bones.thighR, -0.24 * f, 0, -0.12 * f);
    rotateBoneCharSpace(bones.shinR, 0.38 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.14 * f, 0, 0);

    return { verticalBob: 0.14 * f, pitchTilt: -0.08 * f, lungeScale: 0.80 };
  },

  /**
   * Heavy B: Double-Repulsor Thruster Dive Strike
   */
  playHeavyB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.44);

    rotateBoneCharSpace(bones.spine, 0.38 * f, 0, 0);
    rotateBoneCharSpace(bones.chest, 0.28 * f, 0, 0);
    rotateBoneCharSpace(bones.head, -0.40 * f, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -1.60 * f, 0, 0.14 * f);
    rotateBoneCharSpace(bones.forearmL, -0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 1.25 * f, 0);
    applyHandPose(bones, 'L', 'open');

    rotateBoneCharSpace(bones.shoulderR, 0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.60 * f, 0, -0.14 * f);
    rotateBoneCharSpace(bones.forearmR, -0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, -1.25 * f, 0);
    applyHandPose(bones, 'R', 'open');

    rotateBoneCharSpace(bones.thighL, 0.30 * f, 0, 0.08 * f);
    rotateBoneCharSpace(bones.shinL, 0.22 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, 0.28 * f, 0, 0);

    rotateBoneCharSpace(bones.thighR, 0.30 * f, 0, -0.08 * f);
    rotateBoneCharSpace(bones.shinR, 0.22 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.28 * f, 0, 0);

    return { verticalBob: 0.26 * f, pitchTilt: 0.14 * f, lungeScale: 0.90 };
  },

  /**
   * Weapon A: Maximum Pulse Unibeam Hover Finisher
   */
  playWeaponA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearHoldCurve(progress, 0.28, 0.74);

    rotateBoneCharSpace(bones.spine, -0.22 * f, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.30 * f, 0, 0);
    rotateBoneCharSpace(bones.head, 0.26 * f, 0, 0);

    rotateBoneCharSpace(bones.shoulderL, 0.08 * f, 0, 0.16 * f);
    rotateBoneCharSpace(bones.upperArmL, -1.35 * f, 0, 0.45 * f);
    rotateBoneCharSpace(bones.forearmL, -0.15 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 1.20 * f, 0);
    applyHandPose(bones, 'L', 'open');

    rotateBoneCharSpace(bones.shoulderR, 0.08 * f, 0, -0.16 * f);
    rotateBoneCharSpace(bones.upperArmR, -1.35 * f, 0, -0.45 * f);
    rotateBoneCharSpace(bones.forearmR, -0.15 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, -1.20 * f, 0);
    applyHandPose(bones, 'R', 'open');

    rotateBoneCharSpace(bones.thighL, -0.18 * f, 0, 0.14 * f);
    rotateBoneCharSpace(bones.shinL, 0.32 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, 0.25 * f, 0, 0);

    rotateBoneCharSpace(bones.thighR, -0.28 * f, 0, -0.14 * f);
    rotateBoneCharSpace(bones.shinR, 0.48 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, 0.25 * f, 0, 0);

    return { verticalBob: 0.32 * f, pitchTilt: -0.10 * f, lungeScale: 0.85 };
  },

  /**
   * Weapon B: Repulsor Barrage Aerial Slam
   */
  playWeaponB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.36, 0.50, 0.72);

    rotateBoneCharSpace(bones.spine, -0.20 * windup + 0.36 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.24 * windup + 0.32 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.18 * windup - 0.32 * impact, 0, 0);

    rotateBoneCharSpace(bones.upperArmL, -2.25 * windup - 1.45 * impact, 0, 0.28 * windup + 0.14 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.45 * windup - 0.12 * impact, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 1.25 * impact, 0);
    applyHandPose(bones, 'L', impact > 0.2 ? 'open' : 'fist');

    rotateBoneCharSpace(bones.upperArmR, -2.25 * windup - 1.45 * impact, 0, -0.28 * windup - 0.14 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.45 * windup - 0.12 * impact, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, -1.25 * impact, 0);
    applyHandPose(bones, 'R', impact > 0.2 ? 'open' : 'fist');

    rotateBoneCharSpace(bones.thighL, -0.32 * windup - 0.28 * impact, 0, 0.14);
    rotateBoneCharSpace(bones.shinL, 0.55 * windup + 0.45 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighR, -0.32 * windup + 0.22 * impact, 0, -0.14);
    rotateBoneCharSpace(bones.shinR, 0.55 * windup + 0.35 * impact, 0, 0);

    return {
      verticalBob: 0.38 * windup - 0.04 * impact,
      pitchTilt: -0.14 * windup + 0.20 * impact,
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
    applyHandPose(bones, 'R', 'guard');
    rotateBoneCharSpace(bones.upperArmL, -0.45 - 0.25 * ht, 0, 0.16 + 0.10 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.85 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'L', 'guard');
    rotateBoneCharSpace(bones.thighR, 0.10 * ht, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.10 * ht, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.12 * ht, 0, 0);
    return { verticalBob: 0, pitchTilt: -0.08 * ht, lungeScale: -0.26 * ht };
  },

  playHitHeavy: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.22 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.10 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.18 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.30 - 0.35 * ht, 0, -0.20 - 0.18 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.65 - 0.30 * ht, 0, 0);
    applyHandPose(bones, 'R', 'guard');
    rotateBoneCharSpace(bones.upperArmL, -0.35 - 0.35 * ht, 0, 0.20 + 0.18 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.70 - 0.30 * ht, 0, 0);
    applyHandPose(bones, 'L', 'guard');
    rotateBoneCharSpace(bones.thighR, 0.16 * ht, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.22 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.14 * ht, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.18 * ht, 0, 0);
    return { verticalBob: -0.04 * ht, pitchTilt: -0.14 * ht, lungeScale: -0.68 * ht };
  },

  playVictory: (bones: HeroBones, elapsedTotal: number, _facingSign: number): HeroMotionState => {
    const pulse = getLinearTriangleWave((elapsedTotal * 1.8) / (Math.PI * 2));
    rotateBoneCharSpace(bones.spine, -0.04, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.08, 0, 0);
    rotateBoneCharSpace(bones.head, -0.06, 0, 0);

    // Right arm raised in armored repulsor salute, left arm anchored at flank
    rotateBoneCharSpace(bones.upperArmR, -2.25, 0, -0.22);
    rotateBoneCharSpace(bones.forearmR, -0.20, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, -0.85, 0);
    applyHandPose(bones, 'R', 'open');

    rotateBoneCharSpace(bones.upperArmL, -0.35, 0, 0.22);
    rotateBoneCharSpace(bones.forearmL, -0.75, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.08, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.10, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.04, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.10, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.12, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04, 0, 0);

    return { verticalBob: 0.04 + pulse * 0.02, pitchTilt: -0.03 };
  },
};

export default ironmanDefinition;
