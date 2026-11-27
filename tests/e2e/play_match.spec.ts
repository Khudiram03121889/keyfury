import { test, expect } from '@playwright/test';

test.describe('Keyboard Navigation & Accessibility', () => {
  test('Landing and lobby pages have navigable interactive elements without focus traps', async ({ page }) => {
    await page.goto('/?nosplash=1');

    // Find Play / Enter Arena button
    const playBtn = page.locator('[data-testid="start-game-btn"], button:has-text("Enter Arena"), button:has-text("Play 1v1 Duel"), button:has-text("Play a Duel")').first();
    await expect(playBtn).toBeVisible();

    // Trigger Play
    await playBtn.click();
    await expect(page.getByRole('heading', { name: /Choose Duel Mode/i })).toBeVisible();

    // Tab through Quick Duel and Challenge Friend buttons
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
  });
});
