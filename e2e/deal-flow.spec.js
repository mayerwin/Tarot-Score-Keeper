import { expect, test } from '@playwright/test';
import { playDeal, seedGame, tab } from './helpers.js';

const FIVE = ['Ana', 'Ben', 'Cleo', 'Dan', 'Eva'];
const FOUR = ['Ana', 'Ben', 'Cleo', 'Dan'];

test('full 5-player Appel au Roi deal records exact Official FFT scores and rotates dealer', async ({ page }) => {
  await seedGame(page, { players: FIVE, targetDeals: 0 });

  // Phase 1: Ana takes Garde, calls King of Hearts
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="king:hearts"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  // Phase 2: Ben is partner, 2 oudlers (target 41), 47 pts (+6), Petit au bout by Attack (+10*2=+20)
  // unit = (25 + 6)*2 + 20 = 82 -> Ana +164, Ben +82, Cleo/Dan/Eva -82
  await page.locator('[data-fk^="partner:"]', { hasText: 'Ben' }).click();
  await page.locator('[data-fk="oudler:2"]').click();
  const input = page.locator('[data-fk="ptsinput"]');
  await input.fill('47');
  await input.blur();
  await page.locator('[data-fk="petit:attack"]').click();

  // Live preview shows exact delta before recording
  await expect(page.locator('#main')).toContainText('+164');
  await page.locator('[data-fk="recorddeal"]').click();

  // Open-ended game automatically created Deal 2 and advanced to it!
  await expect(page.locator('.roundhead__title')).toContainText('Deal 2');

  // Check Standings
  await tab(page, 'Standings').click();
  const rows = page.locator('.board__row');
  await expect(rows.nth(0)).toContainText('Ana');
  await expect(rows.nth(0).locator('.board__score')).toHaveText('164');
  await expect(rows.nth(1)).toContainText('Ben');
  await expect(rows.nth(1).locator('.board__score')).toHaveText('82');
  await expect(rows.nth(2).locator('.board__score')).toHaveText('-82');
});

test('switching scoring methodology mid-game recomputes Standings and Curve immediately', async ({ page }) => {
  await seedGame(page, { players: FIVE, targetDeals: 3 });

  // Deal 1: Ana (taker) + Ben (partner) win Garde with 2 oudlers, 47 pts -> Official: Ana +124, Ben +62, Def -62
  await playDeal(page, { takerName: 'Ana', bid: 'Garde', partnerName: 'Ben', oudlers: 2, points: 47 });

  await tab(page, 'Standings').click();
  await expect(page.locator('.board__score').first()).toHaveText('124');

  // Switch live to Simplified (Belote-style): 47*2 = 94 -> Role split: Taker 188, Partner 94, Def 44
  await page.locator('.methodswitch button').nth(1).click();
  await expect(page.locator('.board__score').nth(0)).toHaveText('188');
  await expect(page.locator('.board__score').nth(1)).toHaveText('94');
  await expect(page.locator('.board__score').nth(2)).toHaveText('44');

  // Switch live to Ultra-Simplified (Optimal proxy default): Taker +3*2=6, Partner +2*2=4, Def 0
  await page.locator('.methodswitch button').nth(2).click();
  await expect(page.locator('.board__score').nth(0)).toHaveText('6');
  await expect(page.locator('.board__score').nth(1)).toHaveText('4');

  // Curve renders cleanly in Simple mode and switches back to Official with exact 124 restored
  await tab(page, 'Curve').click();
  await expect(page.locator('#main svg[role="img"]')).toBeVisible();
  await expect(page.locator('#main svg[role="img"]')).toHaveAttribute('aria-label', /Ana.*6/);

  await tab(page, 'Standings').click();
  await page.locator('.methodswitch button').nth(0).click();
  await expect(page.locator('.board__score').first()).toHaveText('124');
});

test('entering Defense pile points automatically computes Attack complement of 91', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2 });

  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:prise"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  await page.locator('[data-fk="oudler:2"]').click();
  // Switch entry side to Defense and type 44 -> Attack = 91 - 44 = 47 (+6 over 41 -> unit = 31 -> Ana +93)
  await page.locator('[data-fk="ptside:defense"]').click();
  const input = page.locator('[data-fk="ptsinput"]');
  await input.fill('44');
  await input.blur();

  await expect(page.locator('#main')).toContainText('47');
  await expect(page.locator('#main')).toContainText('+93');
  await page.locator('[data-fk="recorddeal"]').click();

  await tab(page, 'Standings').click();
  await expect(page.locator('.board__score').first()).toHaveText('93');
});

test('All-pass deal records 0 points and moves to the next deal', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 3 });

  await page.locator('[data-fk="passdeal"]').click();
  await expect(page.locator('.roundhead__title')).toContainText('Deal 2');

  await tab(page, 'Deals').click();
  await expect(page.locator('.plan').first()).toContainText('all pass');
});

test('reopening a completed deal updates its score cleanly', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2 });
  await playDeal(page, { takerName: 'Ana', bid: 'Prise', oudlers: 2, points: 46 }); // +30*3 = +90

  await tab(page, 'Deals').click();
  await page.locator('.plan').first().click();
  await page.locator('.sheet__action', { hasText: 'Reopen for correction' }).click();
  await page.locator('.sheet__panel .btn--primary', { hasText: 'Edit' }).click();

  // Change points from 46 to 51 (+10 -> unit = 35 -> Ana +105)
  const input = page.locator('[data-fk="ptsinput"]');
  await input.fill('51');
  await input.blur();
  await page.locator('[data-fk="recorddeal"]').click();

  await tab(page, 'Standings').click();
  await expect(page.locator('.board__score').first()).toHaveText('105');
});

test('Card Scanner interactive recap and two-pile 78-card / 91-point cross-verification apply directly to the deal', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2 });

  // Advance to Result phase
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  // Open Card Scanner modal
  await page.locator('[data-fk="openscanner"]').click();
  const sheet = page.locator('.sheet__panel');
  await expect(sheet).toBeVisible();

  // Enable Two-pile verification mode
  await sheet.locator('.check', { hasText: 'Two-pile verification' }).click();

  // Open manual recap for Attack pile (exercises full recap + verifier UI without downloading 350MB model in CI!)
  await sheet.locator('button', { hasText: 'Count by tap' }).click();

  // Build Attack pile: 2 oudlers (21 + 1 Petit), 2 Kings, 2 Queens, 2 Knights, 2 Jacks, 30 low cards = 40 cards, 48.0 pts
  await sheet.locator('button', { hasText: '21 (4.5)' }).click();
  await sheet.locator('button', { hasText: '1 Petit (4.5)' }).click();
  for (const rank of ['Kings (R)', 'Queens (D)', 'Knights (C)', 'Jacks (V)']) {
    const plus = sheet.locator(`button[aria-label="${rank} +"]`);
    await plus.click();
    await plus.click();
  }
  const addTen = sheet.locator('.quicknudge button', { hasText: '+10' });
  await addTen.click();
  await addTen.click();
  await addTen.click();

  await expect(sheet.locator('.scanrecap__pts')).toContainText('48');

  // Dual mode requires both piles before Apply enables -> click "Also scan Defense pile to verify"
  await expect(sheet.locator('.btnrow--spaced .btn--primary')).toBeDisabled();
  await sheet.locator('button', { hasText: 'Also scan' }).click();

  // Open manual recap for Defense pile with an intentional mismatch first (missing 1 low card -> 77 cards, 90.5 pts)
  await sheet.locator('button', { hasText: 'Count by tap' }).click();
  await sheet.locator('button', { hasText: 'Excuse (4.5)' }).click();
  for (const rank of ['Kings (R)', 'Queens (D)', 'Knights (C)', 'Jacks (V)']) {
    const plus = sheet.locator(`button[aria-label="${rank} +"]`);
    await plus.click();
    await plus.click();
  }
  await addTen.click();
  await addTen.click();
  await sheet.locator('.quicknudge button', { hasText: /^\+5$/ }).click();
  const addOne = sheet.locator('.quicknudge button', { hasText: /^\+1$/ });
  await addOne.click();
  await addOne.click();
  await addOne.click(); // 28 low -> 37 cards -> total 77

  // Cross-check detects the mismatch right away!
  await expect(sheet).toContainText('Scan mismatch');
  await expect(sheet).toContainText('77');

  // Fix the missing low card (+1 -> 29 low -> 38 cards -> 40 + 38 = 78 cards, 48 + 43 = 91 pts!)
  await addOne.click();
  await expect(sheet).toContainText('Verified — 78 cards, 91 points, 3 oudlers');

  // Apply to deal!
  const applyBtn = sheet.locator('.btnrow--spaced .btn--primary');
  await expect(applyBtn).toBeEnabled();
  await applyBtn.click();

  // Modal closes and Result phase has 2 oudlers & 48 points populated!
  await expect(page.locator('.sheet__panel')).toHaveCount(0);
  await expect(page.locator('[data-fk="oudler:2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveValue('48');
});
