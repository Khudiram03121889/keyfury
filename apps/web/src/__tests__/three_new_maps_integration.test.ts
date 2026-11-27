import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';

// Provide headless canvas mock if document is undefined (Node vitest environment)
if (typeof document === 'undefined') {
  const createMockCanvas = () => {
    const targetObj: any = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      measureText: () => ({ width: 10 }),
    };
    const mockCtx = new Proxy(targetObj, {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => {};
      },
      set() {
        return true;
      },
    });
    return {
      width: 512,
      height: 512,
      getContext: () => mockCtx,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  };
  (globalThis as any).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return createMockCanvas();
      return {};
    },
  };
}
import {
  ARENA_REGISTRY,
  getArenaDefinition,
  getAllArenas,
  type ArenaId,
} from '@keyfury/game-core';
import {
  ARENA_DEFINITIONS,
  resolveArenaId,
  getCameraTransformForAngle,
  CAMERA_VIEWS,
  type CameraAngle,
} from '../render/ThreeCombatArena';
import {
  isProceduralArena,
  buildProceduralArena,
} from '../render/maps';
import { ARENA_BACKGROUNDS } from '../assets/arenas';

describe('Three New Maps Integration: Quarry-3D, Forgotten Kingdom, Cyber Dockyard', () => {
  const newMapIds: ArenaId[] = ['quarry_3d', 'forgotten_kingdom', 'cyber_dockyard'];

  describe('1. Game-Core Registry Verification', () => {
    it('registers all three maps in ARENA_REGISTRY with complete metadata', () => {
      newMapIds.forEach((id) => {
        expect(ARENA_REGISTRY[id]).toBeDefined();
        const def = ARENA_REGISTRY[id];
        expect(def.id).toBe(id);
        expect(def.name).toBeTruthy();
        expect(def.subtitle).toBeTruthy();
        expect(def.tagline).toBeTruthy();
        expect(def.lore).toBeTruthy();
        expect(def.theme.primaryColor).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(def.theme.particlePalette.length).toBeGreaterThanOrEqual(3);
        expect(def.platformRatio).toBeGreaterThan(0.5);
        expect(def.portraitPlatformRatio).toBeGreaterThan(0.5);
      });
    });

    it('retrieves definitions via getArenaDefinition and getAllArenas', () => {
      const allArenas = getAllArenas();
      expect(allArenas.length).toBe(7);

      newMapIds.forEach((id) => {
        const def = getArenaDefinition(id);
        expect(def.id).toBe(id);
      });
    });
  });

  describe('2. ThreeCombatArena Definitions and Alias Resolution', () => {
    it('defines 3D LookDev parameters for all three maps', () => {
      newMapIds.forEach((id) => {
        const def = ARENA_DEFINITIONS[id];
        expect(def).toBeDefined();
        expect(def.id).toBe(id);
        expect(def.fighterFloorY).toBeGreaterThanOrEqual(0);
        expect(def.camFov).toBeGreaterThan(20);
        expect(def.camPos[1]).toBeGreaterThan(def.fighterFloorY);
        expect(def.ambientIntensity).toBeGreaterThan(0);
        expect(def.keyIntensity).toBeGreaterThan(0);
        expect(def.rimIntensity).toBeGreaterThan(0);
        expect(def.entranceFlair).toBeTruthy();
        expect(def.themeColor).toMatch(/^#[0-9a-fA-F]{6}$/);
      });
    });

    it('resolves raw query strings and natural aliases accurately', () => {
      expect(resolveArenaId('quarry')).toBe('quarry_3d');
      expect(resolveArenaId('Quarry-3D')).toBe('quarry_3d');
      expect(resolveArenaId('kgf_quarry')).toBe('quarry_3d');

      expect(resolveArenaId('forgotten')).toBe('forgotten_kingdom');
      expect(resolveArenaId('kingdom')).toBe('forgotten_kingdom');
      expect(resolveArenaId('Forgotten-kingdom-keyfury')).toBe('forgotten_kingdom');

      expect(resolveArenaId('dockyard')).toBe('cyber_dockyard');
      expect(resolveArenaId('Cyber-dockyard-keyfury')).toBe('cyber_dockyard');
      expect(resolveArenaId('cyber_dock')).toBe('cyber_dockyard');
    });

    it('ensures camera transforms across all 7 angles stay above floor level', () => {
      const angles: CameraAngle[] = ['front', 'back', 'left', 'right', 'spider_cam', 'focused_60', 'wide_front'];

      newMapIds.forEach((arenaId) => {
        const arenaDef = ARENA_DEFINITIONS[arenaId];

        angles.forEach((angle) => {
          const t = getCameraTransformForAngle(arenaId, angle);
          expect(t.pos[1]).toBeGreaterThan(arenaDef.fighterFloorY);
          expect(t.lookAt[1]).toBeGreaterThanOrEqual(arenaDef.fighterFloorY);
          expect(t.fov).toBeGreaterThanOrEqual(25);
          expect(t.fov).toBeLessThanOrEqual(60);
        });
      });
    });
  });

  describe('3. Procedural Map Scene Builders', () => {
    it('correctly detects procedural arena IDs', () => {
      expect(isProceduralArena('quarry_3d')).toBe(true);
      expect(isProceduralArena('forgotten_kingdom')).toBe(true);
      expect(isProceduralArena('cyber_dockyard')).toBe(true);
      expect(isProceduralArena('cyber_rooftop')).toBe(false);
    });

    it('constructs KGF Industrial Quarry with structures, terrain, and vehicle simulation', () => {
      const stage = buildProceduralArena('quarry_3d', true);
      expect(stage).not.toBeNull();
      if (!stage) return;

      expect(stage.group).toBeInstanceOf(THREE.Group);
      expect(stage.group.children.length).toBeGreaterThan(0);

      // Verify animation tick does not throw
      expect(() => {
        stage.update?.(0.016, 1.0);
      }).not.toThrow();

      // Verify clean disposal
      expect(() => {
        stage.dispose?.();
      }).not.toThrow();
    });

    it('constructs The Forgotten Kingdom with sky, temple, props, and swinging bell', () => {
      const stage = buildProceduralArena('forgotten_kingdom', true);
      expect(stage).not.toBeNull();
      if (!stage) return;

      expect(stage.group).toBeInstanceOf(THREE.Group);
      expect(stage.group.children.length).toBeGreaterThan(0);

      // Verify animation tick does not throw
      expect(() => {
        stage.update?.(0.016, 1.0);
      }).not.toThrow();

      // Verify clean disposal
      expect(() => {
        stage.dispose?.();
      }).not.toThrow();
    });

    it('constructs Cyber Dockyard 42 with harbor water, city skyline, and rain weather', () => {
      const stage = buildProceduralArena('cyber_dockyard', true);
      expect(stage).not.toBeNull();
      if (!stage) return;

      expect(stage.group).toBeInstanceOf(THREE.Group);
      expect(stage.group.children.length).toBeGreaterThan(0);

      // Verify animation tick does not throw
      expect(() => {
        stage.update?.(0.016, 1.0);
      }).not.toThrow();

      // Verify clean disposal
      expect(() => {
        stage.dispose?.();
      }).not.toThrow();
    });
  });

  describe('4. 2D UI Background Assets', () => {
    it('has background card images registered for all 7 arenas', () => {
      const allArenas = getAllArenas();
      expect(allArenas.length).toBe(7);

      allArenas.forEach((arena) => {
        const bgUrl = ARENA_BACKGROUNDS[arena.id];
        expect(bgUrl).toBeDefined();
        expect(typeof bgUrl).toBe('string');
        expect(bgUrl.length).toBeGreaterThan(0);
      });
    });
  });
});
