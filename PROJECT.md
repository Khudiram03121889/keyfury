# Project: KeyFury 3D & Procedural Fighter Renderer Architecture

## Architecture
KeyFury is a fast-paced 1v1 typing combat fighter game built on Three.js (primary 3D WebGL arena) and Phaser 3 (2D fallback renderer) with TypeScript. The character rendering system supports:
1. **3D WebGL Character Controller (`Character3DController.ts` + `heroes/*.ts`)**: Loads Mixamo-rigged Avengers GLBs (`ironman`, `captain_america`, `thor`, `hulk`), calibrates per-hero PBR materials and environment IBL, attaches character-space props (Arc Reactor, Repulsors, Vibranium Shield, Mjolnir, Gamma Aura), and drives procedural combat animations (`idle`, `entrance`, `jab`, `kick`, `heavy`, `weapon`, `hit_light`, `hit_heavy`, `ko`, `victory`).
2. **Procedural Vector Fallback Renderer (`CharacterRigRenderer.ts`)**: Performs dynamic vector drawing using Phaser 3 `Graphics` primitives for the 4 Avengers champions (`ironman`, `captain_america`, `thor`, `hulk`) when 2D fallback mode is active.

### Core Data Flow
`packages/game-core/src/combat.ts` (v1.6.0 authoritative rules) -> `CombatRoom.ts` / `MatchPage.tsx` -> `ThreeCombatArena.tsx` -> `Character3DFighter` (`Character3DController.ts`) -> `heroes/{ironman,captain_america,thor,hulk}.ts`.

## Feature Inventory
| # | Feature | Description | Status |
|---|---------|-------------|--------|
| 1 | Base Geometry & Facing Symmetry | Symmetric P1/P2 stances, torso quad integrity, and facing-aware limb transforms. | DONE |
| 2 | Limb Tapering & Anatomical Proportions | Character-specific proportions (`ironman` 1.95m, `captain_america` 1.98m, `thor` 2.00m, `hulk` 2.45m). | DONE |
| 3 | Iron Man (Mark 85) | Metallic nanotech armor PBR, chest Arc Reactor, inner-palm Repulsors, boot thrusters, Unibeam Overdrive & Repulsor Barrage finishers. | IN_PROGRESS |
| 4 | Captain America (First Avenger) | Tactical suit + high-metalness Vibranium Shield flush on LeftForeArm, Shield Vault Slam & Spinning Shield Ricochet finishers. | IN_PROGRESS |
| 5 | Thor (Odinson) | Clean A-pose rest bake, Mjolnir gripped in RightHand with curled fingers, Bifrost Thunder Slam & Mjolnir Vortex Uppercut finishers. | IN_PROGRESS |
| 6 | Hulk (Gamma Goliath) | Organic gamma skin PBR, flared arms preventing torso clipping, Worldbreaker Leap Smash & Seismic Thunderclap finishers. | IN_PROGRESS |
| 7 | Rulebook v1.6.0 Alignment | Strict 1:1 `attackKind` (`jab`/`kick`/`heavy`/`weapon`) mapping from `combat.ts` through `MatchPage.tsx` to 3D animations. | IN_PROGRESS |

## Interface Contracts
### `CharacterRigRenderer` API Contract
```typescript
export class CharacterRigRenderer {
  public getZIndexMatrix(): ReadonlyArray<RigZLayerInfo>;
  public applyLimbTransformToSprite(sprite: any, transform: LimbSegmentTransform, pivot?: { pivotX: number; pivotY: number }, nominalHeight?: number, nominalWidth?: number): void;
  public createRigSprites(scene: Phaser.Scene): any[];
  public createFighterRigContainer(scene: Phaser.Scene, characterId: string): any;
  public updateRigContainer(container: any, transforms?: Record<string, LimbSegmentTransform>, time?: number, state?: FighterState, characterId?: string): void;
  public renderTexturedFighter(scene: Phaser.Scene, container: any, characterId: string, state: FighterState, kinematics: SolvedKinematics, time?: number): void;
  public renderVectorFallback(scene: Phaser.Scene, container: any, characterId: string, state: FighterState, kinematics: SolvedKinematics, time?: number): void;
  public renderRagdollTexturedFighter(scene: Phaser.Scene, container: any, characterId: string, ragdoll: RagdollSystem, time?: number): void;
}
```

## Code Layout
- `packages/game-core/src/characters/CharacterRegistry.ts` — Canonical Avengers definitions, themes, and gear specs.
- `packages/game-core/src/characters/CharacterTypes.ts` — TypeScript definitions for `CharacterId` (`ironman | captain_america | thor | hulk`).
- `packages/game-core/src/combat.ts` — Authoritative v1.6.0 combat rulebook.
- `apps/web/src/render/ThreeCombatArena.tsx` — Three.js WebGL arena, lighting, IBL, and camera controller.
- `apps/web/src/game/character/Character3DController.ts` — 3D fighter controller, PBR calibration, and state machine.
- `apps/web/src/game/character/heroes/` — Per-hero kinematics, props, and signature finishers.
- `apps/web/src/game/character/CharacterRigRenderer.ts` — 2D procedural vector fallback renderer.
