import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Automated Playwright Browser Test Harness for On-Screen Character Combat Screenshots
 * KeyFury Character Rigging & Visual Overhaul
 *
 * Captures live browser gameplay screenshots for each character across Desktop and Mobile viewports
 * for combat states: Idle, Jab, Heavy Attack, Knockdown.
 *
 * Output: tests/e2e/screenshots/<characterId>/<viewport>_<state>.png
 */

const VIEWPORTS = {
  desktop: { width: 1280, height: 720 },
  mobile: { width: 390, height: 844 }
} as const;

type ViewportName = keyof typeof VIEWPORTS;

const COMBAT_STATES = ['idle', 'jab', 'heavy', 'knockdown'] as const;
type CombatState = typeof COMBAT_STATES[number];

const CHARACTERS = [
  { id: 'shadow_ronin', name: 'Shadow Ronin (Kage)', weapon: 'Azure Plasma Katana' },
  { id: 'cyber_valkyrie', name: 'Cyber Valkyrie (Freya)', weapon: 'Crimson Gauntlets' },
  { id: 'volt_shinobi', name: 'Volt Shinobi (Raijin)', weapon: 'Volt Lightning Kunai' },
  { id: 'void_assassin', name: 'Void Assassin (Nyx)', weapon: 'Void Daggers' }
] as const;

/**
 * Helper to ensure destination directory exists and return absolute screenshot path.
 */
function getScreenshotPath(characterId: string, viewport: ViewportName, state: CombatState): string {
  const outputDir = path.join(process.cwd(), 'tests', 'e2e', 'screenshots', characterId);
  fs.mkdirSync(outputDir, { recursive: true });
  return path.join(outputDir, `${viewport}_${state}.png`);
}

/**
 * Navigates to local KeyFury arena/duel scene and starts a bot match with the specified character.
 */
async function launchCombatArena(page: Page, characterId: string, viewport: ViewportName) {
  // Configure viewport
  await page.setViewportSize(VIEWPORTS[viewport]);

  // 1. Navigate directly to lobby
  await page.goto('http://localhost:5173/?nosplash=1&view=lobby');
  await page.waitForTimeout(1000);

  // 2. Click Start Bot Fight
  const botFightBtn = page.locator('[data-testid="start-bot-fight-btn"], button:has-text("Fight Bot"), button:has-text("Start Bot Fight"), button:has-text("Practice vs AI Bot")').first();
  await expect(botFightBtn).toBeVisible({ timeout: 15000 });
  await botFightBtn.click();
  await page.waitForTimeout(1000);

  // 3. Handle Arena Select Modal if open
  const startFightModalBtn = page.locator('button:has-text("START FIGHT")').first();
  if (await startFightModalBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startFightModalBtn.click();
    await page.waitForTimeout(1000);
  }

  // Handle Character Selection Modal if open
  const startMatch = page.locator('button:has-text("START MATCH")').first();
  if (await startMatch.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startMatch.click();
    await page.waitForTimeout(1000);
  }

  // 4. Click Ready Up & Fight Bot if visible
  const readyBtn = page.locator('[data-testid="ready-up-btn"], button:has-text("Ready Up")').first();
  if (await readyBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    await readyBtn.click({ timeout: 3000 }).catch(() => {});
  }

  // 5. Wait for 3D combat arena canvas to mount
  await page.waitForSelector('canvas', { timeout: 30000 });
  await page.waitForTimeout(2500);

  // 6. Skip intro if visible
  const skipIntro = page.locator('button:has-text("SKIP INTRO"), [data-testid="skip-intro-button"]').first();
  if (await skipIntro.isVisible({ timeout: 3000 }).catch(() => false)) {
    await skipIntro.click().catch(() => {});
  } else {
    try { await page.keyboard.press('Enter'); } catch (_e) {}
  }
  await page.waitForTimeout(600);

  // 7. Ensure character skin is active in 3D or 2D scene, and freeze opponent attacks
  await page.evaluate((targetCharId) => {
    (window as any).__muteOpponent = true;
    (window as any).__ignoreServerKO = true;

    // 3D WebGL Three.js
    if ((window as any).__setCharacterSkins) {
      (window as any).__setCharacterSkins(targetCharId, 'ronin');
    }
    const p1 = (window as any).__p1;
    if (p1 && typeof p1.setEntranceProgress === 'function') {
      p1.setEntranceProgress(1.0);
    }
    const p2 = (window as any).__p2;
    if (p2 && typeof p2.setEntranceProgress === 'function') {
      p2.setEntranceProgress(1.0);
    }

    // 2D Phaser fallback
    const scene = (window as any).__stickFightScene;
    if (scene && typeof scene.setCharacterSkins === 'function') {
      scene.setCharacterSkins(targetCharId, 'ronin');
      if (typeof scene.handleResize === 'function') {
        scene.handleResize();
      }
    }
  }, characterId);

  await page.waitForTimeout(600);
}

/**
 * Triggers a specific combat pose and captures a screenshot of the Phaser canvas / arena.
 */
async function capturePoseScreenshot(
  page: Page,
  characterId: string,
  viewport: ViewportName,
  state: CombatState
): Promise<string> {
  const screenshotFile = getScreenshotPath(characterId, viewport, state);

  // Trigger specific combat pose in the scene
  await page.evaluate((targetState) => {
    const p1 = (window as any).__p1;
    if (p1) {
      p1.setEntranceProgress(1.0);
      if (targetState === 'idle') {
        p1.playIdle();
      } else if (targetState === 'jab') {
        p1.playJab();
      } else if (targetState === 'heavy') {
        p1.playHeavy();
      } else if (targetState === 'knockdown') {
        p1.playKnockdown();
      }
      return;
    }

    const scene = (window as any).__stickFightScene;
    if (!scene) return;

    if (scene.p1Timer) scene.p1Timer.remove();
    if (scene.p2Timer) scene.p2Timer.remove();

    if (targetState === 'idle') {
      scene.p1State = 'idle';
      scene.p2State = 'idle';
      scene.p1JumpY = 0;
      scene.p1DashOffset = 0;
    } else if (targetState === 'jab') {
      scene.triggerAttack('left', 'jab', 12, 1);
    } else if (targetState === 'heavy') {
      scene.triggerAttack('left', 'heavy', 30, 4);
    } else if (targetState === 'knockdown') {
      scene.triggerAttack('right', 'knockdown', 50, 0);
    }
  }, state);

  // Hold pose long enough to capture peak frame
  const holdMs = state === 'idle' ? 120 : state === 'jab' ? 100 : state === 'heavy' ? 150 : 200;
  await page.waitForTimeout(holdMs);

  // Capture screenshot (prefer three-combat-canvas, fallback to page)
  const canvas = page.locator('canvas#three-combat-canvas, canvas[data-testid="three-combat-canvas"]').first();
  if (await canvas.isVisible({ timeout: 3000 }).catch(() => false)) {
    await canvas.screenshot({ path: screenshotFile });
  } else {
    await page.screenshot({ path: screenshotFile });
  }

  console.log(`[VISUAL SCREENSHOT CAPTURED] ${characterId} | ${viewport} | ${state} -> ${screenshotFile}`);
  return screenshotFile;
}

// ============================================================================
// CHARACTER VISUAL SCREENSHOT TEST SUITE
// ============================================================================

test.describe('KeyFury Character Combat Visual Screenshot Suite', () => {
  test.beforeEach(async () => {
    test.setTimeout(120000);
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => {
        const room = (window as any).__colyseusRoom;
        if (room && typeof room.leave === 'function') {
          room.leave();
        }
      });
    } catch (_e) {}
    await page.waitForTimeout(400);
  });

  // Test Shadow Ronin (Kage) for Milestone 1 Verification
  test.describe('Shadow Ronin (Kage) — Visual Verification', () => {
    const char = CHARACTERS[0]; // shadow_ronin

    test('Desktop Viewport (1280x720) Combat Poses', async ({ page }) => {
      await launchCombatArena(page, char.id, 'desktop');

      for (const state of COMBAT_STATES) {
        const filePath = await capturePoseScreenshot(page, char.id, 'desktop', state);
        expect(fs.existsSync(filePath)).toBe(true);
        const stats = fs.statSync(filePath);
        expect(stats.size).toBeGreaterThan(1000); // Valid non-empty PNG
      }
    });

    test('Mobile Viewport (390x844) Combat Poses', async ({ page }) => {
      await launchCombatArena(page, char.id, 'mobile');

      for (const state of COMBAT_STATES) {
        const filePath = await capturePoseScreenshot(page, char.id, 'mobile', state);
        expect(fs.existsSync(filePath)).toBe(true);
        const stats = fs.statSync(filePath);
        expect(stats.size).toBeGreaterThan(1000); // Valid non-empty PNG
      }
    });
  });

  // Parameterized Test Runner for subsequent character rosters (Cyber Valkyrie, Volt Shinobi, Void Assassin)
  for (const char of CHARACTERS.slice(1)) {
    test.describe(`${char.name} — Visual Verification`, () => {
      test(`Desktop Viewport (1280x720) Combat Poses`, async ({ page }) => {
        await launchCombatArena(page, char.id, 'desktop');

        for (const state of COMBAT_STATES) {
          const filePath = await capturePoseScreenshot(page, char.id, 'desktop', state);
          expect(fs.existsSync(filePath)).toBe(true);
          const stats = fs.statSync(filePath);
          expect(stats.size).toBeGreaterThan(1000);
        }
      });

      test(`Mobile Viewport (390x844) Combat Poses`, async ({ page }) => {
        await launchCombatArena(page, char.id, 'mobile');

        for (const state of COMBAT_STATES) {
          const filePath = await capturePoseScreenshot(page, char.id, 'mobile', state);
          expect(fs.existsSync(filePath)).toBe(true);
          const stats = fs.statSync(filePath);
          expect(stats.size).toBeGreaterThan(1000);
        }
      });
    });
  }
});
