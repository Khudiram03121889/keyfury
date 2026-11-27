import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getHeroDefinition, HeroDefinition } from './heroes/index.js';
import { rotateBoneCharSpace } from './heroes/rigUtils.js';

export type CharacterId = 'ironman' | 'captain_america' | 'thor' | 'hulk';
export type CombatState = 'entrance' | 'idle' | 'jab' | 'kick' | 'heavy' | 'weapon' | 'hit_light' | 'hit_heavy' | 'ko' | 'victory';

export function resolveCharacterId(rawId?: string): CharacterId {
  const norm = (rawId || '').toLowerCase();
  if (norm.includes('cap') || norm.includes('america') || norm.includes('steve')) return 'captain_america';
  if (norm.includes('thor') || norm.includes('odinson') || norm.includes('thunder')) return 'thor';
  if (norm.includes('hulk') || norm.includes('banner') || norm.includes('gamma')) return 'hulk';
  return 'ironman';
}

function linearAttackCurve(progress: number, peak = 0.5): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= peak) {
    return peak > 0 ? p / peak : 1;
  }
  return peak < 1 ? 1 - (p - peak) / (1 - peak) : 0;
}

function linearTriangleWave(phase: number): number {
  const wrapped = ((phase % 1) + 1) % 1;
  if (wrapped < 0.25) return wrapped * 4;
  if (wrapped < 0.75) return 2 - wrapped * 4;
  return wrapped * 4 - 4;
}

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  title: string;
  weapon: string;
  primaryColor: number;
  glowColor: string;
  modelFile: string;
  height: number;
  scale: number;
}

export const CHARACTER_PROFILES: Record<CharacterId, CharacterProfile> = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man',
    title: 'Armored Avenger',
    weapon: 'Repulsor Gauntlets & Unibeam',
    primaryColor: 0xef4444,
    glowColor: '#00f0ff',
    modelFile: '/assets/3d/characters/ironman.glb',
    height: 1.95,
    scale: 1.0,
  },
  captain_america: {
    id: 'captain_america',
    name: 'Captain America',
    title: 'The First Avenger',
    weapon: 'Vibranium Shield',
    primaryColor: 0x1e40af,
    glowColor: '#3b82f6',
    modelFile: '/assets/3d/characters/captain_america.glb',
    height: 1.98,
    scale: 1.0,
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    title: 'God of Thunder',
    weapon: 'Mjolnir Hammer',
    primaryColor: 0x94a3b8,
    glowColor: '#38bdf8',
    modelFile: '/assets/3d/characters/thor.glb',
    height: 2.00,
    scale: 1.0,
  },
  hulk: {
    id: 'hulk',
    name: 'Hulk',
    title: 'Gamma Goliath',
    weapon: 'Colossal Fists',
    primaryColor: 0x15803d,
    glowColor: '#22c55e',
    modelFile: '/assets/3d/characters/hulk.glb',
    height: 2.45,
    scale: 1.25,
  },
};

export interface CombatVFXEvent {
  type: 'jab' | 'kick' | 'heavy' | 'flinch' | 'finisher';
  fighterId: CharacterId;
  position: THREE.Vector3;
  cameraShakeIntensity: number;
  cameraTiltDeg: number;
  letterbox: boolean;
  timeDilation: number;
}

export interface FighterBones {
  root?: THREE.Bone;
  hips?: THREE.Bone;
  spine?: THREE.Bone;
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
  thighR?: THREE.Bone;
  shinR?: THREE.Bone;
  footR?: THREE.Bone;
}

/**
 * Procedural 3D Skinned Martial Fighter Controller for KeyFury
 * Articulates all 20 humanoid skeleton bones procedurally:
 * - Natural walking strides & map-specific dynamic entrances
 * - Character-specific martial ready combat guards (Katana, Dual Kunai, Dual Daggers, Kinetic Power Fists)
 * - Reactive micro-advance twitch & aura pulse on typing keystrokes
 * - Explosive forward-lunging jabs with weapon thrust extension
 * - Athletic roundhouse snap kicks with knee chamber & horizontal shin whip
 * - Airborne leaping overhead heavy weapon slams
 * - Stagger / flinch hit reactions
 * - Knockout collapse & triumphant victory stances
 * - Authentic Blender LookDev PBR rendering with glowing cyber conduits
 */
export class Character3DFighter {
  public static readonly ARENA_MIN_X = -5.0;
  public static readonly ARENA_MAX_X = 5.0;
  public static readonly MIN_DUEL_GAP = 2.4;

  public group: THREE.Group;
  public profile: CharacterProfile;
  public side: 'left' | 'right';
  public targetX: number;
  public desiredTargetX: number;
  public baseY: number = 0;
  public baseZ: number = 0;

  public meshObject: THREE.Object3D | null = null;
  public bones: FighterBones = {};
  public restQuats: Map<string, THREE.Quaternion> = new Map();

  // Signature weapon sockets attached to hand bones
  public socketWeaponR: THREE.Group = new THREE.Group();
  public socketWeaponL: THREE.Group = new THREE.Group();
  public weaponMaterials: THREE.MeshStandardMaterial[] = [];
  public baseWeaponEmissiveIntensities: number[] = [];

  // Dedicated cyber-boot sockets attached to foot bones
  public socketBootR: THREE.Group = new THREE.Group();
  public socketBootL: THREE.Group = new THREE.Group();
  public bootMaterials: THREE.MeshStandardMaterial[] = [];
  public baseBootEmissiveIntensities: number[] = [];

  // Combat VFX Event Trigger Callback
  public onVFXTrigger?: (event: CombatVFXEvent) => void;

  private state: CombatState = 'entrance';
  private stateTimer: number = 0;
  private stateDuration: number = 0;
  private entranceProgress: number = 0;
  private entranceMapId: string = 'cyber_rooftop';
  private keystrokeTimer: number = 0;
  private hitFlashTimer: number = 0;
  private hitFlashDuration: number = 0.16;

  // Visual effects attached to fighter
  private glowLight: THREE.PointLight;

  // Kinematic offsets for whole-body lunges and stepping
  public facingSign: number; // +1 if facing right (+X), -1 if facing left (-X)
  private lungeOffset: number = 0;
  private verticalBob: number = 0;
  private rotationSway: number = 0;
  private pitchTilt: number = 0;

  // Combo sequence tracking across rapid strikes
  private comboStep: number = 0;
  private comboResetTimer: number = 0;

  // Alternating attack toggle for dynamic Shot A / Shot B cycling
  public altAttackToggle: boolean = false;
  public altTierToggle: { jab: boolean; kick: boolean; heavy: boolean; weapon: boolean } = {
    jab: false,
    kick: false,
    heavy: false,
    weapon: false,
  };
  private _currentAttackIsAlt: boolean = false;
  public get currentAttackIsAlt(): boolean {
    return this._currentAttackIsAlt;
  }
  public heroDef?: HeroDefinition;

  // Blender-authored GLB AnimationMixer & clip actions (used when GLB embeds named animations)
  public mixer: THREE.AnimationMixer | null = null;
  public glbActions: Map<string, THREE.AnimationAction> = new Map();
  public hasGlbAnimations: boolean = false;

  // Physical contact dynamics: knockback recoil + upward hit-lift + typing advance
  private recoilOffset: number = 0;  // backward push on hit, recovers via spring
  private recoilVelocity: number = 0;
  private hitLiftOffset: number = 0; // temporary upward launch on rising uppercuts
  private hitLiftVelocity: number = 0;
  private typingAdvance: number = 0; // cumulative forward creep from keystrokes

  // Dynamic strike target reference (opponent fighter in arena)
  public opponent: Character3DFighter | null = null;
  public setOpponent(opp: Character3DFighter | null) {
    this.opponent = opp;
  }

  public getChestWorldPosition(outVec?: THREE.Vector3): THREE.Vector3 {
    const v = outVec || new THREE.Vector3();
    if (this.bones.chest) {
      this.bones.chest.getWorldPosition(v);
    } else {
      v.set(
        this.group.position.x - 0.15 * this.facingSign,
        (this.baseY ?? 0) + 1.55,
        this.group.position.z
      );
    }
    return v;
  }

  public getHeadWorldPosition(outVec?: THREE.Vector3): THREE.Vector3 {
    const v = outVec || new THREE.Vector3();
    if (this.bones.head) {
      this.bones.head.getWorldPosition(v);
    } else {
      v.set(
        this.group.position.x - 0.12 * this.facingSign,
        (this.baseY ?? 0) + 1.95,
        this.group.position.z
      );
    }
    return v;
  }

  /**
   * Computes dynamic forward lunge to bring striker limb/weapon to physical contact (<= 0.15m)
   * with opponent body surface. If opponent is null (e.g. standalone test), returns fallbackLunge.
   */
  public getTargetLunge(limbReach: number, targetHeightType: 'chest' | 'head' = 'chest', fallbackLunge: number): number {
    if (!this.opponent) return fallbackLunge;

    const tmpVec = new THREE.Vector3();
    const targetPos = targetHeightType === 'head'
      ? this.opponent.getHeadWorldPosition(tmpVec)
      : this.opponent.getChestWorldPosition(tmpVec);

    const currentGroupX = this.group.position.x;
    const requiredLunge = (targetPos.x - currentGroupX) * this.facingSign - limbReach;
    return Math.max(0.8, requiredLunge);
  }

  constructor(charId: string, side: 'left' | 'right', loader: GLTFLoader, onLoaded?: () => void) {
    const resolved = resolveCharacterId(charId);
    this.profile = CHARACTER_PROFILES[resolved] || CHARACTER_PROFILES.ironman;
    this.heroDef = getHeroDefinition(this.profile.id);
    this.side = side;
    this.facingSign = side === 'left' ? 1 : -1;
    // ponytail: 3.0m apart (was 3.5m) so lunging strikes visually connect
    this.targetX = side === 'left' ? -1.50 : 1.50;
    this.desiredTargetX = this.targetX;

    this.group = new THREE.Group();
    this.group.name = `Fighter_${side}_${this.profile.id}`;

    // Initialize weapon socket groups with identity metadata
    this.socketWeaponR.name = 'socketWeaponR';
    this.socketWeaponL.name = 'socketWeaponL';
    this.socketWeaponR.userData = {
      socket: 'socketWeaponR',
      hand: 'right',
      archetype: this.profile.id,
      weapon: this.profile.weapon,
    };
    this.socketWeaponL.userData = {
      socket: 'socketWeaponL',
      hand: 'left',
      archetype: this.profile.id,
      weapon: this.profile.weapon,
    };

    // Initialize cyber-boot socket groups with identity metadata
    this.socketBootR.name = 'socketBootR';
    this.socketBootL.name = 'socketBootL';
    this.socketBootR.userData = {
      socket: 'socketBootR',
      foot: 'right',
      archetype: this.profile.id,
    };
    this.socketBootL.userData = {
      socket: 'socketBootL',
      foot: 'left',
      archetype: this.profile.id,
    };

    // Signature point light for elemental signature aura
    const isMutedGlow = this.profile.id === 'captain_america' || this.profile.id === 'hulk';
    const baseGlow = this.profile.id === 'hulk' ? 0.20 : isMutedGlow ? 0.35 : 1.4;
    this.glowLight = new THREE.PointLight(this.profile.primaryColor, baseGlow, isMutedGlow ? 2.2 : 4.5);
    this.glowLight.position.set(0, 1.35, this.profile.id === 'hulk' ? 1.15 : 0.4);
    this.group.add(this.glowLight);

    // Initial position for entrance walk-in from wings
    const startX = side === 'left' ? -6.5 : 6.5;
    this.group.position.set(startX, this.baseY, this.baseZ);
    this.group.rotation.set(0, 0, 0);

    this.loadModel(loader, onLoaded);
  }

  private loadModel(loader: GLTFLoader, onLoaded?: () => void) {
    loader.load(
      this.profile.modelFile,
      (gltf) => {
        if (this.heroDef) {
          // Normalize Avengers GLBs: rotate native +X forward -> +Z forward, scale to canonical height, ground soles at Y=0
          const rawScene = gltf.scene;
          const wrapper = new THREE.Group();
          wrapper.name = `${this.profile.id}_normalized_root`;
          rawScene.rotation.y = -Math.PI / 2;
          wrapper.add(rawScene);
          wrapper.updateMatrixWorld(true);

          const isTransientVfxMesh = (name: string) =>
            name.startsWith('IronMan_Unibeam') ||
            name.startsWith('IronMan_OpenPalm') ||
            name.startsWith('IronMan_Palm_Blast') ||
            name.startsWith('IronMan_Knuckle_Flash') ||
            name.startsWith('IronMan_Nano_Ram') ||
            name.startsWith('IronMan_Leg_Clamp') ||
            name.startsWith('IronMan_PalmJet') ||
            name.startsWith('IronMan_BackJet_Flame') ||
            name.startsWith('IronMan_BootFlame') ||
            name.startsWith('IronMan_MicroMissile') ||
            name.startsWith('IronMan_SkyDive_Shockwave');

          const computeStructuralBox = (rootObj: THREE.Object3D) => {
            rootObj.updateMatrixWorld(true);
            const b = new THREE.Box3();
            let count = 0;
            rootObj.traverse((node) => {
              if ((node as THREE.Mesh).isMesh && node.visible && !isTransientVfxMesh(node.name || '')) {
                b.expandByObject(node);
                count++;
              }
            });
            return count > 0 ? b : new THREE.Box3().setFromObject(rootObj);
          };

          const rawBox = computeStructuralBox(wrapper);
          if (!rawBox.isEmpty()) {
            const rawHeight = Math.max(0.01, rawBox.max.y - rawBox.min.y);
            const normScale = this.profile.height / rawHeight;
            rawScene.scale.setScalar(normScale);
            wrapper.updateMatrixWorld(true);

            const scaledBox = computeStructuralBox(wrapper);
            const center = scaledBox.getCenter(new THREE.Vector3());
            rawScene.position.x -= center.x;
            rawScene.position.z -= center.z;
            rawScene.position.y -= scaledBox.min.y;
            wrapper.updateMatrixWorld(true);
            (this as any)._normScale = normScale;
          } else {
            rawScene.scale.setScalar(this.profile.scale);
            (this as any)._normScale = this.profile.scale;
          }
          this.meshObject = wrapper;
        } else {
          this.meshObject = gltf.scene;
          this.meshObject.scale.setScalar(this.profile.scale);
        }

        // Discover and map all 20 humanoid skeleton bones (supports standard & Mixamo rigs)
        this.meshObject.traverse((child) => {
          if ((child as any).isBone) {
            const bone = child as THREE.Bone;
            const n = bone.name;
            const key = n.replace(/^mixamorig[:_]?/i, '').replace(/[._:]/g, '').toLowerCase();
            this.restQuats.set(n, bone.quaternion.clone());
            bone.userData.restQuat = bone.quaternion.clone();

            if (key === 'root') this.bones.root = bone;
            else if (key === 'hips') this.bones.hips = bone;
            else if (key === 'spine') this.bones.spine = bone;
            else if (key === 'chest' || key === 'spine2') this.bones.chest = bone;
            else if (key === 'neck') this.bones.neck = bone;
            else if (key === 'head') this.bones.head = bone;
            else if (key === 'shoulderl' || key === 'leftshoulder') this.bones.shoulderL = bone;
            else if (key === 'upperarml' || key === 'leftarm') this.bones.upperArmL = bone;
            else if (key === 'forearml' || key === 'leftforearm') this.bones.forearmL = bone;
            else if (key === 'handl' || key === 'lefthand') this.bones.handL = bone;
            else if (key === 'shoulderr' || key === 'rightshoulder') this.bones.shoulderR = bone;
            else if (key === 'upperarmr' || key === 'rightarm') this.bones.upperArmR = bone;
            else if (key === 'forearmr' || key === 'rightforearm') this.bones.forearmR = bone;
            else if (key === 'handr' || key === 'righthand') this.bones.handR = bone;
            else if (key === 'thighl' || key === 'leftupleg') this.bones.thighL = bone;
            else if (key === 'shinl' || key === 'leftleg') this.bones.shinL = bone;
            else if (key === 'footl' || key === 'leftfoot') this.bones.footL = bone;
            else if (key === 'thighr' || key === 'rightupleg') this.bones.thighR = bone;
            else if (key === 'shinr' || key === 'rightleg') this.bones.shinR = bone;
            else if (key === 'footr' || key === 'rightfoot') this.bones.footR = bone;
          }

          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            if (mesh.material) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((mat) => {
                const stdMat = mat as THREE.MeshStandardMaterial;
                stdMat.depthWrite = true;
                const matName = stdMat.name || '';
                const meshName = mesh.name || '';
                const isShieldMat = meshName.includes('Shield') || matName.startsWith('Shield_');
                stdMat.side = (this.profile.id === 'captain_america' && !isShieldMat)
                  ? THREE.FrontSide
                  : THREE.DoubleSide;

                // Enable anisotropic filtering on all material textures to eliminate grazing-angle blur
                const textureProps = [stdMat.map, stdMat.normalMap, stdMat.roughnessMap, stdMat.metalnessMap, stdMat.emissiveMap];
                textureProps.forEach((tex) => {
                  if (tex) {
                    tex.anisotropy = 16;
                    tex.minFilter = THREE.LinearMipmapLinearFilter;
                    tex.generateMipmaps = true;
                    tex.needsUpdate = true;
                  }
                });

                if (matName.includes('Side')) {
                  // Sleek molded nano-carbon cyber-chassis: metallic 0.80, roughness 0.35, zero emission
                  stdMat.roughness = 0.35;
                  stdMat.metalness = 0.80;
                  stdMat.emissive = new THREE.Color(0x000000);
                  stdMat.emissiveIntensity = 0.0;
                } else if (this.profile.id === 'ironman') {
                  // Preserve Mark 85 metallic crimson/gold sheen and glowing IronMan_* emitters
                  if (!matName.startsWith('IronMan_')) {
                    if (stdMat.metalness < 0.72) stdMat.metalness = 0.82;
                    if (stdMat.roughness > 0.36) stdMat.roughness = 0.28;
                    if (stdMat.roughness < 0.16) stdMat.roughness = 0.18;
                  }
                } else if (this.profile.id === 'captain_america' || this.profile.id === 'thor' || this.profile.id === 'hulk') {
                  // Preserve Blender-authored Vibranium shield & Uru Mjolnir shaders; prevent specular chest/face glare
                  if (!matName.startsWith('Shield_') && !matName.startsWith('Mjolnir_')) {
                    const maxMetal = this.profile.id === 'thor' ? 0.16 : (this.profile.id === 'hulk' ? 0.08 : 0.35);
                    const minRough = this.profile.id === 'thor' ? 0.58 : (this.profile.id === 'hulk' ? 0.62 : 0.38);
                    if (stdMat.metalness > maxMetal) stdMat.metalness = maxMetal;
                    if (stdMat.roughness < minRough) stdMat.roughness = minRough;
                  }
                  if (stdMat.emissiveMap) {
                    stdMat.emissiveIntensity = 1.0;
                  } else if (stdMat.emissive && (stdMat.emissive.r > 0 || stdMat.emissive.g > 0 || stdMat.emissive.b > 0)) {
                    stdMat.emissiveIntensity = matName.startsWith('Mjolnir_') ? 1.8 : 1.0;
                  }
                }
              });
            }
          }
        });

        // Cache character-space rest world quaternions for Avengers rigs before applying facing rotation
        if (this.heroDef && this.meshObject) {
          this.meshObject.rotation.set(0, 0, 0);
          this.meshObject.updateMatrixWorld(true);
          const normScale = (this as any)._normScale || 1.0;
          for (const bone of Object.values(this.bones)) {
            if (!bone) continue;
            const wq = new THREE.Quaternion();
            bone.getWorldQuaternion(wq);
            bone.userData.charRestWorldQuat = wq.clone();
            bone.userData.charPropWorldQuat = wq.clone();
            bone.userData.charNormScale = normScale;
          }
          // Fallback procedural A-pose correction only when static GLB lacks baked Blender clips
          if (this.profile.id === 'thor' && (!gltf.animations || gltf.animations.length === 0)) {
            const baseR = new THREE.Euler(0, 1.35, 1.22, 'YXZ');
            const baseL = new THREE.Euler(0, -1.35, -1.22, 'YXZ');
            const qBaseR = new THREE.Quaternion().setFromEuler(baseR);
            const qBaseL = new THREE.Quaternion().setFromEuler(baseL);
            if (this.bones.upperArmR) this.bones.upperArmR.userData.charBaseEuler = baseR;
            if (this.bones.upperArmL) this.bones.upperArmL.userData.charBaseEuler = baseL;
            if (this.bones.forearmR?.userData.charRestWorldQuat) {
              this.bones.forearmR.userData.charRestWorldQuat = qBaseR.clone().multiply(this.bones.forearmR.userData.charRestWorldQuat);
            }
            if (this.bones.handR?.userData.charRestWorldQuat) {
              this.bones.handR.userData.charRestWorldQuat = qBaseR.clone().multiply(this.bones.handR.userData.charRestWorldQuat);
            }
            if (this.bones.forearmL?.userData.charRestWorldQuat) {
              this.bones.forearmL.userData.charRestWorldQuat = qBaseL.clone().multiply(this.bones.forearmL.userData.charRestWorldQuat);
            }
            if (this.bones.handL?.userData.charRestWorldQuat) {
              this.bones.handL.userData.charRestWorldQuat = qBaseL.clone().multiply(this.bones.handL.userData.charRestWorldQuat);
            }
          }
        }

        // Initial orientation: Left faces +X (to the right), Right faces -X (to the left)
        const baseFacing = this.facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.meshObject.rotation.order = 'YXZ';
        this.meshObject.rotation.y = baseFacing;

        // Attach signature weapon sockets to hand bones
        this.attachWeaponSockets();
        // Attach dedicated cyber-boots and greaves to foot bones
        this.attachBootSockets();

        // Attach hero-specific custom props / VFX geometry
        if (this.heroDef?.attachProps) {
          this.heroDef.attachProps(this, this.bones);
        }

        // Bind Blender-authored GLB AnimationClips if present (e.g. Captain America's Idle_Stance, Shield_Rim_Jab, Spartan_Front_Kick, Shield_Vault_Smash)
        if (gltf.animations && gltf.animations.length > 0) {
          const animRoot = (this.profile.id === 'captain_america' || this.profile.id === 'hulk' || this.profile.id === 'thor' || this.profile.id === 'ironman') ? gltf.scene : this.meshObject;
          const mixer = new THREE.AnimationMixer(animRoot);
          this.mixer = mixer;
          this.glbActions.clear();
          gltf.animations.forEach((clip: THREE.AnimationClip) => {
            const action = mixer.clipAction(clip);
            action.enabled = false;
            action.setEffectiveWeight(0);
            action.play();
            action.paused = true;
            this.glbActions.set(clip.name, action);
          });
          this.hasGlbAnimations = this.glbActions.has('Idle_Stance');
          if (this.hasGlbAnimations) {
            this.applyGlbAnimationState('idle', 0, 0);
          }
        }

        this.group.add(this.meshObject);
        if (onLoaded) onLoaded();
      },
      undefined,
      (err) => {
        console.error(`Failed to load fighter model ${this.profile.modelFile}:`, err);
        if (onLoaded) onLoaded();
      }
    );
  }

  /**
   * Binds weapon socket groups to hand bones and tracks the Blender mesh's emissive
   * materials for the glow-flare system. The actual weapon geometry is part of the
   * skinned GLB mesh (weighted to hand bones in Blender) — no procedural geometry needed.
   * ponytail: removed ~120 lines of procedural BoxGeometry weapons that duplicated
   * the Blender-modeled weapons already skinned into each GLB.
   */
  public attachWeaponSockets() {
    this.socketWeaponR.clear();
    this.socketWeaponL.clear();
    // ponytail: don't dispose — we now reference the GLB's own materials, not owned ones
    this.weaponMaterials = [];
    this.baseWeaponEmissiveIntensities = [];

    // Socket to hand bones if discovered
    if (this.bones.handR && this.socketWeaponR.parent !== this.bones.handR) {
      this.bones.handR.add(this.socketWeaponR);
    }
    if (this.bones.handL && this.socketWeaponL.parent !== this.bones.handL) {
      this.bones.handL.add(this.socketWeaponL);
    }

    // Track the actual Blender mesh materials for the emissive glow flare system.
    // All 4 character GLBs use emissive textures — we collect every MeshStandardMaterial
    // with an emissiveMap so the attack/keystroke flare multiplier still works.
    if (this.meshObject) {
      this.meshObject.traverse((child) => {
        // Skip socket nodes and their children
        let curr: THREE.Object3D | null = child;
        while (curr && curr !== this.meshObject) {
          if (
            curr === this.socketWeaponR ||
            curr === this.socketWeaponL ||
            curr === this.socketBootR ||
            curr === this.socketBootL
          ) {
            return;
          }
          curr = curr.parent;
        }

        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mat) => {
            const stdMat = mat as THREE.MeshStandardMaterial;
            const matName = stdMat.name || '';
            if (!matName.includes('Side') && stdMat.isMeshStandardMaterial && (stdMat.emissiveMap || (stdMat.emissive && (stdMat.emissive.r > 0 || stdMat.emissive.g > 0 || stdMat.emissive.b > 0)))) {
              if (!this.weaponMaterials.includes(stdMat)) {
                this.weaponMaterials.push(stdMat);
                this.baseWeaponEmissiveIntensities.push(stdMat.emissiveIntensity);
              }
            }
          });
        }
      });
    }
  }

  /**
   * Attaches clean foot socket attachment nodes to foot bones (socketBootR, socketBootL).
   * Renders the character's authentic rigged skinned boots directly without crude procedural box meshes.
   */
  public attachBootSockets() {
    this.socketBootR.clear();
    this.socketBootL.clear();
    this.bootMaterials.forEach((m) => m.dispose());
    this.bootMaterials = [];
    this.baseBootEmissiveIntensities = [];

    // Socket to foot bones if discovered
    if (this.bones.footR && this.socketBootR.parent !== this.bones.footR) {
      this.bones.footR.add(this.socketBootR);
    }
    if (this.bones.footL && this.socketBootL.parent !== this.bones.footL) {
      this.bones.footL.add(this.socketBootL);
    }
  }

  /**
   * Relative bone rotation.
   * - 'parent' space (for spine, chest, thighs, shins, feet, neck, head):
   *   qDelta * rest (rotates relative to parent bone frame, ensuring pure pitch/yaw/roll)
   * - 'local' space (for arms, forearms, hands):
   *   rest * qDelta (rotates around local bone axes)
   */
  private setBoneRot(boneKey: keyof FighterBones, x: number, y: number, z: number, space: 'parent' | 'local' = 'parent') {
    const bone = this.bones[boneKey];
    if (!bone) return;
    const rest = this.restQuats.get(bone.name);
    if (!rest) return;
    const qDelta = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    if (space === 'parent') {
      bone.quaternion.copy(qDelta).multiply(rest);
    } else {
      bone.quaternion.copy(rest).multiply(qDelta);
    }
  }

  private setHeroBoneRot(boneKey: keyof FighterBones, x: number, y: number, z: number) {
    rotateBoneCharSpace(this.bones[boneKey], x, y, z, 'parent');
  }

  /**
   * Reset all bones to bind pose
   */
  private resetBones() {
    for (const [_, bone] of Object.entries(this.bones)) {
      if (bone) {
        const rest = this.restQuats.get(bone.name);
        if (rest) bone.quaternion.copy(rest);
      }
    }
  }

  public setEntranceProgress(progress: number, mapId?: string) {
    this.entranceProgress = Math.min(Math.max(progress, 0), 1);
    if (mapId) this.entranceMapId = mapId;

    const startX = this.side === 'left' ? -6.5 : 6.5;
    const currentX = THREE.MathUtils.lerp(startX, this.targetX, this.entranceProgress);
    this.group.position.x = currentX;

    if (this.entranceProgress < 1.0) {
      if (this.state === 'ko' || this.state === 'victory') {
        this.state = 'entrance';
        this.resetRecoil();
        this.resetBones();
      }
    } else {
      this.verticalBob = 0;
      this.rotationSway = 0;
      this.pitchTilt = 0;
      this.lungeOffset = 0;
      if (this.meshObject) {
        this.meshObject.position.x = 0;
        this.meshObject.position.y = 0;
        this.meshObject.rotation.x = 0;
        this.meshObject.rotation.z = 0;
        const baseFacing = this.facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.meshObject.rotation.y = baseFacing;
      }
      if (this.state === 'entrance' || this.state === 'ko' || this.state === 'victory') {
        this.state = 'idle';
        this.resetRecoil();
        this.resetBones();
      }
    }
  }

  public resetToIdle() {
    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0;
    this.verticalBob = 0;
    this.rotationSway = 0;
    this.pitchTilt = 0;
    this.lungeOffset = 0;
    if (this.meshObject) {
      this.meshObject.position.x = 0;
      this.meshObject.position.y = 0;
      this.meshObject.position.z = 0;
      this.meshObject.rotation.x = 0;
      this.meshObject.rotation.z = 0;
      const baseFacing = this.facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.meshObject.rotation.y = baseFacing;
    }
    this.resetRecoil();
    if (this.hasGlbAnimations) {
      this.applyGlbAnimationState('idle', 0, 0);
    } else {
      this.resetBones();
    }
  }

  public playIdle() {
    this.resetToIdle();
  }

  public playKnockdown() {
    this.playKnockout();
  }

  public triggerEntranceFlair() {
    this.glowLight.intensity = 3.6;
  }

  public playKeystroke() {
    if (this.state === 'ko') return;
    // Immediate reactive tension twitch & micro-shuffle on letter input
    this.keystrokeTimer = 0.18;
    this.glowLight.intensity = 2.6;
    // ponytail: each keystroke inches the fighter toward the opponent (max 0.45m)
    const maxAdvance = 0.45;
    const step = 0.03;
    const raw = Math.abs(this.typingAdvance) + step;
    this.typingAdvance = Math.min(raw, maxAdvance) * this.facingSign;
  }

  private resolveAttackVariant(tier: 'jab' | 'kick' | 'heavy' | 'weapon', variant?: 'A' | 'B'): boolean {
    if (variant !== undefined) {
      this._currentAttackIsAlt = variant === 'B';
      return this._currentAttackIsAlt;
    }
    const isAlt = this.altTierToggle[tier];
    this._currentAttackIsAlt = isAlt;
    this.altTierToggle[tier] = !isAlt;
    this.altAttackToggle = !this.altAttackToggle;
    return isAlt;
  }

  public playJab(variant?: 'A' | 'B') {
    if (this.state === 'ko') return;
    const isAlt = this.resolveAttackVariant('jab', variant);
    this.state = 'jab';
    this.stateTimer = 0;
    if (this.heroDef?.durations) {
      this.stateDuration = (isAlt && this.heroDef.durations.jabB) ? this.heroDef.durations.jabB : this.heroDef.durations.jab;
    }
    else this.stateDuration = 0.34;

    if (this.comboResetTimer > 0) {
      this.comboStep = (this.comboStep + 1) % 3;
    } else {
      this.comboStep = 0;
    }
    this.comboResetTimer = 1.0;
    this.glowLight.intensity = this.profile.id === 'hulk' ? 0.32 : this.profile.id === 'thor' ? 0.85 : 2.8;
  }

  public playKick(variant?: 'A' | 'B') {
    if (this.state === 'ko') return;
    const isAlt = this.resolveAttackVariant('kick', variant);
    this.state = 'kick';
    this.stateTimer = 0;
    if (this.heroDef?.durations) {
      this.stateDuration = (isAlt && this.heroDef.durations.kickB) ? this.heroDef.durations.kickB : this.heroDef.durations.kick;
    }
    else this.stateDuration = 0.42;

    this.comboResetTimer = 1.0;
    this.glowLight.intensity = this.profile.id === 'hulk' ? 0.34 : this.profile.id === 'thor' ? 0.95 : 3.0;
  }

  public playHeavy(variant?: 'A' | 'B') {
    if (this.state === 'ko') return;
    const isAlt = this.resolveAttackVariant('heavy', variant);
    this.state = 'heavy';
    this.stateTimer = 0;
    if (this.heroDef?.durations) {
      this.stateDuration = (isAlt && this.heroDef.durations.heavyB) ? this.heroDef.durations.heavyB : this.heroDef.durations.heavy;
    }
    else this.stateDuration = 0.66;

    this.comboResetTimer = 1.0;
    this.glowLight.intensity = this.profile.id === 'hulk' ? 0.36 : this.profile.id === 'thor' ? 1.15 : 3.5;
  }

  public playWeapon(variant?: 'A' | 'B') {
    if (this.state === 'ko') return;
    const isAlt = this.resolveAttackVariant('weapon', variant);
    this.state = 'weapon';
    this.stateTimer = 0;
    if (this.heroDef?.durations) {
      this.stateDuration = (isAlt && this.heroDef.durations.weaponB) ? this.heroDef.durations.weaponB : this.heroDef.durations.weapon;
    }
    else if (this.heroDef) this.stateDuration = 0.70;
    else this.stateDuration = 0.60;

    this.comboResetTimer = 1.0;
    this.glowLight.intensity = this.profile.id === 'hulk' ? 0.36 : this.profile.id === 'thor' ? 1.20 : 4.5;
  }

  public playHitLight() {
    if (this.state === 'ko') return;
    this.state = 'hit_light';
    this.stateTimer = 0;
    this.stateDuration = 0.24;

    this.hitFlashTimer = 0.16;
    this.hitFlashDuration = 0.16;
    this.glowLight.intensity = 4.8;
    const kb = 0.25;
    this.applyKnockback(kb);
  }

  public playHitHeavy() {
    if (this.state === 'ko') return;
    this.state = 'hit_heavy';
    this.stateTimer = 0;
    this.stateDuration = 0.46;

    this.hitFlashTimer = 0.24;
    this.hitFlashDuration = 0.24;
    this.glowLight.intensity = 6.2;
    const kb = 0.50;
    this.applyKnockback(kb);
  }

  /** Push the fighter backward from a hit impact. Recovers via spring in update(). */
  public applyKnockback(amount: number) {
    this.recoilVelocity = -amount * 3.5 * this.facingSign;
    // Reset typing advance on getting hit — you lose ground
    this.typingAdvance = 0;
  }

  /** Launch the fighter upward temporarily (e.g. Hulk's Rising Uppercut). Gravity returns them to floor cleanly. */
  public applyAirborneLift(velocity: number) {
    this.hitLiftVelocity = Math.max(this.hitLiftVelocity, velocity);
  }

  public resetRecoil() {
    this.recoilOffset = 0;
    this.recoilVelocity = 0;
    this.hitLiftOffset = 0;
    this.hitLiftVelocity = 0;
    this.typingAdvance = 0;
  }

  /** Persistently shift fighter's arena anchor (tug-of-war pushback / advance), clamped to arena bounds. */
  public applyArenaPush(
    deltaX: number,
    minX: number = Character3DFighter.ARENA_MIN_X,
    maxX: number = Character3DFighter.ARENA_MAX_X
  ) {
    this.desiredTargetX = THREE.MathUtils.clamp(this.desiredTargetX + deltaX, minX, maxX);
  }

  /** Reset fighter's arena anchor back to starting duel slot. */
  public resetArenaPosition() {
    const startSlot = this.side === 'left' ? -1.50 : 1.50;
    this.targetX = startSlot;
    this.desiredTargetX = startSlot;
    this.resetRecoil();
  }

  public playKnockout() {
    if (this.state === 'ko') return;
    this.state = 'ko';
    this.stateTimer = 0;
    this.stateDuration = 3.0;
    this.resetRecoil();
  }

  public playVictory() {
    this.state = 'victory';
    this.stateTimer = 0;
    this.stateDuration = 4.0;
  }

  public getComboStep(): number {
    return this.comboStep;
  }

  public getImpactDelay(tier: 'jab' | 'kick' | 'heavy' | 'weapon'): number {
    if (this.heroDef) {
      if (this.profile.id === 'captain_america') {
        if (tier === 'jab') return 0.18;
        if (tier === 'kick') return this._currentAttackIsAlt ? 0.33 : 0.24;
        if (tier === 'heavy') return this._currentAttackIsAlt ? 0.43 : 0.48;
        return this._currentAttackIsAlt ? 0.48 : 0.43;
      }
      if (this.profile.id === 'hulk') {
        if (tier === 'jab') return this._currentAttackIsAlt ? 0.19 : 0.16;
        if (tier === 'kick') return this._currentAttackIsAlt ? 0.25 : 0.24;
        if (tier === 'heavy') return this._currentAttackIsAlt ? 0.41 : 0.44;
        return this._currentAttackIsAlt ? 0.44 : 0.41;
      }
      if (this.profile.id === 'thor') {
        if (tier === 'jab') return this._currentAttackIsAlt ? 0.24 : 0.18;
        if (tier === 'kick') return this._currentAttackIsAlt ? 0.38 : 0.32;
        if (tier === 'heavy') return this._currentAttackIsAlt ? 0.41 : 0.45;
        return this._currentAttackIsAlt ? 0.45 : 0.41;
      }
      if (this.profile.id === 'ironman') {
        if (tier === 'jab') return this._currentAttackIsAlt ? 0.26 : 0.16;
        if (tier === 'kick') return this._currentAttackIsAlt ? 0.41 : 0.34;
        if (tier === 'heavy') return this._currentAttackIsAlt ? 0.38 : 0.40;
        return this._currentAttackIsAlt ? 0.40 : 0.40;
      }
      return tier === 'jab' ? 0.12 : tier === 'kick' ? 0.17 : tier === 'heavy' ? 0.33 : 0.35;
    }
    return tier === 'jab' ? 0.12 : tier === 'kick' ? 0.27 : tier === 'heavy' ? 0.45 : 0.41;
  }

  private applyGlbAnimationState(state: CombatState, p: number, elapsedTotal: number): boolean {
    if (!this.mixer || !this.hasGlbAnimations) return false;

    const heroClips: Record<string, Record<'jab' | 'kick' | 'heavy' | 'weapon', [string, string]>> = {
      hulk: {
        jab: ['Boulder_Cross', 'Rising_Uppercut'],
        kick: ['Earthquake_Stomp', 'Brute_Shoulder_Tackle'],
        heavy: ['Double_Fist_Ground_Slam', 'Iconic_Thunderclap'],
        weapon: ['Iconic_Thunderclap', 'Double_Fist_Ground_Slam'],
      },
      thor: {
        jab: ['Mjolnir_Pommel_Thrust', 'Hammer_Backhand'],
        kick: ['Mjolnir_Throw', 'Mjolnir_Vortex_Spin'],
        heavy: ['Lightning_Ground_Breaker', 'Skyward_Thunderstrike'],
        weapon: ['Skyward_Thunderstrike', 'Lightning_Ground_Breaker'],
      },
      ironman: {
        jab: ['Repulsor_Straight', 'Repulsor_Palm_Beam'],
        kick: ['Nanotech_Leg_Ram', 'Shoulder_Micro_Missiles'],
        heavy: ['Unibeam_Overdrive', 'Nanotech_Ram_Punch'],
        weapon: ['Nanotech_Ram_Punch', 'Unibeam_Overdrive'],
      },
      captain_america: {
        jab: ['Shield_Rim_Jab', 'Cross_Body_Punch'],
        kick: ['Spartan_Front_Kick', 'Spinning_Heel_Hook'],
        heavy: ['Shield_Vault_Smash', 'Shield_Ricochet_Throw'],
        weapon: ['Shield_Ricochet_Throw', 'Shield_Vault_Smash'],
      },
    };
    const clipMap = heroClips[this.profile.id] || heroClips.captain_america;

    let clipName = 'Idle_Stance';
    let isLoop = false;
    switch (state) {
      case 'idle':
        clipName = 'Idle_Stance';
        isLoop = true;
        break;
      case 'entrance':
        clipName = this.glbActions.has('Walk_Stride') ? 'Walk_Stride' : 'Idle_Stance';
        isLoop = true;
        break;
      case 'jab':
      case 'kick':
      case 'heavy':
      case 'weapon': {
        const [clipA, clipB] = clipMap[state];
        const want = this._currentAttackIsAlt ? clipB : clipA;
        clipName = this.glbActions.has(want) ? want : (this.glbActions.has(clipA) ? clipA : 'Idle_Stance');
        break;
      }
      case 'hit_light':
        clipName = this.glbActions.has('Hit_Light') ? 'Hit_Light' : 'Idle_Stance';
        break;
      case 'hit_heavy':
        clipName = this.glbActions.has('Hit_Heavy') ? 'Hit_Heavy' : 'Idle_Stance';
        break;
      case 'ko':
        clipName = this.glbActions.has('Knockout') ? 'Knockout' : 'Idle_Stance';
        break;
      case 'victory':
        clipName = this.glbActions.has('Victory_Stance') ? 'Victory_Stance' : 'Idle_Stance';
        isLoop = true;
        break;
    }

    const targetAction = this.glbActions.get(clipName) || this.glbActions.get('Idle_Stance');
    if (!targetAction) return false;

    for (const [name, act] of this.glbActions.entries()) {
      if (name === clipName) {
        act.enabled = true;
        act.setEffectiveWeight(1.0);
        const dur = Math.max(0.01, act.getClip().duration);
        if (isLoop) {
          const loopTime = state === 'entrance' ? (this.entranceProgress * 2.4) % dur : elapsedTotal % dur;
          act.time = loopTime;
        } else {
          const clampedP = Math.max(0, Math.min(0.999, p));
          act.time = clampedP * dur;
        }
      } else {
        act.enabled = false;
        act.setEffectiveWeight(0);
      }
    }

    this.mixer.update(0);
    return true;
  }

  public update(delta: number, elapsedTotal: number) {
    if (this.stateTimer < this.stateDuration) {
      this.stateTimer = Math.min(this.stateTimer + delta, this.stateDuration);
      if (this.stateDuration - this.stateTimer < 1e-6) {
        this.stateTimer = this.stateDuration;
      }
    }
    if (this.keystrokeTimer > 0) {
      this.keystrokeTimer = Math.max(0, this.keystrokeTimer - delta);
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - delta);
    }
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - delta);
      if (this.comboResetTimer === 0) {
        this.comboStep = 0;
      }
    }
    if (this.state === 'hit_light' || this.state === 'hit_heavy') {
      const floorGlow = this.profile.id === 'hulk' ? 0.22 : this.profile.id === 'captain_america' ? 0.35 : 1.4;
      this.glowLight.intensity = Math.max(floorGlow, this.glowLight.intensity - delta * 15.0);
    }

    // ponytail: spring decay for knockback recoil — stagger then recover
    if (Math.abs(this.recoilOffset) > 0.001 || Math.abs(this.recoilVelocity) > 0.001) {
      const springK = 12.0;  // stiffness — snappy recovery
      const damping = 8.0;   // prevents oscillation
      const force = -springK * this.recoilOffset - damping * this.recoilVelocity;
      this.recoilVelocity += force * delta;
      this.recoilOffset += this.recoilVelocity * delta;
    } else {
      this.recoilOffset = 0;
      this.recoilVelocity = 0;
    }

    // Smoothly glide targetX toward desiredTargetX for persistent tug-of-war arena displacement
    if (this.state !== 'entrance' && Math.abs(this.targetX - this.desiredTargetX) > 0.0005) {
      const pushRate = Math.min(1.0, delta * 9.0);
      this.targetX = THREE.MathUtils.lerp(this.targetX, this.desiredTargetX, pushRate);
      if (Math.abs(this.targetX - this.desiredTargetX) <= 0.0005) {
        this.targetX = this.desiredTargetX;
      }
    }

    // Gravity arc for upward launches (e.g., Hulk's Rising Uppercut)
    if (this.hitLiftOffset > 0.001 || this.hitLiftVelocity > 0.001) {
      this.hitLiftVelocity -= 14.0 * delta;
      this.hitLiftOffset += this.hitLiftVelocity * delta;
      if (this.hitLiftOffset <= 0) {
        this.hitLiftOffset = 0;
        this.hitLiftVelocity = 0;
      }
    }

    // Ensure sockets are linked to hand bones if dynamically added or re-bound
    if (this.bones.handR && this.socketWeaponR.parent !== this.bones.handR) {
      this.bones.handR.add(this.socketWeaponR);
    }
    if (this.bones.handL && this.socketWeaponL.parent !== this.bones.handL) {
      this.bones.handL.add(this.socketWeaponL);
    }
    // Ensure boot sockets are linked to foot bones if dynamically added or re-bound
    if (this.bones.footR && this.socketBootR.parent !== this.bones.footR) {
      this.bones.footR.add(this.socketBootR);
    }
    if (this.bones.footL && this.socketBootL.parent !== this.bones.footL) {
      this.bones.footL.add(this.socketBootL);
    }

    const p = this.stateDuration > 0 ? Math.min(this.stateTimer / this.stateDuration, 1) : 0;

    // Fast path for Blender-authored GLB animation clips (Captain America)
    if (this.hasGlbAnimations && this.mixer) {
      this.verticalBob = 0;
      this.rotationSway = 0;
      this.pitchTilt = 0;
      this.lungeOffset = 0;

      // Blender clips already extend ~1.02–1.14m in world space; only lunge enough to touch
      // the opponent's front chest surface (~0.18m from center) while keeping body clearance.
      const calcGlbLunge = (glbReach: number, minBodyClearance = 0.85): number => {
        if (!this.opponent) return 0;
        const dist = (this.opponent.group.position.x - this.group.position.x) * this.facingSign;
        return Math.max(0, Math.min(dist - minBodyClearance, dist - 0.18 - glbReach));
      };

      if (this.state === 'idle') {
        const twitch = this.keystrokeTimer > 0 ? (this.keystrokeTimer / 0.18) : 0;
        this.lungeOffset = linearAttackCurve(twitch, 0.5) * 0.12 * this.facingSign;
        if (this.profile.id === 'hulk') {
          this.glowLight.intensity = (0.18 + Math.sin(elapsedTotal * 3.0) * 0.04) + (twitch * 0.14);
        } else if (this.profile.id === 'thor') {
          this.glowLight.intensity = (0.35 + Math.sin(elapsedTotal * 4.5) * 0.08) + (twitch * 0.45);
        } else if (this.profile.id === 'captain_america') {
          this.glowLight.intensity = (0.35 + Math.sin(elapsedTotal * 3.0) * 0.08) + (twitch * 1.0);
        } else {
          this.glowLight.intensity = (1.4 + Math.sin(elapsedTotal * 3.0) * 0.3) + (twitch * 1.8);
        }
      } else if (this.profile.id === 'thor') {
        if (this.state === 'jab') {
          const peak = this._currentAttackIsAlt ? 0.44 : 0.34;
          const reach = this._currentAttackIsAlt ? 0.88 : 1.12;
          const minClear = this._currentAttackIsAlt ? 0.74 : 0.94;
          this.lungeOffset = linearAttackCurve(p, peak) * calcGlbLunge(reach, minClear) * this.facingSign;
        } else if (this.state === 'kick') {
          if (this._currentAttackIsAlt) {
            // Mjolnir Vortex Spin: cyclone hammer strike forward right across opponent's torso
            this.lungeOffset = linearAttackCurve(p, 0.48) * calcGlbLunge(1.16, 0.96) * this.facingSign;
          } else {
            // Mjolnir Throw: Thor braces at throw distance while hurled hammer flies +1.7m into opponent's chest & boomerangs back!
            this.lungeOffset = linearAttackCurve(p, 0.45) * calcGlbLunge(1.88, 1.72) * this.facingSign;
          }
        } else if (this.state === 'heavy' || this.state === 'weapon') {
          const isSkyward = (this.state === 'heavy' && this._currentAttackIsAlt) || (this.state === 'weapon' && !this._currentAttackIsAlt);
          if (isSkyward) {
            // Skyward Thunderstrike: raises hammer skyward from stance range while direct lightning bolt strikes opponent
            this.lungeOffset = linearAttackCurve(p, 0.48) * calcGlbLunge(2.25, 1.95) * this.facingSign;
          } else {
            // Lightning Ground-Breaker: leaping two-handed slam into arena floor right before opponent
            this.lungeOffset = linearAttackCurve(p, 0.52) * calcGlbLunge(1.48, 1.25) * this.facingSign;
          }
        }
      } else if (this.profile.id === 'hulk') {
        if (this.state === 'jab') {
          const peak = this._currentAttackIsAlt ? 0.41 : 0.34;
          const reach = this._currentAttackIsAlt ? 1.48 : 1.78;
          const minClear = this._currentAttackIsAlt ? 1.56 : 1.95;
          this.lungeOffset = linearAttackCurve(p, peak) * calcGlbLunge(reach, minClear) * this.facingSign;
        } else if (this.state === 'kick') {
          if (this._currentAttackIsAlt) {
            // Brute Shoulder Tackle: freight-train charge ramming Hulk's right shoulder & forward forearm shield cleanly into opponent
            this.lungeOffset = linearAttackCurve(p, 0.42) * calcGlbLunge(1.48, 1.38) * this.facingSign;
          } else {
            // Earthquake Stomp: planted stomp that launches the 3D ground fissure forward across the arena floor
            this.lungeOffset = linearAttackCurve(p, 0.42) * calcGlbLunge(2.35, 2.05) * this.facingSign;
          }
        } else if (this.state === 'heavy' || this.state === 'weapon') {
          const isClap = (this.state === 'heavy' && this._currentAttackIsAlt) || (this.state === 'weapon' && !this._currentAttackIsAlt);
          if (isClap) {
            // Iconic Thunderclap: planted wide stance blasting 3D sonic shockwave forward
            this.lungeOffset = linearAttackCurve(p, 0.48) * calcGlbLunge(2.35, 2.05) * this.facingSign;
          } else {
            // Double-Fist Ground Slam: leaping overhead smash crushing the floor right in front of opponent's boots
            this.lungeOffset = linearAttackCurve(p, 0.52) * calcGlbLunge(1.64, 1.42) * this.facingSign;
          }
        }
      } else if (this.profile.id === 'ironman') {
        if (this.state === 'jab') {
          if (this._currentAttackIsAlt) {
            // Open-Palm Repulsor Light Beam: brace cleanly at range while open palm fires long cyan beam into opponent shield
            this.lungeOffset = linearAttackCurve(p, 0.54) * calcGlbLunge(2.15, 1.95) * this.facingSign;
          } else {
            // Repulsor Straight: crisp boxing lunge with knuckle flash landing on opponent shield/chest
            this.lungeOffset = linearAttackCurve(p, 0.34) * calcGlbLunge(1.24, 1.12) * this.facingSign;
          }
        } else if (this.state === 'kick') {
          if (this._currentAttackIsAlt) {
            // Shoulder Micro-Missiles: brace cleanly at range while twin homing rockets arc into opponent's chest
            this.lungeOffset = linearAttackCurve(p, 0.45) * calcGlbLunge(2.10, 1.90) * this.facingSign;
          } else {
            // Nanotech Leg-Ram + Backflip: airborne double-leg clamp slams cleanly into opponent shield face, then backflips home!
            this.lungeOffset = linearAttackCurve(p, 0.40) * calcGlbLunge(1.74, 1.52) * this.facingSign;
          }
        } else if (this.state === 'heavy' || this.state === 'weapon') {
          const isNanoRam = (this.state === 'heavy' && this._currentAttackIsAlt) || (this.state === 'weapon' && !this._currentAttackIsAlt);
          if (isNanoRam) {
            // One-Shot Mark 50 Nanotech Battering-Ram Punch: coils cleanly then snaps flush onto shield/chest face!
            const dist = this.opponent ? (this.opponent.group.position.x - this.group.position.x) * this.facingSign : 2.0;
            const targetLunge = this.opponent ? Math.max(-0.44, Math.min(dist - 2.08, dist - 0.36 - 1.78)) : 0.16;
            this.lungeOffset = linearAttackCurve(p, 0.42) * targetLunge * this.facingSign;
          } else {
            // Unibeam Overdrive: brace solidly at long range while chest laser blasts opponent
            this.lungeOffset = linearAttackCurve(p, 0.44) * calcGlbLunge(2.15, 1.95) * this.facingSign;
          }
        }
      } else if (this.state === 'jab') {
        const jabReach = this._currentAttackIsAlt ? 1.08 : 1.32;
        this.lungeOffset = linearAttackCurve(p, 0.38) * calcGlbLunge(jabReach) * this.facingSign;
      } else if (this.state === 'kick') {
        const kickPeak = this._currentAttackIsAlt ? 0.50 : 0.44;
        const kickReach = this._currentAttackIsAlt ? 1.05 : 1.02;
        this.lungeOffset = linearAttackCurve(p, kickPeak) * calcGlbLunge(kickReach) * this.facingSign;
      } else if (this.state === 'heavy' || this.state === 'weapon') {
        const isThrow = (this.state === 'heavy' && this._currentAttackIsAlt) || (this.state === 'weapon' && !this._currentAttackIsAlt);
        if (isThrow) {
          // Stay braced at throw distance rather than body-lunging onto opponent while spinning shield flies out
          this.lungeOffset = linearAttackCurve(p, 0.48) * calcGlbLunge(2.36, 2.15) * this.facingSign;
        } else {
          this.lungeOffset = linearAttackCurve(p, 0.56) * calcGlbLunge(1.12) * this.facingSign;
        }
      }

      this.applyGlbAnimationState(this.state, p, elapsedTotal);

      if (this.state !== 'idle' && this.state !== 'entrance' && this.state !== 'ko' && this.state !== 'victory' && p >= 1) {
        this.lungeOffset = 0;
        this.state = 'idle';
        this.applyGlbAnimationState('idle', 0, elapsedTotal);
      }

      if (this.meshObject) {
        this.meshObject.position.x = this.lungeOffset;
        this.meshObject.position.y = this.verticalBob + this.hitLiftOffset;
        this.meshObject.rotation.order = 'YXZ';
        this.meshObject.rotation.x = this.pitchTilt;
        this.meshObject.rotation.z = 0;
        const baseFacing = this.facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.meshObject.rotation.y = baseFacing + this.rotationSway;
      }

      if (this.state !== 'entrance') {
        this.group.position.x = this.targetX + this.recoilOffset + this.typingAdvance;
      }

      if (this.weaponMaterials.length > 0) {
        const koFactor = this.state === 'ko' ? Math.max(0.15, 1.0 - p * 1.5) : 1.0;
        const isAttacking = this.state === 'jab' || this.state === 'kick' || this.state === 'heavy' || this.state === 'weapon';
        const hitBoost = this.hitFlashTimer > 0 ? (this.hitFlashTimer / this.hitFlashDuration) * 2.4 : 0;
        const attackBoost = isAttacking ? 0.5 : 0;
        const flareMultiplier = (1.0 + attackBoost + hitBoost) * koFactor;
        for (let i = 0; i < this.weaponMaterials.length; i++) {
          const base = this.baseWeaponEmissiveIntensities[i] ?? 1.0;
          this.weaponMaterials[i].emissiveIntensity = base * flareMultiplier;
        }
      }

      if (this.heroDef?.updateVFX) {
        this.heroDef.updateVFX(this, delta);
      }
      return;
    }

    this.resetBones();

    switch (this.state) {
      case 'entrance': {
        // Map-specific entrance stride & arrival flair
        const walkFreq = 14.0;
        const phase = this.entranceProgress * walkFreq;
        const stride = Math.sin(phase);

        // Map-specific vertical trajectory (e.g. drop-in on Rooftop / rise on Volcanic / glide on Celestial)
        if (this.entranceMapId === 'cyber_rooftop') {
          const dropHeight = (1 - this.entranceProgress) * (1 - this.entranceProgress) * 2.2;
          this.verticalBob = dropHeight + Math.abs(Math.sin(phase)) * 0.08;
        } else if (this.entranceMapId === 'volcanic_caldera') {
          // Left side executes solid rock platform stride; Right side emerges from molten fissure
          const moltenEmerge = this.side === 'right' ? -Math.max(0, (1 - this.entranceProgress * 1.5) * 0.8) : 0;
          this.verticalBob = moltenEmerge + Math.abs(Math.sin(phase)) * 0.08;
        } else if (this.entranceMapId === 'highland_sanctuary') {
          const leapArc = Math.sin(this.entranceProgress * Math.PI) * 0.35;
          this.verticalBob = leapArc + Math.abs(Math.sin(phase)) * 0.09;
        } else {
          this.verticalBob = Math.abs(Math.sin(phase)) * 0.08;
        }

        this.rotationSway = stride * 0.05;
        this.lungeOffset = 0;
        this.pitchTilt = 0.04;

        // Legs stride (-x = forward, +x = backward, +shin x = bend knee back, +/-z = distinct lateral stance width)
        if (this.heroDef) {
          const heroStride = linearTriangleWave(phase / (Math.PI * 2));
          this.setHeroBoneRot('thighR', -heroStride * 0.55, 0, -0.04);
          this.setHeroBoneRot('shinR', Math.max(0, -heroStride) * 0.75, 0, 0);
          this.setHeroBoneRot('footR', heroStride * 0.12, 0, 0);

          this.setHeroBoneRot('thighL', heroStride * 0.55, 0, 0.04);
          this.setHeroBoneRot('shinL', Math.max(0, heroStride) * 0.75, 0, 0);
          this.setHeroBoneRot('footL', -heroStride * 0.12, 0, 0);

          this.setHeroBoneRot('upperArmR', -0.15 + heroStride * 0.25, 0, -0.06);
          this.setHeroBoneRot('forearmR', -0.35, 0, 0);
          this.setHeroBoneRot('upperArmL', -0.15 - heroStride * 0.25, 0, 0.06);
          this.setHeroBoneRot('forearmL', -0.35, 0, 0);

          this.setHeroBoneRot('spine', 0.05, heroStride * 0.06, 0);
          this.setHeroBoneRot('chest', 0.04, heroStride * 0.05, 0);
          this.setHeroBoneRot('head', -0.04, -heroStride * 0.04, 0);
          break;
        }

      }

      case 'idle': {
        // Dynamic breathing combat stance with character-specific martial ready guard
        const breath = Math.sin(elapsedTotal * 2.6);
        const twitch = this.keystrokeTimer > 0 ? (this.keystrokeTimer / 0.18) : 0;
        this.pitchTilt = 0;

        // Character Archetype Specific Combat Guards & Keystroke Reflexes:
        if (this.heroDef) {
          // Avengers Heroes dynamic martial guard and linear breathing stance (character-space axes)
          const heroBreath = linearTriangleWave((elapsedTotal * 2.6) / (Math.PI * 2));
          const heroSway = linearTriangleWave((elapsedTotal * 1.0) / (Math.PI * 2));
          const heroTwitchLunge = linearAttackCurve(twitch, 0.5);
          this.verticalBob = heroBreath * 0.012 - twitch * 0.015;
          this.rotationSway = heroSway * 0.008;
          this.lungeOffset = heroTwitchLunge * 0.15 * this.facingSign;

          this.setHeroBoneRot('spine', 0.04 + heroBreath * 0.02 + twitch * 0.02, 0.12 * this.facingSign, 0);
          this.setHeroBoneRot('chest', 0.04 + heroBreath * 0.025 + twitch * 0.03, 0.10 * this.facingSign, 0);
          this.setHeroBoneRot('head', -0.04 - twitch * 0.02, -0.18 * this.facingSign, 0);

          // Heroic martial guard: arms raised slightly forward with bent elbows and palms turned inward
          this.setHeroBoneRot('shoulderR', 0, 0, 0);
          if (this.profile.id === 'captain_america') {
            this.setHeroBoneRot('upperArmR', -0.38 - heroBreath * 0.02 - twitch * 0.10, 0.35, -0.08);
            this.setHeroBoneRot('forearmR', -0.85 - twitch * 0.08, 0.55, 0);
            this.setHeroBoneRot('handR', 0, 0.35, 0);

            this.setHeroBoneRot('shoulderL', 0, 0, 0);
            // Angle Vibranium Shield forward across left flank so star face is visible in guard
            this.setHeroBoneRot('upperArmL', -0.55 - heroBreath * 0.02 - twitch * 0.10, -0.55, 0.12);
            this.setHeroBoneRot('forearmL', -0.95 - twitch * 0.08, -0.45, 0);
            this.setHeroBoneRot('handL', 0, -0.35, 0);
          } else {
            this.setHeroBoneRot('upperArmR', -0.32 - heroBreath * 0.02 - twitch * 0.10, 0, -0.08);
            this.setHeroBoneRot('forearmR', -0.68 - twitch * 0.08, 0, 0);
            this.setHeroBoneRot('handR', 0, 0, 0);

            this.setHeroBoneRot('shoulderL', 0, 0, 0);
            this.setHeroBoneRot('upperArmL', -0.42 - heroBreath * 0.02 - twitch * 0.10, 0, 0.08);
            this.setHeroBoneRot('forearmL', -0.78 - twitch * 0.08, 0, 0);
            this.setHeroBoneRot('handL', 0, 0, 0);
          }

          // Grounded athletic stance
          this.setHeroBoneRot('thighR', 0.10, 0, -0.06);
          this.setHeroBoneRot('shinR', 0.12, 0, 0);
          this.setHeroBoneRot('footR', -0.06, 0, 0);
          this.setHeroBoneRot('thighL', -0.14, 0, 0.06);
          this.setHeroBoneRot('shinL', 0.16, 0, 0);
          this.setHeroBoneRot('footL', -0.04, 0, 0);

          this.glowLight.intensity = (1.4 + Math.sin(elapsedTotal * 3.0) * 0.3) + (twitch * 1.8);
          break;
        }
        // Signature aura pulse with typing reaction flare
        this.glowLight.intensity = (1.3 + Math.sin(elapsedTotal * 3.0) * 0.25) + (twitch * 1.8);
        break;
      }

      case 'jab': {
        if (this.heroDef) {
          const targetLunge = this.getTargetLunge(0.65, 'chest', 1.4);
          this.verticalBob = 0;
          this.rotationSway = 0;
          this.pitchTilt = 0;
          this.lungeOffset = linearAttackCurve(p, 0.35) * targetLunge * this.facingSign * 0.75;
          if (this.currentAttackIsAlt) {
            this.heroDef.playJabB(this.bones, p, this.facingSign);
          } else {
            this.heroDef.playJabA(this.bones, p, this.facingSign);
          }
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'kick': {
        if (this.heroDef) {
          const targetLunge = this.getTargetLunge(0.70, 'chest', 1.5);
          this.verticalBob = 0;
          this.rotationSway = 0;
          this.pitchTilt = 0;
          this.lungeOffset = linearAttackCurve(p, 0.40) * targetLunge * this.facingSign * 0.8;
          if (this.currentAttackIsAlt) {
            this.heroDef.playKickB(this.bones, p, this.facingSign);
          } else {
            this.heroDef.playKickA(this.bones, p, this.facingSign);
          }
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'heavy': {
        if (this.heroDef) {
          const targetLunge = this.getTargetLunge(0.75, 'chest', 1.6);
          this.verticalBob = 0;
          this.rotationSway = 0;
          this.pitchTilt = 0;
          this.lungeOffset = linearAttackCurve(p, 0.40) * targetLunge * this.facingSign * 0.85;
          if (this.currentAttackIsAlt) {
            this.heroDef.playHeavyB(this.bones, p, this.facingSign);
          } else {
            this.heroDef.playHeavyA(this.bones, p, this.facingSign);
          }
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'weapon': {
        if (this.heroDef) {
          const targetLunge = this.getTargetLunge(0.80, 'chest', 1.7);
          this.verticalBob = 0;
          this.rotationSway = 0;
          this.pitchTilt = 0;
          this.lungeOffset = linearAttackCurve(p, 0.40) * targetLunge * this.facingSign * 0.9;
          if (this.currentAttackIsAlt) {
            this.heroDef.playHeavyB(this.bones, p, this.facingSign);
          } else {
            this.heroDef.playHeavyA(this.bones, p, this.facingSign);
          }
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'hit_light': {
        if (this.heroDef) {
          const ht = linearAttackCurve(p, 0.5);
          this.lungeOffset = -0.28 * ht * this.facingSign;
          this.pitchTilt = -0.08 * ht;
          this.verticalBob = 0;
          this.rotationSway = 0;
          this.setHeroBoneRot('head', -0.14 * ht, 0, 0);
          this.setHeroBoneRot('neck', -0.08 * ht, 0, 0);
          this.setHeroBoneRot('chest', -0.12 * ht, 0, 0);
          this.setHeroBoneRot('spine', -0.08 * ht, 0, 0);
          this.setHeroBoneRot('upperArmR', -0.35 - 0.25 * ht, 0, -0.12 - 0.10 * ht);
          this.setHeroBoneRot('forearmR', -0.75 - 0.25 * ht, 0, 0);
          this.setHeroBoneRot('upperArmL', -0.45 - 0.25 * ht, 0, 0.12 + 0.10 * ht);
          this.setHeroBoneRot('forearmL', -0.85 - 0.25 * ht, 0, 0);
          this.setHeroBoneRot('thighR', 0.10 * ht, 0, -0.05);
          this.setHeroBoneRot('shinR', 0.14 * ht, 0, 0);
          this.setHeroBoneRot('thighL', -0.10 * ht, 0, 0.05);
          this.setHeroBoneRot('shinL', 0.12 * ht, 0, 0);
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'hit_heavy': {
        if (this.heroDef) {
          const ht = linearAttackCurve(p, 0.45);
          this.lungeOffset = -0.75 * ht * this.facingSign;
          this.pitchTilt = -0.14 * ht;
          this.verticalBob = -0.04 * ht;
          this.rotationSway = 0;
          this.setHeroBoneRot('head', -0.22 * ht, 0.10 * ht * this.facingSign, 0);
          this.setHeroBoneRot('neck', -0.10 * ht, 0.06 * ht * this.facingSign, 0);
          this.setHeroBoneRot('chest', -0.18 * ht, 0, 0);
          this.setHeroBoneRot('spine', -0.14 * ht, 0, 0);
          this.setHeroBoneRot('upperArmR', -0.30 - 0.35 * ht, 0, -0.18 - 0.18 * ht);
          this.setHeroBoneRot('forearmR', -0.65 - 0.30 * ht, 0, 0);
          this.setHeroBoneRot('upperArmL', -0.35 - 0.35 * ht, 0, 0.18 + 0.18 * ht);
          this.setHeroBoneRot('forearmL', -0.70 - 0.30 * ht, 0, 0);
          this.setHeroBoneRot('thighR', 0.16 * ht, 0, -0.06);
          this.setHeroBoneRot('shinR', 0.22 * ht, 0, 0);
          this.setHeroBoneRot('thighL', -0.14 * ht, 0, 0.06);
          this.setHeroBoneRot('shinL', 0.18 * ht, 0, 0);
          if (p >= 1) {
            this.lungeOffset = 0;
            this.state = 'idle';
          }
          break;
        }
        break;
      }

      case 'ko': {
        if (this.heroDef) {
          // Avengers KO: Linear knock-up arc -> fall onto back ON TOP of floor (verticalBob = +0.14, never underground)
          if (p < 0.14) {
            const t1 = p / 0.14;
            this.verticalBob = t1 * 0.65;
            this.lungeOffset = -0.35 * t1 * this.facingSign;
            this.pitchTilt = -0.45 * t1;
            this.rotationSway = 0;
            this.setHeroBoneRot('spine', -0.20 * t1, 0, 0);
            this.setHeroBoneRot('chest', -0.16 * t1, 0, 0);
            this.setHeroBoneRot('head', -0.25 * t1, 0, 0);
            this.setHeroBoneRot('upperArmR', -0.55 * t1, 0, -0.45 * t1);
            this.setHeroBoneRot('forearmR', -0.35 * t1, 0, 0);
            this.setHeroBoneRot('upperArmL', -0.55 * t1, 0, 0.45 * t1);
            this.setHeroBoneRot('forearmL', -0.35 * t1, 0, 0);
            this.setHeroBoneRot('thighR', -0.22 * t1, 0, -0.08);
            this.setHeroBoneRot('shinR', 0.40 * t1, 0, 0);
            this.setHeroBoneRot('thighL', -0.22 * t1, 0, 0.08);
            this.setHeroBoneRot('shinL', 0.40 * t1, 0, 0);
          } else if (p < 0.42) {
            const t2 = (p - 0.14) / 0.28;
            this.verticalBob = 0.65 * (1 - t2) + 0.14 * t2;
            this.lungeOffset = (-0.35 - 0.15 * t2) * this.facingSign;
            this.pitchTilt = -0.45 * (1 - t2) + (-Math.PI / 2.05) * t2;
            this.rotationSway = 0;
            this.setHeroBoneRot('spine', -0.20 * (1 - t2), 0, 0);
            this.setHeroBoneRot('chest', -0.16 * (1 - t2), 0, 0);
            this.setHeroBoneRot('head', -0.25 * (1 - t2) + 0.12 * t2, 0, 0);
            this.setHeroBoneRot('upperArmR', -0.55 * (1 - t2) + 0.15 * t2, 0, -0.45 * (1 - t2) - 0.55 * t2);
            this.setHeroBoneRot('forearmR', -0.35 * (1 - t2) - 0.15 * t2, 0, 0);
            this.setHeroBoneRot('upperArmL', -0.55 * (1 - t2) + 0.15 * t2, 0, 0.45 * (1 - t2) + 0.55 * t2);
            this.setHeroBoneRot('forearmL', -0.35 * (1 - t2) - 0.15 * t2, 0, 0);
            this.setHeroBoneRot('thighR', -0.22 * (1 - t2), 0, -0.10);
            this.setHeroBoneRot('shinR', 0.40 * (1 - t2), 0, 0);
            this.setHeroBoneRot('thighL', -0.22 * (1 - t2), 0, 0.10);
            this.setHeroBoneRot('shinL', 0.40 * (1 - t2), 0, 0);
          } else {
            this.verticalBob = 0.14;
            this.lungeOffset = -0.50 * this.facingSign;
            this.pitchTilt = -Math.PI / 2.05;
            this.rotationSway = 0;
            this.setHeroBoneRot('head', 0.12, 0.10 * this.facingSign, 0);
            this.setHeroBoneRot('upperArmR', 0.15, 0, -0.55);
            this.setHeroBoneRot('forearmR', -0.15, 0, 0);
            this.setHeroBoneRot('upperArmL', 0.15, 0, 0.55);
            this.setHeroBoneRot('forearmL', -0.15, 0, 0);
            this.setHeroBoneRot('thighR', 0, 0, -0.10);
            this.setHeroBoneRot('thighL', 0, 0, 0.10);
          }
          break;
        }
        break;
      }

      case 'victory': {
        // Character-Specific Triumphant Victory Stances:
        this.lungeOffset = 0.20 * this.facingSign;
        this.pitchTilt = 0;

          // Avengers Heroes: Linear triumphant victory stance (character-space axes)
          const heroPulse = linearTriangleWave((elapsedTotal * 2.0) / (Math.PI * 2));
          this.verticalBob = 0.02 + heroPulse * 0.015;
          this.setHeroBoneRot('upperArmR', -2.35, 0, -0.25);
          this.setHeroBoneRot('forearmR', -0.25, 0, 0);
          this.setHeroBoneRot('handR', 0, 0, 0);
          this.setHeroBoneRot('upperArmL', -0.45, 0, 0.22);
          this.setHeroBoneRot('forearmL', -0.85, 0, 0);
          this.setHeroBoneRot('handL', 0, 0, 0);
          this.setHeroBoneRot('chest', -0.08, 0, 0);
          this.setHeroBoneRot('head', -0.10, 0, 0);
          this.setHeroBoneRot('thighR', 0.08, 0, -0.08);
          this.setHeroBoneRot('shinR', 0.10, 0, 0);
          this.setHeroBoneRot('footR', -0.04, 0, 0);
          this.setHeroBoneRot('thighL', -0.10, 0, 0.08);
          this.setHeroBoneRot('shinL', 0.12, 0, 0);
          this.setHeroBoneRot('footL', -0.04, 0, 0);
        this.glowLight.intensity = this.profile.id === 'hulk'
          ? 0.22 + Math.sin(elapsedTotal * 4.0) * 0.05
          : 2.8 + Math.sin(elapsedTotal * 4.0) * 0.8;
        break;
      }
    }

    // Synchronize weapon signature aura flares with typing micro-lunges and attack states
    if (this.weaponMaterials.length > 0) {
      if (this.state === 'ko') {
        const koFactor = Math.max(0, 1 - (this.stateTimer / 1.5));
        for (let i = 0; i < this.weaponMaterials.length; i++) {
          const base = this.baseWeaponEmissiveIntensities[i] ?? 1.0;
          this.weaponMaterials[i].emissiveIntensity = base * 0.15 * koFactor;
        }
      } else {
        const isAttacking = this.state === 'jab' || this.state === 'kick' || this.state === 'heavy' || this.state === 'weapon';
        const weaponBoost = this.state === 'weapon' ? 2.8 : 0;
        const attackBoost = isAttacking ? 0.6 : 0;
        const twitchBoost = this.keystrokeTimer > 0 ? (this.keystrokeTimer / 0.18) * 0.75 : 0;
        const hitBoost = this.hitFlashTimer > 0 ? (this.hitFlashTimer / this.hitFlashDuration) * 2.8 : 0;
        const flareMultiplier = 1.0 + twitchBoost + attackBoost + weaponBoost + hitBoost;

        for (let i = 0; i < this.weaponMaterials.length; i++) {
          const base = this.baseWeaponEmissiveIntensities[i] ?? 1.0;
          this.weaponMaterials[i].emissiveIntensity = base * flareMultiplier;
        }
      }
    }

    // Synchronize cyber-boot neon energy treads with typing micro-lunges, kicks, and attacks
    if (this.bootMaterials.length > 0) {
      if (this.state === 'ko') {
        const koFactor = Math.max(0, 1 - (this.stateTimer / 1.5));
        for (let i = 0; i < this.bootMaterials.length; i++) {
          const base = this.baseBootEmissiveIntensities[i] ?? 1.0;
          this.bootMaterials[i].emissiveIntensity = base * 0.15 * koFactor;
        }
      } else {
        const isAttacking = this.state === 'jab' || this.state === 'kick' || this.state === 'heavy' || this.state === 'weapon';
        const isKick = this.state === 'kick';
        const isWeaponSlam = this.state === 'weapon' && p >= 0.54 && p <= 0.74;
        const kickBoost = isKick ? 1.8 : isWeaponSlam ? 2.2 : 0;
        const attackBoost = isAttacking ? 0.6 : 0;
        const twitchBoost = this.keystrokeTimer > 0 ? (this.keystrokeTimer / 0.18) * 0.75 : 0;
        const hitBoost = this.hitFlashTimer > 0 ? (this.hitFlashTimer / this.hitFlashDuration) * 2.8 : 0;
        const flareMultiplier = 1.0 + twitchBoost + attackBoost + kickBoost + hitBoost;

        for (let i = 0; i < this.bootMaterials.length; i++) {
          const base = this.baseBootEmissiveIntensities[i] ?? 1.0;
          this.bootMaterials[i].emissiveIntensity = base * flareMultiplier;
        }
      }
    }

    // Apply accumulated lunge translation and posture to mesh
    if (this.meshObject) {
      // Attack lunges are local to the mesh (snap back after animation)
      this.meshObject.position.x = this.lungeOffset;
      this.meshObject.position.y = this.verticalBob + this.hitLiftOffset;
      this.meshObject.rotation.order = 'YXZ';
      this.meshObject.rotation.x = this.pitchTilt;
      this.meshObject.rotation.z = 0;
      // Facing: Left faces +X (+Math.PI / 2), Right faces -X (-Math.PI / 2)
      const baseFacing = this.facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.meshObject.rotation.y = baseFacing + this.rotationSway;
    }

    // ponytail: persistent world offsets — typing advance + knockback recoil
    // applied to the group (not the mesh) so they persist across animations
    // Skip during entrance — setEntranceProgress() drives group.position.x then
    if (this.state !== 'entrance') {
      this.group.position.x = this.targetX + this.recoilOffset + this.typingAdvance;
    }

    // Update hero-specific dynamic visual effects (Arc Reactor, Mjolnir lightning, Vibranium glow, Gamma pulses)
    if (this.heroDef?.updateVFX) {
      this.heroDef.updateVFX(this, delta);
    }
  }

  public getState(): CombatState {
    return this.state;
  }

  /**
   * Computes dynamic 3D world anchor and bounds for this character's feet/legs.
   * Leverages real skeleton foot bone geometry when available, falling back gracefully
   * to character group world coordinates and profile dimensions.
   */
  public getLegWorldBounds(): {
    anchorX: number;
    anchorY: number;
    anchorZ: number;
    lowestY: number;
    footSeparation: number;
  } {
    const footLPos = new THREE.Vector3();
    const footRPos = new THREE.Vector3();
    let hasBones = false;

    if (this.bones.footL && this.bones.footR) {
      this.bones.footL.getWorldPosition(footLPos);
      this.bones.footR.getWorldPosition(footRPos);
      hasBones = true;
    } else if (this.bones.footL) {
      this.bones.footL.getWorldPosition(footLPos);
      footRPos.copy(footLPos);
      hasBones = true;
    } else if (this.bones.footR) {
      this.bones.footR.getWorldPosition(footRPos);
      footLPos.copy(footRPos);
      hasBones = true;
    }

    if (hasBones) {
      const anchorX = (footLPos.x + footRPos.x) / 2;
      const lowestY = Math.min(footLPos.y, footRPos.y);
      const anchorZ = (footLPos.z + footRPos.z) / 2;
      const footSeparation = Math.abs(footLPos.x - footRPos.x);
      return {
        anchorX,
        anchorY: lowestY,
        anchorZ,
        lowestY,
        footSeparation: footSeparation > 0.05 ? footSeparation : 0.6,
      };
    }

    // Fallback if skeleton is not yet loaded
    const groupPos = new THREE.Vector3();
    this.group.getWorldPosition(groupPos);
    const meshX = this.meshObject ? this.meshObject.position.x : 0;
    return {
      anchorX: groupPos.x + meshX,
      anchorY: this.baseY,
      anchorZ: groupPos.z,
      lowestY: this.baseY,
      footSeparation: 0.6,
    };
  }

  public dispose() {
    // Dispose procedural weapon meshes in socketWeaponR if created
    this.socketWeaponR.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      }
    });
    this.weaponMaterials = [];
    this.baseWeaponEmissiveIntensities = [];
    this.bootMaterials = [];
    this.baseBootEmissiveIntensities = [];
    this.socketWeaponR.clear();
    this.socketWeaponL.clear();
    this.socketBootR.clear();
    this.socketBootL.clear();
    this.group.clear();
  }
}
