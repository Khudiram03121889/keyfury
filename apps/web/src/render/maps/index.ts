import * as THREE from 'three';
import type { ArenaId } from '@keyfury/game-core';
import { createQuarryStage } from './quarry/QuarryStageBuilder';
import { createForgottenKingdomStage } from './forgotten_kingdom/ForgottenKingdomStageBuilder';
import { createCyberDockyardStage } from './cyber_dockyard/CyberDockyardStageBuilder';

export interface ProceduralStageInstance {
  group: THREE.Group;
  update?: (delta: number, elapsed: number) => void;
  dispose?: () => void;
}

export function isProceduralArena(arenaId: string): boolean {
  const id = arenaId.toLowerCase().trim();
  return (
    id === 'quarry_3d' ||
    id.includes('quarry') ||
    id === 'forgotten_kingdom' ||
    id.includes('forgotten') ||
    id === 'cyber_dockyard' ||
    id.includes('dockyard')
  );
}

export function buildProceduralArena(
  arenaId: ArenaId | string,
  isSoftwareGl = false
): ProceduralStageInstance | null {
  const id = arenaId.toLowerCase().trim();
  if (id === 'quarry_3d' || id.includes('quarry')) {
    return createQuarryStage(isSoftwareGl);
  }
  if (id === 'forgotten_kingdom' || id.includes('forgotten')) {
    return createForgottenKingdomStage(isSoftwareGl);
  }
  if (id === 'cyber_dockyard' || id.includes('dockyard')) {
    return createCyberDockyardStage(isSoftwareGl);
  }
  return null;
}
