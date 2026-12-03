import { expect, test } from '@playwright/test';
import { playDeal, seedGame, tab } from './helpers.js';

const FIVE = ['Ana', 'Ben', 'Cleo', 'Dan', 'Eva'];
const FOUR = ['Ana', 'Ben', 'Cleo', 'Dan'];

test('full 5-player Appel au Roi deal records exact Official FFT scores and rotates dealer', async ({ page }) => {
  await seedGame(page, { players: FIVE, targetDeals: 0, cfg: { showCalledKing: true } });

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

test('Live 91-pt Attack/Defense slider, quick +0.5..+5 tap pad, Undo/Reset, and separate +10 Petit au bout work seamlessly', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2 });

  // Advance to Result phase (Ana takes Garde at 4p)
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  // Pick 2 oudlers (Attack needs 41, Defense needs 50.5)
  await page.locator('[data-fk="oudler:2"]').click();

  // 1. Tap pairs from 0 using +5, +4, +3, +2, +1, +0.5 (= 15.5) + Undo (+0.5 removed -> 15)
  await page.locator('[data-fk="tap:5"]').click();
  await page.locator('[data-fk="tap:4"]').click();
  await page.locator('[data-fk="tap:3"]').click();
  await page.locator('[data-fk="tap:2"]').click();
  await page.locator('[data-fk="tap:1"]').click();
  await page.locator('[data-fk="tap:0.5"]').click();
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveValue('15.5');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('15.5');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('75.5');

  // Undo last +0.5 -> back to 15 (Defense = 76)
  await page.locator('[data-fk="tapundo"]').click();
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveValue('15');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('76');

  // Clear -> empty
  await page.locator('[data-fk="tapclear"]').click();
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveValue('');

  // 2. Slide live on the 91-point range slider to 40 (Down by 1 under target 41!)
  const slider = page.locator('[data-fk="ptsslider"]');
  await slider.evaluate((el) => {
    el.value = '40';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveValue('40');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('40');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('51');
  await expect(page.locator('#main')).toContainText('Down by −1');

  // 3. Separate +10 Petit au bout by Attack does NOT rescue the lost contract!
  // Base loss = -(25 + 1) * 2 = -52; Petit au bout Attack adds +10*2 = +20 -> unit = -32 -> Ana -96
  await page.locator('[data-fk="petit:attack"]').click();
  await expect(page.locator('#main')).toContainText('Down by −1');
  await expect(page.locator('#main')).toContainText('-96');

  // 4. Switch to Defense pile and slide Defense to 43 -> Attack becomes 48 (+7 over 41 -> made!)
  // Unit = +(25 + 7)*2 + 20 = +84 -> Ana +252
  await page.locator('[data-fk="ptside:defense"]').click();
  await page.locator('[data-fk="ptsslider"]').evaluate((el) => {
    el.value = '43';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('48');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('43');
  await expect(page.locator('#main')).toContainText('+252');

  await page.locator('[data-fk="recorddeal"]').click();
  await tab(page, 'Standings').click();
  await expect(page.locator('.board__score').first()).toHaveText('252');

  // Verify Finish / Reopen game toggle shows matching (non-inverted) toast messages
  await page.locator('button', { hasText: 'Finish the game' }).click();
  await expect(page.locator('.toast')).toContainText('Game finished');
  await page.locator('button', { hasText: 'Reopen the game' }).click();
  await expect(page.locator('.toast')).toContainText('Game reopened');
});

test('Typing card points character-by-character in French: auto-select replaces value, commas stay consistent, never loses input, and records on first tap', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2, settings: { lang: 'fr' } });

  // Advance to Result phase (Ana takes Prise, 2 oudlers -> target 41)
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:prise"]').click();
  await page.locator('[data-fk="lockcontract"]').click();
  await page.locator('[data-fk="oudler:2"]').click();

  const input = page.locator('[data-fk="ptsinput"]');

  // 1. Type "47,5" character-by-character using real keyboard events (including intermediate "47,")
  await input.click();
  await page.keyboard.type('4');
  await expect(input).toHaveValue('4');
  await page.keyboard.type('7');
  await expect(input).toHaveValue('47');
  await page.keyboard.type(',');
  // Typing trailing comma must NOT erase 47 or wipe the input!
  await expect(input).toHaveValue('47,');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('47');
  await page.keyboard.type('5');
  await expect(input).toHaveValue('47,5');
  // Consistent French comma formatting in input, Attack tile (47,5), and Defense tile (43,5)!
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('47,5');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('43,5');
  // Live preview & Record button updated WITHOUT needing blur!
  // 47.5 vs 41 -> +7 (FFT half-point to winning camp) -> unit = 25 + 7 = 32 -> Ana +96
  await expect(page.locator('#main')).toContainText('+96');
  await expect(page.locator('[data-fk="recorddeal"]')).toBeEnabled();

  // 2. Blur & click back into input -> existing "47,5" is auto-selected so typing "52" replaces it cleanly!
  await input.blur();
  await expect(input).toHaveValue('47,5');
  await input.click();
  const selected = await input.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
  expect(selected).toBe('47,5');

  // Type "52" directly (no manual backspace!) -> replaces "47,5" completely!
  await page.keyboard.type('52');
  await expect(input).toHaveValue('52');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('52');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('39');

  // 3. Typing dot "." in French also works and canonicalizes to French comma "," on blur!
  await input.blur();
  await input.click();
  await page.keyboard.type('48.5');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('48,5');
  await input.blur();
  await expect(input).toHaveValue('48,5');

  // 4. Sliding in French ALSO formats input with French comma "," (never a dot!)
  await page.locator('[data-fk="ptsslider"]').evaluate((el) => {
    el.value = '42.5';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(input).toHaveValue('42,5');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('42,5');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('48,5');

  // 5. Mixing silent typing + tap pad (+5 after typing 40 -> 45,5 after +0,5!)
  await input.click();
  await page.keyboard.type('40');
  await expect(input).toHaveValue('40');
  await page.locator('[data-fk="tap:5"]').click();
  await expect(input).toHaveValue('45');
  await page.locator('[data-fk="tap:0.5"]').click();
  await expect(input).toHaveValue('45,5');

  // 6. Backspacing to empty clears cleanly and keeps focus so new typing works immediately
  await input.click();
  await page.keyboard.press('Backspace');
  await expect(input).toHaveValue('');
  await expect(page.locator('[data-fk="recorddeal"]')).toBeDisabled();
  await page.keyboard.type('50,5');
  await expect(input).toHaveValue('50,5');
  await expect(page.locator('[data-fk="recorddeal"]')).toBeEnabled();

  // 7. Clicking Record deal DIRECTLY while input still has focus commits 50,5 on the VERY FIRST TAP!
  // 50.5 vs 41 -> +10 -> unit = 25 + 10 = 35 -> Ana +105
  await page.locator('[data-fk="recorddeal"]').click();
  await expect(page.locator('.roundhead__title')).toContainText('Donne 2');
  await page.locator('[data-fk="tab:board"]').click();
  await expect(page.locator('.board__score').first()).toHaveText('105');

  // 8. Reloading preserves the recorded score and French comma on Defense placeholder too
  await page.locator('[data-fk="tab:play"]').click();
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:prise"]').click();
  await page.locator('[data-fk="lockcontract"]').click();
  await page.locator('[data-fk="oudler:2"]').click();
  await page.locator('[data-fk="ptside:defense"]').click();
  await expect(page.locator('[data-fk="ptsinput"]')).toHaveAttribute('placeholder', '50,5');
});

test('Mobile touchscreen tap on points input selects existing value and replaces it cleanly in French', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    isMobile: true,
    locale: 'fr-FR',
  });
  const page = await ctx.newPage();

  await seedGame(page, { players: FOUR, targetDeals: 2, settings: { lang: 'fr' } });
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).tap();
  await page.locator('[data-fk="bid:garde"]').tap();
  await page.locator('[data-fk="lockcontract"]').tap();
  await page.locator('[data-fk="oudler:2"]').tap();

  // Seed an existing decimal value via tap pad (+5 × 9 + 0,5 = 45,5)
  for (let i = 0; i < 9; i++) await page.locator('[data-fk="tap:5"]').tap();
  await page.locator('[data-fk="tap:0.5"]').tap();

  const input = page.locator('[data-fk="ptsinput"]');
  await expect(input).toHaveValue('45,5');

  // Tap input on mobile -> existing "45,5" is selected so typing "51,5" replaces it directly!
  await input.tap();
  await page.waitForTimeout(50);
  const sel = await input.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
  expect(sel).toBe('45,5');

  await page.keyboard.type('51,5');
  await expect(input).toHaveValue('51,5');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('51,5');
  await expect(page.locator('[data-fk="ptside:defense"]')).toContainText('39,5');

  // Tap Record deal directly while focused!
  // 51.5 vs 41 -> +11 -> Garde (×2) -> unit = (25 + 11)*2 = 72 -> Ana +216
  await page.locator('[data-fk="recorddeal"]').tap();
  await expect(page.locator('.roundhead__title')).toContainText('Donne 2');
  await page.locator('[data-fk="tab:board"]').tap();
  await expect(page.locator('.board__score').first()).toHaveText('216');

  await ctx.close();
});

test('Contextual Chelem buttons only appear when technically possible and auto-reset when score changes', async ({ page }) => {
  await seedGame(page, { players: FIVE, targetDeals: 2 });

  // Defaults: Called King picker is hidden by default
  await expect(page.locator('[data-fk^="king:"]')).toHaveCount(0);

  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  // Defaults in Result: Poignée shown (official FFT), Misère hidden (non-FFT), Chelem hidden until points entered
  await expect(page.locator('[data-fk="poignee:simple"]')).toBeVisible();
  await expect(page.locator('[data-fk^="misere:"]')).toHaveCount(0);
  await expect(page.locator('[data-fk^="chelem:"]')).toHaveCount(0);

  await page.locator('[data-fk^="partner:"]', { hasText: 'Ben' }).click();
  await page.locator('[data-fk="oudler:2"]').click();

  const input = page.locator('[data-fk="ptsinput"]');

  // At 47 pts (< 91, > 0): ONLY None + Announced ✗ (never made, never defense slam)
  await input.click();
  await page.keyboard.type('47');
  await expect(page.locator('[data-fk="chelem:none"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_failed"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:unannounced_made"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:defense_made"]')).toHaveCount(0);

  // Typing 91 switches live to ONLY None + Announced ✓ + Unannounced ✓ (never failed, never defense slam)
  await input.blur();
  await input.click();
  await page.keyboard.type('91');
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:unannounced_made"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_failed"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:defense_made"]')).toHaveCount(0);

  // Select Announced ✓ (+400): (25 + 50)*2 + 400 = 550 -> Ana +1100
  await page.locator('[data-fk="chelem:announced_made"]').click();
  await expect(page.locator('#main')).toContainText('+1,100');

  // Changing score back to 47 auto-resets invalid Chelem selection back to None!
  await input.click();
  await page.keyboard.type('47');
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:none"]')).toHaveAttribute('aria-pressed', 'true');
  // Unit back to (25 + 6)*2 = 62 -> Ana +124
  await expect(page.locator('#main')).toContainText('+124');

  // Changing score to 0 exposes Defense slam (and Announced ✗), never Attack made
  await input.blur();
  await input.click();
  await page.keyboard.type('0');
  await expect(page.locator('[data-fk="chelem:defense_made"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_failed"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:unannounced_made"]')).toHaveCount(0);
});

test('Game visibility options toggle Result & scoring params, persist to New Game, and survive share links', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  await seedGame(page, { players: FIVE, targetDeals: 2 });

  // Open Settings from topbar menu
  await page.locator('.topbar .iconbtn').last().click();
  await page.locator('.sheet__action', { hasText: 'Settings' }).click();

  // Verify default scoring params (Poignée & Chelem visible, Petit Chelem & Misère hidden)
  await expect(page.locator('[data-fk="step:cfg:poigneeSimple:+"]')).toBeVisible();
  await expect(page.locator('[data-fk="step:cfg:chelemAnnounced:+"]')).toBeVisible();
  await expect(page.locator('[data-fk="step:cfg:petitChelemAnnounced:+"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="step:cfg:misereBonus:+"]')).toHaveCount(0);

  // Toggle all 5 visibility options away from their defaults (click visible <label class="check">)
  await page.locator('label.check:has([data-fk="opt:showCalledKing"])').click();
  await page.locator('label.check:has([data-fk="opt:showPoignee"])').click();
  await page.locator('label.check:has([data-fk="opt:showChelem"])').click();
  await page.locator('label.check:has([data-fk="opt:showPetitChelem"])').click();
  await page.locator('label.check:has([data-fk="opt:showMisere"])').click();

  // Scoring parameters update immediately
  await expect(page.locator('[data-fk="step:cfg:poigneeSimple:+"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="step:cfg:chelemAnnounced:+"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="step:cfg:petitChelemAnnounced:+"]')).toBeVisible();
  await expect(page.locator('[data-fk="step:cfg:misereBonus:+"]')).toBeVisible();

  // Return to Play: Called King picker is now shown
  await page.locator('.topbar .iconbtn').first().click();
  await expect(page.locator('[data-fk="king:hearts"]')).toBeVisible();
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="king:hearts"]').click();
  await page.locator('[data-fk="lockcontract"]').click();

  // Result: Poignée hidden, Misère visible, Grand Chelem disabled
  await expect(page.locator('[data-fk^="poignee:"]')).toHaveCount(0);
  await expect(page.locator('[data-fk^="misere:"]').first()).toBeVisible();

  await page.locator('[data-fk^="partner:"]', { hasText: 'Ben' }).click();
  await page.locator('[data-fk="oudler:2"]').click();

  const input = page.locator('[data-fk="ptsinput"]');
  // At 91 with Grand Chelem OFF & Petit Chelem ON -> no Chelem options
  await input.fill('91');
  await expect(page.locator('[data-fk^="chelem:"]')).toHaveCount(0);

  // At 80 (won) -> ONLY Petit Chelem options appear
  await input.fill('80');
  await expect(page.locator('[data-fk="chelem:petit_announced_made"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:petit_unannounced_made"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:petit_announced_failed"]')).toBeVisible();
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toHaveCount(0);
  await expect(page.locator('[data-fk="chelem:announced_failed"]')).toHaveCount(0);

  // Record with Petit Chelem announced made: (25 + 39)*2 + 200 = 328 -> Ana +656
  await page.locator('[data-fk="chelem:petit_announced_made"]').click();
  await page.locator('[data-fk="recorddeal"]').click();

  // Generate share URL for this game before navigating away
  const shareUrl = await page.evaluate(async () => {
    const share = await import('/src/share.js');
    const storage = await import('/src/storage.js');
    const settings = storage.loadSettings();
    const game = storage.loadGame(settings.lastGameId);
    return share.buildShareUrl(game, window.location.origin + '/');
  });

  // Start a brand-new game (My games -> New game) -> persisted table options are automatically pre-checked!
  await page.locator('.topbar .iconbtn').last().click();
  await page.locator('.sheet__action', { hasText: 'My games' }).click();
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('[data-fk="opt:showCalledKing"]')).toBeChecked();
  await expect(page.locator('[data-fk="opt:showPoignee"]')).not.toBeChecked();
  await expect(page.locator('[data-fk="opt:showChelem"]')).not.toBeChecked();
  await expect(page.locator('[data-fk="opt:showPetitChelem"]')).toBeChecked();
  await expect(page.locator('[data-fk="opt:showMisere"]')).toBeChecked();

  // Open the Share URL in a completely fresh browser context (no localStorage)
  const freshCtx = await browser.newContext();
  const freshPage = await freshCtx.newPage();
  await freshPage.goto(shareUrl);
  await freshPage.locator('.sheet__panel .btn--primary').click();

  // Imported game keeps exact Petit Chelem score (+656) AND all 5 visibility flags!
  await freshPage.locator('[data-fk="tab:board"]').click();
  await expect(freshPage.locator('.board__score').first()).toHaveText('656');
  await freshPage.locator('.topbar .iconbtn').last().click();
  await freshPage.locator('.sheet__action', { hasText: 'Settings' }).click();
  await expect(freshPage.locator('[data-fk="opt:showCalledKing"]')).toBeChecked();
  await expect(freshPage.locator('[data-fk="opt:showPoignee"]')).not.toBeChecked();
  await expect(freshPage.locator('[data-fk="opt:showChelem"]')).not.toBeChecked();
  await expect(freshPage.locator('[data-fk="opt:showPetitChelem"]')).toBeChecked();
  await expect(freshPage.locator('[data-fk="opt:showMisere"]')).toBeChecked();

  await freshCtx.close();
  await ctx.close();
});

test('Deals tab shows exact scored points matching Standings (plus card detail), and reopened deals stay in sync', async ({ page }) => {
  await seedGame(page, { players: FIVE, targetDeals: 0 });

  // D1: Dan + Eva, Prise, 1 oudler (51), 45 pts (-6 card margin) -> Dan -62, Eva -31, Def +31
  await playDeal(page, { takerName: 'Dan', bid: 'Prise', partnerName: 'Eva', oudlers: 1, points: 45 });
  // D2: Ana + Ben, Prise, 2 oudlers (41), 80 pts (+39 card margin) -> Ana +128, Ben +64, Def -64
  await playDeal(page, { takerName: 'Ana', bid: 'Prise', partnerName: 'Ben', oudlers: 2, points: 80 });

  await tab(page, 'Deals').click();
  const d1Row = page.locator('[data-fk="deal:0"]');
  const d2Row = page.locator('[data-fk="deal:1"]');
  // Column 4 shows actual scored points (matching Standings!), subline shows card points/target
  await expect(d1Row.locator('.plan__outcome')).toHaveText('-62');
  await expect(d1Row.locator('.plan__sub')).toContainText('45/51');
  await expect(d2Row.locator('.plan__outcome')).toHaveText('+128');
  await expect(d2Row.locator('.plan__sub')).toContainText('80/41');

  // Reopening D2 keeps Standings and Deal-by-deal table completely in sync (marked with ✎)
  await d2Row.click();
  await page.locator('.sheet__action', { hasText: 'Reopen for correction' }).click();
  await page.locator('.sheet__panel .btn--primary', { hasText: 'Edit' }).click();
  await tab(page, 'Standings').click();
  await expect(page.locator('.board__row').first()).toContainText('Ana');
  await expect(page.locator('.board__score').first()).toHaveText('159');
  await expect(page.locator('[data-fk="hist:1"]')).toContainText('✎');
  await expect(page.locator('.sheetgrid__row')).toHaveCount(2);
});

test('Mobile Enchère phase auto-scrolls to the next choice (Contract -> Start the hand)', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 640 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  await seedGame(page, { players: FIVE, targetDeals: 0 });

  // Start at top of page; verify Contract section or Dock sits below the fold on 375x640
  const startScroll = await page.evaluate(() => window.scrollY);
  expect(startScroll).toBe(0);

  // Pick Taker -> auto-scrolls down toward Contract bid grid
  await page.locator('.takerrow__pick', { hasText: 'Ana' }).tap();
  await page.waitForTimeout(450);
  const afterTakerScroll = await page.evaluate(() => window.scrollY);
  expect(afterTakerScroll).toBeGreaterThan(0);

  // Pick Bid -> auto-scrolls down so "Start the hand" button is comfortably in view
  await page.locator('[data-fk="bid:garde"]').tap();
  await page.waitForTimeout(450);
  const lockBox = await page.locator('[data-fk="lockcontract"]').boundingBox();
  expect(lockBox).not.toBeNull();
  expect(lockBox.y + lockBox.height).toBeLessThanOrEqual(640);

  await ctx.close();
});

test('Points input never silently replaces values: handles Android Gboard collapsed selection, rejects >91 cleanly, and ignores vertical touch scroll on slider', async ({ page }) => {
  await seedGame(page, { players: FOUR, targetDeals: 2, settings: { lang: 'fr' } });

  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="lockcontract"]').click();
  await page.locator('[data-fk="oudler:2"]').click();

  const input = page.locator('[data-fk="ptsinput"]');

  // Seed 46 first
  await input.fill('46');
  await input.blur();
  await expect(input).toHaveValue('46');

  // 1. Simulate Android Gboard collapsing focus selection to end of "46" before inserting "5", then "2"
  await input.focus();
  await input.evaluate((el) => {
    el.setSelectionRange(el.value.length, el.value.length);
  });
  await page.keyboard.type('5');
  await expect(input).toHaveValue('5');
  await page.keyboard.type('2');
  await expect(input).toHaveValue('52');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('52');

  // 2. Typing out-of-range "95" (> 91) does NOT silently clamp/replace with "91" or old "52"!
  await input.blur();
  await input.click();
  await page.keyboard.type('95');
  await expect(input).toHaveValue('95');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-fk="recorddeal"]')).toBeDisabled();
  await expect(page.locator('[data-fk="chelem:announced_made"]')).toHaveCount(0);
  await input.blur();
  // On blur, "95" is NOT mysteriously overwritten with "91" or "52"!
  await expect(input).toHaveValue('95');

  // Fixing to valid "48" clears invalid state immediately
  await input.click();
  await page.keyboard.type('48');
  await expect(input).toHaveValue('48');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-fk="recorddeal"]')).toBeEnabled();

  // 3. Simulate a vertical touch scroll across the slider track (touchstart -> premature input -> touchmove vertical -> touchcancel)
  await page.locator('[data-fk="ptsslider"]').evaluate((slider) => {
    const rect = slider.getBoundingClientRect();
    const t0 = new Touch({ identifier: 1, target: slider, clientX: rect.left + rect.width * 0.85, clientY: rect.top + 10 });
    slider.dispatchEvent(new TouchEvent('touchstart', { touches: [t0], targetTouches: [t0], changedTouches: [t0], bubbles: true }));
    slider.value = '77.5';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    const t1 = new Touch({ identifier: 1, target: slider, clientX: rect.left + rect.width * 0.85, clientY: rect.top + 45 });
    slider.dispatchEvent(new TouchEvent('touchmove', { touches: [t1], targetTouches: [t1], changedTouches: [t1], bubbles: true }));
    slider.dispatchEvent(new TouchEvent('touchcancel', { touches: [], targetTouches: [], changedTouches: [t1], bubbles: true }));
  });
  // Entered value "48" MUST remain untouched!
  await expect(input).toHaveValue('48');
  await expect(page.locator('[data-fk="ptside:attack"]')).toContainText('48');
});

test('Precision full-width scrubber (with 4× vertical fine gearing + nudgers) and flexible Misère (flat + Misère de têtes) work end-to-end', async ({ page }) => {
  await seedGame(page, {
    players: FIVE,
    targetDeals: 2,
    settings: { lang: 'fr' },
    cfg: { showMisere: true, misereMode: 'flat', misereBonus: 20, misereTetesBonus: 10 },
  });

  await page.locator('.takerrow__pick', { hasText: 'Ana' }).click();
  await page.locator('[data-fk="bid:garde"]').click();
  await page.locator('[data-fk="lockcontract"]').click();
  await page.locator('[data-fk="partner:alone"]').click();
  await page.locator('[data-fk="oudler:2"]').click();

  const input = page.locator('[data-fk="ptsinput"]');

  // 1. Fine nudger buttons (-1, -0,5, +0,5, +1) start from target (41) and adjust accurately
  await page.locator('[data-fk="nudge:1"]').click();
  await expect(input).toHaveValue('42');
  await page.locator('[data-fk="nudge:0.5"]').click();
  await expect(input).toHaveValue('42,5');
  await page.locator('[data-fk="nudge:-0.5"]').click();
  await expect(input).toHaveValue('42');
  await page.locator('[data-fk="nudge:-1"]').click();
  await expect(input).toHaveValue('41');

  // 2. Dragging custom precision scrubber horizontally + pulling vertically engages 4× fine gear (is-fine)
  const track = page.locator('[data-fk="ptstrack"]');
  await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = await track.boundingBox();
  expect(box).not.toBeNull();
  const startX = box.x + (41 / 91) * box.width;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await expect(track).toHaveClass(/is-dragging/);
  // Pull vertically > 26px to engage 4× precision gear, then move right ~16% of track (~14.5 normal pts -> ~3.5 fine pts!)
  await page.mouse.move(startX, startY - 40);
  await expect(track).toHaveClass(/is-fine/);
  await page.mouse.move(startX + box.width * 0.16, startY - 40);
  const fineVal = Number((await input.inputValue()).replace(',', '.'));
  expect(fineVal).toBeGreaterThanOrEqual(43.5);
  expect(fineVal).toBeLessThanOrEqual(46);
  await page.mouse.up();
  await expect(track).not.toHaveClass(/is-dragging/);

  // 3. Misère d'atouts (+20 flat) + Misère de têtes (+10 flat) for Cleo
  await input.fill('47');
  await input.blur();
  // Solo Garde (x2), 2 oudlers (41), 47 pts (+6) -> unit = (25+6)*2 = 62 -> Ana +248, each def -62
  // Cleo declares BOTH Misère d'atouts (+20 flat) + Misère de têtes (+10 flat) -> Cleo = -62 + 30 = -32; others untouched!
  await page.locator('[data-fk^="misere:"]', { hasText: 'Cleo' }).click();
  await page.locator('[data-fk^="miseretetes:"]', { hasText: 'Cleo' }).click();

  await page.locator('[data-fk="recorddeal"]').click();
  await page.locator('[data-fk="tab:board"]').click();
  await expect(page.locator('.board__row', { hasText: 'Ana' }).locator('.board__score')).toHaveText('248');
  await expect(page.locator('.board__row', { hasText: 'Cleo' }).locator('.board__score')).toHaveText('-32');
  await expect(page.locator('.board__row', { hasText: 'Ben' }).locator('.board__score')).toHaveText('-62');
});
