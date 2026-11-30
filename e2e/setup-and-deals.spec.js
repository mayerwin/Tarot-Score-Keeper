import { expect, test } from '@playwright/test';
import { seedGame, tab } from './helpers.js';

test('setup lets users inspect and customize all 3 scoring methodologies with live worked examples', async ({ page }) => {
  await page.goto('/');
  await page.locator('.btn', { hasText: 'New game' }).click();

  // Fill 5 players so Partner examples also appear
  for (const [i, name] of ['Ana', 'Ben', 'Cleo', 'Dan'].entries()) {
    await page.locator('.seat__input').nth(i).fill(name);
  }
  await page.locator('.btn', { hasText: 'Add a player' }).click();
  await page.locator('.seat__input').nth(4).fill('Eva');

  // 1. Official FFT selected by default with explanation, formula, examples, and editable steppers
  await expect(page.locator('[data-fk="mode:official"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.methodcard__explain')).toBeVisible();
  await expect(page.locator('.methodcard__examples')).toContainText('+124'); // 5p Garde +6 -> Taker +124

  // Adjust Base contract from 25 -> 30 and watch live example update (+124 -> +144)!
  await page.locator('[data-fk="step:cfg:baseContract:+"]').click();
  await expect(page.locator('.methodcard__examples')).toContainText('+144');

  // 2. Switch to Simplified (Belote-style)
  await page.locator('[data-fk="mode:belote"]').click();
  await expect(page.locator('[data-fk="mode:belote"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.methodcard__examples')).toContainText('+188'); // 47*2*2 = 188

  // 3. Switch to Ultra-Simplified and try presets
  await page.locator('[data-fk="mode:simple"]').click();
  await expect(page.locator('[data-fk="mode:simple"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-fk="preset:optimal"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.methodcard__examples')).toContainText('+6'); // +3 * 2

  await page.locator('[data-fk="preset:classic"]').click();
  await expect(page.locator('[data-fk="preset:classic"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.methodcard__examples')).toContainText('+2'); // flat +2

  // Start the game in Ultra-Simplified Classic mode
  await page.locator('.btn', { hasText: 'Deal the first hand' }).click();
  await expect(page.locator('.roundhead__title')).toContainText('Deal 1');
});

test('Deals tab manages session length, inserting, skipping, and mid-game player arrival', async ({ page }) => {
  await seedGame(page, { players: ['Ana', 'Ben', 'Cleo', 'Dan'], targetDeals: 3 });

  await tab(page, 'Deals').click();
  await expect(page.locator('.plan')).toHaveCount(3);

  // Add a deal via the deals list
  await page.locator('.btn', { hasText: 'Add a deal' }).click();
  await expect(page.locator('.plan')).toHaveCount(4);

  // Skip Deal 2 via deal sheet
  await page.locator('.plan').nth(1).click();
  await page.locator('.sheet__action', { hasText: 'Skip' }).click();
  await expect(page.locator('.plan').nth(1)).toHaveClass(/is-skipped/);

  // Mid-game latecomer arrival on Standings
  await tab(page, 'Standings').click();
  await page.locator('input[placeholder="Player 5"]').fill('Eva');
  await page.locator('.btn', { hasText: 'Add a player' }).click();
  await expect(page.locator('.board__row')).toHaveCount(5);
  await expect(page.locator('#main')).toContainText('Eva');
});
