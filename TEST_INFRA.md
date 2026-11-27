# KeyFury 3D WebGL Combat Engine — Test Infrastructure Specification

**Document Version**: 2.0.0  
**Target Roster**: Avengers (`ironman`, `captain_america`, `thor`, `hulk`)  
**Test Suite Path**: `apps/web/src/__tests__/e2e_3d_combat_tiers.test.ts`  
**Execution Engine**: Vitest v2.1.9 (Headless Node Execution) + Playwright Visual Audit

---

## 1. Executive Summary & Design Philosophy

The KeyFury 3D WebGL Combat Engine test infrastructure provides a requirement-driven, opaque-box verification framework for the Blender-to-Browser 3D arena pipeline, 65-bone Mixamo humanoid skeletal kinematics, procedural combat state machine, multi-angle camera system, and MatchPage bridge.

### Core Testing Pillars
1. **Opaque-Box Verification**: Tests interact strictly through public module interfaces, component ref handles (`ThreeCombatArenaRef`), and procedural animation controller contracts (`Character3DFighter`), validating behavior and mathematical invariants.
2. **Deterministic & Headless**: Unit and integration suites execute in headless Node.js using procedural Three.js mock scene generators and normalized quaternion / vector assertions.
3. **Visual Frame-by-Frame Verification**: Playwright visual suites render `viewer.html` and live `ThreeCombatArena` matches across desktop (`1280x720`) and mobile (`390x844`) viewports for direct visual inspection.
4. **Zero Flakiness**: Time progression is deterministic via explicit delta updates (`update(delta, elapsedTotal)`).

---

## 2. 4-Tier Test Architecture Breakdown

- **Tier 1: Feature Coverage**: WebGL renderer, studio + IBL lighting, per-hero PBR calibration, ground elevation, 65-bone Mixamo hierarchy, Avengers prop socketing (Arc Reactor/Repulsors, Vibranium Shield, Mjolnir, Gamma Aura), procedural combat animations (`jab`, `kick`, `heavy`, `weapon`, `hit_light`, `hit_heavy`, `ko`, `victory`), keystroke micro-lunges, multi-angle camera presets, cinematic entrances, 3-2-1 countdown, MatchPage bridge, and resource disposal.
- **Tier 2: Boundary & Corner Cases**: Extreme canvas dimensions, unknown arena/character fallbacks (defaulting to `ironman`), rapid state interruptions, high-speed typing bursts, camera interpolation extremes, and disposal stress tests.
- **Tier 3: Cross-Feature Combinations**: All 16 Avengers matchups (`4x4`), all 16 character-arena combinations, all 20 arena-camera combinations, and all 32 character-state combinations (`4 heroes x 8 combat states`).
- **Tier 4: Real-World Application Scenarios**: Full 200 HP / 60s duel simulations across all 4 arenas (`ironman` vs `captain_america`, `thor` vs `hulk`, mirror matches) verifying rulebook v1.6.0 alignment.

---

## 3. Verification & Execution Commands

```bash
npx vitest run apps/web/src/__tests__/e2e_3d_combat_tiers.test.ts
pnpm --filter @keyfury/web test
```
