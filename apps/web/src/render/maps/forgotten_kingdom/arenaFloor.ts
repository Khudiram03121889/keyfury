import * as THREE from 'three';
import { ARENA_DIMENSIONS } from './arenaSpec';
import type { ArenaMaterialLibrary } from './materials';

export interface ArenaFloorHandles {
  floorGroup: THREE.Group;
  fightersGroup: THREE.Group;
  p1Group: THREE.Group;
  p2Group: THREE.Group;
  boundsGroup: THREE.Group;
}

/**
 * Create a clean, anatomical 1.8m humanoid fighter reference mannequin (matching Key Measurements diagram)
 */
function createFighterMannequin(
  mat: THREE.Material,
  facingSign: 1 | -1,
  name: string,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  // Ground contact shadow disc (offset +0.02 on Y)
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20),
    new THREE.MeshBasicMaterial({
      color: 0x09060d,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.022;
  g.add(shadow);

  // Martial arts combat stance proportions totaling exactly 1.80 m height
  const body = new THREE.Group();
  body.rotation.y = facingSign === 1 ? 0 : Math.PI;
  g.add(body);

  // Legs in wide fighting stance
  const legGeo = new THREE.CapsuleGeometry(0.095, 0.62, 6, 10);
  const frontLeg = new THREE.Mesh(legGeo, mat);
  frontLeg.position.set(0.24, 0.46, 0.08);
  frontLeg.rotation.z = -0.22;
  frontLeg.castShadow = true;
  body.add(frontLeg);

  const backLeg = new THREE.Mesh(legGeo, mat);
  backLeg.position.set(-0.26, 0.46, -0.08);
  backLeg.rotation.z = 0.25;
  backLeg.castShadow = true;
  body.add(backLeg);

  // Pelvis & Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.44, 6, 12), mat);
  torso.position.set(0, 1.12, 0);
  torso.rotation.z = -0.08;
  torso.castShadow = true;
  body.add(torso);

  // Shoulders
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.46), mat);
  shoulders.position.set(0.03, 1.38, 0);
  shoulders.castShadow = true;
  body.add(shoulders);

  // Raised guard arms
  const armGeo = new THREE.CapsuleGeometry(0.068, 0.34, 6, 10);
  const leadArm = new THREE.Mesh(armGeo, mat);
  leadArm.position.set(0.32, 1.32, 0.2);
  leadArm.rotation.z = -0.85;
  leadArm.castShadow = true;
  body.add(leadArm);

  const rearArm = new THREE.Mesh(armGeo, mat);
  rearArm.position.set(0.14, 1.28, -0.22);
  rearArm.rotation.z = -0.45;
  rearArm.castShadow = true;
  body.add(rearArm);

  // Head (top crown at y = 1.80 m!)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), mat);
  head.position.set(0.06, 1.675, 0);
  head.castShadow = true;
  body.add(head);

  return g;
}

/**
 * Build Layer 5: Elevated 34m x 13.5m Ancient Stone Fighting Deck + Central Sun Medallion + Cliff Retaining Walls
 */
export function buildLayer5Floor(mats: ArenaMaterialLibrary): ArenaFloorHandles {
  const floorGroup = new THREE.Group();
  floorGroup.name = 'Layer5_FightingFloor';

  const { deckWidth, deckDepth, medallionRadius, cliffDropHeight } = ARENA_DIMENSIONS;

  // Main walkable ancient stone flagstone deck (top surface strictly at y = 0.0)
  const deckSlab = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth, 1.1, deckDepth),
    mats.floorFlagstone,
  );
  deckSlab.position.set(0, -0.55, 0);
  deckSlab.receiveShadow = true;
  deckSlab.castShadow = true;
  floorGroup.add(deckSlab);

  // Carved stone cornice molding rimming the perimeter of the elevated deck (visible in View D!)
  const rimThick = 0.55;
  const frontRim = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth + 0.8, 0.52, rimThick),
    mats.templeStone,
  );
  frontRim.position.set(0, -0.26, deckDepth * 0.5 + rimThick * 0.4);
  frontRim.receiveShadow = true;
  floorGroup.add(frontRim);

  const backRim = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth + 0.8, 0.52, rimThick),
    mats.templeStone,
  );
  backRim.position.set(0, -0.26, -deckDepth * 0.5 - rimThick * 0.4);
  backRim.receiveShadow = true;
  floorGroup.add(backRim);

  // Thick supporting stone cliff buttress & under-terrace masonry dropping into the misty gorge (View D!)
  const underMasonry = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth - 0.8, cliffDropHeight, deckDepth - 0.8),
    mats.templeStoneDark,
  );
  underMasonry.position.set(0, -1.1 - cliffDropHeight * 0.5, 0);
  underMasonry.receiveShadow = true;
  floorGroup.add(underMasonry);

  // Buttress pilasters & arched alcoves along the front cliff-retaining wall (matches View D!)
  const buttressCount = 9;
  for (let i = 0; i < buttressCount; i++) {
    const bx = -deckWidth * 0.46 + (i / (buttressCount - 1)) * deckWidth * 0.92;
    const buttress = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, cliffDropHeight * 0.78, 1.15),
      mats.templeStone,
    );
    buttress.position.set(bx, -1.1 - cliffDropHeight * 0.39, deckDepth * 0.5 - 0.15);
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    floorGroup.add(buttress);
  }

  // Tapered rocky cliff outcrops clinging strictly BELOW the terrace underside (max top y <= -1.8)
  for (let i = 0; i < 14; i++) {
    const sideX = -deckWidth * 0.48 + (i / 13) * deckWidth * 0.96;
    const radius = 1.65 + (i % 3) * 0.45;
    const cliffRock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius, 0),
      mats.templeStoneDark,
    );
    cliffRock.position.set(
      sideX,
      -8.5 - (i % 4) * 1.4,
      (i % 2 === 0 ? 1 : -1) * (deckDepth * 0.46),
    );
    cliffRock.scale.set(1.25, 1.45, 0.85);
    floorGroup.add(cliffRock);
  }

  // Iconic Central Carved Circular Sun Medallion inlaid flush on floor (offset +0.02 on Y to prevent Z-fighting)
  const medallionDisc = new THREE.Mesh(
    new THREE.CircleGeometry(medallionRadius, 48),
    mats.floorMedallion,
  );
  medallionDisc.rotation.x = -Math.PI * 0.5;
  medallionDisc.position.set(0, 0.02, 0);
  medallionDisc.receiveShadow = true;
  floorGroup.add(medallionDisc);

  // Subtle carved bronze rim encircling the center Sun Medallion
  const medallionRing = new THREE.Mesh(
    new THREE.RingGeometry(medallionRadius - 0.12, medallionRadius + 0.06, 48),
    mats.antiqueBronze,
  );
  medallionRing.rotation.x = -Math.PI * 0.5;
  medallionRing.position.set(0, 0.026, 0);
  medallionRing.receiveShadow = true;
  floorGroup.add(medallionRing);

  // Scattered fallen crimson flower petals across the flagstones via InstancedMesh (visible in View A foreground!)
  const petalCount = 72;
  const petalGeo = new THREE.PlaneGeometry(0.18, 0.11);
  const petalInst = new THREE.InstancedMesh(petalGeo, mats.petalRed, petalCount);
  const dummy = new THREE.Object3D();
  const colorTint = new THREE.Color();
  for (let i = 0; i < petalCount; i++) {
    const px = Math.sin(i * 19.3) * (deckWidth * 0.42);
    const pz = Math.cos(i * 11.7) * (deckDepth * 0.42);
    dummy.position.set(px, 0.028, pz);
    dummy.rotation.set(-Math.PI * 0.5 + Math.sin(i) * 0.08, i * 1.37, 0);
    const sc = 0.75 + (i % 5) * 0.18;
    dummy.scale.set(sc, sc * 0.85, 1);
    dummy.updateMatrix();
    petalInst.setMatrixAt(i, dummy.matrix);
    colorTint.setHSL(0.98 + (i % 3) * 0.01, 0.72, 0.34 + (i % 4) * 0.04);
    petalInst.setColorAt(i, colorTint);
  }
  petalInst.instanceMatrix.needsUpdate = true;
  if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
  petalInst.computeBoundingSphere();
  floorGroup.add(petalInst);

  // =========================================================================
  // TOGGLEABLE 1.8m FIGHTER SCALE REFERENCE PAIR
  // =========================================================================
  const fightersGroup = new THREE.Group();
  fightersGroup.name = 'FighterScaleReference';
  fightersGroup.visible = false;

  const p1Group = createFighterMannequin(mats.fighterP1, 1, 'FighterP1_1.8m');
  p1Group.position.set(-4.2, 0, 0.4);
  fightersGroup.add(p1Group);

  const p2Group = createFighterMannequin(mats.fighterP2, -1, 'FighterP2_1.8m');
  p2Group.position.set(4.2, 0, 0.4);
  fightersGroup.add(p2Group);

  floorGroup.add(fightersGroup);

  // =========================================================================
  // TOGGLEABLE PLAYABLE ARENA BOUNDS & 1m TACTICAL GRID OVERLAY
  // =========================================================================
  const boundsGroup = new THREE.Group();
  boundsGroup.name = 'PlayableBoundsOverlay';
  boundsGroup.visible = false;

  const hw = ARENA_DIMENSIONS.playableHalfWidth;
  const minZ = ARENA_DIMENSIONS.playableMinZ;
  const maxZ = ARENA_DIMENSIONS.playableMaxZ;

  // Cyan perimeter playable boundary rectangle
  const borderPts = [
    new THREE.Vector3(-hw, 0.05, minZ),
    new THREE.Vector3(hw, 0.05, minZ),
    new THREE.Vector3(hw, 0.05, maxZ),
    new THREE.Vector3(-hw, 0.05, maxZ),
    new THREE.Vector3(-hw, 0.05, minZ),
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  const borderLine = new THREE.Line(
    borderGeo,
    new THREE.LineBasicMaterial({ color: 0x22e0ff }),
  );
  boundsGroup.add(borderLine);

  // Center fight axis line (z = 0.4)
  const axisPts = [
    new THREE.Vector3(-hw, 0.055, 0.4),
    new THREE.Vector3(hw, 0.055, 0.4),
  ];
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(axisPts),
    new THREE.LineBasicMaterial({ color: 0xffb85c }),
  );
  boundsGroup.add(axisLine);

  // Subtle 2m measurement ticks across playable width
  const tickMat = new THREE.LineBasicMaterial({
    color: 0x22e0ff,
    transparent: true,
    opacity: 0.45,
  });
  for (let x = -10; x <= 10; x += 2) {
    const tGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, 0.045, minZ),
      new THREE.Vector3(x, 0.045, maxZ),
    ]);
    boundsGroup.add(new THREE.Line(tGeo, tickMat));
  }

  floorGroup.add(boundsGroup);

  return {
    floorGroup,
    fightersGroup,
    p1Group,
    p2Group,
    boundsGroup,
  };
}
