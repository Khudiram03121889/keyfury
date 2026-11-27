import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 28-Keyframe Visual Verification & Arbiter Audit Suite
 * KeyFury 4 Fighters 3D Rigging, Martial Arts Styles & Combat Plan
 *
 * Matrix: 4 Fighters x 7 Combat States x 4 Orthogonal Angles = 112 Granular Keyframes
 * Output: tests/e2e/screenshots/audit_library/
 */

const FIGHTERS = [
  { key: 'shadow_ronin', id: 'ronin', name: 'Shadow Ronin (Iaido Master)' },
  { key: 'volt_shinobi', id: 'shinobi', name: 'Volt Shinobi (Storm Ninja)' },
  { key: 'void_assassin', id: 'void', name: 'Void Assassin (Rift Stiletto)' },
  { key: 'valkyrie_hero', id: 'valkyrie', name: 'Cyber Valkyrie (Exo-Brawler)' },
] as const;

const COMBAT_STATES = [
  { state: 'idle', scrubProgress: 0.50, label: 'Ready Idle Guard' },
  { state: 'walk', scrubProgress: 0.25, label: 'Locomotion Walk Stride' },
  { state: 'jab', scrubProgress: 0.52, label: 'Light Jab Extension' },
  { state: 'kick', scrubProgress: 0.55, label: 'High Martial Kick Peak' },
  { state: 'heavy', scrubProgress: 0.48, label: 'Heavy Combo Cleave' },
  { state: 'hit_light', scrubProgress: 0.35, label: 'Defensive Hit Flinch' },
  { state: 'weapon', scrubProgress: 0.45, label: 'Lethal Weapon Finisher' },
] as const;

const ANGLES = [
  { name: 'front', btnId: 'cam-front', desc: 'Front Orthogonal' },
  { name: '3quarter', btnId: 'cam-3quarter', desc: '3/4 Dynamic Hero' },
  { name: 'profile', btnId: 'cam-profile-r', desc: 'Profile Stance' },
  { name: 'rear', btnId: 'cam-back', desc: 'Rear Orthogonal' },
] as const;

test.describe('KeyFury 4-Fighter 3D Rigging & Combat Visual Audit (28 States x 4 Angles)', () => {
  test.setTimeout(300000); // 5 min per test to ensure high-resolution canvas capture finishes stably

  const auditManifest: Record<string, any> = {
    generatedAt: new Date().toISOString(),
    totalFighters: FIGHTERS.length,
    totalStates: COMBAT_STATES.length,
    totalAngles: ANGLES.length,
    totalKeyframes: FIGHTERS.length * COMBAT_STATES.length * ANGLES.length,
    results: []
  };

  test.beforeAll(() => {
    const baseDir = path.join(process.cwd(), 'tests', 'e2e', 'screenshots', 'audit_library');
    fs.mkdirSync(baseDir, { recursive: true });
    fs.mkdirSync(path.join(baseDir, 'cards'), { recursive: true });
  });

  for (const fighter of FIGHTERS) {
    test(`Visual audit & mesh integrity for ${fighter.name}`, async ({ page }) => {
      // Direct navigation to dedicated viewer
      await page.goto(`/viewer.html?model=${fighter.key}`, { waitUntil: 'domcontentloaded' });
      await page.setViewportSize({ width: 1280, height: 720 });

      // Wait for viewer model ready signal
      await page.waitForFunction(() => (window as any).__viewerReady === true, { timeout: 30000 });
      await page.waitForTimeout(600);

      const fighterOutputDir = path.join(process.cwd(), 'tests', 'e2e', 'screenshots', 'audit_library', fighter.key);
      fs.mkdirSync(fighterOutputDir, { recursive: true });

      for (const combatState of COMBAT_STATES) {
        // Freeze action at calibrated martial extension
        await page.evaluate(
          ({ state, progress }) => {
            (window as any).setAnimationProgress(state, progress);
          },
          { state: combatState.state, progress: combatState.scrubProgress }
        );
        await page.waitForTimeout(50);

        // Audit mathematical mesh integrity in browser
        const integrityReport = await page.evaluate(() => (window as any).__auditMeshIntegrity());

        // Assert zero rubber-stretching (>15cm deviation) and socket anchor fidelity
        expect(integrityReport.maxStretch).toBeLessThanOrEqual(0.150);
        expect(integrityReport.socketDrift).toBeLessThanOrEqual(0.010);
        expect(integrityReport.minFloorY).toBeGreaterThanOrEqual(-0.12);

        // Capture from all 4 orthogonal angles
        for (const angle of ANGLES) {
          await page.evaluate((btnId) => {
            document.getElementById(btnId)?.click();
          }, angle.btnId);
          await page.waitForTimeout(50);

          const framePath = path.join(fighterOutputDir, `${combatState.state}_${angle.name}.png`);
          await page.locator('canvas').screenshot({ path: framePath });

          auditManifest.results.push({
            fighter: fighter.key,
            state: combatState.state,
            angle: angle.name,
            maxStretch: integrityReport.maxStretch,
            socketDrift: integrityReport.socketDrift,
            status: 'PASS',
            screenshotPath: framePath,
          });
        }
      }
    });
  }

  test.afterAll(() => {
    const manifestPath = path.join(
      process.cwd(),
      'tests',
      'e2e',
      'screenshots',
      'audit_library',
      'audit_manifest.json'
    );
    fs.writeFileSync(manifestPath, JSON.stringify(auditManifest, null, 2), 'utf-8');
  });
});
