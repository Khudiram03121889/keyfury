import { test, expect } from '@playwright/test';

test('Character Selection, Interactive Preview & Live Gameplay Visual Test', async ({ page }) => {
  test.setTimeout(90000);
  page.on('console', (msg) => console.log('[BROWSER CONSOLE]', msg.text()));

  // 1. Open lobby directly
  await page.goto('http://localhost:5173/?nosplash=1&view=lobby');
  await page.waitForTimeout(1000);

  // 2. Navigate to Lobby if on landing page
  const playBtn = page.locator('[data-testid="start-game-btn"], button:has-text("Enter Arena"), button:has-text("Play 1v1 Duel"), button:has-text("Play a Duel")').first();
  if (await playBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await playBtn.click();
    await page.waitForTimeout(800);
  }

  // 3. Take screenshot of Lobby with Active Champion Badge
  await page.screenshot({ path: 'character_select_lobby_initial.png', fullPage: true });

  // 4. Open Character Selection Modal
  const changeCharBtn = page.locator('button:has-text("Change Champion"), button:has-text("Select Fighter"), button:has-text("Change Fighter"), [data-testid="change-character-btn"]').first();
  if (await changeCharBtn.isVisible({ timeout: 2000 })) {
    await changeCharBtn.click();
  } else {
    const championCard = page.locator('text=Active Champion').first();
    if (await championCard.isVisible({ timeout: 2000 })) {
      await championCard.click();
    }
  }

  await page.waitForTimeout(1000);

  // 5. Screenshot of Character Select Modal showing initial state
  await page.screenshot({ path: 'character_select_modal_initial.png', fullPage: true });

  // 6. Test clicking on each fighter card using data-testid
  const charIds = ['cyber-valkyrie', 'volt-shinobi', 'void-assassin', 'shadow-ronin'];
  for (const id of charIds) {
    const card = page.locator(`[data-testid="character-card-${id}"]`);
    if (await card.isVisible({ timeout: 2000 })) {
      await card.click({ force: true });
      await page.waitForTimeout(500);

      // Trigger Test Strike button
      const strikeBtn = page.locator('button:has-text("Test Strike")').first();
      if (await strikeBtn.isVisible({ timeout: 1000 })) {
        await strikeBtn.click();
        await page.waitForTimeout(350);
      }
    }
  }

  // Select Volt Shinobi (Electric Gold theme)
  const voltCard = page.locator('[data-testid="character-card-volt-shinobi"]');
  if (await voltCard.isVisible({ timeout: 2000 })) {
    await voltCard.click({ force: true });
    await page.waitForTimeout(500);
  }

  // Take screenshot of focused Volt Shinobi card with stats & lore
  await page.screenshot({ path: 'character_select_modal_shinobi.png', fullPage: true });

  // Click Confirm / Select Champion
  const confirmBtn = page.locator('[data-testid="confirm-character-selection-btn"]').first();
  if (await confirmBtn.isVisible({ timeout: 2000 })) {
    await confirmBtn.click({ force: true });
    await page.waitForTimeout(1000);
  }

  // 7. Screenshot of Lobby with updated selected champion
  await page.screenshot({ path: 'character_select_lobby_updated.png', fullPage: true });

  // 8. Start Practice vs AI Bot
  const botFightBtn = page.locator('[data-testid="start-bot-fight-btn"], button:has-text("Fight Bot"), button:has-text("Start Bot Fight"), button:has-text("Practice vs AI Bot")').first();
  await expect(botFightBtn).toBeVisible({ timeout: 15000 });
  await botFightBtn.click();
  await page.waitForTimeout(1000);

  // If Arena Selection Modal appears, click START FIGHT
  const startFight = page.locator('button:has-text("START FIGHT")');
  if (await startFight.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startFight.click();
    await page.waitForTimeout(1000);
  }

  // If Character Selection Modal appears, click START MATCH
  const startMatch = page.locator('button:has-text("START MATCH")');
  if (await startMatch.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startMatch.click();
    await page.waitForTimeout(1000);
  }

  // Click Ready Up & Fight Bot!
  const readyBtn = page.locator('[data-testid="ready-up-btn"], button:has-text("Ready Up")').first();
  if (await readyBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    await readyBtn.click().catch(() => {});
  }

  // Wait for Skip Intro button and click it to immediately activate combat
  const skipIntro = page.getByTestId('skip-intro-button');
  try {
    await skipIntro.waitFor({ state: 'visible', timeout: 8000 });
    await skipIntro.click();
  } catch (_e) {
    await page.keyboard.press('Enter');
  }

  // Wait for combat arena
  await page.waitForTimeout(2000);

  // 9. Send typing keystrokes during live combat
  for (let step = 0; step < 25; step++) {
    try {
      const caret = page.locator('.typing-caret').first();
      if (await caret.isVisible({ timeout: 200 })) {
        let char = await caret.innerText({ timeout: 200 });
        char = char.trim();
        if (char === '␣') char = ' ';

        if (char === ' ') {
          await page.keyboard.press('Space');
        } else if (char.length === 1) {
          await page.keyboard.press(char.toLowerCase());
        }
      }
    } catch (_error) {
    }
    await page.waitForTimeout(150);
  }

  // 10. Capture live in-game duel screenshot with custom character skin and VFX
  await page.screenshot({ path: 'character_match_gameplay_live.png', fullPage: true });
  console.log('ALL VISUAL SCREENSHOTS CAPTURED SUCCESSFULLY!');
});
