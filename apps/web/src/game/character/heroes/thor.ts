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

function createRunesTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 512, 128);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, 500, 116);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(12, 12, 488, 104);

      ctx.font = 'bold 34px "Segoe UI Historic", "Noto Sans Runic", sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const runes = 'ᚦ ᚢ ᚱ ᛋ ᚨ ᛏ ᛚ ᛗ ᛟ ᚲ ᛒ ᚹ ᚺ ᛉ ᚷ ᛞ';
      ctx.fillText(runes, 256, 64);

      const texture = new THREE.CanvasTexture(canvas);
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      return texture;
    }
  }

  const data = new Uint8Array([56, 189, 248, 255]);
  const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  fallback.needsUpdate = true;
  return fallback;
}

export function createMjolnirMesh(): THREE.Group {
  const mjolnir = new THREE.Group();
  mjolnir.name = 'mjolnir_hammer';

  const visual = new THREE.Group();
  visual.scale.setScalar(0.82); // Realistic ~0.38m hammer on 2.00m Thor
  mjolnir.add(visual);

  const uruMetalMat = new THREE.MeshStandardMaterial({
    color: 0x8a9ba8,
    metalness: 0.92,
    roughness: 0.28,
  });

  const polishedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.95,
    roughness: 0.16,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x452918,
    roughness: 0.88,
    metalness: 0.08,
  });

  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x3b2214,
    roughness: 0.92,
    metalness: 0.05,
  });

  const runesTex = createRunesTexture();
  const runesMat = new THREE.MeshStandardMaterial({
    map: runesTex,
    emissiveMap: runesTex,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    metalness: 0.6,
    roughness: 0.3,
  });

  const shaftGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.36, 16);
  const shaftMesh = new THREE.Mesh(shaftGeo, leatherMat);
  shaftMesh.position.y = 0.04;
  visual.add(shaftMesh);

  for (let i = 0; i < 6; i++) {
    const wrapGeo = new THREE.TorusGeometry(0.016, 0.0025, 8, 16);
    const wrapMesh = new THREE.Mesh(wrapGeo, strapMat);
    wrapMesh.rotation.x = Math.PI * 0.5 + 0.15;
    wrapMesh.position.y = -0.09 + i * 0.045;
    visual.add(wrapMesh);
  }

  const collarGeo = new THREE.CylinderGeometry(0.022, 0.018, 0.035, 16);
  const collarMesh = new THREE.Mesh(collarGeo, polishedSteelMat);
  collarMesh.position.y = 0.22;
  visual.add(collarMesh);

  const pommelGeo = new THREE.CylinderGeometry(0.024, 0.020, 0.028, 16);
  const pommelMesh = new THREE.Mesh(pommelGeo, polishedSteelMat);
  pommelMesh.position.y = -0.14;
  visual.add(pommelMesh);

  const eyeletGeo = new THREE.TorusGeometry(0.010, 0.003, 8, 16);
  const eyeletMesh = new THREE.Mesh(eyeletGeo, polishedSteelMat);
  eyeletMesh.position.y = -0.155;
  eyeletMesh.rotation.x = Math.PI * 0.5;
  visual.add(eyeletMesh);

  const strapGeo = new THREE.TorusGeometry(0.038, 0.005, 8, 24, Math.PI * 1.5);
  const strapMesh = new THREE.Mesh(strapGeo, strapMat);
  strapMesh.position.set(0, -0.19, 0);
  strapMesh.rotation.z = Math.PI * 0.25;
  visual.add(strapMesh);

  const headGroup = new THREE.Group();
  headGroup.name = 'mjolnir_head';
  headGroup.position.set(0, 0.28, 0);

  const mainBlockGeo = new THREE.BoxGeometry(0.126, 0.126, 0.24);
  headGroup.add(new THREE.Mesh(mainBlockGeo, uruMetalMat));

  const bevelGeo = new THREE.BoxGeometry(0.032, 0.032, 0.24);
  const corners = [
    { x: 0.055, y: 0.055 },
    { x: -0.055, y: 0.055 },
    { x: 0.055, y: -0.055 },
    { x: -0.055, y: -0.055 },
  ];
  corners.forEach((c) => {
    const bevelMesh = new THREE.Mesh(bevelGeo, polishedSteelMat);
    bevelMesh.position.set(c.x, c.y, 0);
    bevelMesh.rotation.z = Math.PI * 0.25;
    headGroup.add(bevelMesh);
  });

  const capGeo = new THREE.BoxGeometry(0.116, 0.116, 0.024);
  const frontCap = new THREE.Mesh(capGeo, polishedSteelMat);
  frontCap.position.z = 0.124;
  headGroup.add(frontCap);

  const backCap = new THREE.Mesh(capGeo, polishedSteelMat);
  backCap.position.z = -0.124;
  headGroup.add(backCap);

  const crownGeo = new THREE.BoxGeometry(0.082, 0.008, 0.20);
  const crownMesh = new THREE.Mesh(crownGeo, polishedSteelMat);
  crownMesh.position.y = 0.066;
  headGroup.add(crownMesh);

  const sideRuneGeo = new THREE.BoxGeometry(0.004, 0.084, 0.19);
  const rightRunePlate = new THREE.Mesh(sideRuneGeo, runesMat);
  rightRunePlate.position.x = 0.064;
  headGroup.add(rightRunePlate);

  const leftRunePlate = new THREE.Mesh(sideRuneGeo, runesMat);
  leftRunePlate.position.x = -0.064;
  leftRunePlate.rotation.y = Math.PI;
  headGroup.add(leftRunePlate);

  const lightningLight = new THREE.PointLight(0x38bdf8, 0.75, 2.6, 2);
  headGroup.add(lightningLight);

  visual.add(headGroup);

  mjolnir.userData = {
    lightningLight,
    runesMat,
  };

  return mjolnir;
}

interface ThorElectricBolt {
  line: THREE.Line;
  positions: Float32Array;
  material: THREE.LineBasicMaterial;
  seedOffset: number;
}

interface ThorVFXProps {
  time: number;
  lightningLight: THREE.PointLight;
  runesMat: THREE.MeshStandardMaterial;
  arcsMat: THREE.MeshStandardMaterial | null;
  mjolnirNode: THREE.Object3D;
  filaments: ThorElectricBolt[];
  cycloneRings: THREE.Mesh[];
  cycloneMat: THREE.MeshBasicMaterial;
  skyBoltGroup: THREE.Group;
  skyBoltLine: THREE.Line;
  skyBoltCore: THREE.Mesh;
  skyBoltPositions: Float32Array;
  skyBoltMat: THREE.MeshBasicMaterial;
  oppBoltGroup: THREE.Group;
  oppBoltLine: THREE.Line;
  oppBoltPositions: Float32Array;
}

function createElectricFilament(colorHex: number, segments = 8, seedOffset = 0): ThorElectricBolt {
  const positions = new Float32Array((segments + 1) * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const line = new THREE.Line(geo, material);
  line.frustumCulled = false;
  line.renderOrder = 30;
  return { line, positions, material, seedOffset };
}

function updateFilamentJagged(
  positions: Float32Array,
  start: THREE.Vector3,
  end: THREE.Vector3,
  amplitude: number,
  phase: number,
  seed: number
) {
  const count = positions.length / 3;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const env = Math.sin(t * Math.PI);
    const px = THREE.MathUtils.lerp(start.x, end.x, t) + Math.sin(phase * 31.0 + i * 2.7 + seed) * amplitude * env;
    const py = THREE.MathUtils.lerp(start.y, end.y, t) + Math.cos(phase * 43.0 + i * 3.1 + seed) * amplitude * env;
    const pz = THREE.MathUtils.lerp(start.z, end.z, t) + Math.sin(phase * 53.0 + i * 1.9 + seed) * amplitude * env;
    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;
  }
}

export const thorDefinition: HeroDefinition = {
  id: 'thor',
  name: 'Thor',
  title: 'God of Thunder',
  modelFile: '/assets/3d/characters/thor.glb',
  height: 2.00,
  scale: 1.0,
  primaryColor: 0x94a3b8, // Asgardian Steel
  glowColor: '#38bdf8',   // Lightning Blue
  durations: {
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
  },
  impactPeaks: {
    jabA: 0.34,
    jabB: 0.41,
    kickA: 0.45,
    kickB: 0.48,
    heavyA: 0.52,
    heavyB: 0.48,
    weaponA: 0.48,
    weaponB: 0.52,
  },

  /**
   * Links Blender-authored Mjolnir_Hammer + glowing electric arcs & runes inside thor.glb
   * (with procedural fallback when running headless unit tests), plus dynamic crackling lightning
   * filaments, vortex cyclone rings, and skyward thunderbolt strike geometry.
   */
  attachProps: (fighter: any, bones: HeroBones) => {
    let lightningLight = new THREE.PointLight(0x38bdf8, 0.50, 1.85, 2);
    let runesMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.5 });
    let arcsMat: THREE.MeshStandardMaterial | null = null;
    let blenderMjolnir: THREE.Object3D | null = null;
    let mjolnirRootBone: THREE.Object3D | null = null;

    let mjolnirHeadBone: THREE.Object3D | null = null;
    if (fighter?.meshObject) {
      fighter.meshObject.traverse((child: THREE.Object3D) => {
        if (child.name === 'Mjolnir_Hammer') blenderMjolnir = child;
        if (child.name === 'Mjolnir_Root') mjolnirRootBone = child;
        if (child.name === 'Mjolnir_Arc_A') mjolnirHeadBone = child;
        if ((child as THREE.Mesh).isMesh) {
          const mats = Array.isArray((child as THREE.Mesh).material)
            ? ((child as THREE.Mesh).material as THREE.Material[])
            : [(child as THREE.Mesh).material as THREE.Material];
          mats.forEach((m) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.name) return;
            if (std.name.includes('Mjolnir_Runes_Glow')) runesMat = std;
            else if (std.name.includes('Mjolnir_Electric_Arcs_Glow')) arcsMat = std;
          });
        }
      });
    }

    let mjolnirAnchor: THREE.Object3D;
    if (blenderMjolnir && (mjolnirHeadBone || mjolnirRootBone || bones.handR)) {
      mjolnirAnchor = (mjolnirHeadBone || mjolnirRootBone || bones.handR)!;
      mjolnirAnchor.add(lightningLight);
      lightningLight.position.set(0, 0, 0);
    } else if (bones.handR) {
      const mjolnir = createMjolnirMesh();
      // Phase 0 A-pose palm center socket on RightHand
      attachPropCharSpace(
        bones.handR,
        mjolnir,
        new THREE.Vector3(0.0032, -0.1046, 0.0202),
        new THREE.Euler(Math.PI * 0.5, 0, 0)
      );
      lightningLight = mjolnir.userData.lightningLight;
      lightningLight.intensity = 0.50;
      lightningLight.distance = 1.85;
      runesMat = mjolnir.userData.runesMat;
      mjolnirAnchor = mjolnir;
    } else {
      mjolnirAnchor = new THREE.Group();
    }

    // Dynamic 3D crackling lightning filaments sparking closely around Mjolnir Uru head
    const vfxGroup = new THREE.Group();
    vfxGroup.name = 'thor_electric_vfx';
    const filamentColors = [0xe0f2fe, 0x38bdf8, 0x7dd3fc, 0x0ea5e9];
    const filaments = filamentColors.map((col, idx) => {
      const bolt = createElectricFilament(col, 9, idx * 3.17);
      vfxGroup.add(bolt.line);
      return bolt;
    });

    // Sleek Electric Vortex Cyclone swirl ribbons tightly hugging Mjolnir's strap-spin orbit
    const cycloneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cycloneRings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const ringGeo = new THREE.TorusGeometry(0.068 + i * 0.028, 0.0020, 6, 32, Math.PI * 1.45);
      const ringMesh = new THREE.Mesh(ringGeo, cycloneMat);
      ringMesh.visible = false;
      ringMesh.position.set(0, 0, 0);
      ringMesh.rotation.set(Math.PI * 0.5 + (i - 1) * 0.18, (i - 1) * 0.14, i * 2.1);
      vfxGroup.add(ringMesh);
      cycloneRings.push(ringMesh);
    }

    mjolnirAnchor.add(vfxGroup);

    // Build jagged forked 3D Skyward Lightning Bolt (anchored onto Mjolnir crown) + opponent strike bolt
    const makeJaggedBoltMesh = (mat: THREE.MeshBasicMaterial, topY = 1.95) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, 0.0, 0.0),
        new THREE.Vector3(-0.05, topY * 0.16, 0.03),
        new THREE.Vector3(0.07, topY * 0.34, -0.04),
        new THREE.Vector3(-0.06, topY * 0.54, 0.04),
        new THREE.Vector3(0.07, topY * 0.76, -0.03),
        new THREE.Vector3(-0.04, topY * 0.90, 0.02),
        new THREE.Vector3(0.02, topY, -0.01),
      ]);
      return new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.011, 6, false), mat);
    };

    const skyBoltGroup = new THREE.Group();
    skyBoltGroup.name = 'thor_skyward_bolt';
    skyBoltGroup.visible = false;
    const skyBoltCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const skyBoltHaloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const skyBoltCore = makeJaggedBoltMesh(skyBoltCoreMat);
    const skyBoltHalo = makeJaggedBoltMesh(skyBoltHaloMat);
    skyBoltHalo.scale.set(1.65, 1.0, 1.65);
    skyBoltGroup.add(skyBoltCore, skyBoltHalo);
    const skyZigzag = createElectricFilament(0x38bdf8, 14, 7.5);
    skyBoltGroup.add(skyZigzag.line);

    const oppBoltGroup = new THREE.Group();
    oppBoltGroup.name = 'thor_opponent_lightning_bolt';
    oppBoltGroup.visible = false;
    const oppBoltMesh = makeJaggedBoltMesh(skyBoltCoreMat, 2.45);
    const oppBoltHalo = makeJaggedBoltMesh(skyBoltHaloMat, 2.45);
    oppBoltHalo.scale.set(1.75, 1.05, 1.75);
    const oppZigzag = createElectricFilament(0x7dd3fc, 14, 4.2);
    oppBoltGroup.add(oppBoltMesh, oppBoltHalo, oppZigzag.line);

    if (fighter?.group) {
      fighter.group.add(skyBoltGroup);
      fighter.group.add(oppBoltGroup);
    }

    if (fighter) {
      fighter._thorProps = {
        time: 0,
        lightningLight,
        runesMat,
        arcsMat,
        mjolnirNode: mjolnirAnchor,
        filaments,
        cycloneRings,
        cycloneMat,
        skyBoltGroup,
        skyBoltLine: skyZigzag.line,
        skyBoltCore,
        skyBoltPositions: skyZigzag.positions,
        skyBoltMat: skyBoltCoreMat,
        oppBoltGroup,
        oppBoltLine: oppZigzag.line,
        oppBoltPositions: oppZigzag.positions,
      } as ThorVFXProps;
    }
  },

  updateVFX: (fighter: any, delta: number) => {
    const props = fighter?._thorProps as ThorVFXProps | undefined;
    if (!props) return;

    props.time += delta;
    const t = props.time;
    const isGlb = !!fighter?.hasGlbAnimations;
    const isAlt = !!fighter?.currentAttackIsAlt;
    const stDur = fighter?.stateDuration || 1;
    const progress = fighter?.stateTimer ? Math.min(1, fighter.stateTimer / stDur) : 0;

    const crackle =
      0.20 * Math.sin(t * 37.0) +
      0.15 * Math.sin(t * 71.0) +
      0.08 * Math.sin(t * 113.0);
    const combatState = fighter.state as string | undefined;

    let arcAmp = 0.015;
    let arcReach = isGlb ? 0.068 : 0.13;
    let showCyclone = false;
    let showSkyBolt = false;

    if (combatState === 'heavy' || combatState === 'weapon') {
      const isSkyward = (combatState === 'heavy' && isAlt) || (combatState === 'weapon' && !isAlt);
      props.lightningLight.intensity = 1.45 + crackle * 0.65;
      props.runesMat.emissiveIntensity = 2.8 + crackle * 0.9;
      if (props.arcsMat) props.arcsMat.emissiveIntensity = 3.2 + crackle * 1.1;
      arcAmp = 0.036;
      arcReach = isGlb ? 0.115 : 0.20;
      if (isSkyward && progress >= 0.30 && progress <= 0.78) {
        showSkyBolt = true;
      }
    } else if (combatState === 'jab') {
      props.lightningLight.intensity = 0.95 + crackle * 0.45;
      props.runesMat.emissiveIntensity = 2.2 + crackle * 0.7;
      if (props.arcsMat) props.arcsMat.emissiveIntensity = 2.4 + crackle * 0.8;
      arcAmp = 0.026;
      arcReach = isGlb ? 0.095 : 0.16;
    } else if (combatState === 'kick') {
      if (isAlt && progress >= 0.12 && progress <= 0.88) {
        showCyclone = true;
        props.lightningLight.intensity = 1.35 + crackle * 0.55;
        props.runesMat.emissiveIntensity = 2.6 + crackle * 0.8;
        if (props.arcsMat) props.arcsMat.emissiveIntensity = 3.0 + crackle * 1.0;
        arcAmp = 0.034;
        arcReach = isGlb ? 0.105 : 0.18;
      } else if (!isAlt) {
        // Mjolnir Throw: surges hammer runes & trailing lightning arcs during flight & impact
        const inFlight = progress >= 0.18 && progress <= 0.78;
        const atHit = progress >= 0.38 && progress <= 0.55;
        props.lightningLight.intensity = (atHit ? 1.65 : inFlight ? 1.25 : 0.90) + crackle * 0.55;
        props.runesMat.emissiveIntensity = (atHit ? 3.2 : 2.5) + crackle * 0.8;
        if (props.arcsMat) props.arcsMat.emissiveIntensity = (atHit ? 3.6 : 2.8) + crackle * 1.0;
        arcAmp = atHit ? 0.042 : inFlight ? 0.032 : 0.022;
        arcReach = isGlb ? (atHit ? 0.125 : 0.105) : 0.18;
      } else {
        props.lightningLight.intensity = 0.80 + crackle * 0.35;
        props.runesMat.emissiveIntensity = 1.8 + crackle * 0.5;
        if (props.arcsMat) props.arcsMat.emissiveIntensity = 1.8 + crackle * 0.5;
      }
    } else if (combatState === 'victory') {
      props.lightningLight.intensity = 1.25 + 0.30 * Math.sin(t * 9.0) + crackle * 0.4;
      props.runesMat.emissiveIntensity = 2.5 + crackle * 0.6;
      if (props.arcsMat) props.arcsMat.emissiveIntensity = 2.6 + crackle * 0.8;
      arcAmp = 0.028;
    } else if (combatState === 'ko') {
      props.lightningLight.intensity = 0.08;
      props.runesMat.emissiveIntensity = 0.25;
      if (props.arcsMat) props.arcsMat.emissiveIntensity = 0.15;
      arcAmp = 0.004;
    } else {
      props.lightningLight.intensity = 0.50 + 0.12 * Math.sin(t * 5.0) + crackle * 0.15;
      props.runesMat.emissiveIntensity = 1.4 + 0.30 * Math.sin(t * 5.0);
      if (props.arcsMat) props.arcsMat.emissiveIntensity = 1.6 + 0.40 * Math.sin(t * 7.0) + crackle * 0.3;
    }

    // Update jagged live crackling electric filaments tightly around Mjolnir head
    const headBaseY = isGlb ? 0.0 : 0.24;
    props.filaments.forEach((bolt, i) => {
      const ang = t * (5.0 + i * 1.8) + bolt.seedOffset;
      const start = new THREE.Vector3(Math.cos(ang) * arcReach * 0.55, headBaseY - 0.02, Math.sin(ang) * arcReach * 0.55);
      const end = new THREE.Vector3(-Math.cos(ang + 0.9) * arcReach, headBaseY + 0.05, -Math.sin(ang + 0.9) * arcReach);
      updateFilamentJagged(bolt.positions, start, end, arcAmp, t, bolt.seedOffset);
      (bolt.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      bolt.material.opacity = combatState === 'ko' ? 0.08 : (0.55 + 0.40 * Math.abs(Math.sin(t * 19.0 + i * 2.1)));
    });

    // Sleek Vortex Cyclone swirl ribbons centered directly on Mjolnir's hammer head
    props.cycloneMat.opacity = showCyclone ? 0.62 + 0.22 * Math.sin(t * 28.0) : 0.0;
    props.cycloneRings.forEach((ring, idx) => {
      ring.visible = showCyclone;
      if (showCyclone) {
        ring.rotation.z = t * (22.0 + idx * 6.0) * (idx % 2 === 0 ? 1 : -1);
        ring.scale.setScalar(0.95 + 0.12 * Math.sin(t * 16.0 + idx));
      }
    });

    // Skyward Thunderstrike jagged lightning bolt locked strictly to Mjolnir's raised crown + direct opponent strike
    props.skyBoltGroup.visible = showSkyBolt;
    props.oppBoltGroup.visible = false;
    if (showSkyBolt) {
      const mjWorld = new THREE.Vector3();
      if (fighter?.group) {
        fighter.group.updateMatrixWorld(true);
        props.mjolnirNode.getWorldPosition(mjWorld);
        fighter.group.worldToLocal(mjWorld);
      } else {
        const facing = fighter.facingSign || 1;
        mjWorld.set(facing * 0.12, 1.98, -0.25);
      }
      props.skyBoltGroup.position.set(mjWorld.x, mjWorld.y, mjWorld.z);
      props.skyBoltGroup.rotation.y = Math.sin(t * 48.0) * 0.65;
      const boltPulse = 0.68 + 0.32 * Math.sin(t * 64.0);
      props.skyBoltMat.opacity = boltPulse;
      props.skyBoltCore.scale.set(0.85 + 0.35 * boltPulse, 1.0, 0.85 + 0.35 * boltPulse);
      updateFilamentJagged(
        props.skyBoltPositions,
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 1.95, 0),
        0.13,
        t * 1.6,
        1.7
      );
      (props.skyBoltLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // In live arena matches, strike opponent cleanly with direct descending lightning bolt centered on chest/head!
      if (fighter?.opponent && fighter?.group && progress >= 0.42) {
        const oppCenter = new THREE.Vector3();
        fighter.opponent.group?.updateMatrixWorld(true);
        if (fighter.opponent.bones?.chest) {
          fighter.opponent.bones.chest.getWorldPosition(oppCenter);
        } else {
          fighter.opponent.getChestWorldPosition?.(oppCenter) ?? oppCenter.copy(fighter.opponent.group.position);
        }
        fighter.group.worldToLocal(oppCenter);
        props.oppBoltGroup.visible = true;
        props.oppBoltGroup.position.set(oppCenter.x, Math.max(0.05, oppCenter.y - 0.15), oppCenter.z);
        props.oppBoltGroup.rotation.y = Math.cos(t * 53.0) * 0.4;
        updateFilamentJagged(
          props.oppBoltPositions,
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 2.45, 0),
          0.12,
          t * 1.8,
          4.2
        );
        (props.oppBoltLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }
  },

  /**
   * Jab A: Mjolnir Forward Strike
   */
  playJabA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.35);

    rotateBoneCharSpace(bones.spine, 0.08 * f, 0.16 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.10 * f, 0.22 * f, 0);
    rotateBoneCharSpace(bones.head, -0.04 * f, -0.24 * f, 0);

    // Right Arm: Drives Mjolnir straight forward into opponent, flared clear of torso
    rotateBoneCharSpace(bones.shoulderR, 0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.45 * f, 0, -0.14 * f);
    rotateBoneCharSpace(bones.forearmR, -0.15 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0.15 * f, 0, 0);
    applyHandPose(bones, 'R', 'grip');

    // Left Arm: Guard
    rotateBoneCharSpace(bones.shoulderL, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -0.45 * f, 0, 0.18 * f);
    rotateBoneCharSpace(bones.forearmL, -1.05 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.16 * f, 0, -0.06);
    rotateBoneCharSpace(bones.shinR, 0.18 * f, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.22 * f, 0, 0.06);
    rotateBoneCharSpace(bones.shinL, 0.22 * f, 0, 0);

    return { verticalBob: -0.02 * f, pitchTilt: 0.04 * f, lungeScale: 0.75 };
  },

  /**
   * Jab B: Horizontal Hammer Sweep
   */
  playJabB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.36);

    rotateBoneCharSpace(bones.hips, 0, 0.24 * f, 0);
    rotateBoneCharSpace(bones.spine, 0.06 * f, 0.34 * f, 0);
    rotateBoneCharSpace(bones.chest, 0.08 * f, 0.42 * f, 0);
    rotateBoneCharSpace(bones.head, -0.04 * f, -0.36 * f, 0);

    // Right Arm: Wide horizontal hammer sweep clear of chest
    rotateBoneCharSpace(bones.shoulderR, 0.06 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -1.25 * f, 0.35 * f, -0.38 * f);
    rotateBoneCharSpace(bones.forearmR, -0.25 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, -0.25 * f);
    applyHandPose(bones, 'R', 'grip');

    // Left Arm: Counter-balance guard
    rotateBoneCharSpace(bones.shoulderL, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -0.35 * f, 0, 0.24 * f);
    rotateBoneCharSpace(bones.forearmL, -0.95 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.14 * f, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.18 * f, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.18 * f, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.20 * f, 0, 0);

    return { verticalBob: -0.02 * f, rotationSway: 0.12 * f, lungeScale: 0.78 };
  },

  /**
   * Kick A: Mjolnir Throw & Boomerang Return (Fallback procedural animation when GLB not loaded)
   */
  playKickA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup: w, impact: s } = getLinearSlamCurve(progress, 0.22, 0.45, 0.78);

    rotateBoneCharSpace(bones.hips, 0.04 * s, -0.35 * w + 0.38 * s, 0);
    rotateBoneCharSpace(bones.spine, 0.06 * s, -0.38 * w + 0.42 * s, 0);
    rotateBoneCharSpace(bones.chest, 0.08 * s, -0.45 * w + 0.48 * s, 0);
    rotateBoneCharSpace(bones.head, -0.04 * s, 0.30 * w - 0.32 * s, 0);

    // Right Arm: Winds far back -> whips forward release & open-palm summon -> catches returning Mjolnir
    rotateBoneCharSpace(bones.shoulderR, 0.10 * s, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, 0.65 * w - 1.55 * s, 0, -0.25 * w - 0.14 * s);
    rotateBoneCharSpace(bones.forearmR, -0.45 * w - 0.12 * s, 0, 0);
    rotateBoneCharSpace(bones.handR, 0.15 * s, 0, 0);
    applyHandPose(bones, 'R', progress >= 0.24 && progress <= 0.72 ? 'open' : 'grip');

    rotateBoneCharSpace(bones.upperArmL, -0.45 * (w + s), 0, 0.22);
    rotateBoneCharSpace(bones.forearmL, -0.95 * (w + s), 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.20 * s, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.20 * s, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.26 * s, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.28 * s, 0, 0);

    return { verticalBob: -0.02 * s, rotationSway: -0.18 * w + 0.20 * s, lungeScale: 0.40 };
  },

  /**
   * Kick B: Mjolnir Vortex Spin (Overhead propeller spin + airborne leap)
   */
  playKickB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearAttackCurve(progress, 0.45);
    const spinAngle = progress * Math.PI * 8;
    const sway = getLinearTriangleWave(progress * 2);

    rotateBoneCharSpace(bones.spine, -0.08 * f, 0.12 * sway, 0);
    rotateBoneCharSpace(bones.chest, -0.10 * f, 0.16 * sway, 0);
    rotateBoneCharSpace(bones.head, 0.12 * f, 0, 0);

    // Right Arm: Raised high overhead spinning Mjolnir clear of head
    rotateBoneCharSpace(bones.shoulderR, 0.10 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -2.65 * f, 0, -0.24 * f);
    rotateBoneCharSpace(bones.forearmR, -0.20 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, spinAngle, 0);
    applyHandPose(bones, 'R', 'grip');

    // Left Arm: Stabilizing guard
    rotateBoneCharSpace(bones.upperArmL, -0.45 * f, 0, 0.28 * f);
    rotateBoneCharSpace(bones.forearmL, -0.85 * f, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    const leap = getLinearAttackCurve(progress, 0.5);
    rotateBoneCharSpace(bones.thighR, -0.45 * leap, 0, -0.15 * leap);
    rotateBoneCharSpace(bones.shinR, 0.65 * leap, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.40 * leap, 0, 0.15 * leap);
    rotateBoneCharSpace(bones.shinL, 0.60 * leap, 0, 0);

    return { verticalBob: 0.28 * leap, pitchTilt: -0.06 * leap, lungeScale: 0.82 };
  },

  /**
   * Heavy A: Lightning Ground-Breaker (Overhead windup -> downward slam -> recovery)
   */
  playHeavyA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.38, 0.52, 0.72);

    rotateBoneCharSpace(bones.spine, -0.24 * windup + 0.46 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.28 * windup + 0.38 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.20 * windup - 0.30 * impact, 0, 0);

    rotateBoneCharSpace(bones.shoulderR, 0.10 * windup + 0.12 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -2.50 * windup - 0.95 * impact, 0.20 * windup, -0.32 * windup - 0.22 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.40 * windup - 0.25 * impact, 0, 0);
    rotateBoneCharSpace(bones.handR, 0.25 * impact, 0, 0);
    applyHandPose(bones, 'R', 'grip');

    rotateBoneCharSpace(bones.shoulderL, 0.10 * windup + 0.12 * impact, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -2.40 * windup - 0.85 * impact, -0.20 * windup, 0.32 * windup + 0.22 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.40 * windup - 0.25 * impact, 0, 0);
    rotateBoneCharSpace(bones.handL, 0.25 * impact, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, -0.32 * windup - 0.55 * impact, 0, -0.10 * windup - 0.18 * impact);
    rotateBoneCharSpace(bones.shinR, 0.54 * windup + 0.85 * impact, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.22 * impact, 0, 0);

    rotateBoneCharSpace(bones.thighL, -0.32 * windup + 0.24 * impact, 0, 0.10 * windup + 0.18 * impact);
    rotateBoneCharSpace(bones.shinL, 0.54 * windup + 0.75 * impact, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.18 * impact, 0, 0);

    return {
      verticalBob: 0.34 * windup - 0.05 * impact,
      pitchTilt: -0.12 * windup + 0.20 * impact,
      lungeScale: 0.88,
    };
  },

  /**
   * Heavy B: Skyward Thunderstrike (Right arm raises Mjolnir straight up to summon lightning)
   */
  playHeavyB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const f = getLinearHoldCurve(progress, 0.28, 0.74);

    rotateBoneCharSpace(bones.spine, -0.18 * f, 0.06 * f, 0);
    rotateBoneCharSpace(bones.chest, -0.24 * f, 0.08 * f, 0);
    rotateBoneCharSpace(bones.head, -0.32 * f, 0.06 * f, 0);

    rotateBoneCharSpace(bones.shoulderR, 0.12 * f, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -2.80 * f, 0, -0.22 * f);
    rotateBoneCharSpace(bones.forearmR, -0.08 * f, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'grip');

    rotateBoneCharSpace(bones.shoulderL, 0, 0, 0);
    rotateBoneCharSpace(bones.upperArmL, 0.25 * f, 0, 0.28 * f);
    rotateBoneCharSpace(bones.forearmL, -0.85 * f, 0, 0);
    rotateBoneCharSpace(bones.handL, 0, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, -0.18 * f, 0, -0.22 * f);
    rotateBoneCharSpace(bones.shinR, 0.28 * f, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.10 * f, 0, 0);

    rotateBoneCharSpace(bones.thighL, -0.18 * f, 0, 0.22 * f);
    rotateBoneCharSpace(bones.shinL, 0.28 * f, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.10 * f, 0, 0);

    return { verticalBob: 0.12 * f, pitchTilt: -0.08 * f, lungeScale: 0.80 };
  },

  /**
   * Weapon A: Bifrost Thunder Leap Slam
   */
  playWeaponA: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup, impact } = getLinearSlamCurve(progress, 0.36, 0.50, 0.72);

    rotateBoneCharSpace(bones.spine, -0.26 * windup + 0.48 * impact, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.30 * windup + 0.42 * impact, 0, 0);
    rotateBoneCharSpace(bones.head, 0.22 * windup - 0.32 * impact, 0, 0);

    rotateBoneCharSpace(bones.shoulderR, 0.12 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -2.65 * windup - 1.15 * impact, 0.15 * windup, -0.34 * windup - 0.24 * impact);
    rotateBoneCharSpace(bones.forearmR, -0.35 * windup - 0.20 * impact, 0, 0);
    rotateBoneCharSpace(bones.handR, 0.25 * impact, 0, 0);
    applyHandPose(bones, 'R', 'grip');

    rotateBoneCharSpace(bones.shoulderL, 0.12 * (windup + impact), 0, 0);
    rotateBoneCharSpace(bones.upperArmL, -2.45 * windup - 0.95 * impact, -0.15 * windup, 0.34 * windup + 0.24 * impact);
    rotateBoneCharSpace(bones.forearmL, -0.35 * windup - 0.25 * impact, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, -0.38 * windup - 0.52 * impact, 0, -0.16);
    rotateBoneCharSpace(bones.shinR, 0.62 * windup + 0.82 * impact, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.38 * windup + 0.26 * impact, 0, 0.16);
    rotateBoneCharSpace(bones.shinL, 0.62 * windup + 0.72 * impact, 0, 0);

    return {
      verticalBob: 0.48 * windup - 0.06 * impact,
      pitchTilt: -0.16 * windup + 0.24 * impact,
      lungeScale: 0.95,
    };
  },

  /**
   * Weapon B: Mjolnir Cyclone Strike
   */
  playWeaponB: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const { windup: w, impact: s } = getLinearSlamCurve(progress, 0.34, 0.48, 0.72);

    rotateBoneCharSpace(bones.spine, 0.06 * w + 0.14 * s, -0.38 * w + 0.42 * s, 0);
    rotateBoneCharSpace(bones.chest, 0.08 * w + 0.18 * s, -0.46 * w + 0.52 * s, 0);
    rotateBoneCharSpace(bones.head, -0.04 * s, 0.32 * w - 0.38 * s, 0);

    rotateBoneCharSpace(bones.shoulderR, 0.10 * s, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.85 * w - 1.45 * s, -0.45 * w + 0.45 * s, -0.45 * w - 0.32 * s);
    rotateBoneCharSpace(bones.forearmR, -0.45 * w - 0.15 * s, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, -0.25 * s);
    applyHandPose(bones, 'R', 'grip');

    rotateBoneCharSpace(bones.upperArmL, -0.45 * w + 0.25 * s, 0, 0.28 * (w + s));
    rotateBoneCharSpace(bones.forearmL, -0.85 * (w + s), 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.18 * s, 0, -0.12);
    rotateBoneCharSpace(bones.shinR, 0.22 * s, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.24 * s, 0, 0.12);
    rotateBoneCharSpace(bones.shinL, 0.26 * s, 0, 0);

    return {
      verticalBob: 0.18 * (w + s * 0.5),
      rotationSway: -0.24 * w + 0.32 * s,
      lungeScale: 0.92,
    };
  },

  playHitLight: (bones: HeroBones, progress: number, _facingSign: number): HeroMotionState => {
    const ht = getLinearAttackCurve(progress, 0.45);
    rotateBoneCharSpace(bones.head, -0.14 * ht, 0, 0);
    rotateBoneCharSpace(bones.neck, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.12 * ht, 0, 0);
    rotateBoneCharSpace(bones.spine, -0.08 * ht, 0, 0);
    rotateBoneCharSpace(bones.upperArmR, -0.35 - 0.25 * ht, 0, -0.20 - 0.12 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.75 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'R', 'grip');
    rotateBoneCharSpace(bones.upperArmL, -0.45 - 0.25 * ht, 0, 0.18 + 0.12 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.85 - 0.25 * ht, 0, 0);
    applyHandPose(bones, 'L', 'fist');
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
    rotateBoneCharSpace(bones.upperArmR, -0.30 - 0.35 * ht, 0, -0.24 - 0.18 * ht);
    rotateBoneCharSpace(bones.forearmR, -0.65 - 0.30 * ht, 0, 0);
    applyHandPose(bones, 'R', 'grip');
    rotateBoneCharSpace(bones.upperArmL, -0.35 - 0.35 * ht, 0, 0.22 + 0.18 * ht);
    rotateBoneCharSpace(bones.forearmL, -0.70 - 0.30 * ht, 0, 0);
    applyHandPose(bones, 'L', 'fist');
    rotateBoneCharSpace(bones.thighR, 0.16 * ht, 0, -0.08);
    rotateBoneCharSpace(bones.shinR, 0.22 * ht, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.14 * ht, 0, 0.08);
    rotateBoneCharSpace(bones.shinL, 0.18 * ht, 0, 0);
    return { verticalBob: -0.04 * ht, pitchTilt: -0.14 * ht, lungeScale: -0.70 * ht };
  },

  playVictory: (bones: HeroBones, elapsedTotal: number, _facingSign: number): HeroMotionState => {
    const pulse = getLinearTriangleWave((elapsedTotal * 1.8) / (Math.PI * 2));
    rotateBoneCharSpace(bones.spine, -0.06, 0, 0);
    rotateBoneCharSpace(bones.chest, -0.10, 0, 0);
    rotateBoneCharSpace(bones.head, -0.14, 0, 0);

    // Mjolnir raised skyward summoning Asgardian thunder
    rotateBoneCharSpace(bones.upperArmR, -2.65, 0, -0.24);
    rotateBoneCharSpace(bones.forearmR, -0.15, 0, 0);
    rotateBoneCharSpace(bones.handR, 0, 0, 0);
    applyHandPose(bones, 'R', 'grip');

    rotateBoneCharSpace(bones.upperArmL, 0.15, 0, 0.28);
    rotateBoneCharSpace(bones.forearmL, -0.85, 0, 0);
    applyHandPose(bones, 'L', 'fist');

    rotateBoneCharSpace(bones.thighR, 0.08, 0, -0.10);
    rotateBoneCharSpace(bones.shinR, 0.10, 0, 0);
    rotateBoneCharSpace(bones.footR, -0.04, 0, 0);
    rotateBoneCharSpace(bones.thighL, -0.10, 0, 0.10);
    rotateBoneCharSpace(bones.shinL, 0.12, 0, 0);
    rotateBoneCharSpace(bones.footL, -0.04, 0, 0);

    return { verticalBob: 0.02 + pulse * 0.015 };
  },
};

export default thorDefinition;
