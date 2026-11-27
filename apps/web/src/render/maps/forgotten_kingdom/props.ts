import * as THREE from 'three';
import type { ArenaMaterialLibrary } from './materials';
import { createFlameMaterial } from './shaders';

export interface AnimatedPropHandles {
  bellPivot: THREE.Group;
  bellHitMesh: THREE.Object3D;
  bannerMeshes: { mesh: THREE.Mesh; basePositions: Float32Array; phase: number }[];
  flameMaterials: THREE.ShaderMaterial[];
  emberSystems: { points: THREE.Points; seeds: Float32Array; originY: number }[];
  crystalMotes: THREE.Points;
  crystalLight: THREE.PointLight;
  brazierLights: THREE.PointLight[];
  disposables: { dispose: () => void }[];
}

function addShadowMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  rot?: [number, number, number],
  cast = true,
  receive = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/**
 * Key Asset 1: Carved Ancient Pillar (multi-tiered base, shaft, decorative collars, stepped capital)
 */
export function createCarvedPillar(
  mats: ArenaMaterialLibrary,
  height = 5.8,
  width = 1.05,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CarvedPillar';

  // Bottom plinth + stepped chamfered base
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.48, 0.42, width * 1.48), mats.templeStoneDark, [0, 0.21, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.28, 0.32, width * 1.28), mats.templeStone, [0, 0.58, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.12, 0.2, width * 1.12), mats.templeStoneDark, [0, 0.84, 0]);

  // Main carved shaft with recessed relief ribs
  const shaftH = height - 1.85;
  const shaftMid = 0.94 + shaftH * 0.5;
  addShadowMesh(group, new THREE.BoxGeometry(width, shaftH, width), mats.templeStone, [0, shaftMid, 0]);
  // Corner pilasters for strong architectural silhouette
  const cornerOff = width * 0.42;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addShadowMesh(
        group,
        new THREE.BoxGeometry(width * 0.22, shaftH * 0.94, width * 0.22),
        mats.templeStoneDark,
        [sx * cornerOff, shaftMid, sz * cornerOff],
      );
    }
  }
  // Mid-shaft bronze-trimmed carved collar ring
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.14, 0.22, width * 1.14), mats.templeStoneDark, [0, shaftMid, 0]);

  // Ornate stepped capital + abacus crown
  const capBase = 0.94 + shaftH;
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.18, 0.22, width * 1.18), mats.templeStone, [0, capBase + 0.11, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.38, 0.28, width * 1.38), mats.templeStoneDark, [0, capBase + 0.36, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(width * 1.56, 0.34, width * 1.56), mats.templeStone, [0, capBase + 0.67, 0]);

  return group;
}

/**
 * Key Asset 2: Carved Stone Archway (twin piers, stone voussoir curve, projecting keystone)
 */
export function createStoneArch(
  mats: ArenaMaterialLibrary,
  span = 3.2,
  height = 5.4,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'StoneArch';

  const halfSpan = span * 0.5;
  const pierH = height - span * 0.45;
  const leftPier = createCarvedPillar(mats, pierH, 0.85);
  leftPier.position.set(-halfSpan, 0, 0);
  group.add(leftPier);

  const rightPier = createCarvedPillar(mats, pierH, 0.85);
  rightPier.position.set(halfSpan, 0, 0);
  group.add(rightPier);

  // Voussoir wedge blocks forming the semicircular stone arch
  const archCenterY = pierH - 0.25;
  const archRadius = halfSpan;
  const segments = 9;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI;
    const isKeystone = i === Math.floor(segments / 2);
    const vx = Math.cos(theta) * archRadius;
    const vy = archCenterY + Math.sin(theta) * archRadius;
    const w = isKeystone ? 0.68 : 0.56;
    const h = isKeystone ? 0.86 : 0.66;
    const d = isKeystone ? 1.12 : 0.96;
    addShadowMesh(
      group,
      new THREE.BoxGeometry(w, h, d),
      isKeystone ? mats.templeStoneDark : mats.templeStone,
      [vx, vy, 0],
      [0, 0, theta - Math.PI * 0.5],
    );
  }

  // Upper horizontal broken cornice lintel across arch top
  addShadowMesh(
    group,
    new THREE.BoxGeometry(span + 1.6, 0.52, 1.18),
    mats.templeStone,
    [0, archCenterY + archRadius + 0.48, 0],
  );

  return group;
}

interface LoftStation {
  pos: THREE.Vector3;
  rx: number; // width along local right (+Z for spine)
  ry: number; // height along local up
  flattenBottom?: number; // 0..1 flattens lower hemisphere (e.g. belly/forearm resting on stone)
  ridgeTop?: number; // subtle dorsal ridge accent
}

/**
 * Builds a smooth, outward-oriented, UV-mapped lofted BufferGeometry along a sequence of
 * elliptical anatomical cross-sections (used for continuous feline torso, muscular legs & curved mane waves).
 */
function createAnatomicalLoft(
  stations: LoftStation[],
  radialSegs = 16,
  uRepeat = 2.0,
  vRepeat = 1.5,
  referenceSide = new THREE.Vector3(0, 0, 1),
): THREE.BufferGeometry {
  const S = stations.length;
  const ringStride = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < S; i++) {
    const prev = stations[Math.max(0, i - 1)].pos;
    const next = stations[Math.min(S - 1, i + 1)].pos;
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();

    // Build stable orthonormal frame (right, up) perpendicular to tangent
    let right = referenceSide.clone().addScaledVector(tangent, -referenceSide.dot(tangent));
    if (right.lengthSq() < 1e-5) {
      right = new THREE.Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x);
    }
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const st = stations[i];
    const u = (i / (S - 1)) * uRepeat;

    for (let j = 0; j <= radialSegs; j++) {
      const frac = j / radialSegs;
      const theta = frac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let localR = cosT * st.rx;
      let localU = sinT * st.ry;
      if (st.flattenBottom && sinT < 0) {
        localU *= 1 - st.flattenBottom * Math.abs(sinT);
      }
      if (st.ridgeTop && sinT > 0.35) {
        localU += st.ridgeTop * Math.pow((sinT - 0.35) / 0.65, 2);
        localR *= 1 - 0.14 * ((sinT - 0.35) / 0.65);
      }

      const vx = st.pos.x + right.x * localR + up.x * localU;
      const vy = st.pos.y + right.y * localR + up.y * localU;
      const vz = st.pos.z + right.z * localR + up.z * localU;
      positions.push(vx, vy, vz);
      uvs.push(u, frac * vRepeat);
    }
  }

  for (let i = 0; i < S - 1; i++) {
    const rowA = i * ringStride;
    const rowB = (i + 1) * ringStride;
    for (let j = 0; j < radialSegs; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Start cap (pointing -tangent)
  const startCenterIdx = positions.length / 3;
  positions.push(stations[0].pos.x, stations[0].pos.y, stations[0].pos.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startCenterIdx, j + 1, j);
  }

  // End cap (pointing +tangent)
  const endCenterIdx = positions.length / 3;
  const lastRow = (S - 1) * ringStride;
  positions.push(stations[S - 1].pos.x, stations[S - 1].pos.y, stations[S - 1].pos.z);
  uvs.push(uRepeat, 0.5);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(endCenterIdx, lastRow + j, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a single sculpted, gently curved & ridged flame-lock stone hair wave for the lion's mane.
 * Extends from local origin along -X (swept backward) with an organic S-wave taper.
 */
function createCarvedManeWaveGeometry(length = 0.72, width = 0.16, arch = 0.12): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { pos: new THREE.Vector3(0.04, 0.0, 0.0), rx: width * 0.45, ry: width * 0.34, ridgeTop: 0.015 },
    { pos: new THREE.Vector3(-length * 0.18, arch * 0.65, 0.0), rx: width * 0.96, ry: width * 0.62, ridgeTop: 0.032 },
    { pos: new THREE.Vector3(-length * 0.46, arch * 0.95, 0.0), rx: width * 0.88, ry: width * 0.54, ridgeTop: 0.028 },
    { pos: new THREE.Vector3(-length * 0.74, arch * 0.42, 0.0), rx: width * 0.52, ry: width * 0.34, ridgeTop: 0.018 },
    { pos: new THREE.Vector3(-length, -arch * 0.18, 0.0), rx: 0.014, ry: 0.012 },
  ];
  return createAnatomicalLoft(stations, 8, 1.0, 0.8);
}

/**
 * Key Asset 4: Realistic Sculpted Guardian Lion Statue on Stepped Stone Pedestal (Views A, B, D)
 */
export function createGuardianLion(mats: ArenaMaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'GuardianLionStatue';

  // 3-tier carved stepped stone pedestal with cornice bevels
  addShadowMesh(group, new THREE.BoxGeometry(4.48, 0.44, 3.22), mats.templeStoneDark, [0, 0.22, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(3.96, 0.44, 2.76), mats.templeStone, [0, 0.66, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(3.46, 0.54, 2.34), mats.templeStoneDark, [0, 1.15, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(3.6, 0.12, 2.48), mats.lionManeStone, [0, 1.44, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(3.5, 0.06, 2.4), mats.antiqueBronze, [0, 1.52, 0], undefined, false, true);

  // Sculpted monolithic Guardian Lion resting flush on pedestal top (y = 1.54), facing +X toward center
  const lion = new THREE.Group();
  lion.position.set(-0.14, 1.54, 0);
  group.add(lion);

  // Carved monolithic stone plinth slab directly beneath paws & haunches (top at y = 0.20)
  addShadowMesh(lion, new THREE.BoxGeometry(3.18, 0.2, 1.76), mats.lionManeStone, [0.16, 0.1, 0]);

  // --- 1. CONTINUOUS SCULPTED FELINE BODY (Single seamless lofted torso from tail-base to upper neck) ---
  const torsoGeo = createAnatomicalLoft(
    [
      { pos: new THREE.Vector3(-1.14, 0.56, 0), rx: 0.16, ry: 0.16 },
      { pos: new THREE.Vector3(-0.92, 0.78, 0), rx: 0.42, ry: 0.44, flattenBottom: 0.22 },
      { pos: new THREE.Vector3(-0.62, 0.84, 0), rx: 0.45, ry: 0.46, flattenBottom: 0.34, ridgeTop: 0.04 },
      { pos: new THREE.Vector3(-0.22, 0.80, 0), rx: 0.35, ry: 0.36, flattenBottom: 0.28, ridgeTop: 0.03 }, // Pinched lion waist
      { pos: new THREE.Vector3(0.22, 0.96, 0), rx: 0.46, ry: 0.48, flattenBottom: 0.2, ridgeTop: 0.05 }, // Ribcage
      { pos: new THREE.Vector3(0.58, 1.22, 0), rx: 0.50, ry: 0.54, flattenBottom: 0.12, ridgeTop: 0.06 }, // Broad chest & withers
      { pos: new THREE.Vector3(0.86, 1.52, 0), rx: 0.38, ry: 0.42 }, // Muscular arched neck
      { pos: new THREE.Vector3(1.12, 1.78, 0), rx: 0.31, ry: 0.31 }, // Upper neck meeting cranium
    ],
    20,
    2.4,
    1.8,
  );
  addShadowMesh(lion, torsoGeo, mats.lionStone, [0, 0, 0]);

  // --- 2. SCULPTED FOLDED HINDQUARTERS (Seamless lofted haunch -> thigh -> tucked hock -> rear paw) ---
  for (const side of [-1, 1]) {
    const zBase = side * 0.42;
    const hindLegGeo = createAnatomicalLoft(
      [
        { pos: new THREE.Vector3(-0.78, 0.86, zBase * 0.76), rx: 0.24, ry: 0.36 }, // Upper glute/pelvis blend
        { pos: new THREE.Vector3(-0.76, 0.62, zBase * 1.06), rx: 0.25, ry: 0.38 }, // Bulging folded thigh
        { pos: new THREE.Vector3(-0.92, 0.36, zBase * 1.18), rx: 0.17, ry: 0.19, flattenBottom: 0.3 }, // Hock / ankle bend
        { pos: new THREE.Vector3(-0.56, 0.29, zBase * 1.24), rx: 0.13, ry: 0.13, flattenBottom: 0.35 }, // Lower metatarsal
        { pos: new THREE.Vector3(-0.24, 0.27, zBase * 1.24), rx: 0.16, ry: 0.11, flattenBottom: 0.42 }, // Tucked rear paw
      ],
      12,
      1.6,
      1.0,
    );
    addShadowMesh(lion, hindLegGeo, mats.lionStone, [0, 0, 0]);

    // 3 carved rear paw toes
    for (let toe = -1; toe <= 1; toe++) {
      addShadowMesh(
        lion,
        new THREE.CapsuleGeometry(0.045, 0.09, 5, 8),
        mats.lionManeStone,
        [-0.12, 0.24, zBase * 1.24 + toe * 0.068],
        [0, 0, Math.PI * 0.46],
      );
    }
  }

  // --- 3. CONTINUOUS SCULPTED FORELEG MUSCULATURE & CARVED 4-TOE PAWS ---
  for (const side of [-1, 1]) {
    const zPos = side * 0.44;
    const foreLegGeo = createAnatomicalLoft(
      [
        { pos: new THREE.Vector3(0.56, 1.32, zPos * 0.78), rx: 0.24, ry: 0.28 }, // Shoulder blade blend
        { pos: new THREE.Vector3(0.64, 0.96, zPos * 0.98), rx: 0.22, ry: 0.24 }, // Muscular deltoid/bicep
        { pos: new THREE.Vector3(0.56, 0.48, zPos * 1.02), rx: 0.19, ry: 0.20, flattenBottom: 0.3 }, // Grounded elbow
        { pos: new THREE.Vector3(0.86, 0.35, zPos * 0.98), rx: 0.17, ry: 0.15, flattenBottom: 0.38 }, // Strong forearm
        { pos: new THREE.Vector3(1.26, 0.32, zPos * 0.94), rx: 0.15, ry: 0.13, flattenBottom: 0.4 }, // Tapered wrist
        { pos: new THREE.Vector3(1.48, 0.30, zPos * 0.95), rx: 0.22, ry: 0.13, flattenBottom: 0.45 }, // Broad lion paw
      ],
      14,
      1.8,
      1.1,
    );
    addShadowMesh(lion, foreLegGeo, mats.lionStone, [0, 0, 0]);

    // 4 distinct arched carved toes + recessed dark claw tips per paw
    const toeOffsets = [-0.132, -0.044, 0.044, 0.132];
    toeOffsets.forEach((tz, idx) => {
      const forwardReach = idx === 1 || idx === 2 ? 0.055 : 0.0;
      const toe = addShadowMesh(
        lion,
        new THREE.CapsuleGeometry(0.05, 0.14, 6, 8),
        mats.lionStone,
        [1.62 + forwardReach, 0.27, zPos * 0.95 + tz],
        [0, 0, Math.PI * 0.44],
      );
      toe.scale.set(0.92, 1.0, 0.95);
      addShadowMesh(
        lion,
        new THREE.ConeGeometry(0.024, 0.075, 6),
        mats.lionCreviceStone,
        [1.72 + forwardReach, 0.23, zPos * 0.95 + tz],
        [0, 0, -Math.PI * 0.62],
      );
    });
  }

  // --- 4. SWEPT-BACK SCULPTED CARVED STONE MANE (Layered flame-waves, NEVER covering the face!) ---
  // Compact sculpted inner mane neck-collar strictly BEHIND the face plane (x <= 1.16)
  const maneCollarGeo = createAnatomicalLoft(
    [
      { pos: new THREE.Vector3(0.32, 1.38, 0), rx: 0.46, ry: 0.42, ridgeTop: 0.08 },
      { pos: new THREE.Vector3(0.68, 1.54, 0), rx: 0.56, ry: 0.58, ridgeTop: 0.1 },
      { pos: new THREE.Vector3(0.98, 1.72, 0), rx: 0.48, ry: 0.52, ridgeTop: 0.06 },
      { pos: new THREE.Vector3(1.16, 1.84, 0), rx: 0.34, ry: 0.36 },
    ],
    16,
    1.8,
    1.4,
  );
  addShadowMesh(lion, maneCollarGeo, mats.lionManeStone, [0, 0, 0]);

  const maneWaveSmall = createCarvedManeWaveGeometry(0.62, 0.135, 0.1);
  const maneWaveLarge = createCarvedManeWaveGeometry(0.86, 0.17, 0.13);
  const maneWaveChest = createCarvedManeWaveGeometry(0.76, 0.16, 0.08);

  // Tier A: Face-Framing Swept-Back Crown & Cheek Ruff (18 sculpted waves fanning backward behind cheekbones & brow)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    // Leave subtle space around the ears (top-side) so ears peek cleanly out of the crown
    const isEarGap = cosA > 0.52 && Math.abs(sinA) > 0.45 && Math.abs(sinA) < 0.78;
    const mat = i % 2 === 0 ? mats.lionManeStone : mats.lionStone;
    const lock = new THREE.Mesh(maneWaveSmall, mat);
    lock.position.set(
      1.18 - Math.abs(sinA) * 0.06,
      1.86 + cosA * 0.36,
      sinA * 0.35,
    );
    // Point primarily backward (-X, local default) and flare gracefully outward along radial normal
    lock.rotation.set(
      sinA * 0.35,
      sinA * 0.42,
      -cosA * 0.34 - 0.08,
    );
    const s = isEarGap ? 0.72 : 1.0 + (i % 3) * 0.08;
    lock.scale.set(s, s, s);
    lock.castShadow = true;
    lock.receiveShadow = true;
    lion.add(lock);
  }

  // Tier B: Heavy Sweeping Mid-Neck & Shoulder Mantle (20 bold overlapping stone locks cascading over shoulders)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + 0.15;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const mat = i % 3 === 0 ? mats.lionStone : mats.lionManeStone;
    const lock = new THREE.Mesh(maneWaveLarge, mat);
    lock.position.set(
      0.92 + cosA * 0.08,
      1.66 + cosA * 0.48,
      sinA * 0.48,
    );
    lock.rotation.set(
      sinA * 0.28,
      sinA * 0.32,
      -cosA * 0.24 - 0.16,
    );
    const lenScale = 0.96 + (i % 2) * 0.16;
    lock.scale.set(lenScale, 1.0, 1.0);
    lock.castShadow = true;
    lock.receiveShadow = true;
    lion.add(lock);
  }

  // Tier C: Trailing Dorsal Crest & Flowing Chest Waterfall Locks
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = (i % 3) - 1;
    const dorsalLock = new THREE.Mesh(maneWaveLarge, mats.lionManeStone);
    dorsalLock.position.set(0.68 - row * 0.22, 2.02 - row * 0.18 - Math.abs(col) * 0.14, col * 0.24);
    dorsalLock.rotation.set(col * 0.18, col * 0.22, -0.34 - row * 0.08);
    dorsalLock.scale.set(0.95, 0.92, 0.95);
    dorsalLock.castShadow = true;
    lion.add(dorsalLock);
  }

  // Sculpted chest mane waterfall hanging proudly between the muscular shoulders
  for (let i = 0; i < 9; i++) {
    const t = (i - 4) / 4; // -1..+1
    const chestLock = new THREE.Mesh(maneWaveChest, i % 2 === 0 ? mats.lionManeStone : mats.lionStone);
    chestLock.position.set(1.06 - Math.abs(t) * 0.12, 1.38 - Math.abs(t) * 0.08, t * 0.34);
    // Rotate so the lock drapes downward (-Y) and slightly backward over the breastbone
    chestLock.rotation.set(0, t * 0.3, Math.PI * 0.48 - Math.abs(t) * 0.12);
    chestLock.scale.set(0.95 + (1 - Math.abs(t)) * 0.22, 0.95, 0.95);
    chestLock.castShadow = true;
    lion.add(chestLock);
  }

  // --- 5. PROUD UNOBSTRUCTED SCULPTED LION HEAD (Fully visible in profile & 3/4 view!) ---
  const head = new THREE.Group();
  head.position.set(1.28, 1.9, 0);
  head.rotation.z = 0.05; // Regal slightly lifted gaze across the arena
  lion.add(head);

  // Broad sculpted leonine cranium & sloping forehead
  const craniumGeo = createAnatomicalLoft(
    [
      { pos: new THREE.Vector3(-0.22, 0.06, 0), rx: 0.28, ry: 0.28 },
      { pos: new THREE.Vector3(-0.02, 0.10, 0), rx: 0.34, ry: 0.32, ridgeTop: 0.02 },
      { pos: new THREE.Vector3(0.18, 0.08, 0), rx: 0.27, ry: 0.25 },
      { pos: new THREE.Vector3(0.42, 0.04, 0), rx: 0.19, ry: 0.16, flattenBottom: 0.25 }, // Nasal bridge
      { pos: new THREE.Vector3(0.58, 0.01, 0), rx: 0.14, ry: 0.11, flattenBottom: 0.3 }, // Snout tip
    ],
    16,
    1.5,
    1.2,
  );
  addShadowMesh(head, craniumGeo, mats.lionStone, [0, 0, 0]);

  // Strong sculpted brow ridges, deep-set almond eyes, cheekbones & cupped rounded ears
  for (const side of [-1, 1]) {
    // High noble zygomatic cheekbone arch
    const cheek = addShadowMesh(head, new THREE.SphereGeometry(0.175, 14, 10), mats.lionStone, [0.10, -0.05, side * 0.24]);
    cheek.scale.set(1.28, 0.84, 0.78);

    // Fierce furrowed overhanging supraorbital brow ridge
    const brow = addShadowMesh(head, new THREE.CapsuleGeometry(0.068, 0.18, 6, 10), mats.lionStone, [0.22, 0.175, side * 0.155]);
    brow.rotation.set(side * 0.22, side * 0.36, Math.PI * 0.5 - 0.18);

    // Deep-set shadowed orbital eye socket + sculpted stone eyeball + upper lid rim
    addShadowMesh(head, new THREE.SphereGeometry(0.078, 10, 10), mats.lionCreviceStone, [0.215, 0.085, side * 0.175]);
    addShadowMesh(head, new THREE.SphereGeometry(0.05, 10, 10), mats.lionStone, [0.252, 0.084, side * 0.19]);
    const lid = addShadowMesh(head, new THREE.CapsuleGeometry(0.024, 0.09, 4, 8), mats.lionManeStone, [0.245, 0.12, side * 0.188]);
    lid.rotation.set(side * 0.15, side * 0.3, Math.PI * 0.5 - 0.12);

    // Cupped rounded lion ear rising visibly above the crown ruff
    const earOuter = addShadowMesh(head, new THREE.SphereGeometry(0.115, 12, 10), mats.lionStone, [-0.08, 0.34, side * 0.25]);
    earOuter.scale.set(0.62, 1.08, 0.92);
    const earHollow = addShadowMesh(head, new THREE.SphereGeometry(0.068, 8, 8), mats.lionCreviceStone, [-0.03, 0.33, side * 0.255]);
    earHollow.scale.set(0.52, 0.86, 0.76);
  }

  // Sculpted wide feline nose leather pad (inverted triangle) + carved nostrils
  const nosePad = addShadowMesh(head, new THREE.DodecahedronGeometry(0.105, 1), mats.lionCreviceStone, [0.60, 0.025, 0]);
  nosePad.scale.set(0.84, 0.72, 1.28);

  // Paired plump rounded feline whisker pads (muzzle cushions) with dark philtrum cleft
  for (const side of [-1, 1]) {
    const whiskerPad = addShadowMesh(head, new THREE.SphereGeometry(0.14, 14, 12), mats.lionStone, [0.47, -0.09, side * 0.112]);
    whiskerPad.scale.set(1.22, 0.84, 0.94);
  }
  addShadowMesh(head, new THREE.BoxGeometry(0.06, 0.11, 0.032), mats.lionCreviceStone, [0.58, -0.08, 0]);

  // Shadowed roaring mouth cavity, carved upper/lower canine fangs & powerful lower jaw
  addShadowMesh(head, new THREE.BoxGeometry(0.32, 0.13, 0.21), mats.lionCreviceStone, [0.36, -0.175, 0]);
  const lowerJaw = addShadowMesh(head, new THREE.CapsuleGeometry(0.105, 0.28, 8, 12), mats.lionStone, [0.36, -0.265, 0], [0, 0, Math.PI * 0.45]);
  lowerJaw.scale.set(0.84, 1.0, 1.18);
  const chinBeard = new THREE.Mesh(maneWaveSmall, mats.lionManeStone);
  chinBeard.position.set(0.42, -0.34, 0);
  chinBeard.rotation.set(0, 0, 0.52);
  chinBeard.scale.set(0.65, 0.75, 0.85);
  chinBeard.castShadow = true;
  head.add(chinBeard);

  for (const side of [-1, 1]) {
    // Upper & lower carved stone canine fangs inside open roaring jaws
    addShadowMesh(head, new THREE.ConeGeometry(0.022, 0.088, 6), mats.lionStone, [0.48, -0.145, side * 0.082], [0, 0, Math.PI]);
    addShadowMesh(head, new THREE.ConeGeometry(0.019, 0.068, 6), mats.lionStone, [0.45, -0.215, side * 0.072]);
  }

  // --- 6. SINUOUS SCULPTED TAIL WITH CARVED TEARDROP TUFT ---
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.12, 0.62, 0),
    new THREE.Vector3(-1.38, 0.46, 0.34),
    new THREE.Vector3(-1.26, 0.32, 0.72),
    new THREE.Vector3(-0.88, 0.42, 0.82),
    new THREE.Vector3(-0.62, 0.74, 0.74),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 22, 0.074, 10, false);
  addShadowMesh(lion, tailGeo, mats.lionStone, [0, 0, 0]);
  const tailTuft = addShadowMesh(lion, new THREE.ConeGeometry(0.13, 0.32, 10), mats.lionManeStone, [-0.56, 0.86, 0.72], [0.25, 0, -0.45]);
  tailTuft.scale.set(0.9, 1.0, 0.9);

  return group;
}

/**
 * Key Asset 3: Massive Stone Bell Portico + Hanging Antique Bronze Temple Bell + Heavy Chains (Views A, C)
 */
export function createBronzeBellPortico(
  mats: ArenaMaterialLibrary,
): { group: THREE.Group; bellPivot: THREE.Group; bellHitMesh: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'BronzeBellPortico';

  const span = 4.6;
  const colH = 6.9;

  const leftCol = createCarvedPillar(mats, colH, 1.15);
  leftCol.position.set(-span * 0.5, 0, 0);
  group.add(leftCol);

  const rightCol = createCarvedPillar(mats, colH, 1.15);
  rightCol.position.set(span * 0.5, 0, 0);
  group.add(rightCol);

  // Heavy weathered dual-tier stone lintel beam overhead
  addShadowMesh(group, new THREE.BoxGeometry(span + 2.4, 0.88, 1.65), mats.templeStone, [0, colH + 0.44, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(span + 2.85, 0.38, 1.88), mats.templeStoneDark, [0, colH + 1.02, 0]);
  // Broken top parapet blocks for ancient ruin silhouette
  addShadowMesh(group, new THREE.BoxGeometry(1.7, 0.65, 1.2), mats.templeStone, [-1.9, colH + 1.48, 0]);
  addShadowMesh(group, new THREE.BoxGeometry(2.1, 0.82, 1.25), mats.templeStone, [1.5, colH + 1.56, 0.05]);

  // Decorative bronze hanging beam & ring mount
  addShadowMesh(group, new THREE.CylinderGeometry(0.14, 0.14, span * 0.9, 12), mats.ironChain, [0, colH - 0.18, 0], [0, 0, Math.PI * 0.5]);
  addShadowMesh(group, new THREE.TorusGeometry(0.28, 0.08, 10, 18), mats.antiqueBronze, [0, colH - 0.42, 0]);

  // Bell pivot anchored under the beam so the entire bell swings realistically!
  const bellPivot = new THREE.Group();
  bellPivot.name = 'HangingBellPivot';
  bellPivot.position.set(0, colH - 0.42, 0);
  group.add(bellPivot);

  // Suspension vertical chain links
  for (let i = 0; i < 4; i++) {
    const link = addShadowMesh(
      bellPivot,
      new THREE.TorusGeometry(0.14, 0.045, 8, 14),
      mats.ironChain,
      [0, -0.22 - i * 0.22, 0],
      [0, (i % 2) * (Math.PI * 0.5), 0],
    );
    link.scale.set(0.8, 1.25, 0.8);
  }

  // Ornate Bell Crown Loop (Dragon/Scroll yoke)
  addShadowMesh(bellPivot, new THREE.TorusGeometry(0.32, 0.09, 10, 20), mats.antiqueBronze, [0, -1.16, 0]);
  addShadowMesh(bellPivot, new THREE.CylinderGeometry(0.42, 0.54, 0.26, 20), mats.antiqueBronze, [0, -1.38, 0]);

  // LatheGeometry Profile for Authentic Ceremonial Bronze Temple Bell
  const bellProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.55, 0.0),
    new THREE.Vector2(0.76, -0.28),
    new THREE.Vector2(0.84, -0.75),
    new THREE.Vector2(0.92, -1.28),
    new THREE.Vector2(1.06, -1.78),
    new THREE.Vector2(1.28, -2.18),
    new THREE.Vector2(1.36, -2.35),
    new THREE.Vector2(1.22, -2.42),
    new THREE.Vector2(1.08, -2.2),
    new THREE.Vector2(0.88, -1.55),
    new THREE.Vector2(0.68, -0.45),
    new THREE.Vector2(0.01, -0.25),
  ];
  const bellGeo = new THREE.LatheGeometry(bellProfile, 32);
  const bellMesh = addShadowMesh(bellPivot, bellGeo, mats.antiqueBronze, [0, -1.42, 0]);
  bellMesh.name = 'CeremonialBronzeBell';

  // Raised relief decorative gold-bronze horizontal bands around bell exterior
  const bandY = [-1.78, -2.28, -2.85, -3.45];
  const bandR = [0.78, 0.89, 1.0, 1.22];
  bandY.forEach((by, idx) => {
    addShadowMesh(
      bellPivot,
      new THREE.TorusGeometry(bandR[idx], 0.045, 8, 28),
      mats.goldTrim,
      [0, by, 0],
      [Math.PI * 0.5, 0, 0],
    );
  });

  // Heavy bronze clapper inside bell mouth
  addShadowMesh(bellPivot, new THREE.CylinderGeometry(0.05, 0.05, 1.45, 8), mats.ironChain, [0, -3.15, 0]);
  addShadowMesh(bellPivot, new THREE.SphereGeometry(0.24, 12, 10), mats.antiqueBronze, [0, -3.88, 0]);

  // Iconic heavy catenary iron chains draped from columns to bell mount (distinctive feature of View A & C!)
  const makeDrapedChain = (start: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) => {
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const tube = new THREE.TubeGeometry(curve, 18, 0.055, 7, false);
    addShadowMesh(group, tube, mats.ironChain, [0, 0, 0]);
    // Add discrete chain link rings along curve for crisp silhouette readability
    for (let i = 1; i < 11; i++) {
      const t = i / 11;
      const pt = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.036, 6, 10), mats.ironChain);
      ring.position.copy(pt);
      ring.lookAt(pt.clone().add(tan));
      if (i % 2 === 0) ring.rotateZ(Math.PI * 0.5);
      ring.castShadow = true;
      group.add(ring);
    }
  };

  // Anchor catenary iron chains cleanly from the columns up to the stationary upper yoke collar
  // so they frame the bell dramatically while leaving complete clearance for its front-to-back swing
  makeDrapedChain(
    new THREE.Vector3(-span * 0.42, colH - 1.75, 0.04),
    new THREE.Vector3(-span * 0.22, colH - 2.35, 0.04),
    new THREE.Vector3(-0.34, colH - 0.52, 0.02),
  );
  makeDrapedChain(
    new THREE.Vector3(span * 0.42, colH - 1.65, -0.04),
    new THREE.Vector3(span * 0.22, colH - 2.25, -0.04),
    new THREE.Vector3(0.34, colH - 0.52, -0.02),
  );

  // Drape lush hanging vines across the Bell Portico lintel
  const vines = createHangingVines(mats, span + 1.8, 2.2, 22);
  vines.position.set(0, colH + 0.65, 0.65);
  group.add(vines);

  return { group, bellPivot, bellHitMesh: bellMesh };
}

/**
 * Key Asset 7: Crimson Sun Banner with Bronze Crossbar & Wind-Animated Fabric (Views A, B)
 */
export function createCrimsonBanner(
  mats: ArenaMaterialLibrary,
  width = 1.45,
  height = 3.7,
): { group: THREE.Group; clothMesh: THREE.Mesh; basePositions: Float32Array } {
  const group = new THREE.Group();
  group.name = 'CrimsonSunBanner';

  // Bronze crossbar with ornate spear finials
  addShadowMesh(group, new THREE.CylinderGeometry(0.055, 0.055, width + 0.55, 10), mats.antiqueBronze, [0, 0, 0], [0, 0, Math.PI * 0.5]);
  for (const sx of [-1, 1]) {
    addShadowMesh(group, new THREE.ConeGeometry(0.11, 0.26, 8), mats.goldTrim, [sx * (width * 0.5 + 0.34), 0, 0], [0, 0, -sx * Math.PI * 0.5]);
  }
  // Suspension rings
  for (let i = -2; i <= 2; i++) {
    addShadowMesh(group, new THREE.TorusGeometry(0.065, 0.018, 6, 12), mats.goldTrim, [i * (width * 0.2), -0.06, 0]);
  }

  // Subdivided swallowtail cloth geometry (pivoted at top bar y=0 hanging downward)
  const segX = 8;
  const segY = 16;
  const clothGeo = new THREE.PlaneGeometry(width, height, segX, segY);
  const posAttr = clothGeo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    // Shift so top edge is at y = -0.1
    const shiftedY = y - height * 0.5 - 0.1;
    // Taper lower 22% into classic ceremonial pointed/swallowtail pennant tip
    const vNorm = (y + height * 0.5) / height; // 0 at bottom, 1 at top
    let finalY = shiftedY;
    if (vNorm < 0.22) {
      const centerFactor = 1.0 - Math.abs(x) / (width * 0.5);
      finalY -= centerFactor * 0.55 * (1.0 - vNorm / 0.22);
    }
    posAttr.setY(i, finalY);
  }
  clothGeo.computeVertexNormals();

  const basePositions = new Float32Array(posAttr.array as Float32Array);
  const clothMesh = addShadowMesh(group, clothGeo, mats.bannerCloth, [0, 0, 0]);

  return { group, clothMesh, basePositions };
}

/**
 * Key Asset 6: Carved Stone & Bronze Fire Brazier with Animated GLSL Flame & Embers (Views A, B, D)
 */
export function createFireBrazier(
  mats: ArenaMaterialLibrary,
  glowTex: THREE.Texture,
  seed: number,
  withPointLight = true,
): {
  group: THREE.Group;
  flameMat: THREE.ShaderMaterial;
  embers: { points: THREE.Points; seeds: Float32Array; originY: number };
  light: THREE.PointLight | null;
} {
  const group = new THREE.Group();
  group.name = 'FireBrazier';

  // Octagonal stepped stone pedestal
  addShadowMesh(group, new THREE.CylinderGeometry(0.68, 0.82, 0.34, 8), mats.templeStoneDark, [0, 0.17, 0]);
  addShadowMesh(group, new THREE.CylinderGeometry(0.46, 0.58, 0.65, 8), mats.templeStone, [0, 0.66, 0]);
  addShadowMesh(group, new THREE.CylinderGeometry(0.62, 0.42, 0.24, 8), mats.templeStoneDark, [0, 1.08, 0]);

  // Fluted bronze fire basin
  const bowlProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.44, 0.04),
    new THREE.Vector2(0.76, 0.22),
    new THREE.Vector2(0.92, 0.46),
    new THREE.Vector2(0.96, 0.54),
    new THREE.Vector2(0.82, 0.56),
    new THREE.Vector2(0.65, 0.28),
    new THREE.Vector2(0.01, 0.22),
  ];
  addShadowMesh(group, new THREE.LatheGeometry(bowlProfile, 16), mats.antiqueBronze, [0, 1.16, 0]);
  addShadowMesh(group, new THREE.TorusGeometry(0.9, 0.055, 8, 20), mats.goldTrim, [0, 1.66, 0], [Math.PI * 0.5, 0, 0]);

  // Glowing ember bed inside basin
  const coalMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a });
  addShadowMesh(group, new THREE.CylinderGeometry(0.66, 0.52, 0.14, 12), coalMat, [0, 1.54, 0], undefined, false, false);

  // Intersecting 3-plane animated GLSL flame tongues
  const flameMat = createFlameMaterial();
  flameMat.uniforms.uSeed.value = seed;
  const flameGeo = new THREE.PlaneGeometry(1.15, 1.55, 4, 8);
  flameGeo.translate(0, 0.72, 0);

  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(0, 1.52, 0);
    f.rotation.y = (i * Math.PI) / 3;
    group.add(f);
  }

  // Rising glowing ember sparks
  const emberCount = 18;
  const emberPos = new Float32Array(emberCount * 3);
  const seeds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    seeds[i] = seed + i * 0.63;
    emberPos[i * 3] = (Math.sin(seeds[i] * 4.1) * 0.35);
    emberPos[i * 3 + 1] = 1.65 + (i / emberCount) * 1.9;
    emberPos[i * 3 + 2] = (Math.cos(seeds[i] * 3.7) * 0.35);
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    color: 0xffb347,
    size: 0.22,
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(emberGeo, emberMat);
  group.add(points);

  let light: THREE.PointLight | null = null;
  if (withPointLight) {
    light = new THREE.PointLight(0xff842b, 10.5, 13.5, 1.8);
    light.position.set(0, 2.35, 0);
    group.add(light);
  }

  return {
    group,
    flameMat,
    embers: { points, seeds, originY: 1.62 },
    light,
  };
}

/**
 * Key Asset 5: Glowing Cyan Energy Crystal Cluster (Views A, C, D)
 */
export function createEnergyCrystalCluster(
  mats: ArenaMaterialLibrary,
  glowTex: THREE.Texture,
): { group: THREE.Group; motes: THREE.Points; light: THREE.PointLight } {
  const group = new THREE.Group();
  group.name = 'EnergyCrystalCluster';

  // Rocky weathered stone fissure base
  addShadowMesh(group, new THREE.DodecahedronGeometry(1.15, 0), mats.templeStoneDark, [0, 0.32, 0]);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.72, 0), mats.templeStone, [0.75, 0.24, 0.28]);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.66, 0), mats.templeStone, [-0.68, 0.2, 0.35]);

  // Build pointed hexagonal crystal shard geometry
  const makeShard = (radius: number, height: number): THREE.Group => {
    const shard = new THREE.Group();
    const bodyH = height * 0.72;
    const tipH = height * 0.28;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.78, radius, bodyH, 6), mats.energyCrystal);
    body.position.y = bodyH * 0.5;
    shard.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.78, tipH, 6), mats.energyCrystal);
    tip.position.y = bodyH + tipH * 0.5;
    shard.add(tip);
    return shard;
  };

  const specs: Array<[number, number, number, number, number, number, number]> = [
    // [radius, height, x, y, z, rotX, rotZ]
    [0.36, 3.15, 0.0, 0.35, 0.0, 0.08, -0.06],
    [0.29, 2.45, -0.52, 0.3, 0.16, 0.18, 0.36],
    [0.27, 2.25, 0.54, 0.28, -0.1, -0.14, -0.34],
    [0.23, 1.85, 0.28, 0.25, 0.45, 0.42, -0.22],
    [0.22, 1.72, -0.38, 0.22, -0.36, -0.36, 0.28],
    [0.19, 1.45, 0.82, 0.2, 0.22, 0.24, -0.62],
    [0.18, 1.38, -0.84, 0.18, 0.26, 0.22, 0.58],
    [0.16, 1.15, -0.12, 0.2, 0.62, 0.56, 0.08],
    [0.15, 1.05, 0.15, 0.2, -0.58, -0.52, -0.14],
    [0.14, 0.92, 0.56, 0.15, 0.52, 0.48, -0.46],
    [0.13, 0.84, -0.62, 0.14, -0.45, -0.44, 0.5],
  ];

  specs.forEach(([r, h, x, y, z, rx, rz], idx) => {
    const shard = makeShard(r, h);
    shard.position.set(x, y, z);
    shard.rotation.set(rx, idx * 0.7, rz);
    group.add(shard);
  });

  // Soft additive arcane aura sprite at cluster core
  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x36e4ff,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 1.55, 0);
  halo.scale.set(4.5, 4.5, 1);
  group.add(halo);

  // Floating blue arcane motes
  const moteCount = 24;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const a = (i / moteCount) * Math.PI * 2;
    const rad = 0.5 + (i % 5) * 0.34;
    motePos[i * 3] = Math.cos(a) * rad;
    motePos[i * 3 + 1] = 0.6 + (i / moteCount) * 3.1;
    motePos[i * 3 + 2] = Math.sin(a) * rad;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0x7ef2ff,
    size: 0.24,
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Cyan magical spill light onto nearby ruined walls and flagstones
  const light = new THREE.PointLight(0x18dcff, 12.0, 14.0, 1.7);
  light.position.set(0, 1.9, 0.5);
  group.add(light);

  return { group, motes, light };
}

/**
 * Key Asset 8: Broken Ruin Wall Segment with jagged weathered courses & moss
 */
export function createRuinWallSegment(
  mats: ArenaMaterialLibrary,
  length = 4.2,
  maxHeight = 1.95,
  seed = 1,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'BrokenRuinWall';

  const cols = Math.max(3, Math.round(length / 0.95));
  const blockW = length / cols;

  // Solid lower base plinth
  addShadowMesh(group, new THREE.BoxGeometry(length + 0.16, 0.42, 0.95), mats.templeStoneDark, [0, 0.21, 0]);

  for (let i = 0; i < cols; i++) {
    const t = cols > 1 ? i / (cols - 1) : 0.5;
    const wave = Math.sin(t * Math.PI * 1.15 + seed) * 0.45 + 0.55;
    const colH = Math.max(0.55, maxHeight * (0.42 + wave * 0.58));
    const bx = -length * 0.5 + (i + 0.5) * blockW;
    addShadowMesh(
      group,
      new THREE.BoxGeometry(blockW * 0.94, colH, 0.78),
      i % 2 === 0 ? mats.templeStone : mats.templeStoneDark,
      [bx, 0.42 + colH * 0.5, 0],
    );

    // Moss pads clinging to broken stone ledges
    if ((i + seed) % 2 === 0) {
      const moss = addShadowMesh(
        group,
        new THREE.DodecahedronGeometry(0.28, 0),
        mats.mossFoliage,
        [bx, 0.42 + colH + 0.04, 0.16],
        undefined,
        false,
        true,
      );
      moss.scale.set(1.45, 0.48, 1.15);
    }
  }

  return group;
}

/**
 * Lush Hanging Vines & Moss Curtains draped along stone lintels and columns
 */
export function createHangingVines(
  mats: ArenaMaterialLibrary,
  spanWidth: number,
  maxDrop: number,
  strandCount: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'HangingVines';

  // Top moss cushions sitting along the lintel edge
  const cushionCount = Math.max(4, Math.floor(spanWidth * 1.1));
  for (let i = 0; i < cushionCount; i++) {
    const x = -spanWidth * 0.5 + (i / Math.max(1, cushionCount - 1)) * spanWidth;
    const pad = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.mossFoliage);
    pad.position.set(x, 0.1 + (i % 2) * 0.08, (i % 3 - 1) * 0.12);
    pad.scale.set(1.4, 0.55, 1.1);
    group.add(pad);
  }

  // Trailing vine strands with continuous slender vine stems & lush overlapping leaves
  const leafGeo = new THREE.OctahedronGeometry(0.16, 0);
  for (let s = 0; s < strandCount; s++) {
    const frac = s / Math.max(1, strandCount - 1);
    const sx = -spanWidth * 0.48 + frac * spanWidth * 0.96;
    const drop = maxDrop * (0.42 + ((s * 37) % 10) / 13);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.015, drop, 5),
      mats.mossFoliage,
    );
    stem.position.set(sx, -drop * 0.5, 0);
    group.add(stem);

    const leavesInStrand = Math.max(4, Math.floor(drop * 3.8));
    for (let k = 0; k < leavesInStrand; k++) {
      const ky = -k * (drop / leavesInStrand);
      const swayX = Math.sin(k * 1.15 + s) * 0.09;
      const leaf = new THREE.Mesh(leafGeo, k % 2 === 0 ? mats.vineLeaf : mats.mossFoliage);
      leaf.position.set(sx + swayX, ky, Math.cos(k + s) * 0.08);
      const scale = 1.05 - (k / leavesInStrand) * 0.38;
      leaf.scale.set(scale * 1.15, scale * 1.45, scale * 0.8);
      leaf.rotation.set(k * 0.4, s * 0.8, swayX * 2);
      group.add(leaf);
    }
  }

  return group;
}

/**
 * Assemble Layer 4: All Side Structures & Props strictly matching Views A, B, C, D & Top Overview
 */
export function buildLayer4Props(
  mats: ArenaMaterialLibrary,
  glowTex: THREE.Texture,
): { group: THREE.Group; handles: AnimatedPropHandles } {
  const group = new THREE.Group();
  group.name = 'Layer4_SideStructuresAndProps';

  const bannerMeshes: AnimatedPropHandles['bannerMeshes'] = [];
  const flameMaterials: THREE.ShaderMaterial[] = [];
  const emberSystems: AnimatedPropHandles['emberSystems'] = [];
  const brazierLights: THREE.PointLight[] = [];
  const disposables: { dispose: () => void }[] = [];

  // =========================================================================
  // LEFT SIDE COMPLEX (View B & Left of Views A, D)
  // =========================================================================

  // Front-Left Grand Ruin Portico (framed prominently on left edge of View A & B)
  const leftPortico = new THREE.Group();
  leftPortico.name = 'LeftGrandPortico';

  const pFL1 = createCarvedPillar(mats, 6.7, 1.15);
  pFL1.position.set(-14.6, 0, 3.6);
  leftPortico.add(pFL1);

  const pFL2 = createCarvedPillar(mats, 6.7, 1.15);
  pFL2.position.set(-14.6, 0, -0.6);
  leftPortico.add(pFL2);

  const pFL3 = createCarvedPillar(mats, 6.7, 1.08);
  pFL3.position.set(-14.6, 0, -4.6);
  leftPortico.add(pFL3);

  // Heavy mossy portico lintel beam bridging solidly across all 3 left pillars
  addShadowMesh(leftPortico, new THREE.BoxGeometry(1.75, 0.92, 10.2), mats.templeStone, [-14.6, 7.12, -0.5]);
  addShadowMesh(leftPortico, new THREE.BoxGeometry(2.05, 0.36, 10.6), mats.templeStoneDark, [-14.6, 7.72, -0.5]);

  const leftVinesFront = createHangingVines(mats, 9.4, 2.45, 28);
  leftVinesFront.position.set(-13.85, 7.25, -0.5);
  leftVinesFront.rotation.y = Math.PI * 0.5;
  leftPortico.add(leftVinesFront);

  // Arched colonnade receding behind the left portico (clearly visible in View B!)
  const leftRearArch = createStoneArch(mats, 3.4, 5.5);
  leftRearArch.position.set(-12.2, 0, -5.2);
  leftRearArch.rotation.y = 0.08;
  leftPortico.add(leftRearArch);

  group.add(leftPortico);

  // Crimson Sun Banner hanging between front-left pillars (View A & View B hero prop!)
  const mainBanner = createCrimsonBanner(mats, 1.48, 3.85);
  mainBanner.group.position.set(-14.0, 6.52, 1.6);
  mainBanner.group.rotation.y = Math.PI * 0.42;
  group.add(mainBanner.group);
  bannerMeshes.push({
    mesh: mainBanner.clothMesh,
    basePositions: mainBanner.basePositions,
    phase: 0.0,
  });

  // Guardian Lion Statue on Stepped Stone Pedestal (hero landmark of Left Side in Views A, B, D)
  const lion = createGuardianLion(mats);
  lion.position.set(-11.35, 0, -1.65);
  lion.rotation.y = 0.24; // Angled majestically toward center-front arena
  group.add(lion);

  // Side steps descending from the Lion pedestal toward center floor
  for (let s = 0; s < 3; s++) {
    addShadowMesh(
      group,
      new THREE.BoxGeometry(2.6, 0.26, 2.4 - s * 0.25),
      s % 2 === 0 ? mats.templeStone : mats.templeStoneDark,
      [-9.45 + s * 0.52, 0.65 - s * 0.26, -1.65],
    );
  }

  // Left-side foliage bush clusters at pillar bases
  const bushPositions: Array<[number, number, number, number]> = [
    [-15.2, 0.45, 4.9, 1.35],
    [-13.4, 0.35, 5.2, 0.95],
    [-10.4, 0.38, -5.6, 1.15],
    [14.8, 0.42, 4.8, 1.2],
    [12.4, 0.36, -5.4, 1.05],
    [6.6, 0.3, -6.1, 0.85],
  ];
  bushPositions.forEach(([bx, by, bz, sc], idx) => {
    const cluster = new THREE.Group();
    cluster.position.set(bx, by, bz);
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.48 * sc, 0),
        k % 2 === 0 ? mats.mossFoliage : mats.vineLeaf,
      );
      b.position.set(Math.cos(k * 1.6 + idx) * 0.42 * sc, (k % 2) * 0.22 * sc, Math.sin(k * 1.6 + idx) * 0.36 * sc);
      b.scale.set(1.25, 0.72, 1.1);
      cluster.add(b);
    }
    group.add(cluster);
  });

  // =========================================================================
  // RIGHT SIDE COMPLEX (View C & Right of Views A, D)
  // =========================================================================

  // Giant Bronze Bell Portico framing the right edge
  const bellRig = createBronzeBellPortico(mats);
  bellRig.group.position.set(13.6, 0, 1.55);
  bellRig.group.rotation.y = -Math.PI * 0.34; // Angled so both View A & View C see the bell & chains clearly
  group.add(bellRig.group);

  // Additional ruined right-rear stone arch/pillar framing depth behind the bell
  const rightRearPillar = createCarvedPillar(mats, 5.4, 1.0);
  rightRearPillar.position.set(15.2, 0, -4.6);
  group.add(rightRearPillar);

  // Glowing Blue Energy Crystal Cluster on Right-Rear Ledge (Views A, C, D)
  const crystalRig = createEnergyCrystalCluster(mats, glowTex);
  crystalRig.group.position.set(8.4, 0, -5.25);
  crystalRig.group.scale.setScalar(1.22);
  group.add(crystalRig.group);

  // =========================================================================
  // FIRE BRAZIERS (3 Hero Braziers matching Views A, B, D)
  // =========================================================================
  const brazierConfigs: Array<{ pos: [number, number, number]; scale: number; light: boolean }> = [
    { pos: [-12.55, 0, 2.55], scale: 1.0, light: true }, // Front-Left brazier (View A, B, D)
    { pos: [-8.65, 0.32, -5.1], scale: 0.82, light: true }, // Mid-Left rear ledge brazier (View A)
    { pos: [12.45, 0, 3.75], scale: 1.0, light: true }, // Front-Right corner brazier (View D)
  ];

  brazierConfigs.forEach((cfg, idx) => {
    const b = createFireBrazier(mats, glowTex, idx * 2.3 + 0.7, cfg.light);
    b.group.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    b.group.scale.setScalar(cfg.scale);
    group.add(b.group);
    flameMaterials.push(b.flameMat);
    emberSystems.push(b.embers);
    disposables.push(b.flameMat);
    if (b.light) brazierLights.push(b.light);
  });

  // =========================================================================
  // BROKEN RUIN PARAPET WALLS ALONG REAR & SIDE EDGES (leaving center vista open!)
  // =========================================================================
  const rearWallLeft = createRuinWallSegment(mats, 5.6, 1.55, 2);
  rearWallLeft.position.set(-7.6, 0, -6.35);
  group.add(rearWallLeft);

  const rearWallRightInner = createRuinWallSegment(mats, 4.4, 1.65, 5);
  rearWallRightInner.position.set(5.4, 0, -6.35);
  group.add(rearWallRightInner);

  const rearWallRightOuter = createRuinWallSegment(mats, 4.2, 2.25, 8);
  rearWallRightOuter.position.set(11.6, 0, -6.15);
  group.add(rearWallRightOuter);

  // Low weathered broken kerb blocks framing front corners (never blocking Front Camera!)
  const frontLeftRuin = createRuinWallSegment(mats, 2.6, 0.95, 3);
  frontLeftRuin.position.set(-14.8, 0, 5.75);
  frontLeftRuin.rotation.y = 0.18;
  group.add(frontLeftRuin);

  const frontRightRuin = createRuinWallSegment(mats, 2.5, 0.95, 7);
  frontRightRuin.position.set(14.8, 0, 5.75);
  frontRightRuin.rotation.y = -0.18;
  group.add(frontRightRuin);

  return {
    group,
    handles: {
      bellPivot: bellRig.bellPivot,
      bellHitMesh: bellRig.bellHitMesh,
      bannerMeshes,
      flameMaterials,
      emberSystems,
      crystalMotes: crystalRig.motes,
      crystalLight: crystalRig.light,
      brazierLights,
      disposables,
    },
  };
}
