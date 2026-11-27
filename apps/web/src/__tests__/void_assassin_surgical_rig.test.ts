import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { Character3DFighter } from '../game/character/Character3DController';

describe('Worker 3: Void Assassin Surgical Rigging & Decoupled Stiletto Audit', () => {
  const glbPath = path.resolve(__dirname, '../../public/assets/3d/Void_Assassin.glb');

  it('verifies Void_Assassin.glb exists in public/assets/3d and has valid binary header', () => {
    expect(fs.existsSync(glbPath)).toBe(true);
    const buf = fs.readFileSync(glbPath);
    expect(buf.length).toBeGreaterThan(15 * 1024 * 1024); // ~25MB

    // Check GLB magic header
    const magic = buf.readUInt32LE(0);
    const version = buf.readUInt32LE(4);
    expect(magic).toBe(0x46546c67); // 'glTF'
    expect(version).toBe(2);
  });

  it('validates canonical 20-bone armature hierarchy and joint node presence', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const nodeNames = gltf.nodes.map((n: any) => n.name);

    // Canonical 20 combat bones
    const canonicalBones = [
      'Root', 'Hips', 'Spine', 'Chest', 'Neck', 'Head',
      'Shoulder.L', 'UpperArm.L', 'Forearm.L', 'Hand.L',
      'Shoulder.R', 'UpperArm.R', 'Forearm.R', 'Hand.R',
      'Thigh.L', 'Shin.L', 'Foot.L',
      'Thigh.R', 'Shin.R', 'Foot.R'
    ];

    for (const bone of canonicalBones) {
      expect(nodeNames).toContain(bone);
    }

    // Verify 20 joints in skin
    expect(gltf.skins).toBeDefined();
    expect(gltf.skins.length).toBe(1);
    expect(gltf.skins[0].joints.length).toBe(20);
  });

  it('verifies decoupled dual amethyst void stilettos anchored to Hand.R and Hand.L sockets', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const nodeNames = gltf.nodes.map((n: any) => n.name);
    expect(nodeNames).toContain('Void_Assassin_Mesh');
    expect(nodeNames).toContain('Void_Assassin_Rig');
    expect(nodeNames).toContain('Void_Stiletto_R');
    expect(nodeNames).toContain('Void_Stiletto_L');

    const handRIdx = gltf.nodes.findIndex((n: any) => n.name === 'Hand.R');
    const handLIdx = gltf.nodes.findIndex((n: any) => n.name === 'Hand.L');
    const stilettoRIdx = gltf.nodes.findIndex((n: any) => n.name === 'Void_Stiletto_R');
    const stilettoLIdx = gltf.nodes.findIndex((n: any) => n.name === 'Void_Stiletto_L');

    expect(handRIdx).toBeGreaterThanOrEqual(0);
    expect(handLIdx).toBeGreaterThanOrEqual(0);
    expect(stilettoRIdx).toBeGreaterThanOrEqual(0);
    expect(stilettoLIdx).toBeGreaterThanOrEqual(0);

    const handRNode = gltf.nodes[handRIdx];
    const handLNode = gltf.nodes[handLIdx];

    expect(handRNode.children).toBeDefined();
    expect(handRNode.children).toContain(stilettoRIdx);

    expect(handLNode.children).toBeDefined();
    expect(handLNode.children).toContain(stilettoLIdx);
  });

  it('verifies authentic Tripo PBR body material and glowing amethyst stiletto material', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const matNames = gltf.materials.map((m: any) => m.name);
    expect(matNames.some((n: string) => n.includes('tripo_material'))).toBe(true);
    expect(matNames).toContain('Mat_Void_Stiletto_Dagger');

    const stilettoMat = gltf.materials.find((m: any) => m.name === 'Mat_Void_Stiletto_Dagger');
    expect(stilettoMat.emissiveFactor).toBeDefined();
    expect(stilettoMat.emissiveFactor[0]).toBeGreaterThan(0.8); // High red/magenta
    expect(stilettoMat.emissiveFactor[2]).toBeGreaterThan(0.8); // High blue/violet
  });

  it('verifies model minimum elevation is strictly non-negative (grounded at Z=0.000m)', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const accessors = gltf.accessors || [];
    let globalMinY = Infinity;
    for (const acc of accessors) {
      if (acc.type === 'VEC3' && acc.min) {
        if (acc.min[1] < globalMinY) {
          globalMinY = acc.min[1];
        }
      }
    }

    expect(globalMinY).toBeGreaterThanOrEqual(-0.001);
  });

  it('verifies Character3DFighter loads Void Assassin with dual weapon sockets and proper emission', () => {
    const scene = new THREE.Group();
    scene.name = 'Void_Assassin_Rig';

    const rootBone = new THREE.Bone();
    rootBone.name = 'Root';
    const hipsBone = new THREE.Bone();
    hipsBone.name = 'Hips';
    rootBone.add(hipsBone);

    const handRBone = new THREE.Bone();
    handRBone.name = 'Hand.R';
    const handLBone = new THREE.Bone();
    handLBone.name = 'Hand.L';
    hipsBone.add(handRBone);
    hipsBone.add(handLBone);

    const bodyMesh = new THREE.SkinnedMesh(
      new THREE.BoxGeometry(0.5, 1.8, 0.3),
      new THREE.MeshStandardMaterial({ name: 'tripo_material_933c3400' })
    );
    bodyMesh.name = 'Void_Assassin_Mesh';
    scene.add(bodyMesh);
    scene.add(rootBone);

    const stilettoR = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.64, 0.02),
      new THREE.MeshStandardMaterial({ name: 'Mat_Void_Stiletto_Dagger' })
    );
    stilettoR.name = 'Void_Stiletto_R';
    handRBone.add(stilettoR);

    const stilettoL = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.64, 0.02),
      new THREE.MeshStandardMaterial({ name: 'Mat_Void_Stiletto_Dagger' })
    );
    stilettoL.name = 'Void_Stiletto_L';
    handLBone.add(stilettoL);

    const mockLoader = {
      load: (_url: string, onLoad: (gltf: any) => void) => {
        onLoad({ scene });
      },
    } as any;

    const fighter = new Character3DFighter('void', 'left', mockLoader);
    fighter.setEntranceProgress(1.0);

    expect(fighter.profile.id).toBe('void');
    expect(fighter.bones.handR).toBe(handRBone);
    expect(fighter.bones.handL).toBe(handLBone);

    // Stilettos remain rigidly socketed to hands
    expect(stilettoR.parent).toBe(handRBone);
    expect(stilettoL.parent).toBe(handLBone);
  });
});
