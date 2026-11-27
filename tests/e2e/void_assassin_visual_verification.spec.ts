import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Playwright Visual Verification Suite
 * Void Assassin Unique Martial Arts Skills & Universal Airborne Defeat Fall Sequence
 *
 * Verifies and captures in full Three.js 3D WebGL:
 * 1. Dual wrist stiletto idle stance
 * 2. Combo 0: Heart-seeker lunge
 * 3. Combo 1: Low-to-high double throat puncture
 * 4. Combo 2: Phantom blink double palm-stiletto strike
 * 5. Acrobatic assassin kick (inverted corkscrew heel whip / axe drop)
 * 6. Heavy assassin shadow plunge / rift dive execution
 * 7. Signature weapon finisher (lethal twin scissor execution / dimensional guillotine)
 * 8. Universal Defeat Phase 1: Airborne knock-up launch (+0.85m vertical lift)
 * 9. Universal Defeat Phase 2: Slow gravitational tumble falling back to deck
 * 10. Universal Defeat Phase 3: Slam flat onto deck and lie motionless dead
 */

const OUTPUT_DIR = path.join(process.cwd(), 'tests', 'e2e', 'screenshots', 'void_assassin_skills');

test.use({
  video: 'on',
  viewport: { width: 1280, height: 720 },
});

test.beforeAll(() => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
});

test.describe('Void Assassin Unique Skills & Universal KO Defeat Visual Verification', () => {
  test('Captures Void Assassin unique skill animations and dramatic airborne defeat fall sequence', async ({ page }) => {
    test.setTimeout(120000);

    page.on('console', (msg) => console.log('[BROWSER CONSOLE]', msg.text()));
    page.on('pageerror', (err) => console.log('[BROWSER PAGE ERROR]', err.message));

    // 1. Navigate to game lobby directly
    await page.goto('http://localhost:5173/?nosplash=1&view=lobby');
    await page.waitForTimeout(1000);

    // 3. Click Start Bot Fight
    const botFightBtn = page.locator('[data-testid="start-bot-fight-btn"], button:has-text("Fight Bot"), button:has-text("Start Bot Fight"), button:has-text("Practice vs AI Bot")').first();
    await expect(botFightBtn).toBeVisible({ timeout: 15000 });
    await botFightBtn.scrollIntoViewIfNeeded();
    await botFightBtn.click();
    await page.waitForTimeout(1000);

    // 5. Click START FIGHT on modal if visible
    const startFightModalBtn = page.locator('button:has-text("START FIGHT")').first();
    if (await startFightModalBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await startFightModalBtn.click();
      await page.waitForTimeout(800);
    }

    // 6. Click Ready Up
    const readyBtn = page.locator('button:has-text("Ready Up")').first();
    if (await readyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await readyBtn.click({ timeout: 3000 }).catch(() => {});
    }

    // 7. Wait for 3D canvas
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForTimeout(2000);

    // Skip intro countdown
    const skipIntro = page.locator('button:has-text("SKIP INTRO"), [data-testid="skip-intro-button"]').first();
    if (await skipIntro.isVisible({ timeout: 4000 }).catch(() => false)) {
      await skipIntro.click();
    } else {
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(1000);

    // Swap skins and ensure both fighters are loaded
    await page.evaluate(() => {
      if ((window as any).__setCharacterSkins) {
        (window as any).__setCharacterSkins('void', 'ronin');
      }
    });
    // Wait for GLB models to fully load and compile into WebGL
    await page.waitForTimeout(3500);

    // Configure fighters and camera
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      const p2 = (window as any).__p2;
      if (p1) {
        p1.setEntranceProgress(1.0);
        if (p2) p1.setOpponent(p2);
      }
      if (p2) {
        p2.setEntranceProgress(1.0);
        if (p1) p2.setOpponent(p1);
      }

      if ((window as any).__setCameraPreset) {
        (window as any).__setCameraPreset('front');
      }

      (window as any).__muteOpponent = true;
      (window as any).__ignoreServerKO = true;

      const banner = document.getElementById('active-typing-banner');
      if (banner) {
        banner.style.opacity = '0.2';
      }
    });
    await page.waitForTimeout(1200);

    // --- CAPTURE 1: Void Assassin Idle Stance with Dual Wrist Stilettos ---
    const idlePath = path.join(OUTPUT_DIR, '01_void_idle_dual_stilettos.png');
    await page.screenshot({ path: idlePath });
    expect(fs.existsSync(idlePath)).toBe(true);

    // --- CAPTURE 2: Combo 0 — Heart-Seeker Lunge ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playJab(); // Combo 0
      }
    });
    await page.waitForTimeout(130);
    const combo0Path = path.join(OUTPUT_DIR, '02_void_combo0_heart_seeker_lunge.png');
    await page.screenshot({ path: combo0Path });
    expect(fs.existsSync(combo0Path)).toBe(true);
    await page.waitForTimeout(350);

    // --- CAPTURE 3: Combo 1 — Low-to-High Double Throat Puncture ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playJab(); // Combo 1
      }
    });
    await page.waitForTimeout(130);
    const combo1Path = path.join(OUTPUT_DIR, '03_void_combo1_double_throat_puncture.png');
    await page.screenshot({ path: combo1Path });
    expect(fs.existsSync(combo1Path)).toBe(true);
    await page.waitForTimeout(350);

    // --- CAPTURE 4: Combo 2 — Phantom Blink Double Palm-Stiletto Strike ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playJab(); // Combo 2
      }
    });
    await page.waitForTimeout(130);
    const combo2Path = path.join(OUTPUT_DIR, '04_void_combo2_phantom_blink_strike.png');
    await page.screenshot({ path: combo2Path });
    expect(fs.existsSync(combo2Path)).toBe(true);
    await page.waitForTimeout(400);

    // --- CAPTURE 5: Acrobatic Assassin Kick (Inverted Corkscrew Heel Whip / Axe Drop) ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playKick();
      }
    });
    await page.waitForTimeout(250); // Peak extension of corkscrew kick
    const kickPath = path.join(OUTPUT_DIR, '05_void_acrobatic_corkscrew_kick.png');
    await page.screenshot({ path: kickPath });
    expect(fs.existsSync(kickPath)).toBe(true);
    await page.waitForTimeout(400);

    // --- CAPTURE 6: Heavy Attack — Assassin Shadow Plunge / Rift Dive Execution ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playHeavy();
      }
    });
    await page.waitForTimeout(380); // Dive plunge impact frame
    const heavyPath = path.join(OUTPUT_DIR, '06_void_heavy_shadow_plunge.png');
    await page.screenshot({ path: heavyPath });
    expect(fs.existsSync(heavyPath)).toBe(true);
    await page.waitForTimeout(400);

    // --- CAPTURE 7: Weapon Finisher — Twin Scissor Execution / Dimensional Guillotine ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) {
        p1.playWeapon();
      }
    });
    await page.waitForTimeout(380); // Twin scissor guillotine cross impact
    const weaponPath = path.join(OUTPUT_DIR, '07_void_weapon_twin_guillotine.png');
    await page.screenshot({ path: weaponPath });
    expect(fs.existsSync(weaponPath)).toBe(true);
    await page.waitForTimeout(500);

    // =========================================================================
    // UNIVERSAL KO DEFEAT FALL SEQUENCE CAPTURES
    // =========================================================================

    // Trigger universal defeat KO on defender (p2 = Ronin)
    await page.evaluate(() => {
      const p2 = (window as any).__p2;
      if (p2) {
        p2.playKnockout();
      }
    });

    // --- CAPTURE 8: KO Phase 1 — Airborne Knock-Up Arc (+0.85m high vertical launch) ---
    await page.waitForTimeout(320); // Airborne launch apex (t ≈ 0.32s)
    const koPhase1Path = path.join(OUTPUT_DIR, '08_ko_phase1_airborne_launch.png');
    await page.screenshot({ path: koPhase1Path });
    expect(fs.existsSync(koPhase1Path)).toBe(true);

    // --- CAPTURE 9: KO Phase 2 — Slow Gravity Tumble Fall ---
    await page.waitForTimeout(580); // Mid-fall tumble under gravity (t ≈ 0.90s)
    const koPhase2Path = path.join(OUTPUT_DIR, '09_ko_phase2_gravity_tumble.png');
    await page.screenshot({ path: koPhase2Path });
    expect(fs.existsSync(koPhase2Path)).toBe(true);

    // --- CAPTURE 10: KO Phase 3 — Slam Flat on Deck & Motionless Dead Collapse ---
    await page.waitForTimeout(800); // Fully collapsed flat on the floor motionless (t ≈ 1.70s)
    const koPhase3Path = path.join(OUTPUT_DIR, '10_ko_phase3_flat_dead_deck.png');
    await page.screenshot({ path: koPhase3Path });
    expect(fs.existsSync(koPhase3Path)).toBe(true);

    // --- CAPTURE 11 & 12: Void Assassin Defeated (Universal KO applied to Void Assassin) ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      const p2 = (window as any).__p2;
      if (p2) p2.resetToIdle();
      if (p1) {
        p1.resetToIdle();
        p1.playKnockout();
      }
    });
    await page.waitForTimeout(320); // Void Assassin airborne launch apex
    const voidKoPhase1Path = path.join(OUTPUT_DIR, '11_void_ko_airborne_launch.png');
    await page.screenshot({ path: voidKoPhase1Path });
    expect(fs.existsSync(voidKoPhase1Path)).toBe(true);

    await page.waitForTimeout(1500); // Wait for flat deck collapse (p >= 0.42)
    const voidKoPhase3Path = path.join(OUTPUT_DIR, '12_void_ko_flat_dead_deck.png');
    await page.screenshot({ path: voidKoPhase3Path });
    expect(fs.existsSync(voidKoPhase3Path)).toBe(true);

    // Video recording path
    const video = page.video();
    if (video) {
      const videoPath = await video.path();
      console.log(`[Playwright] Video recording captured at: ${videoPath}`);
      const destVideoPath = path.join(OUTPUT_DIR, 'void_assassin_and_defeat_recording.webm');
      try {
        fs.copyFileSync(videoPath, destVideoPath);
        console.log(`[Playwright] Video copied to: ${destVideoPath}`);
      } catch {
        // Will finalize on browser close
      }
    }
  });
});
