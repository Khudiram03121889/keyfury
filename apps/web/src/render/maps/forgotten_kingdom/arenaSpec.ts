export type CameraViewId =
  | 'front'
  | 'left'
  | 'right'
  | 'depth'
  | 'overview'
  | 'fight';

export type LightingMoodId = 'sunset' | 'dawn' | 'eclipse';

export type LayerKey =
  | 'layer1Sky'
  | 'layer2Mountains'
  | 'layer3Temple'
  | 'layer4Props'
  | 'layer5Floor';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CameraPreset {
  id: CameraViewId;
  shortLabel: string;
  title: string;
  description: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
}

export interface LayerMeta {
  key: LayerKey;
  index: number;
  label: string;
  parallaxNote: string;
}

export interface PaletteSwatch {
  name: string;
  hex: string;
  role: string;
}

/**
 * Exact 3D measurements matching "The Forgotten Kingdom — 3D Map Design Sheet":
 * - Arena Width (Playable Area): ~30 - 40 m -> 34.0 m total deck, 28.0 m playable fight span
 * - Arena Depth: ~12 - 15 m -> 13.5 m total deck
 * - Character Height: ~1.8 m
 */
export const ARENA_DIMENSIONS = {
  deckWidth: 34.0,
  deckDepth: 13.5,
  playableHalfWidth: 11.2,
  playableMinZ: -3.2,
  playableMaxZ: 3.2,
  medallionRadius: 3.7,
  characterHeight: 1.8,
  floorY: 0.0,
  cliffDropHeight: 16.0,
} as const;

export const COLOR_PALETTE: readonly PaletteSwatch[] = [
  { name: 'Sky / Atmosphere', hex: '#522B78', role: 'Twilight zenith & haze' },
  { name: 'Sun / Light', hex: '#F27D3B', role: 'Sunset key & horizon glow' },
  { name: 'Stone (Temple)', hex: '#7A5C44', role: 'Weathered sandstone ruins' },
  { name: 'Floor (Arena)', hex: '#6E6A6E', role: 'Slate flagstones & medallion' },
  { name: 'Accents (Magic)', hex: '#15D5FF', role: 'Portal core & energy crystals' },
  { name: 'Vegetation', hex: '#2E5E2A', role: 'Hanging vines & moss' },
  { name: 'Metal (Bronze)', hex: '#A97848', role: 'Temple bell, chains & trim' },
  { name: 'Banner / Fabric', hex: '#9C1C24', role: 'Crimson sun banners' },
] as const;

export const LAYER_BREAKDOWN: readonly LayerMeta[] = [
  {
    key: 'layer1Sky',
    index: 1,
    label: 'Sky & Atmosphere',
    parallaxNote: 'Clouds, Sun, Birds',
  },
  {
    key: 'layer2Mountains',
    index: 2,
    label: 'Mountains & Distant City',
    parallaxNote: 'Horizon Silhouette',
  },
  {
    key: 'layer3Temple',
    index: 3,
    label: 'Main Temple & Waterfalls',
    parallaxNote: 'Slow Parallax',
  },
  {
    key: 'layer4Props',
    index: 4,
    label: 'Side Structures & Props',
    parallaxNote: 'Medium Parallax',
  },
  {
    key: 'layer5Floor',
    index: 5,
    label: 'Fighting Floor',
    parallaxNote: 'Fixed Arena Deck',
  },
] as const;

export const CAMERA_PRESETS: Record<CameraViewId, CameraPreset> = {
  front: {
    id: 'front',
    shortLabel: 'A · Front Cam',
    title: 'A. Front View (In-Game Camera)',
    description: '16:9 fighting game stage camera aligned with the temple axis and sun.',
    position: { x: 0, y: 3.25, z: 21.8 },
    target: { x: 0, y: 3.1, z: -4.0 },
    fov: 46,
  },
  left: {
    id: 'left',
    shortLabel: 'B · Left Angle',
    title: 'B. Left Side Angle (Perspective View)',
    description: 'Guardian Lion statue, crimson sun banner, stone portico, and brazier.',
    position: { x: -3.2, y: 2.95, z: 11.4 },
    target: { x: -12.4, y: 2.75, z: -0.8 },
    fov: 46,
  },
  right: {
    id: 'right',
    shortLabel: 'C · Right Angle',
    title: 'C. Right Side Angle (Perspective View)',
    description: 'Hanging bronze temple bell, heavy chains, blue crystals, and aqueducts.',
    position: { x: 4.0, y: 3.2, z: 11.8 },
    target: { x: 11.8, y: 3.4, z: -2.0 },
    fov: 46,
  },
  depth: {
    id: 'depth',
    shortLabel: 'D · 3/4 Depth',
    title: 'D. Depth / 3/4 View (Environment Context)',
    description: 'Elevated 3/4 establishing shot showing the cliff terrace, gorge, and citadel.',
    position: { x: -18.5, y: 11.2, z: 22.5 },
    target: { x: 1.5, y: 1.8, z: -7.5 },
    fov: 46,
  },
  overview: {
    id: 'overview',
    shortLabel: 'Top Overview',
    title: 'Map Overview (Top View)',
    description: 'Overhead tactical view of the 34m × 13.5m arena deck and center medallion.',
    position: { x: 0, y: 31.0, z: 4.2 },
    target: { x: 0, y: 0.0, z: -0.4 },
    fov: 44,
  },
  fight: {
    id: 'fight',
    shortLabel: 'Fight Cam',
    title: 'Live 2D Fighting Camera',
    description: 'Dynamic fighter-tracking camera. Use A/D (P1) and ←/→ (P2) to test spacing.',
    position: { x: 0, y: 2.8, z: 15.2 },
    target: { x: 0, y: 1.8, z: 0 },
    fov: 44,
  },
};

export interface FighterPairState {
  p1X: number;
  p2X: number;
}

export function clampFighterX(x: number): number {
  const limit = ARENA_DIMENSIONS.playableHalfWidth;
  if (x < -limit) return -limit;
  if (x > limit) return limit;
  return x;
}

export function stepFighterPositions(
  state: FighterPairState,
  input: { p1Dir: -1 | 0 | 1; p2Dir: -1 | 0 | 1 },
  dt: number,
  speed = 6.2,
  minSeparation = 1.4,
): FighterPairState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  let nextP1 = clampFighterX(state.p1X + input.p1Dir * speed * safeDt);
  let nextP2 = clampFighterX(state.p2X + input.p2Dir * speed * safeDt);

  const dist = Math.abs(nextP2 - nextP1);
  if (dist < minSeparation) {
    const mid = (nextP1 + nextP2) * 0.5;
    if (state.p1X <= state.p2X) {
      nextP1 = clampFighterX(mid - minSeparation * 0.5);
      nextP2 = clampFighterX(mid + minSeparation * 0.5);
    } else {
      nextP1 = clampFighterX(mid + minSeparation * 0.5);
      nextP2 = clampFighterX(mid - minSeparation * 0.5);
    }
  }

  return { p1X: nextP1, p2X: nextP2 };
}

export function computeFightingCameraGoal(state: FighterPairState): {
  position: Vec3Tuple;
  target: Vec3Tuple;
} {
  const midpointX = (state.p1X + state.p2X) * 0.5;
  const clampedMidX = Math.max(-5.2, Math.min(5.2, midpointX * 0.72));
  const separation = Math.abs(state.p2X - state.p1X);
  const dynamicZ = 11.4 + Math.min(7.2, Math.max(0, (separation - 3.5) * 0.48));
  const dynamicY = 2.45 + (dynamicZ - 11.4) * 0.12;

  return {
    position: { x: clampedMidX, y: dynamicY, z: dynamicZ },
    target: { x: clampedMidX * 0.85, y: 1.85, z: -2.2 },
  };
}

export function createDefaultLayerVisibility(): Record<LayerKey, boolean> {
  return {
    layer1Sky: true,
    layer2Mountains: true,
    layer3Temple: true,
    layer4Props: true,
    layer5Floor: true,
  };
}

export interface BellPendulumState {
  /** Back-and-forth swing angle around the horizontal portico crossbar (radians). */
  pitchX: number;
  /** Angular velocity around the X-axis (rad/s). */
  velocityX: number;
  /** Sideways roll around the Z-axis — always 0 so the bell never clips the side columns. */
  rollZ: 0;
}

export const BELL_PHYSICS = {
  maxSwingRad: 0.42, // ~24 deg front-to-back arc (clear of lintel & chains)
  maxVelocityRadPerSec: 2.15,
  stiffness: 6.4,
  damping: 0.92,
} as const;

export function applyBellStrike(
  state: BellPendulumState,
  strength = 1.0,
): BellPendulumState {
  // Push in the current motion direction (or forward if nearly still) for natural heavy-bell momentum
  const dir = Math.abs(state.velocityX) > 0.08 ? Math.sign(state.velocityX) : 1;
  const impulse = 1.35 * Math.max(0.25, Math.min(1.5, strength)) * dir;
  const nextVel = Math.max(
    -BELL_PHYSICS.maxVelocityRadPerSec,
    Math.min(BELL_PHYSICS.maxVelocityRadPerSec, state.velocityX + impulse),
  );
  return {
    pitchX: state.pitchX,
    velocityX: nextVel,
    rollZ: 0,
  };
}

export function stepBellPendulum(
  state: BellPendulumState,
  elapsedSec: number,
  dt: number,
): BellPendulumState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const ambientBreeze = Math.sin(elapsedSec * 1.1) * 0.035;
  const accel =
    -BELL_PHYSICS.stiffness * (state.pitchX - ambientBreeze) -
    BELL_PHYSICS.damping * state.velocityX;

  let nextVel = state.velocityX + accel * safeDt;
  let nextPitch = state.pitchX + nextVel * safeDt;

  // Softly arrest at maximum physical swing angle so it never over-rotates or clips
  if (nextPitch > BELL_PHYSICS.maxSwingRad) {
    nextPitch = BELL_PHYSICS.maxSwingRad;
    if (nextVel > 0) nextVel = -nextVel * 0.25;
  } else if (nextPitch < -BELL_PHYSICS.maxSwingRad) {
    nextPitch = -BELL_PHYSICS.maxSwingRad;
    if (nextVel < 0) nextVel = -nextVel * 0.25;
  }

  return {
    pitchX: nextPitch,
    velocityX: nextVel,
    rollZ: 0,
  };
}

