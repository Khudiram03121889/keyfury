import * as THREE from 'three';
import type { ArenaMaterialLibrary } from './materials';
import { createWaterfallMaterial } from './shaders';

export interface BackdropHandles {
  layer2Mountains: THREE.Group;
  layer3Temple: THREE.Group;
  birdsGroup: THREE.Group;
  birdAgents: Array<{
    group: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    orbitRadius: number;
    orbitSpeed: number;
    baseY: number;
    phase: number;
    centerX: number;
    centerZ: number;
  }>;
  waterfallMat: THREE.ShaderMaterial;
  portalCoreMesh: THREE.Mesh;
  portalRingMesh: THREE.Mesh;
  mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; phase: number }>;
  disposables: { dispose: () => void }[];
}

/**
 * Build a multi-tiered Angkor/ancient-futuristic pagoda spire tower
 */
function createPagodaSpire(
  mats: ArenaMaterialLibrary,
  baseW: number,
  tiers: number,
  tierHeight: number,
): THREE.Group {
  const g = new THREE.Group();
  let curY = 0;
  for (let t = 0; t < tiers; t++) {
    const shrink = Math.pow(0.76, t);
    const w = baseW * shrink;
    const h = tierHeight * (1 - t * 0.08);

    const block = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      t % 2 === 0 ? mats.distantTempleStone : mats.templeStoneDark,
    );
    block.position.y = curY + h * 0.5;
    g.add(block);

    // Flared stepped eave cornice per tier
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.14, h * 0.24, w * 1.14),
      mats.templeStone,
    );
    cornice.position.y = curY + h * 0.9;
    g.add(cornice);

    // Warm golden sanctuary window slits on lower tiers
    if (t < tiers - 2) {
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.28, h * 0.42, w + 0.08),
        mats.templeWarmWindow,
      );
      win.position.y = curY + h * 0.45;
      g.add(win);
    }

    curY += h * 0.96;
  }

  // Crowning lotus finial spire
  const finial = new THREE.Mesh(
    new THREE.ConeGeometry(baseW * Math.pow(0.76, tiers) * 0.72, tierHeight * 1.5, 8),
    mats.goldTrim,
  );
  finial.position.y = curY + tierHeight * 0.7;
  g.add(finial);

  return g;
}

/**
 * Build a tall slender arched Watchtower / Pavilion (flanking both sides of the aqueducts in Views A, C, D)
 */
function createWatchtower(mats: ArenaMaterialLibrary, height = 22): THREE.Group {
  const g = new THREE.Group();
  // Square stone tower base
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, height * 0.58, 4.4), mats.distantTempleStone);
  base.position.y = height * 0.29;
  g.add(base);

  // Upper open arched belfry gallery (4 corner piers + glowing golden interior)
  const galY = height * 0.58;
  const galH = height * 0.22;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.85, galH, 0.85), mats.templeStone);
      pier.position.set(sx * 1.65, galY + galH * 0.5, sz * 1.65);
      g.add(pier);
    }
  }
  const glow = new THREE.Mesh(new THREE.BoxGeometry(2.1, galH * 0.72, 2.1), mats.templeWarmWindow);
  glow.position.y = galY + galH * 0.45;
  g.add(glow);

  // Stepped pagoda roof cap
  const roof = createPagodaSpire(mats, 4.8, 3, height * 0.08);
  roof.position.y = galY + galH;
  g.add(roof);

  return g;
}

/**
 * Build an arched stone aqueduct viaduct span stretching across the canyon (Views A, C, D)
 */
function createAqueductBridge(
  mats: ArenaMaterialLibrary,
  spanLength: number,
  archCount: number,
  deckY: number,
): THREE.Group {
  const g = new THREE.Group();
  const step = spanLength / archCount;

  // Continuous upper roadway & parapet
  const road = new THREE.Mesh(new THREE.BoxGeometry(spanLength, 1.5, 3.2), mats.distantTempleStone);
  road.position.set(spanLength * 0.5, deckY, 0);
  g.add(road);

  const parapet = new THREE.Mesh(new THREE.BoxGeometry(spanLength, 0.65, 3.5), mats.templeStone);
  parapet.position.set(spanLength * 0.5, deckY + 1.0, 0);
  g.add(parapet);

  for (let i = 0; i <= archCount; i++) {
    const px = i * step;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.45, 22, 2.8), mats.distantTempleStone);
    pier.position.set(px, deckY - 11.2, 0);
    g.add(pier);

    // Subtle warm lantern sconce on each pier capital
    if (i < archCount) {
      const archCrown = new THREE.Mesh(
        new THREE.TorusGeometry(step * 0.42, 0.55, 6, 12, Math.PI),
        mats.templeStoneDark,
      );
      archCrown.position.set(px + step * 0.5, deckY - 3.6, 0);
      g.add(archCrown);
    }
  }

  return g;
}

/**
 * Build Layer 3 (Main Temple, Grand Stairway, Twin Waterfalls, Aqueducts & Watchtowers),
 * Layer 2 (Mountains & Distant City Silhouettes), and Layer 1 Animated Gliding Bird Flock.
 */
export function buildTempleAndBackdrop(
  mats: ArenaMaterialLibrary,
  glowTex: THREE.Texture,
): BackdropHandles {
  const disposables: { dispose: () => void }[] = [];

  // =========================================================================
  // LAYER 3: MAIN TEMPLE CITADEL, GRAND STAIRWAY, WATERFALLS & AQUEDUCTS
  // =========================================================================
  const layer3Temple = new THREE.Group();
  layer3Temple.name = 'Layer3_MainTempleAndWaterfalls';

  const templeZ = -56;

  // Rocky cliff massif supporting the Grand Temple across the misty gorge
  const cliffCore = new THREE.Mesh(new THREE.BoxGeometry(58, 22, 22), mats.templeStoneDark);
  cliffCore.position.set(0, -4.5, templeZ - 3);
  layer3Temple.add(cliffCore);

  // Sculpted cliff boulders & mossy ledges flanking the waterfalls
  const cliffRockCoords: Array<[number, number, number, number, number, number]> = [
    [-22, -2, templeZ + 5, 9, 14, 7],
    [-14, -4, templeZ + 7, 7, 13, 6],
    [14, -4, templeZ + 7, 7, 13, 6],
    [22, -2, templeZ + 5, 9, 14, 7],
    [-32, -6, templeZ + 2, 11, 16, 9],
    [32, -6, templeZ + 2, 11, 16, 9],
  ];
  cliffRockCoords.forEach(([x, y, z, sx, sy, sz]) => {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mats.templeStoneDark);
    r.position.set(x, y, z);
    r.scale.set(sx, sy, sz);
    layer3Temple.add(r);
  });

  // Monumental On-Axis Grand Stairway ascending straight to the Temple Portal (View A & D!)
  const stairGroup = new THREE.Group();
  stairGroup.position.set(0, -10.5, templeZ + 17.5);
  const stepCount = 24;
  for (let s = 0; s < stepCount; s++) {
    const w = 13.5 - s * 0.14;
    const stepMesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.72, 1.05),
      s % 2 === 0 ? mats.distantTempleStone : mats.templeStoneDark,
    );
    stepMesh.position.set(0, s * 0.68, -s * 0.72);
    stairGroup.add(stepMesh);
  }
  // Stepped masonry balustrades flanking the grand stairway
  for (const side of [-1, 1]) {
    const bal = new THREE.Mesh(new THREE.BoxGeometry(1.35, 16.5, 18.5), mats.distantTempleStone);
    bal.position.set(side * 6.4, 7.2, -8.5);
    bal.rotation.x = 0.76;
    stairGroup.add(bal);
  }
  layer3Temple.add(stairGroup);

  // Twin Cascading Waterfalls flanking the Grand Stairway (Animated GLSL Shader!)
  const waterfallMat = createWaterfallMaterial();
  disposables.push(waterfallMat);

  const wfGeo = new THREE.PlaneGeometry(7.2, 22.5, 4, 8);
  for (const side of [-1, 1]) {
    const wf = new THREE.Mesh(wfGeo, waterfallMat);
    wf.position.set(side * 10.6, -2.0, templeZ + 12.2);
    wf.rotation.x = -0.12;
    layer3Temple.add(wf);

    // Secondary thinner side cascade next to main falls
    const wfSub = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 18.5, 2, 6), waterfallMat);
    wfSub.position.set(side * 16.4, -3.0, templeZ + 11.2);
    wfSub.rotation.x = -0.1;
    layer3Temple.add(wfSub);
  }

  // Swirling Canyon Mist Clouds at the base of the waterfalls & gorge
  const mistSprites: BackdropHandles['mistSprites'] = [];
  const mistMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xa9bad8,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  disposables.push(mistMat);

  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Sprite(mistMat);
    const bx = -28 + (i / 15) * 56;
    const by = -9.5 + (i % 3) * 1.4;
    const bz = templeZ + 14 + (i % 4) * 3.8;
    sp.position.set(bx, by, bz);
    sp.scale.set(16 + (i % 3) * 5, 6.5 + (i % 2) * 2.5, 1);
    layer3Temple.add(sp);
    mistSprites.push({ sprite: sp, baseX: bx, phase: i * 0.9 });
  }

  // Grand Ancient-Futuristic Temple Citadel Complex
  const templeBaseY = 6.2;
  const templeMain = new THREE.Group();
  templeMain.position.set(0, templeBaseY, templeZ);
  layer3Temple.add(templeMain);

  // Broad lower colonnade podium & flanking wings
  const podium = new THREE.Mesh(new THREE.BoxGeometry(36, 4.8, 14), mats.distantTempleStone);
  podium.position.set(0, 2.4, 0);
  templeMain.add(podium);

  // Central monumental sanctuary entrance portal housing the Glowing Cyan Energy Core!
  const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 11.2, 5.2), mats.distantTempleStone);
  portalFrame.position.set(0, 5.6, 5.2);
  templeMain.add(portalFrame);

  // Warm lantern-lit recessed archway opening
  const portalRecess = new THREE.Mesh(new THREE.BoxGeometry(4.8, 7.6, 1.2), mats.templeWarmWindow);
  portalRecess.position.set(0, 3.8, 7.55);
  templeMain.add(portalRecess);

  // Glowing Ancient-Futuristic Cyan Energy Core Orb + Gold Concentric Ring (View A focal landmark!)
  const portalCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(1.38, 20, 16), mats.energyCore);
  portalCoreMesh.position.set(0, 6.4, 8.2);
  templeMain.add(portalCoreMesh);

  const portalRingMesh = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.22, 10, 28), mats.goldTrim);
  portalRingMesh.position.set(0, 6.4, 8.15);
  templeMain.add(portalRingMesh);

  const portalHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x35e4ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  portalHalo.position.set(0, 6.4, 8.5);
  portalHalo.scale.set(7.2, 7.2, 1);
  templeMain.add(portalHalo);

  // Central Grand Pyramidal Pagoda Spire rising majestically above the portal
  const centralSpire = createPagodaSpire(mats, 14.2, 6, 3.35);
  centralSpire.position.set(0, 8.8, 0.2);
  templeMain.add(centralSpire);

  // Symmetric flanking mid-spires & corner pavilions
  for (const side of [-1, 1]) {
    const midSpire = createPagodaSpire(mats, 7.4, 4, 2.55);
    midSpire.position.set(side * 10.6, 4.8, 0.8);
    templeMain.add(midSpire);

    const wingPavilion = createPagodaSpire(mats, 5.2, 3, 2.0);
    wingPavilion.position.set(side * 17.5, 3.4, 2.2);
    templeMain.add(wingPavilion);

    // Warm golden architectural colonnade beacons across the terrace facade
    for (let k = 0; k < 4; k++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.4), mats.templeWarmWindow);
      lamp.position.set(side * (6.2 + k * 3.1), 2.3, 7.15);
      templeMain.add(lamp);
    }
  }

  // Sweeping Left & Right Arched Aqueduct Viaduct Bridges + Flanking Tall Watchtowers (Views A, C, D!)
  const leftBridge = createAqueductBridge(mats, 34, 6, 8.5);
  leftBridge.position.set(-51, 0, templeZ + 2);
  layer3Temple.add(leftBridge);

  const rightBridge = createAqueductBridge(mats, 34, 6, 8.5);
  rightBridge.position.set(17, 0, templeZ + 2);
  layer3Temple.add(rightBridge);

  // Iconic Watchtowers flanking the bridges on left and right
  const leftTowerInner = createWatchtower(mats, 17);
  leftTowerInner.position.set(-23.5, 4.2, templeZ + 4);
  layer3Temple.add(leftTowerInner);

  const leftTowerOuter = createWatchtower(mats, 23);
  leftTowerOuter.position.set(-37.5, 2.0, templeZ + 6);
  layer3Temple.add(leftTowerOuter);

  const rightTowerInner = createWatchtower(mats, 16);
  rightTowerInner.position.set(22.5, 4.2, templeZ + 4);
  layer3Temple.add(rightTowerInner);

  const rightTowerOuter = createWatchtower(mats, 25);
  rightTowerOuter.position.set(36.0, 2.2, templeZ + 7);
  layer3Temple.add(rightTowerOuter);

  // =========================================================================
  // LAYER 2: DISTANT MOUNTAINS & ANCIENT CITY SILHOUETTES
  // =========================================================================
  const layer2Mountains = new THREE.Group();
  layer2Mountains.name = 'Layer2_MountainsAndDistantCity';

  // Ring of dramatic jagged peaks framing left, right, and distant rear horizon
  const peakSpecs: Array<[number, number, number, number, number]> = [
    // [x, z, radius, height, rotY]
    [-76, -86, 26, 48, 0.4],
    [-48, -94, 24, 42, 1.1],
    [-22, -104, 22, 34, 0.8],
    [28, -102, 24, 38, 1.9],
    [54, -92, 28, 52, 0.2],
    [82, -82, 26, 46, 1.5],
    [-86, -42, 24, 38, 0.7],
    [86, -42, 25, 40, 2.2],
    [-78, 18, 28, 32, 0.3],
    [78, 18, 28, 34, 1.2],
    [0, 88, 42, 28, 0.9],
  ];

  peakSpecs.forEach(([x, z, r, h, rotY]) => {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mats.mountainSilhouette);
    peak.position.set(x, h * 0.42 - 14, z);
    peak.rotation.y = rotY;
    peak.scale.set(1.25, 1.0, 0.82);
    layer2Mountains.add(peak);
  });

  // Distant silhouette city towers perched on the far left & right mountain ridges
  const citySpireCoords: Array<[number, number, number]> = [
    [-46, -78, 15],
    [-42, -80, 19],
    [-51, -76, 12],
    [45, -78, 18],
    [50, -76, 14],
    [41, -82, 16],
  ];
  citySpireCoords.forEach(([x, z, h]) => {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, 2.6), mats.mountainSilhouette);
    tower.position.set(x, h * 0.5 + 3, z);
    layer2Mountains.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4.2, 4), mats.mountainSilhouette);
    cap.position.set(x, h + 5.1, z);
    cap.rotation.y = Math.PI * 0.25;
    layer2Mountains.add(cap);
  });

  // =========================================================================
  // LAYER 1 ADD-ON: ANIMATED GLIDING BIRD FLOCK SILHOUETTES (View A & C)
  // =========================================================================
  const birdsGroup = new THREE.Group();
  birdsGroup.name = 'SkyBirdsFlock';
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1b1026, side: THREE.DoubleSide });
  disposables.push(birdMat);

  const wingGeo = new THREE.BufferGeometry();
  const wingVerts = new Float32Array([
    0, 0, 0.14,
    0.75, 0.08, -0.08,
    0, 0, -0.22,
  ]);
  wingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
  wingGeo.computeVertexNormals();
  disposables.push(wingGeo);

  const birdAgents: BackdropHandles['birdAgents'] = [];
  const birdConfigs = [
    { cx: 14, cz: -44, r: 9, speed: 0.22, y: 20.5, phase: 0.0 },
    { cx: 16, cz: -46, r: 10.5, speed: 0.2, y: 21.8, phase: 0.7 },
    { cx: 12, cz: -42, r: 8.2, speed: 0.24, y: 19.4, phase: 1.5 },
    { cx: 18, cz: -48, r: 11.0, speed: 0.19, y: 22.4, phase: 2.3 },
    { cx: -19, cz: -48, r: 10.0, speed: -0.21, y: 21.0, phase: 0.4 },
    { cx: -16, cz: -45, r: 8.5, speed: -0.23, y: 19.8, phase: 1.2 },
    { cx: -22, cz: -50, r: 11.5, speed: -0.18, y: 22.8, phase: 2.6 },
    { cx: 4, cz: -52, r: 13.0, speed: 0.17, y: 24.5, phase: 3.1 },
    { cx: 7, cz: -50, r: 12.0, speed: 0.18, y: 23.8, phase: 3.8 },
  ];

  birdConfigs.forEach((b) => {
    const bg = new THREE.Group();
    const lw = new THREE.Mesh(wingGeo, birdMat);
    lw.scale.x = -1;
    const rw = new THREE.Mesh(wingGeo, birdMat);
    bg.add(lw, rw);
    birdsGroup.add(bg);
    birdAgents.push({
      group: bg,
      leftWing: lw,
      rightWing: rw,
      orbitRadius: b.r,
      orbitSpeed: b.speed,
      baseY: b.y,
      phase: b.phase,
      centerX: b.cx,
      centerZ: b.cz,
    });
  });

  return {
    layer2Mountains,
    layer3Temple,
    birdsGroup,
    birdAgents,
    waterfallMat,
    portalCoreMesh,
    portalRingMesh,
    mistSprites,
    disposables,
  };
}
