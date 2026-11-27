import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { Character3DFighter } from '../game/character/Character3DController';

describe('Worker 1: Shadow Ronin Surgical Rigging & Authentic Katana Socket Audit', () => {
  const glbPath = path.resolve(__dirname, '../../../web/public/assets/3d/Shadow_Ronin.glb');

  it('verifies Shadow_Ronin.glb exists in public/assets/3d and has valid binary header', () => {
    expect(fs.existsSync(glbPath)).toBe(true);
    const buf = fs.readFileSync(glbPath);
    expect(buf.length).toBeGreaterThan(15 * 1024 * 1024); // ~24MB
    
    // Check GLB magic header
    const magic = buf.readUInt32LE(0);
    const version = buf.readUInt32LE(4);
    expect(magic).toBe(0x46546C67); // 'glTF'
    expect(version).toBe(2);
  });

  it('validates canonical 20-bone armature hierarchy and joint node presence', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const nodeNames = gltf.nodes.map((n: any) => n.name);
    
    // Canonical 20 bones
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

  it('verifies Shadow_Ronin_Katana and Shadow_Ronin_Body nodes and docking relationship', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const nodeNames = gltf.nodes.map((n: any) => n.name);
    expect(nodeNames).toContain('Shadow_Ronin_Body');
    expect(nodeNames).toContain('Shadow_Ronin_Katana');
    expect(nodeNames).toContain('Shadow_Ronin_Rig');

    const hipsIdx = gltf.nodes.findIndex((n: any) => n.name === 'Hips');
    const katanaIdx = gltf.nodes.findIndex((n: any) => n.name === 'Shadow_Ronin_Katana');

    expect(hipsIdx).toBeGreaterThanOrEqual(0);
    expect(katanaIdx).toBeGreaterThanOrEqual(0);

    const hipsNode = gltf.nodes[hipsIdx];
    expect(hipsNode.children).toBeDefined();
    expect(hipsNode.children).toContain(katanaIdx);
  });

  it('verifies Azure Plasma Katana material with cyan emission', () => {
    const buf = fs.readFileSync(glbPath);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = buf.subarray(20, 20 + jsonLen).toString('utf-8');
    const gltf = JSON.parse(jsonChunk);

    const matNames = gltf.materials.map((m: any) => m.name);
    expect(matNames).toContain('Katana_Blade_Azure');
    expect(matNames).toContain('Mat_Katana_Carbon');

    const azureMat = gltf.materials.find((m: any) => m.name === 'Katana_Blade_Azure');
    expect(azureMat.emissiveFactor).toBeDefined();
    expect(azureMat.emissiveFactor[1]).toBeGreaterThan(0.8); // High green/cyan
    expect(azureMat.emissiveFactor[2]).toBeGreaterThan(0.8); // High blue
  });

  it('verifies Character3DFighter discovers authentic Katana and executes Battōjutsu draw and sheathe', () => {
    // Construct mock loaded GLTF scene graph matching our exported gltf structure
    const scene = new THREE.Group();
    scene.name = 'Shadow_Ronin_Rig';

    const rootBone = new THREE.Bone();
    rootBone.name = 'Root';
    const hipsBone = new THREE.Bone();
    hipsBone.name = 'Hips';
    rootBone.add(hipsBone);

    const handRBone = new THREE.Bone();
    handRBone.name = 'Hand.R';
    hipsBone.add(handRBone);

    const bodyMesh = new THREE.SkinnedMesh();
    bodyMesh.name = 'Shadow_Ronin_Body';
    scene.add(bodyMesh);
    scene.add(rootBone);

    const katanaMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.8, 0.01),
      new THREE.MeshStandardMaterial({ name: 'Katana_Blade_Azure', emissive: new THREE.Color(0x00f0ff) })
    );
    katanaMesh.name = 'Shadow_Ronin_Katana';
    katanaMesh.position.set(-0.22, -0.05, 0.06);
    hipsBone.add(katanaMesh);

    const mockLoader = {
      load: (_url: string, onLoad: (gltf: any) => void) => {
        onLoad({ scene });
      },
    } as any;

    const fighter = new Character3DFighter('ronin', 'left', mockLoader);
    fighter.setEntranceProgress(1.0);

    // 1. Initial State: Sheathed in hip Scabbard
    expect(fighter.katanaMesh).toBe(katanaMesh);
    expect(fighter.katanaRestParent).toBe(hipsBone);
    expect(fighter.katanaDrawn).toBe(false);
    expect(katanaMesh.parent).toBe(hipsBone);
    expect(katanaMesh.position.x).toBeCloseTo(-0.22, 2);
    expect(katanaMesh.position.y).toBeCloseTo(-0.05, 2);

    // 2. Execute Battōjutsu draw: should reparent to handR
    fighter.drawKatana();
    expect(fighter.katanaDrawn).toBe(true);
    expect(katanaMesh.parent).toBe(fighter.bones.handR);
    expect(katanaMesh.position.x).toBe(0);
    expect(katanaMesh.position.y).toBe(0);
    expect(katanaMesh.position.z).toBe(0);

    // 3. Execute Nōtō sheathe: should smoothly restore back to hip Scabbard
    fighter.sheatheKatana();
    expect(fighter.katanaDrawn).toBe(false);
    expect(katanaMesh.parent).toBe(hipsBone);
    expect(katanaMesh.position.x).toBeCloseTo(-0.22, 2);
    expect(katanaMesh.position.y).toBeCloseTo(-0.05, 2);
  });
});
