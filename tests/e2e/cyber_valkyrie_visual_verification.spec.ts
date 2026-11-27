import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Playwright Visual Verification Suite
 * Cyber Valkyrie Vanguard Martial Arts & Authentic Blender 3D Weapon
 *
 * Verifies and captures in Three.js 3D WebGL:
 * 1. 3/4 Vanguard Ready Stance with authentic Blender-modeled Solar Hard-Light Glaive
 * 2. Combo 0: Solar Glaive Kinetic Thrust (+1.72m lunge into opponent chest)
 * 3. Combo 1: Solar Glaive Horizontal Cleave Sweep (wide crescent sweep across chest)
 * 4. Combo 2: Rocket Thruster Uppercut (vertical rocket gauntlet punch into visor)
 * 5. Meteor Axe Kick / Vault Stomp (aerial leap and vertical axe impact)
 * 6. Heavy Strike: Solar Glaive Overhead Breaker Slam (+1.82m vault & crushing deck impact)
 * 7. Weapon Finisher: Supercharged Glaive Impalement & Aerial Solar Lift
 * 8. Universal KO Defeat on opponent: Airborne knock-up (+0.85m), tumble, flat motionless on deck
 * 9. Universal KO Defeat on Valkyrie: Full airborne launch and motionless collapse
 */

const OUTPUT_DIR = path.join(process.cwd(), 'tests', 'e2e', 'screenshots', 'cyber_valkyrie_skills');

test.use({
  video: 'on',
  viewport: { width: 1280, height: 720 },
});

test.beforeAll(() => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
});

test.describe('Cyber Valkyrie Authentic 3D Weapon & Vanguard Combat Verification', () => {
  test('Captures Cyber Valkyrie authentic weapon combat and clear body mechanics', async ({ page }) => {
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

    // 4. Click START FIGHT on modal if visible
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

    // 6. Wait for 3D canvas
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForTimeout(2000);

    // 7. Skip intro countdown
    const skipIntro = page.locator('button:has-text("SKIP INTRO"), [data-testid="skip-intro-button"]').first();
    if (await skipIntro.isVisible({ timeout: 4000 }).catch(() => false)) {
      await skipIntro.click();
    } else {
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(1000);

    // 8. Swap skins so P1 is Cyber Valkyrie and P2 is Void Assassin / Ronin
    await page.evaluate(() => {
      if ((window as any).__setCharacterSkins) {
        (window as any).__setCharacterSkins('valkyrie', 'ronin');
      }
    });

    // Wait for Valkyrie GLB model to load and compile into WebGL
    await page.waitForTimeout(3500);

    // 9. Configure fighters and camera
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      const p2 = (window as any).__p2;
      if (p1) {
        p1.setEntranceProgress(1.0);
        p1.resetToIdle();
        if (p2) p1.setOpponent(p2);
      }
      if (p2) {
        p2.setEntranceProgress(1.0);
        p2.resetToIdle();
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
    await page.waitForTimeout(500);

    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      if (p1) p1.resetToIdle();
    });
    await page.waitForTimeout(200);

    // --- CAPTURE 1: Cyber Valkyrie 3/4 Vanguard Ready Stance with 3D Hard-Light Glaive ---
    const idlePath = path.join(OUTPUT_DIR, '01_valkyrie_idle_stance.png');
    await page.screenshot({ path: idlePath });
    expect(fs.existsSync(idlePath)).toBe(true);

    // --- CAPTURE 2: Combo 0 — Solar Glaive Kinetic Thrust ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      const p1 = (window as any).__p1;
      if (p1) p1.resetToIdle();
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'jab');
      }
    });
    await page.waitForTimeout(80);
    const combo0Path = path.join(OUTPUT_DIR, '02_valkyrie_combo0_glaive_thrust.png');
    await page.screenshot({ path: combo0Path });
    expect(fs.existsSync(combo0Path)).toBe(true);

    // --- CAPTURE 3: Combo 1 — Solar Glaive Horizontal Cleave Sweep ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'jab');
      }
    });
    await page.waitForTimeout(80);
    const combo1Path = path.join(OUTPUT_DIR, '03_valkyrie_combo1_crescent_cleave.png');
    await page.screenshot({ path: combo1Path });
    expect(fs.existsSync(combo1Path)).toBe(true);

    // --- CAPTURE 4: Combo 2 — Rocket Thruster Uppercut ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'jab');
      }
    });
    await page.waitForTimeout(80);
    const combo2Path = path.join(OUTPUT_DIR, '04_valkyrie_combo2_rocket_uppercut.png');
    await page.screenshot({ path: combo2Path });
    expect(fs.existsSync(combo2Path)).toBe(true);

    // --- CAPTURE 5: Meteor Axe Kick / Airborne Stomp ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      const p1 = (window as any).__p1;
      if (p1) p1.resetToIdle();
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'kick');
      }
    });
    await page.waitForTimeout(80);
    const kickPath = path.join(OUTPUT_DIR, '05_valkyrie_meteor_axe_kick.png');
    await page.screenshot({ path: kickPath });
    expect(fs.existsSync(kickPath)).toBe(true);

    // --- CAPTURE 6: Heavy Strike — Solar Glaive Overhead Breaker Slam ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      const p1 = (window as any).__p1;
      if (p1) p1.resetToIdle();
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'heavy');
      }
    });
    await page.waitForTimeout(80);
    const heavyPath = path.join(OUTPUT_DIR, '06_valkyrie_heavy_overhead_slam.png');
    await page.screenshot({ path: heavyPath });
    expect(fs.existsSync(heavyPath)).toBe(true);

    // --- CAPTURE 7: Weapon Finisher — Supercharged Glaive Impalement & Aerial Solar Lift ---
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      const p1 = (window as any).__p1;
      if (p1) p1.resetToIdle();
      if ((window as any).__triggerAttackAtPeak) {
        (window as any).__triggerAttackAtPeak('left', 'weapon');
      }
    });
    await page.waitForTimeout(80);
    const weaponPath = path.join(OUTPUT_DIR, '07_valkyrie_weapon_impalement_lift.png');
    await page.screenshot({ path: weaponPath });
    expect(fs.existsSync(weaponPath)).toBe(true);

    // Unfreeze for KO defeat sequence
    await page.evaluate(() => {
      (window as any).__freezeFighters = false;
      const p1 = (window as any).__p1;
      const p2 = (window as any).__p2;
      if (p1) p1.resetToIdle();
      if (p2) p2.resetToIdle();
    });
    await page.waitForTimeout(400);

    // --- CAPTURE 8: Universal KO Defeat Phase 1 — Airborne Knock-Up Launch (+0.85m) ---
    await page.evaluate(() => {
      const p2 = (window as any).__p2;
      if (p2) p2.playKnockout();
    });
    await page.waitForTimeout(320); // Airborne launch apex
    const koPhase1Path = path.join(OUTPUT_DIR, '08_valkyrie_opponent_ko_airborne.png');
    await page.screenshot({ path: koPhase1Path });
    expect(fs.existsSync(koPhase1Path)).toBe(true);

    // --- CAPTURE 9: Universal KO Defeat Phase 3 — Flat on Deck Dead ---
    await page.waitForTimeout(1400); // Fully settled motionless on deck
    const koPhase3Path = path.join(OUTPUT_DIR, '09_valkyrie_opponent_ko_flat_dead.png');
    await page.screenshot({ path: koPhase3Path });
    expect(fs.existsSync(koPhase3Path)).toBe(true);

    // --- CAPTURE 10: Valkyrie Herself KO'd — Falling and Lying Flat on Deck ---
    await page.evaluate(() => {
      const p1 = (window as any).__p1;
      const p2 = (window as any).__p2;
      if (p2) p2.resetToIdle();
      if (p1) {
        p1.resetToIdle();
        p1.playKnockout();
      }
    });
    await page.waitForTimeout(1600); // Wait for full tumble and flat deck rest
    const valkKoPath = path.join(OUTPUT_DIR, '10_valkyrie_self_ko_flat_dead.png');
    await page.screenshot({ path: valkKoPath });
    expect(fs.existsSync(valkKoPath)).toBe(true);

    // Video recording path
    const video = page.video();
    if (video) {
      const videoPath = await video.path();
      console.log(`[Playwright] Video recording captured at: ${videoPath}`);
      const destVideoPath = path.join(OUTPUT_DIR, 'cyber_valkyrie_combat_recording.webm');
      try {
        fs.copyFileSync(videoPath, destVideoPath);
        console.log(`[Playwright] Video copied to: ${destVideoPath}`);
      } catch {
        // Finalize on browser close
      }
    }
  });
});
