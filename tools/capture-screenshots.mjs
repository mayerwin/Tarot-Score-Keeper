/**
 * Generate 8 localized mobile screenshots for all 6 languages (`en`, `fr`, `de`,
 * `es`, `it`, `pt`) in `docs/screenshots/<lang>/` for the localized READMEs.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8359;
const BASE_URL = `http://localhost:${PORT}/`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const GAME_NAMES = {
  en: 'Friday Tarot Night',
  fr: 'Soirée Tarot du 17 août',
  de: 'Tarot-Abend am Freitag',
  es: 'Noche de Tarot del viernes',
  it: 'Serata di Tarot del venerdì',
  pt: 'Noite de Tarot de sexta',
};

function startServer() {
  const server = createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const target = join(ROOT, normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
    try {
      const stats = statSync(target);
      if (stats.isDirectory()) {
        res.writeHead(301, { Location: `${pathname}/` }).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': TYPES[extname(target).toLowerCase()] || 'application/octet-stream',
        'Content-Length': stats.size,
        'Cache-Control': 'no-cache',
      });
      createReadStream(target).pipe(res);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(PORT, () => resolve(server));
  });
}

function buildTestGame(M, options = {}) {
  const players = [
    { name: 'François' },
    { name: 'Christiane' },
    { name: 'Bernard' },
    { name: 'Erica' },
    { name: 'Erwin' },
  ];
  const game = M.createGame({
    name: options.gameName || 'Soirée Tarot du 17 août',
    players,
    targetDeals: 12,
  });

  const ids = game.players.map((p) => p.id);

  function record(idx, spec) {
    const d = game.deals[idx];
    d.phase = M.PHASE.DONE;
    d.recorded = true;
    if (spec.passed) {
      d.passed = true;
      return;
    }
    d.takerId = ids[spec.taker];
    d.partnerId = spec.partner != null ? ids[spec.partner] : null;
    d.alone = spec.alone || false;
    d.bid = spec.bid;
    d.calledKing = spec.king || null;
    d.oudlers = spec.oudlers;
    d.takerPoints = spec.pts;
    d.petit = spec.petit || 'none';
    d.poignee = spec.poignee || 'none';
  }

  // 8 rich, authentic 5-player French Tarot deals
  record(0, { taker: 4, partner: 1, bid: 'garde', king: 'hearts', oudlers: 2, pts: 47, petit: 'attack' });
  record(1, { taker: 0, partner: 2, bid: 'prise', king: 'spades', oudlers: 1, pts: 46 });
  record(2, { taker: 3, partner: 4, bid: 'garde', king: 'diamonds', oudlers: 3, pts: 44, poignee: 'simple' });
  record(3, { passed: true });
  record(4, { taker: 1, partner: 0, bid: 'garde_sans', king: 'clubs', oudlers: 2, pts: 49 });
  record(5, { taker: 2, partner: 3, bid: 'garde', king: 'hearts', oudlers: 1, pts: 44, petit: 'defense' });
  record(6, { taker: 4, alone: true, bid: 'garde', king: 'self', oudlers: 2, pts: 45 });
  record(7, { taker: 0, partner: 4, bid: 'prise', king: 'spades', oudlers: 2, pts: 52 });

  // Deal 9 (index 8): live active deal in Contract or Result phase
  const d8 = game.deals[8];
  if (options.resultPhase) {
    d8.phase = M.PHASE.RESULT;
    d8.takerId = ids[4]; // Erwin
    d8.bid = 'garde';
    d8.calledKing = 'hearts';
    d8.partnerId = ids[3]; // Erica
    d8.oudlers = 2;
    d8.takerPoints = 47;
    d8.petit = 'attack';
  } else {
    d8.phase = M.PHASE.CONTRACT;
    d8.takerId = ids[4]; // Erwin
    d8.bid = 'garde';
    d8.calledKing = 'hearts';
  }

  M.normalizeDealers(game);
  return game;
}

async function setGameState(page, options = {}) {
  await page.evaluate(
    async ({ options, buildTestGameStr }) => {
      const M = await import('/src/model.js');
      const buildFn = new Function('M', 'options', `return (${buildTestGameStr})(M, options);`);
      const game = buildFn(M, options);

      localStorage.setItem(`tarot:v1:game:${game.id}`, JSON.stringify(game));
      localStorage.setItem(
        'tarot:v1:settings',
        JSON.stringify({
          lang: options.lang || 'en',
          theme: options.theme || 'light',
          lastGameId: game.id,
          chartMode: 'cumulative',
          pointsSide: 'attack',
          roster: [
            { name: 'François', always: true },
            { name: 'Christiane', always: true },
            { name: 'Bernard', always: true },
            { name: 'Erica', always: true },
            { name: 'Erwin', always: true },
            { name: 'Alice', always: false },
            { name: 'David', always: false },
          ],
        })
      );
    },
    { options, buildTestGameStr: buildTestGame.toString() }
  );
  await page.reload();
  await page.waitForTimeout(250);
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });
}

async function cleanAndScroll(page, y = 0) {
  await page.evaluate((topY) => {
    if (document.activeElement && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, topY);
  }, y);
  await page.waitForTimeout(180);
}

async function captureLocale(browser, lang) {
  const outDir = join(ROOT, 'docs', 'screenshots', lang);
  mkdirSync(outDir, { recursive: true });
  const gameName = GAME_NAMES[lang] || GAME_NAMES.en;

  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    locale: lang === 'en' ? 'en-GB' : `${lang}-${lang.toUpperCase()}`,
  });
  const page = await context.newPage();

  console.log(`\n--- Capturing Tarot screenshots for [${lang.toUpperCase()}] ---`);

  // 1. Setup — Players & Seating order
  await page.goto(BASE_URL);
  await setGameState(page, { lang, theme: 'light', gameName });
  await page.evaluate(async () => {
    const store = await import('/src/store.js');
    store.setView('setup');
  });
  await page.waitForTimeout(200);
  const nameInput = page.locator('.panel input[type="text"]').first();
  if (await nameInput.isVisible()) await nameInput.fill(gameName);
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '01_setup_players.png') });

  // 2. Setup — Scoring Methodology Selector & Worked Examples
  await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('.h--ruled'));
    const target = headings[1] || document.querySelector('.methodcard');
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - 64;
      window.scrollTo(0, Math.max(0, top));
    } else {
      window.scrollTo(0, 520);
    }
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(outDir, '02_setup_scoring.png') });

  // 3. Play — Phase 1: Contract & Called King
  await setGameState(page, { lang, resultPhase: false, theme: 'light', gameName });
  await page.evaluate(async () => {
    const store = await import('/src/store.js');
    store.setView('play');
  });
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '03_play_contract.png') });

  // 4. Play — Phase 2: Result, Oudlers, Live 91-pt Slider & Pair Tap Counter
  await setGameState(page, { lang, resultPhase: true, theme: 'light', gameName });
  await page.evaluate(async () => {
    const store = await import('/src/store.js');
    store.setView('play');
  });
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '04_play_result.png') });

  // 5. Deals — Timeline & Deal-by-Deal Ledger
  await page.locator('button[data-fk="tab:deals"]').click();
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '05_deals.png') });

  // 6. Standings — Live Methodology Switcher & Score Pad
  await page.locator('button[data-fk="tab:board"]').click();
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '06_board.png') });

  // 7. Curve — Progression SVG Chart
  await page.locator('button[data-fk="tab:chart"]').click();
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '07_chart.png') });

  // 8. Settings in Baize Dark Mode
  await setGameState(page, { lang, theme: 'dark', gameName });
  await page.evaluate(async () => {
    const store = await import('/src/store.js');
    store.setView('settings');
  });
  await cleanAndScroll(page, 0);
  await page.screenshot({ path: join(outDir, '08_settings_dark.png') });

  await context.close();
}

async function run() {
  const server = await startServer();
  console.log(`Server started at ${BASE_URL}`);

  const browser = await chromium.launch({ headless: true });
  for (const lang of ['en', 'fr', 'de', 'es', 'it', 'pt']) {
    await captureLocale(browser, lang);
  }

  await browser.close();
  server.close();
  console.log('\nAll 48 localized Tarot screenshots generated!');
  process.exit(0);
}

run().catch((err) => {
  console.error('Fatal error during capture:', err);
  process.exit(1);
});
