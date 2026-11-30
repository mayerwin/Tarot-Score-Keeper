import { expect } from '@playwright/test';

/**
 * Seed a Tarot game straight into localStorage through the app's own model,
 * so specs can start from a specific mid-game state without clicking setup.
 */
export async function seedGame(
  page,
  { name = 'Test game', players = ['Ana', 'Ben', 'Cleo', 'Dan'], targetDeals = 0, cfg = {}, settings = {} } = {}
) {
  await page.goto('/');
  const id = await page.evaluate(
    async ({ name, players, targetDeals, cfg, settings }) => {
      const M = await import('/src/model.js');
      const game = M.createGame({
        name,
        players: players.map((n) => ({ name: n })),
        targetDeals,
        cfg,
      });
      localStorage.setItem(`tarot:v1:game:${game.id}`, JSON.stringify(game));
      localStorage.setItem(
        'tarot:v1:settings',
        JSON.stringify({
          lang: 'en',
          theme: 'light',
          lastGameId: game.id,
          chartMode: 'cumulative',
          pointsSide: 'attack',
          ...settings,
        })
      );
      return game.id;
    },
    { name, players, targetDeals, cfg, settings }
  );
  await page.reload();
  return id;
}

/**
 * Play one complete French Tarot deal through the 2-phase Play UI:
 * Phase 1 (Contract): pick taker + bid (+ optional called king) -> Lock contract
 * Phase 2 (Result): pick partner (if 5+p) + oudlers + Attack card points (+ bonuses) -> Record deal
 */
export async function playDeal(
  page,
  {
    takerName,
    bid = 'Garde',
    partnerName = null,
    alone = false,
    oudlers = 2,
    points = 47,
    simpleWon = null,
    petit = null,
    poignee = null,
  }
) {
  // Phase 1: Contract
  await page.locator('.takerrow__pick', { hasText: takerName }).click();
  await page.locator('.bidchip', { hasText: new RegExp(`^${bid}`) }).first().click();

  const lockBtn = page.locator('[data-fk="lockcontract"]');
  await expect(lockBtn).toBeEnabled();
  await lockBtn.click();

  // Phase 2: Result
  if (alone) {
    await page.locator('[data-fk="partner:alone"]').click();
  } else if (partnerName) {
    await page.locator('[data-fk^="partner:"]', { hasText: partnerName }).click();
  }

  if (simpleWon !== null) {
    await page.locator(`[data-fk="outcome:${simpleWon ? 'win' : 'lose'}"]`).click();
  } else {
    if (oudlers !== null) {
      await page.locator(`[data-fk="oudler:${oudlers}"]`).click();
    }
    if (points !== null) {
      const input = page.locator('[data-fk="ptsinput"]');
      await input.fill(String(points));
      await input.blur();
    }
  }

  if (petit) {
    await page.locator(`[data-fk="petit:${petit}"]`).click();
  }
  if (poignee) {
    await page.locator(`[data-fk="poignee:${poignee}"]`).click();
  }

  const recordBtn = page.locator('[data-fk="recorddeal"]');
  await expect(recordBtn).toBeEnabled();
  await recordBtn.click();
}

export function tab(page, label) {
  return page.locator('.tab', { hasText: label });
}

export async function openMenu(page) {
  await page.locator('.topbar .iconbtn').last().click();
  await expect(page.locator('.sheet__panel')).toBeVisible();
}

export function backButton(page) {
  return page.locator('.topbar .iconbtn').first();
}
