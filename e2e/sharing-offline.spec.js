import { expect, test } from '@playwright/test';
import { openMenu, playDeal, seedGame, tab } from './helpers.js';

const PLAYERS = ['Ana', 'Ben', 'Cleo', 'Dov'];

async function buildShareUrl(page) {
  await openMenu(page);
  await page.locator('.sheet__action', { hasText: 'Share the game' }).click();
  await expect(page.locator('.wrapword')).toBeVisible();
  const url = (await page.locator('.wrapword').innerText()).trim();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet__panel')).toHaveCount(0);
  return url;
}

test('a whole Tarot game travels inside a link and reopens in a clean profile', async ({ page, browser }) => {
  await seedGame(page, { players: PLAYERS, targetDeals: 4 });
  // Garde (x2), 2 oudlers (41), 47 pts -> unit = +62 -> Ana +186, others -62 (zero-sum!)
  await playDeal(page, { takerName: 'Ana', bid: 'Garde', oudlers: 2, points: 47 });

  const url = await buildShareUrl(page);
  expect(url).toContain('#g=');
  expect(url.length).toBeLessThan(1800);

  const fresh = await browser.newContext({ viewport: { width: 400, height: 850 }, locale: 'en-GB' });
  const guest = await fresh.newPage();
  const errors = [];
  guest.on('pageerror', (e) => errors.push(e.message));

  await guest.goto(url);
  await expect(guest.locator('.sheet__panel')).toContainText('Ana');
  await guest.locator('.btn', { hasText: 'Add to my games' }).click();

  await expect(guest.locator('.board__row').first()).toBeVisible();
  await expect(guest.locator('.board__row').first()).toContainText('Ana');
  await expect(guest.locator('.board__score').first()).toHaveText('186');
  expect(errors).toEqual([]);

  expect(await guest.evaluate(() => location.hash)).toBe('');
  await fresh.close();
});

test('a share link followed in a tab that already has the app open still imports', async ({ page }) => {
  await seedGame(page, { players: PLAYERS, targetDeals: 2 });
  const url = await buildShareUrl(page);
  const payload = url.split('#')[1];

  await page.evaluate((frag) => {
    window.location.hash = frag;
  }, payload);

  await expect(page.locator('.sheet__panel')).toContainText('Ana');
  await expect(page.locator('.btn', { hasText: 'Add to my games' })).toBeVisible();
});

test('a damaged link is refused rather than half-imported', async ({ page }) => {
  await page.goto('/#g=Anot-a-real-payload');
  await expect(page.locator('.toast')).toContainText('damaged');
  await expect(page.locator('.sheet__panel')).toHaveCount(0);
});

test('the scores export as Tarot CSV with bare negative numbers', async ({ page }) => {
  await seedGame(page, { players: PLAYERS, targetDeals: 3 });
  await playDeal(page, { takerName: 'Ana', bid: 'Garde', oudlers: 2, points: 47 });

  await openMenu(page);
  await page.locator('.sheet__action', { hasText: 'Export the scores' }).click();
  const download = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.sheet__action', { hasText: 'Download CSV' }).click(),
  ]).then(([d]) => d);

  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const stream = await download.createReadStream();
  const csv = await new Promise((resolve) => {
    let out = '';
    stream.on('data', (c) => (out += c));
    stream.on('end', () => resolve(out));
  });

  expect(csv).toContain('deal,status,dealer');
  expect(csv).toContain('Ana');
  expect(csv).toContain(',-62,');
  expect(csv).not.toContain("'-");
});

test('the app works with the network cut', async ({ page, context }) => {
  await seedGame(page, { players: PLAYERS, targetDeals: 4 });

  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return !!(reg && reg.active);
  });
  await page.waitForTimeout(1500);

  await context.setOffline(true);
  await page.reload();

  await expect(page.locator('.tabbar__inner')).toBeVisible();
  await expect(page.locator('.roundhead__title')).toBeVisible();
  await tab(page, 'Deals').click();
  await expect(page.locator('.plan').first()).toBeVisible();

  await context.setOffline(false);
});

test('a first visit through a share link survives the service worker claiming the page', async ({ page, browser }) => {
  await seedGame(page, { players: PLAYERS, targetDeals: 2 });
  const url = await buildShareUrl(page);

  const fresh = await browser.newContext({ viewport: { width: 400, height: 850 }, locale: 'en-GB' });
  const guest = await fresh.newPage();
  await guest.goto(url);
  await expect(guest.locator('.sheet__panel')).toContainText('Ana');
  await guest.waitForTimeout(2500);
  await expect(guest.locator('.sheet__panel')).toContainText('Ana');
  await fresh.close();
});
