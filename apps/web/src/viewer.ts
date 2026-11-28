import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Character3DFighter, CombatState } from './game/character/Character3DController.js';
import { soundSynth } from './game/audio/SoundSynth.js';

// Setup Renderer & Scene
const container = document.getElementById('canvas-container')!;
const loadingOverlay = document.getElementById('loading-overlay')!;
const loadingStatus = document.getElementById('loading-status')!;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030712);
scene.fog = new THREE.FogExp2(0x030712, 0.04);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.1, 3.2);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Add high-end Studio PBR Environment Map for realistic metallic and specular reflections
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
const roomEnv = new RoomEnvironment();
scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(0, 1.0, 0);
controls.maxPolarAngle = Math.PI / 2 + 0.05; // don't go below floor
controls.minDistance = 0.5;
controls.maxDistance = 15;
(window as any).camera = camera;
(window as any).controls = controls;

// Grid & Pedestal
const grid = new THREE.GridHelper(10, 20, 0x00f0ff, 0x1e293b);
grid.position.y = 0;
scene.add(grid);

// Glow combat ring on ground
const ringGeo = new THREE.RingGeometry(1.2, 1.25, 64);
const ringMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide });
const ring = new THREE.Mesh(ringGeo, ringMat);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.001;
scene.add(ring);

// Expanding Shockwave Ring in Viewer
const viewerShockwaveGeo = new THREE.RingGeometry(0.26, 0.35, 48);
const viewerShockwaveMat = new THREE.MeshBasicMaterial({
  color: 0x60a5fa,
  transparent: true,
  opacity: 0.0,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const viewerShockwaveMesh = new THREE.Mesh(viewerShockwaveGeo, viewerShockwaveMat);
viewerShockwaveMesh.rotation.x = -Math.PI / 2;
viewerShockwaveMesh.position.set(0, 0.03, 0.45);
viewerShockwaveMesh.visible = false;
scene.add(viewerShockwaveMesh);

let viewerShockwaveAge = -1;
const VIEWER_SHOCKWAVE_DUR = 0.48;
let viewerSmashTriggeredThisCycle = false;

function triggerViewerSmashShockwave(colorHex = 0x60a5fa, verticalForward = false) {
  viewerShockwaveAge = 0;
  viewerShockwaveMesh.visible = true;
  if (verticalForward) {
    viewerShockwaveMesh.rotation.set(0, 0, 0);
    viewerShockwaveMesh.position.set(0, 1.52, 1.08);
    viewerShockwaveMat.blending = THREE.NormalBlending;
    viewerShockwaveMat.opacity = 0.48;
  } else {
    viewerShockwaveMesh.rotation.set(-Math.PI / 2, 0, 0);
    viewerShockwaveMesh.position.set(0, 0.04, 0.55);
    viewerShockwaveMat.blending = THREE.AdditiveBlending;
    viewerShockwaveMat.opacity = 0.85;
  }
  viewerShockwaveMesh.scale.setScalar(0.4);
  viewerShockwaveMat.color.setHex(colorHex);
  viewerShockwaveMat.needsUpdate = true;
  if (colorHex === 0x60a5fa) {
    soundSynth.ensureUnlocked();
    soundSynth.playVibraniumShieldClang();
  }
}

// Lights
const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.62);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
keyLight.position.set(2, 4, 3);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
fillLight.position.set(-3, 2, -2);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xff0077, 1.85);
rimLight.position.set(0, 3, -4);
scene.add(rimLight);

// GLTF Loader with Meshopt Support
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

// State tracking
let currentModel: THREE.Object3D | null = null;
let currentFighter: Character3DFighter | null = null;
let skeletonHelper: THREE.SkeletonHelper | null = null;
let wireframeActive = false;
let autoRotateActive = false;
let currentModelKey = 'ironman';

// Model specifications metadata
const MODEL_CONFIGS: Record<string, { path: string; name: string; isFighter: boolean; fighterId?: string; info: string }> = {
  ironman: {
    path: '/assets/3d/characters/ironman.glb',
    name: 'ironman.glb (Armored Avenger)',
    isFighter: true,
    fighterId: 'ironman',
    info: '<strong>Iron Man (Mark 85 Nanotech):</strong> Blender-rigged Mark 85 armor with triangular Y-strut Arc Reactor, dual palm repulsors, knuckle flash punch, open-palm repulsor beam, articulated back jets, retractable shoulder micro-missile pods with homing rockets, continuous Unibeam chest laser, and Endgame thruster-rush nanotech trunk-ram punch.'
  },
  captain_america: {
    path: '/assets/3d/characters/captain_america.glb',
    name: 'captain_america.glb (First Avenger)',
    isFighter: true,
    fighterId: 'captain_america',
    info: '<strong>Captain America (Steve Rogers):</strong> Master tactician equipped with 3D procedural Vibranium Shield mounted to left forearm, featuring dynamic kinetic blue energy pulse, Shield Rim Jabs, Spartan Front Kicks, Overhead Vault Smashes, and Shield Throws.'
  },
  thor: {
    path: '/assets/3d/characters/thor.glb',
    name: 'thor.glb (God of Thunder)',
    isFighter: true,
    fighterId: 'thor',
    info: '<strong>Thor Odinson:</strong> God of Thunder wielding Uru-forged Mjolnir with glowing Nordic runes, crackling lightning currents, Pommel Thrust, Hammer Backhand, Mjolnir Throw & Return, Mjolnir Vortex Spin, Lightning Ground-Breaker, and Skyward Thunderstrike.'
  },
  hulk: {
    path: '/assets/3d/characters/hulk.glb',
    name: 'hulk.glb (Gamma Goliath)',
    isFighter: true,
    fighterId: 'hulk',
    info: '<strong>The Incredible Hulk:</strong> 2.45m gamma-powered juggernaut (1.25x scale) with glowing gamma radiation emitters, Boulder Cross punches, Rising Uppercuts, Earthquake Stomps, Double-Fist Ground Slams, and iconic Thunderclaps.'
  }
};

function updateStats(root: THREE.Object3D, config: typeof MODEL_CONFIGS[string]) {
  let vertexCount = 0;
  let triangleCount = 0;
  let bonesFound = 0;

  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      const geom = mesh.geometry;
      if (geom.attributes.position) {
        vertexCount += geom.attributes.position.count;
      }
      if (geom.index) {
        triangleCount += geom.index.count / 3;
      } else if (geom.attributes.position) {
        triangleCount += geom.attributes.position.count / 3;
      }
    }
    if ((node as THREE.Bone).isBone) {
      bonesFound++;
    }
  });

  const bbox = new THREE.Box3();
  const isTransientVfx = (n: string) =>
    n.includes('skyward_bolt') ||
    n.startsWith('IronMan_Unibeam') ||
    n.startsWith('IronMan_Palm_Blast') ||
    n.startsWith('IronMan_Knuckle_Flash') ||
    n.startsWith('IronMan_Nano_Ram') ||
    n.startsWith('IronMan_Leg_Clamp') ||
    n.startsWith('IronMan_PalmJet') ||
    n.startsWith('IronMan_BackJet_Flame') ||
    n.startsWith('IronMan_BootFlame') ||
    n.startsWith('IronMan_MicroMissile') ||
    n.startsWith('IronMan_SkyDive_Shockwave');
  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh && node.visible && !isTransientVfx(node.name || '')) {
      let hiddenParent = false;
      let cur: THREE.Object3D | null = node;
      while (cur) {
        if (!cur.visible || cur.name === 'thor_skyward_bolt' || cur.name === 'thor_opponent_lightning_bolt') {
          hiddenParent = true;
          break;
        }
        cur = cur.parent;
      }
      if (!hiddenParent) {
        bbox.expandByObject(node);
      }
    }
  });
  if (bbox.isEmpty()) bbox.setFromObject(root);
  const size = bbox.getSize(new THREE.Vector3());
  const minY = bbox.min.y;

  document.getElementById('stat-name')!.textContent = config.name.split(' ')[0];
  document.getElementById('stat-verts')!.textContent = vertexCount.toLocaleString();
  document.getElementById('stat-faces')!.textContent = Math.round(triangleCount).toLocaleString();
  document.getElementById('stat-height')!.textContent = size.y.toFixed(4) + ' m';
  document.getElementById('stat-width')!.textContent = size.x.toFixed(4) + ' m';
  document.getElementById('stat-depth')!.textContent = size.z.toFixed(4) + ' m';
  
  const groundEl = document.getElementById('stat-ground')!;
  groundEl.textContent = `Y = ${minY.toFixed(4)} m`;
  if (Math.abs(minY) < 0.01) {
    groundEl.style.color = '#4ade80';
  } else {
    groundEl.style.color = '#f59e0b';
  }

  document.getElementById('stat-bones')!.textContent = bonesFound > 0 ? `${bonesFound} detected` : 'Static Mesh';
  document.getElementById('info-description')!.innerHTML = config.info;
}

function applyWireframe(root: THREE.Object3D, enabled: boolean) {
  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => ((m as any).wireframe = enabled));
      } else if (mesh.material) {
        (mesh.material as any).wireframe = enabled;
      }
    }
  });
}

let activeCombatState: CombatState = 'idle';
let combatLoopDelay = 0;

function playAction(fighter: Character3DFighter, state: CombatState, forceVariant?: 'A' | 'B') {
  isPaused = false;
  activeCombatState = state;
  viewerSmashTriggeredThisCycle = false;
  switch (state) {
    case 'idle':
      fighter.playIdle();
      break;
    case 'jab':
      fighter.playJab(forceVariant);
      break;
    case 'kick':
      fighter.playKick(forceVariant);
      break;
    case 'heavy':
      fighter.playHeavy(forceVariant);
      break;
    case 'weapon':
      fighter.playWeapon(forceVariant);
      break;
    case 'hit_light':
      fighter.playHitLight();
      break;
    case 'ko':
      fighter.playKnockout();
      break;
    case 'victory':
      fighter.playVictory();
      break;
  }
  updatePoseButtonLabels(currentModelKey, fighter, state);
}

function updatePoseButtonLabels(modelKey: string, fighter?: Character3DFighter | null, activeState?: CombatState) {
  const isCap = modelKey === 'captain_america';
  const isHulk = modelKey === 'hulk';
  const isThor = modelKey === 'thor';
  const isIron = modelKey === 'ironman';
  if (!isCap && !isHulk && !isThor && !isIron) {
    const map: Record<string, string> = {
      'pose-idle': 'Idle Stance',
      'pose-jab': 'Kinetic Jab',
      'pose-kick': 'Axe Kick',
      'pose-heavy': 'Heavy Slam',
      'pose-weapon': 'Weapon Finisher',
    };
    Object.entries(map).forEach(([id, label]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    return;
  }

  if (isIron) {
    const jabLabel = activeState === 'jab' && fighter
      ? (fighter.currentAttackIsAlt ? 'Repulsor Palm Beam [B]' : 'Repulsor Straight [A]')
      : 'Straight ↔ Palm Beam [A/B]';
    const kickLabel = activeState === 'kick' && fighter
      ? (fighter.currentAttackIsAlt ? 'Shoulder Micro-Missiles [B]' : 'Nanotech Leg-Ram [A]')
      : 'Leg-Ram ↔ Missiles [A/B]';
    const heavyLabel = activeState === 'heavy' && fighter
      ? (fighter.currentAttackIsAlt ? 'Nanotech Ram Punch [B]' : 'Unibeam Overdrive [A]')
      : 'Unibeam ↔ Nano Ram [A/B]';
    const weaponLabel = activeState === 'weapon' && fighter
      ? (fighter.currentAttackIsAlt ? 'Unibeam Overdrive [W]' : 'Nanotech Ram Punch')
      : 'Nanotech Ram Punch';

    const map: Record<string, string> = {
      'pose-idle': 'Fighting Stance',
      'pose-jab': jabLabel,
      'pose-kick': kickLabel,
      'pose-heavy': heavyLabel,
      'pose-weapon': weaponLabel,
    };
    Object.entries(map).forEach(([id, label]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    return;
  }

  if (isThor) {
    const jabLabel = activeState === 'jab' && fighter
      ? (fighter.currentAttackIsAlt ? 'Hammer Backhand [B]' : 'Pommel Thrust [A]')
      : 'Pommel Thrust ↔ Backhand [A/B]';
    const kickLabel = activeState === 'kick' && fighter
      ? (fighter.currentAttackIsAlt ? 'Mjolnir Vortex Spin [B]' : 'Mjolnir Throw [A]')
      : 'Throw ↔ Vortex Spin [A/B]';
    const heavyLabel = activeState === 'heavy' && fighter
      ? (fighter.currentAttackIsAlt ? 'Heavy Alt [B]: Bolt' : 'Ground-Breaker [A]')
      : 'Ground-Breaker ↔ Bolt [A/B]';
    const weaponLabel = activeState === 'weapon' && fighter
      ? (fighter.currentAttackIsAlt ? 'Ground-Breaker [W]' : 'Skyward Thunderstrike')
      : 'Skyward Thunderstrike';

    const map: Record<string, string> = {
      'pose-idle': 'Fighting Stance',
      'pose-jab': jabLabel,
      'pose-kick': kickLabel,
      'pose-heavy': heavyLabel,
      'pose-weapon': weaponLabel,
    };
    Object.entries(map).forEach(([id, label]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    return;
  }

  if (isHulk) {
    const jabLabel = activeState === 'jab' && fighter
      ? (fighter.currentAttackIsAlt ? 'Rising Uppercut [B]' : 'Boulder Cross [A]')
      : 'Boulder Cross ↔ Uppercut [A/B]';
    const kickLabel = activeState === 'kick' && fighter
      ? (fighter.currentAttackIsAlt ? 'Brute Shoulder Tackle [B]' : 'Earthquake Stomp [A]')
      : 'Eq. Stomp ↔ Tackle [A/B]';
    const heavyLabel = activeState === 'heavy' && fighter
      ? (fighter.currentAttackIsAlt ? 'Iconic Thunderclap [B]' : 'Double-Fist Slam [A]')
      : 'Ground Slam ↔ Clap [A/B]';
    const weaponLabel = activeState === 'weapon' && fighter
      ? (fighter.currentAttackIsAlt ? 'Double-Fist Slam [B]' : 'Iconic Thunderclap')
      : 'Iconic Thunderclap';

    const map: Record<string, string> = {
      'pose-idle': 'Fighting Stance',
      'pose-jab': jabLabel,
      'pose-kick': kickLabel,
      'pose-heavy': heavyLabel,
      'pose-weapon': weaponLabel,
    };
    Object.entries(map).forEach(([id, label]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    return;
  }

  const jabLabel = activeState === 'jab' && fighter
    ? (fighter.currentAttackIsAlt ? 'Cross Body Punch [B]' : 'Shield Rim Jab [A]')
    : 'Rim Jab ↔ Cross [A/B]';
  const kickLabel = activeState === 'kick' && fighter
    ? (fighter.currentAttackIsAlt ? 'Spinning Heel Hook [B]' : 'Spartan Front Kick [A]')
    : 'Front Kick ↔ Spin [A/B]';
  const heavyLabel = activeState === 'heavy' && fighter
    ? (fighter.currentAttackIsAlt ? 'Shield Ricochet Throw [B]' : 'Shield Vault Smash [A]')
    : 'Vault Smash ↔ Throw [A/B]';
  const weaponLabel = activeState === 'weapon' && fighter
    ? (fighter.currentAttackIsAlt ? 'Vault Smash [B]' : 'Shield Ricochet Throw')
    : 'Shield Ricochet Throw';

  const map: Record<string, string> = {
    'pose-idle': 'Fighting Stance',
    'pose-jab': jabLabel,
    'pose-kick': kickLabel,
    'pose-heavy': heavyLabel,
    'pose-weapon': weaponLabel,
  };
  Object.entries(map).forEach(([id, label]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = label;
  });
}

function loadModel(modelKey: string) {
  const resolvedKey = MODEL_CONFIGS[modelKey] ? modelKey : 'ironman';
  currentModelKey = resolvedKey;
  const config = MODEL_CONFIGS[resolvedKey];

  const modelSelect = document.getElementById('model-select') as HTMLSelectElement | null;
  if (modelSelect && modelSelect.value !== resolvedKey) {
    modelSelect.value = resolvedKey;
  }

  loadingOverlay.style.display = 'flex';
  loadingOverlay.style.opacity = '1';
  loadingStatus.textContent = `Loading ${config.name}...`;

  // Clean previous model
  if (currentModel) {
    scene.remove(currentModel);
    currentModel = null;
  }
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper = null;
  }
  currentFighter = null;

  if (config.isFighter && config.fighterId) {
    updatePoseButtonLabels(resolvedKey);
    // Instantiate Character3DFighter
    const fighter = new Character3DFighter(config.fighterId, 'left', loader, () => {
      currentFighter = fighter;
      (window as any).currentFighter = fighter;
      currentModel = fighter.group;
      
      // Center fighter in arena for inspection
      fighter.group.position.set(0, 0, 0);
      fighter.targetX = 0;
      fighter.setEntranceProgress(1.0);
      fighter.playIdle();
      fighter.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.frustumCulled = false;
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => {
              if ((mat as any).isMeshStandardMaterial) {
                const std = mat as THREE.MeshStandardMaterial;
                std.side = config.fighterId === 'captain_america' ? THREE.FrontSide : THREE.DoubleSide;
                const isAdditiveFx =
                  std.transparent ||
                  std.blending === THREE.AdditiveBlending ||
                  Boolean(mat.name && (mat.name.includes('Flame') || mat.name.includes('Exhaust') || mat.name.includes('Plasma') || mat.name.includes('Laser')));
                std.depthWrite = !isAdditiveFx;
                if (mat.name && (mat.name.includes('Plasma') || mat.name.includes('Laser'))) {
                  std.envMapIntensity = 0.15;
                } else if (config.fighterId === 'ironman') {
                  if (mat.name?.startsWith('IronMan_')) {
                    std.envMapIntensity = 0.30;
                    if (isAdditiveFx) {
                      std.transparent = true;
                      std.blending = THREE.AdditiveBlending;
                      std.depthWrite = false;
                    }
                  } else {
                    std.envMapIntensity = 1.65;
                    std.metalness = Math.max(0.75, std.metalness);
                    std.roughness = THREE.MathUtils.clamp(std.roughness, 0.18, 0.34);
                  }
                } else if (config.fighterId === 'thor') {
                  if (mat.name === 'Mjolnir_Runes_Glow' || mat.name === 'Mjolnir_Electric_Arcs_Glow') {
                    std.envMapIntensity = 0.25;
                  } else if (mat.name?.startsWith('Mjolnir_')) {
                    std.envMapIntensity = 0.95;
                  } else {
                    std.envMapIntensity = 0.42;
                    std.metalness = Math.min(0.18, std.metalness);
                    std.roughness = Math.max(0.56, std.roughness);
                  }
                } else if (config.fighterId === 'captain_america') {
                  std.envMapIntensity = mat.name?.startsWith('Shield_') ? 1.45 : 0.90;
                } else {
                  std.envMapIntensity = 2.2;
                  std.roughness = Math.max(0.2, std.roughness * 0.85);
                }
                std.needsUpdate = true;
              }
            });
          }
        }
      });

      scene.add(fighter.group);
      fighter.playIdle();
      if ((fighter as any).meshObject) {
        (fighter as any).meshObject.position.x = 0;
        (fighter as any).meshObject.rotation.y = 0;
        fighter.group.updateMatrixWorld(true);
      }
      if (isClean) {
        if (config.fighterId === 'ironman') {
          controls.target.set(0, 1.05, 0);
          camera.position.set(0, 1.15, 2.3);
        } else if (config.fighterId === 'captain_america') {
          controls.target.set(0, 1.05, 0);
          camera.position.set(0, 1.15, 2.3);
        } else if (config.fighterId === 'thor') {
          controls.target.set(0, 1.05, 0);
          camera.position.set(0, 1.18, 2.4);
        } else if (config.fighterId === 'hulk') {
          controls.target.set(0, 1.15, 0);
          camera.position.set(0, 1.35, 3.1);
        }
        controls.update();
      } else if (config.fighterId === 'hulk') {
        setCameraPosition(0, 1.1, 4.4);
      }

      // Update Skeleton Helper
      if ((document.getElementById('toggle-skeleton') as HTMLInputElement).checked) {
        skeletonHelper = new THREE.SkeletonHelper(fighter.group);
        scene.add(skeletonHelper);
      }

      applyWireframe(fighter.group, wireframeActive);
      updateStats(fighter.group, config);

      loadingOverlay.style.opacity = '0';
      loadingOverlay.style.display = 'none';
      (window as any).__viewerReady = true;

      const autoCapture = urlParams.get('autoCapture') === '1' || urlParams.get('autoCapture') === 'true';
      if (autoCapture && config.fighterId) {
        document.title = 'CAPTURING_' + config.fighterId;
        const doCapture = () => {
          controls.update();
          renderer.render(scene, camera);
          const mime = config.fighterId === 'ironman' ? 'image/png' : 'image/jpeg';
          const dataUrl = renderer.domElement.toDataURL(mime, 0.95);
          const host = window.location.hostname === '10.0.2.2' ? '10.0.2.2' : 'localhost';
          fetch(`http://${host}:5174/save-character-image`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ characterId: config.fighterId, dataUrl })
          }).then((r) => r.json()).then((res) => {
            console.log('Capture response for ' + config.fighterId + ':', res);
            document.title = 'SAVED_' + config.fighterId;
            const sequence: string[] = ['ironman', 'captain_america', 'thor', 'hulk'];
            const curIdx = sequence.indexOf(config.fighterId!);
            if (curIdx >= 0 && curIdx < sequence.length - 1) {
              const nextId = sequence[curIdx + 1];
              console.log('Auto-loading next character for capture:', nextId);
              setTimeout(() => {
                loadModel(nextId);
              }, 800);
            }
          }).catch((err) => {
            console.warn('Capture post failed, retrying in 1s...', err);
            setTimeout(doCapture, 1000);
          });
        };
        setTimeout(doCapture, 1200);
      }
    });
  } else {
    // Load raw GLTF directly
    loader.load(
      config.path,
      (gltf) => {
        currentModel = gltf.scene;

        scene.add(currentModel);

        // Center raw model
        const box = new THREE.Box3().setFromObject(currentModel);
        const center = box.getCenter(new THREE.Vector3());
        currentModel.position.x -= center.x;
        currentModel.position.z -= center.z;
        if (box.min.y < 0) {
          currentModel.position.y -= box.min.y;
        }

        // Enhance PBR reflections on raw mesh
        currentModel.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            if (mesh.material) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((mat) => {
                if ((mat as any).isMeshStandardMaterial) {
                  const std = mat as THREE.MeshStandardMaterial;
                  std.envMapIntensity = 2.2;
                  std.needsUpdate = true;
                }
              });
            }
          }
        });

        if ((document.getElementById('toggle-skeleton') as HTMLInputElement).checked) {
          skeletonHelper = new THREE.SkeletonHelper(currentModel);
          scene.add(skeletonHelper);
        }

        applyWireframe(currentModel, wireframeActive);
        updateStats(currentModel, config);

        loadingOverlay.style.opacity = '0';
        setTimeout(() => (loadingOverlay.style.display = 'none'), 300);
      },
      undefined,
      (err) => {
        console.error('Failed to load model:', err);
        loadingStatus.textContent = `Error loading model: ${err}`;
      }
    );
  }
}

// Camera Angles
function setCameraPosition(x: number, y: number, z: number) {
  const isHulk = currentModelKey === 'hulk';
  const zoom = isHulk ? 1.24 : 1.0;
  const target = new THREE.Vector3(0, isHulk ? 1.35 : 1.05, 0);
  controls.target.copy(target);
  camera.position.set(x * zoom, (isHulk ? y + 0.32 : y), z * zoom);
  controls.update();
}

document.getElementById('cam-front')?.addEventListener('click', () => setCameraPosition(0, 1.1, 4.4));
document.getElementById('cam-3quarter')?.addEventListener('click', () => setCameraPosition(2.8, 1.3, 3.4));
document.getElementById('cam-profile-r')?.addEventListener('click', () => setCameraPosition(4.4, 1.1, 0));
document.getElementById('cam-profile-l')?.addEventListener('click', () => setCameraPosition(-4.4, 1.1, 0));
document.getElementById('cam-back')?.addEventListener('click', () => setCameraPosition(0, 1.1, -4.4));
document.getElementById('cam-top')?.addEventListener('click', () => setCameraPosition(0, 5.0, 0.2));
document.getElementById('cam-reset')?.addEventListener('click', () => {
  if (currentModel) {
    const box = new THREE.Box3().setFromObject(currentModel);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    controls.target.copy(center);
    camera.position.set(center.x, center.y + 0.2, center.z + size.y * 1.8);
    controls.update();
  }
});

// Poses & Animations
const poseButtons: Record<string, CombatState> = {
  'pose-idle': 'idle',
  'pose-walk': 'walk' as any,
  'pose-jab': 'jab',
  'pose-kick': 'kick',
  'pose-heavy': 'heavy',
  'pose-weapon': 'weapon',
  'pose-flinch': 'hit_light',
  'pose-ko': 'ko',
  'pose-victory': 'victory'
};

Object.entries(poseButtons).forEach(([btnId, state]) => {
  document.getElementById(btnId)?.addEventListener('click', () => {
    if (currentFighter) {
      playAction(currentFighter, state);
      document.querySelectorAll('.action-btn').forEach((b) => b.classList.remove('active'));
      document.getElementById(btnId)?.classList.add('active');
    }
  });
});

// Display Toggles
const toggleAutoRotate = document.getElementById('toggle-autorotate') as HTMLInputElement;
toggleAutoRotate?.addEventListener('change', (e) => {
  autoRotateActive = (e.target as HTMLInputElement).checked;
  controls.autoRotate = autoRotateActive;
  controls.autoRotateSpeed = 2.0;
});

const toggleWireframe = document.getElementById('toggle-wireframe') as HTMLInputElement;
toggleWireframe?.addEventListener('change', (e) => {
  wireframeActive = (e.target as HTMLInputElement).checked;
  if (currentModel) {
    applyWireframe(currentModel, wireframeActive);
  }
});

const toggleSkeleton = document.getElementById('toggle-skeleton') as HTMLInputElement;
toggleSkeleton?.addEventListener('change', (e) => {
  const show = (e.target as HTMLInputElement).checked;
  if (show && currentModel && !skeletonHelper) {
    skeletonHelper = new THREE.SkeletonHelper(currentModel);
    scene.add(skeletonHelper);
  } else if (!show && skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper = null;
  }
});

const toggleGrid = document.getElementById('toggle-grid') as HTMLInputElement;
toggleGrid?.addEventListener('change', (e) => {
  const show = (e.target as HTMLInputElement).checked;
  grid.visible = show;
  ring.visible = show;
});

// Lighting setups
document.getElementById('light-studio')?.addEventListener('click', () => {
  keyLight.color.setHex(0xffffff);
  keyLight.intensity = 2.5;
  fillLight.color.setHex(0x38bdf8);
  fillLight.intensity = 1.2;
  rimLight.color.setHex(0xff0077);
  rimLight.intensity = 2.8;
  ambientLight.color.setHex(0xdbeafe);
  ambientLight.intensity = 0.7;
  scene.background = new THREE.Color(0x030712);
  document.getElementById('light-studio')?.classList.add('active');
  document.getElementById('light-daylight')?.classList.remove('active');
});

document.getElementById('light-daylight')?.addEventListener('click', () => {
  keyLight.color.setHex(0xffffff);
  keyLight.intensity = 3.2;
  fillLight.color.setHex(0xfff7ed);
  fillLight.intensity = 1.8;
  rimLight.color.setHex(0xffedd5);
  rimLight.intensity = 1.0;
  ambientLight.color.setHex(0xffffff);
  ambientLight.intensity = 1.2;
  scene.background = new THREE.Color(0x1e293b);
  document.getElementById('light-daylight')?.classList.add('active');
  document.getElementById('light-studio')?.classList.remove('active');
});

// Model Select Listener
const modelSelect = document.getElementById('model-select') as HTMLSelectElement;
modelSelect?.addEventListener('change', (e) => {
  const selected = (e.target as HTMLSelectElement).value;
  loadModel(selected);
});

// Window Resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    const header = document.querySelector('.header-bar') as HTMLElement;
    const shouldHide = header && header.style.display !== 'none';
    const val = shouldHide ? 'none' : '';
    document.querySelectorAll('.header-bar, .left-panel, .right-panel, .controls-hint').forEach((p) => {
      (p as HTMLElement).style.display = val;
    });
    grid.visible = !shouldHide;
    ring.visible = !shouldHide;
    scene.background = shouldHide ? new THREE.Color(0x070b16) : new THREE.Color(0x030712);
  } else if (e.key === 'c' || e.key === 'C') {
    controls.update();
    renderer.render(scene, camera);
    const mime = currentModelKey === 'ironman' ? 'image/png' : 'image/jpeg';
    const dataUrl = renderer.domElement.toDataURL(mime, 0.95);
    const host = window.location.hostname === '10.0.2.2' ? '10.0.2.2' : 'localhost';
    fetch(`http://${host}:5174/save-character-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId: currentModelKey, dataUrl })
    }).then(r => r.json()).then(res => {
      console.log('Saved image for', currentModelKey, res);
      document.title = 'SAVED_' + currentModelKey;
    }).catch(err => {
      console.error('Save failed:', err);
    });
  } else if (e.key === '7') {
    loadModel('ironman');
  } else if (e.key === '8') {
    loadModel('captain_america');
  } else if (e.key === '9') {
    loadModel('thor');
  } else if (e.key === '0') {
    loadModel('hulk');
  } else if (e.key === 'f' || e.key === 'F') {
    document.getElementById('cam-reset')?.click();
  } else if (e.key === '1') {
    document.getElementById('cam-front')?.click();
  } else if (e.key === '2') {
    document.getElementById('cam-3quarter')?.click();
  } else if (e.key === '3') {
    document.getElementById('cam-profile-r')?.click();
  } else if (e.key === '4') {
    document.getElementById('cam-profile-l')?.click();
  } else if (e.key === '5') {
    document.getElementById('cam-back')?.click();
  } else if (e.key === ' ') {
    // Spacebar triggers random attack
    const attacks: CombatState[] = ['jab', 'kick', 'heavy'];
    const chosen = attacks[Math.floor(Math.random() * attacks.length)];
    if (currentFighter) {
      playAction(currentFighter, chosen);
    }
  }
});

// Animation Loop
let lastTime = performance.now();
let totalElapsed = 0;
let isPaused = false;

(window as any).pauseAnimation = (paused: boolean) => {
  isPaused = paused;
};

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dt = isPaused ? 0 : Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  if (!isPaused) {
    totalElapsed += dt;
  }

  controls.update();

  if (viewerShockwaveAge >= 0) {
    viewerShockwaveAge += dt;
    if (viewerShockwaveAge >= VIEWER_SHOCKWAVE_DUR) {
      viewerShockwaveAge = -1;
      viewerShockwaveMesh.visible = false;
    } else {
      const sp = viewerShockwaveAge / VIEWER_SHOCKWAVE_DUR;
      viewerShockwaveMesh.scale.setScalar(THREE.MathUtils.lerp(0.4, 3.2, sp));
      viewerShockwaveMat.opacity = Math.max(0, 0.95 * (1.0 - sp));
    }
  }

  if (currentFighter && !isPaused) {
    currentFighter.update(dt, totalElapsed);
    if ((currentFighter as any).meshObject) {
      (currentFighter as any).meshObject.position.x = 0;
      (currentFighter as any).meshObject.rotation.y = 0;
      currentFighter.group.position.x = 0;
      currentFighter.group.updateMatrixWorld(true);
      if ((currentModelKey === 'thor' || currentModelKey === 'ironman') && (currentFighter as any).heroDef?.updateVFX) {
        (currentFighter as any).heroDef.updateVFX(currentFighter, 0);
      }
    }
    if (
      currentModelKey === 'captain_america' &&
      ((currentFighter.getState() === 'heavy' && !currentFighter.currentAttackIsAlt) ||
        (currentFighter.getState() === 'weapon' && currentFighter.currentAttackIsAlt)) &&
      !viewerSmashTriggeredThisCycle
    ) {
      const st = (currentFighter as any).stateTimer || 0;
      const sd = (currentFighter as any).stateDuration || 1;
      if (st / sd >= 0.56) {
        viewerSmashTriggeredThisCycle = true;
        triggerViewerSmashShockwave();
      }
    } else if (currentModelKey === 'thor' && !viewerSmashTriggeredThisCycle) {
      const cState = currentFighter.getState();
      const isAlt = currentFighter.currentAttackIsAlt;
      const st = (currentFighter as any).stateTimer || 0;
      const sd = (currentFighter as any).stateDuration || 1;
      const p = st / sd;
      const isGroundBreaker = (cState === 'heavy' && !isAlt) || (cState === 'weapon' && isAlt);
      if (isGroundBreaker && p >= 0.52) {
        viewerSmashTriggeredThisCycle = true;
        triggerViewerSmashShockwave(0x38bdf8, false);
      }
    } else if (currentModelKey === 'hulk' && !viewerSmashTriggeredThisCycle) {
      const cState = currentFighter.getState();
      const isAlt = currentFighter.currentAttackIsAlt;
      const st = (currentFighter as any).stateTimer || 0;
      const sd = (currentFighter as any).stateDuration || 1;
      const p = st / sd;
      const isStomp = cState === 'kick' && !isAlt;
      const isSlam = (cState === 'heavy' && !isAlt) || (cState === 'weapon' && isAlt);
      const isClap = (cState === 'heavy' && isAlt) || (cState === 'weapon' && !isAlt);
      if (isStomp && p >= 0.42) {
        viewerSmashTriggeredThisCycle = true;
        triggerViewerSmashShockwave(0x22c55e, false);
      } else if (isSlam && p >= 0.52) {
        viewerSmashTriggeredThisCycle = true;
        triggerViewerSmashShockwave(0x22c55e, false);
      } else if (isClap && p >= 0.48) {
        viewerSmashTriggeredThisCycle = true;
        triggerViewerSmashShockwave(0x4ade80, true);
      }
    }
    if (activeCombatState !== 'idle' && currentFighter.getState() === 'idle') {
      combatLoopDelay += dt;
      if (combatLoopDelay >= 0.25) {
        combatLoopDelay = 0;
        playAction(currentFighter, activeCombatState);
      }
    }
  }

  renderer.render(scene, camera);
}

(window as any).setAnimationProgress = (action: CombatState, progress: number, forceAlt?: boolean) => {
  if (!currentFighter) return;
  isPaused = true;
  activeCombatState = action;
  const forceVariant: 'A' | 'B' | undefined =
    forceAlt === true ? 'B' : forceAlt === false || forceAlt === undefined ? 'A' : undefined;
  playAction(currentFighter, action, forceVariant);
  isPaused = true;
  (currentFighter as any).state = action;
  (currentFighter as any).stateTimer = (currentFighter as any).stateDuration * progress;
  currentFighter.update(0.0001, totalElapsed);
  if ((currentFighter as any).meshObject) {
    (currentFighter as any).meshObject.position.x = 0;
    (currentFighter as any).meshObject.rotation.y = 0;
    currentFighter.group.updateMatrixWorld(true);
    if (currentModelKey === 'thor' && (currentFighter as any).heroDef?.updateVFX) {
      (currentFighter as any).heroDef.updateVFX(currentFighter, 0);
    }
  }
  const isCapVaultSmash =
    currentModelKey === 'captain_america' &&
    ((action === 'heavy' && !currentFighter.currentAttackIsAlt) ||
      (action === 'weapon' && currentFighter.currentAttackIsAlt));
  const isHulkStomp = currentModelKey === 'hulk' && action === 'kick' && !currentFighter.currentAttackIsAlt;
  const isHulkSlam =
    currentModelKey === 'hulk' &&
    ((action === 'heavy' && !currentFighter.currentAttackIsAlt) || (action === 'weapon' && currentFighter.currentAttackIsAlt));
  const isHulkClap =
    currentModelKey === 'hulk' &&
    ((action === 'heavy' && currentFighter.currentAttackIsAlt) || (action === 'weapon' && !currentFighter.currentAttackIsAlt));
  const isThorGroundBreaker =
    currentModelKey === 'thor' &&
    ((action === 'heavy' && !currentFighter.currentAttackIsAlt) || (action === 'weapon' && currentFighter.currentAttackIsAlt));
  viewerShockwaveAge = -1;
  if (isThorGroundBreaker && progress >= 0.50) {
    viewerShockwaveMesh.visible = true;
    viewerShockwaveMesh.rotation.set(-Math.PI / 2, 0, 0);
    viewerShockwaveMesh.position.set(0, 0.03, 0.72);
    viewerShockwaveMesh.scale.setScalar(1.35);
    viewerShockwaveMat.blending = THREE.AdditiveBlending;
    viewerShockwaveMat.color.setHex(0x38bdf8);
    viewerShockwaveMat.opacity = 0.78;
    viewerShockwaveMat.needsUpdate = true;
  } else if (isCapVaultSmash && progress >= 0.55) {
    viewerShockwaveMesh.visible = true;
    viewerShockwaveMesh.rotation.set(-Math.PI / 2, 0, 0);
    viewerShockwaveMesh.position.set(0, 0.04, 0.55);
    viewerShockwaveMesh.scale.setScalar(1.8);
    viewerShockwaveMat.color.setHex(0x60a5fa);
    viewerShockwaveMat.opacity = 0.78;
  } else if (isHulkStomp && progress >= 0.41) {
    viewerShockwaveMesh.visible = true;
    viewerShockwaveMesh.rotation.set(-Math.PI / 2, 0, 0);
    viewerShockwaveMesh.position.set(-0.55, 0.025, 0.65);
    viewerShockwaveMesh.scale.setScalar(0.95);
    viewerShockwaveMat.blending = THREE.AdditiveBlending;
    viewerShockwaveMat.color.setHex(0x4ade80);
    viewerShockwaveMat.opacity = 0.68;
    viewerShockwaveMat.needsUpdate = true;
  } else if (isHulkSlam && progress >= 0.50) {
    viewerShockwaveMesh.visible = true;
    viewerShockwaveMesh.rotation.set(-Math.PI / 2, 0, 0);
    viewerShockwaveMesh.position.set(0, 0.025, 1.12);
    viewerShockwaveMesh.scale.setScalar(1.02);
    viewerShockwaveMat.blending = THREE.AdditiveBlending;
    viewerShockwaveMat.color.setHex(0x4ade80);
    viewerShockwaveMat.opacity = 0.70;
    viewerShockwaveMat.needsUpdate = true;
  } else if (isHulkClap && progress >= 0.47) {
    viewerShockwaveMesh.visible = true;
    viewerShockwaveMesh.rotation.set(0, 0, 0);
    viewerShockwaveMesh.position.set(0, 1.44, 1.32);
    viewerShockwaveMesh.scale.setScalar(0.68);
    viewerShockwaveMat.blending = THREE.AdditiveBlending;
    viewerShockwaveMat.color.setHex(0x4ade80);
    viewerShockwaveMat.opacity = 0.62;
    viewerShockwaveMat.needsUpdate = true;
  } else {
    viewerShockwaveMesh.visible = false;
  }
  document.querySelectorAll('.action-btn').forEach((b) => b.classList.remove('active'));
  controls.update();
  renderer.render(scene, camera);
};

// Initial Load
const urlParams = new URLSearchParams(window.location.search);
const initialModel = urlParams.get('model') || 'ironman';
const isClean = window.location.search.includes('clean') || window.location.hash.includes('clean');

if (isClean) {
  const hideStyles = document.createElement('style');
  hideStyles.textContent = `
    .header-bar, .left-panel, .right-panel, .controls-hint, #loading-overlay { display: none !important; }
    body, html { background: radial-gradient(circle at 50% 50%, #0d1527 0%, #030712 100%) !important; }
  `;
  document.head.appendChild(hideStyles);
  grid.visible = false;
  ring.visible = false;
  scene.background = new THREE.Color(0x070b16);
}

loadModel(initialModel);
animate();

// Automated Audit & Playwright Helpers
(window as any).setCameraAngle = (angle: string) => {
  const btnId = 'cam-' + angle;
  document.getElementById(btnId)?.click();
  controls.update();
  renderer.render(scene, camera);
};

(window as any).__auditMeshIntegrity = () => {
  if (!currentFighter || !currentFighter.meshObject) {
    return { maxStretch: 0, socketDrift: 0, minFloorY: 0, passed: true };
  }
  let maxStretch = 0;
  let socketDrift = 0;

  const bbox = new THREE.Box3().setFromObject(currentFighter.group);
  const minFloorY = bbox.min.y;

  if (currentFighter.socketWeaponR && currentFighter.bones.handR) {
    const handWorld = new THREE.Vector3();
    const socketWorld = new THREE.Vector3();
    currentFighter.bones.handR.getWorldPosition(handWorld);
    currentFighter.socketWeaponR.getWorldPosition(socketWorld);
    socketDrift = Math.max(socketDrift, handWorld.distanceTo(socketWorld));
  }

  currentFighter.meshObject.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      const mesh = child as THREE.SkinnedMesh;
      const geom = mesh.geometry;
      if (geom && geom.attributes.position) {
        const pos = geom.attributes.position;
        for (let i = 0; i < Math.min(pos.count, 1500); i += 10) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const r = Math.sqrt(x * x + z * z);
          if (r > 1.35) {
            maxStretch = Math.max(maxStretch, r - 1.35);
          }
        }
      }
    }
  });

  return {
    maxStretch,
    socketDrift,
    minFloorY,
    passed: maxStretch <= 0.150 && socketDrift <= 0.010 && minFloorY >= -0.05
  };
};
