import { test, expect } from '@playwright/test';

test.describe('KeyFury E2E Flow', () => {
  test('Landing page renders hero heading and play button', async ({ page }) => {
    await page.goto('/?nosplash=1');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Type Words');
    const playBtn = page.locator('[data-testid="start-game-btn"], button:has-text("Enter Arena"), button:has-text("Play 1v1 Duel"), button:has-text("Play a Duel")').first();
    await expect(playBtn).toBeVisible();
  });

  test('Visitor can navigate from landing to lobby', async ({ page }) => {
    await page.goto('/');
    const playBtn = page.locator('[data-testid="start-game-btn"], button:has-text("Enter Arena"), button:has-text("Play 1v1 Duel"), button:has-text("Play a Duel")').first();
    await playBtn.click();
    await expect(page.getByRole('heading', { name: /Choose Duel Mode/i })).toBeVisible();
  });
});
