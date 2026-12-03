import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../src/model.js';
import {
  LONG_URL,
  base64UrlToBytes,
  buildShareUrl,
  bytesToBase64Url,
  decodePayload,
  encodeGame,
  packGame,
  readSharePayload,
  unpackGame,
} from '../src/share.js';

/** A realistic 5-player French Tarot session for round-trip and payload size tests. */
function playedGame({ players = 5, deals = 16, mode = 'official' } = {}) {
  const game = M.createGame({
    name: 'Soirée du 24',
    players: Array.from({ length: players }, (_, i) => ({ name: `Player ${i + 1}` })),
    targetDeals: deals,
    cfg: { mode, petitBonus: 10, poigneeSimple: 20, misereBonus: 10 },
  });

  const bids = ['prise', 'garde', 'garde_sans', 'garde_contre'];
  const suits = ['spades', 'hearts', 'diamonds', 'clubs'];

  game.deals.forEach((deal, idx) => {
    if (idx === 3) {
      deal.passed = true;
      deal.phase = M.PHASE.DONE;
      deal.recorded = true;
      return;
    }
    const taker = game.players[idx % players];
    const partner = players >= 5 && idx % 5 !== 4 ? game.players[(idx + 2) % players] : null;
    deal.takerId = taker.id;
    deal.bid = bids[idx % bids.length];
    deal.alone = players >= 5 && !partner;
    deal.partnerId = partner ? partner.id : null;
    deal.calledKing = players >= 5 ? (deal.alone ? 'self' : suits[idx % suits.length]) : null;
    deal.oudlers = idx % 4;
    deal.takerPoints = 35 + (idx % 20) + (idx % 2 === 0 ? 0.5 : 0);
    deal.petit = idx % 5 === 0 ? 'attack' : idx % 5 === 2 ? 'defense' : 'none';
    deal.poignee = idx % 6 === 1 ? 'simple' : 'none';
    deal.chelem = idx === 7 ? 'unannounced_made' : 'none';
    if (idx === 1) deal.entries[taker.id].misere = true;
    deal.phase = M.PHASE.DONE;
    deal.recorded = true;
  });

  game.finished = true;
  return game;
}

test('base64url round-trips arbitrary bytes without padding', () => {
  for (const length of [0, 1, 2, 3, 17, 255]) {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) bytes[i] = (i * 37) % 256;
    const encoded = bytesToBase64Url(bytes);
    assert.doesNotMatch(encoded, /[+/=]/, 'stays URL-safe');
    assert.deepEqual(Array.from(base64UrlToBytes(encoded)), Array.from(bytes));
  }
});

test('packGame preserves names, scoring config, half-points, bonuses, passed deals and scores', () => {
  const game = playedGame({ players: 5, deals: 10 });
  const restored = unpackGame(packGame(game));

  assert.equal(restored.name, game.name);
  assert.equal(restored.finished, true);
  assert.equal(restored.targetDeals, 10);
  assert.deepEqual(restored.cfg, game.cfg);
  assert.deepEqual(restored.players.map((p) => p.name), game.players.map((p) => p.name));
  assert.deepEqual(restored.players.map((p) => p.color), game.players.map((p) => p.color));
  assert.deepEqual(restored.deals.map((d) => d.phase), game.deals.map((d) => d.phase));
  assert.deepEqual(restored.deals.map((d) => d.takerPoints), game.deals.map((d) => d.takerPoints));
  assert.deepEqual(restored.deals.map((d) => d.passed), game.deals.map((d) => d.passed));
  assert.deepEqual(restored.deals.map((d) => d.petit), game.deals.map((d) => d.petit));
  assert.deepEqual(restored.deals.map((d) => d.poignee), game.deals.map((d) => d.poignee));
  assert.deepEqual(restored.deals.map((d) => d.chelem), game.deals.map((d) => d.chelem));
  assert.deepEqual(restored.deals.map((d) => d.calledKing), game.deals.map((d) => d.calledKing));

  // Standings must survive identically across all three scoring modes.
  for (const mode of M.SCORING_MODES) {
    game.cfg.mode = mode;
    restored.cfg.mode = mode;
    const before = M.standings(game).map((r) => [r.name, r.score]);
    const after = M.standings(restored).map((r) => [r.name, r.score]);
    assert.deepEqual(after, before, `mode=${mode}`);
  }
});

test('dealer rotation, unfinished deals, sat-out players, misère and adjustments survive', () => {
  const game = M.createGame({
    players: [{ name: 'Ana' }, { name: 'Ben' }, { name: 'Cleo' }, { name: 'Dan' }, { name: 'Eva' }],
    targetDeals: 2,
    cfg: { mode: 'simple', ...M.SIMPLE_PRESETS.classic },
  });
  const [ana, ben, cleo] = game.players.map((p) => p.id);
  game.deals[0].takerId = ana;
  game.deals[0].partnerId = ben;
  game.deals[0].bid = 'garde';
  game.deals[0].attackWon = true;
  game.deals[0].entries[ana].adj = -4;
  game.deals[0].entries[cleo].misere = true;
  game.deals[0].phase = M.PHASE.DONE;
  game.deals[0].recorded = true;

  game.deals[1].takerId = ben;
  game.deals[1].bid = 'prise';
  game.deals[1].entries[ana].out = true;
  game.deals[1].phase = M.PHASE.RESULT;

  const restored = unpackGame(packGame(game));
  const [ra, rb, rc] = restored.players.map((p) => p.id);

  assert.equal(restored.cfg.mode, 'simple');
  assert.equal(restored.cfg.simpleScaleByContract, false);
  assert.equal(restored.deals[0].attackWon, true);
  assert.equal(restored.deals[0].entries[ra].adj, -4);
  assert.equal(restored.deals[0].entries[rc].misere, true);
  assert.equal(restored.deals[1].entries[ra].out, true);
  assert.equal(restored.deals[1].takerId, rb);
  assert.equal(restored.deals[1].phase, M.PHASE.RESULT);
});

test('an imported game gets fresh ids so it cannot overwrite a local one', () => {
  const game = playedGame({ players: 4, deals: 2 });
  const restored = unpackGame(packGame(game));
  assert.notEqual(restored.id, game.id);
  assert.equal(
    game.players.some((p) => restored.players.some((q) => q.id === p.id)),
    false
  );
});

test('encode/decode round-trips through the compressed payload', async () => {
  const game = playedGame({ players: 5, deals: 12 });
  const payload = await encodeGame(game);
  assert.equal(payload[0], 'A', 'compression is used when the platform has it');

  const restored = await decodePayload(payload);
  assert.deepEqual(
    M.standings(restored).map((r) => [r.name, r.score]),
    M.standings(game).map((r) => [r.name, r.score])
  );
});

test('the uncompressed fallback payload also round-trips', async () => {
  const game = playedGame({ players: 4, deals: 3 });
  const json = JSON.stringify(packGame(game));
  const payload = `B${bytesToBase64Url(new TextEncoder().encode(json))}`;
  const restored = await decodePayload(payload);
  assert.equal(restored.players.length, 4);
  assert.equal(restored.deals.length, 3);
});

test('a full 5-player 16-deal Tarot game fits comfortably in a URL', async () => {
  const game = playedGame({ players: 5, deals: 16 });
  const url = await buildShareUrl(game, 'https://mayerwin.github.io/Tarot-Score-Keeper/');
  assert.ok(url.startsWith('https://mayerwin.github.io/Tarot-Score-Keeper/#g='));
  assert.ok(url.length < LONG_URL, `expected a short URL, got ${url.length} characters`);
  assert.ok(url.length < 2000);
});

test('accented and non-Latin names survive the codec', async () => {
  const game = M.createGame({
    name: 'Fête d’hiver',
    players: [{ name: 'Zoé' }, { name: 'Björn' }, { name: '桜' }],
    targetDeals: 1,
  });
  const restored = await decodePayload(await encodeGame(game));
  assert.deepEqual(restored.players.map((p) => p.name), ['Zoé', 'Björn', '桜']);
  assert.equal(restored.name, 'Fête d’hiver');
});

test('buildShareUrl replaces any fragment already on the base URL', async () => {
  const game = playedGame({ players: 3, deals: 1 });
  const url = await buildShareUrl(game, 'https://example.com/app/#g=stale');
  assert.equal(url.split('#').length, 2);
  assert.ok(url.startsWith('https://example.com/app/#g='));
});

test('readSharePayload finds the payload in URLs and bare fragments', () => {
  assert.equal(readSharePayload('https://example.com/#g=ABC'), 'ABC');
  assert.equal(readSharePayload('#g=ABC'), 'ABC');
  assert.equal(readSharePayload('g=ABC'), 'ABC');
  assert.equal(readSharePayload('#lang=fr&g=ABC'), 'ABC');
  assert.equal(readSharePayload('#other=1'), null);
  assert.equal(readSharePayload('#g%3DABC'), null);
  assert.equal(readSharePayload('#g=AB%2DC'), 'AB-C');
  assert.equal(readSharePayload('https://example.com/'), null);
  assert.equal(readSharePayload(''), null);
  assert.equal(readSharePayload(null), null);
});

test('damaged payloads are rejected rather than half-imported', async () => {
  await assert.rejects(() => decodePayload(''));
  await assert.rejects(() => decodePayload('Z123'), /unknown payload format/);
  await assert.rejects(() => decodePayload('A!!!!not-base64!!!!'));
  await assert.rejects(() => decodePayload(`B${bytesToBase64Url(new TextEncoder().encode('{'))}`));
  await assert.rejects(() => decodePayload(`B${bytesToBase64Url(new TextEncoder().encode('[1,2]'))}`), /bad payload/);
  await assert.rejects(
    () => decodePayload(`B${bytesToBase64Url(new TextEncoder().encode('[1,"n",0,0,0,[],[],0,[]]'))}`),
    /no players/
  );
});

test('oversized payloads declaring absurd players or deals are refused promptly', async () => {
  const bombPlayers = [
    M.SCHEMA_VERSION,
    'bomb',
    Date.now(),
    0,
    0,
    [0],
    Array.from({ length: 50_000 }, () => ['x', 0, 0]),
    0,
    [],
  ];
  const rawPlayers = `B${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(bombPlayers)))}`;
  const started = Date.now();
  await assert.rejects(() => decodePayload(rawPlayers), /too many players|payload too large/);
  assert.ok(Date.now() - started < 2000);

  const bombDeals = [
    M.SCHEMA_VERSION,
    'bomb',
    Date.now(),
    0,
    0,
    [0],
    [['Ana', 0, 0], ['Ben', 1, 0], ['Cleo', 2, 0]],
    0,
    Array.from({ length: 5000 }, () => [0, 0, 0, 0, -1, -1, 0, -1, -1, -1, -1, -1, 0, 0, 0, [[0, 0, 0]]]),
  ];
  const rawDeals = `B${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(bombDeals)))}`;
  await assert.rejects(() => decodePayload(rawDeals), /too many deals|payload too large/);
});

test('a truncated compressed payload does not throw something unexpected', async () => {
  const game = playedGame({ players: 4, deals: 4 });
  const payload = await encodeGame(game);
  const truncated = payload.slice(0, Math.floor(payload.length * 0.6));
  await assert.rejects(() => decodePayload(truncated));
});

test('table visibility toggles, Petit Chelem values, and Petit Chelem outcomes survive share links', async () => {
  const game = M.createGame({
    name: 'Variante maison',
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }],
    targetDeals: 2,
    cfg: {
      mode: 'official',
      showCalledKing: true,
      showPoignee: false,
      showChelem: false,
      showPetitChelem: true,
      showMisere: true,
      petitChelemAnnounced: 250,
      petitChelemUnannounced: 125,
      petitChelemFailed: 150,
    },
  });
  const [a, b] = game.players.map((p) => p.id);
  game.deals[0].takerId = a;
  game.deals[0].partnerId = b;
  game.deals[0].bid = 'garde';
  game.deals[0].calledKing = 'hearts';
  game.deals[0].oudlers = 2;
  game.deals[0].takerPoints = 82;
  game.deals[0].chelem = 'petit_announced_made';
  game.deals[0].entries[b].misere = true;
  game.deals[0].phase = M.PHASE.DONE;
  game.deals[0].recorded = true;

  const restored = await decodePayload(await encodeGame(game));
  assert.equal(restored.cfg.showCalledKing, true);
  assert.equal(restored.cfg.showPoignee, false);
  assert.equal(restored.cfg.showChelem, false);
  assert.equal(restored.cfg.showPetitChelem, true);
  assert.equal(restored.cfg.showMisere, true);
  assert.equal(restored.cfg.petitChelemAnnounced, 250);
  assert.equal(restored.cfg.petitChelemUnannounced, 125);
  assert.equal(restored.cfg.petitChelemFailed, 150);
  assert.equal(restored.deals[0].chelem, 'petit_announced_made');
  assert.deepEqual(
    M.standings(restored).map((r) => [r.name, r.score]),
    M.standings(game).map((r) => [r.name, r.score])
  );
});

test('legacy 25-element share payloads unpack cleanly with official defaults', async () => {
  const game = playedGame({ players: 4, deals: 2 });
  const packed = packGame(game);
  // Trim packed config back to the original 25 elements (pre-visibility-toggles)
  packed[5] = packed[5].slice(0, 25);
  const legacyPayload = `B${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(packed)))}`;
  const restored = await decodePayload(legacyPayload);
  assert.equal(restored.cfg.showCalledKing, false);
  assert.equal(restored.cfg.showPoignee, true);
  assert.equal(restored.cfg.showChelem, true);
  assert.equal(restored.cfg.showPetitChelem, false);
  assert.equal(restored.cfg.showMisere, false);
  assert.equal(restored.cfg.petitChelemAnnounced, 200);
  assert.equal(restored.cfg.petitChelemUnannounced, 100);
  assert.equal(restored.cfg.petitChelemFailed, 100);
  assert.equal(restored.cfg.misereMode, 'per_opponent');
  assert.equal(restored.cfg.misereTetesBonus, 10);
});

test('Misère mode (flat vs per_opponent), custom amounts, and Misère de têtes survive share links', async () => {
  const game = M.createGame({
    name: 'Misère maison',
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }],
    targetDeals: 1,
    cfg: {
      mode: 'official',
      showMisere: true,
      misereMode: 'flat',
      misereBonus: 20,
      misereTetesBonus: 15,
    },
  });
  const [a, b, c] = game.players.map((p) => p.id);
  game.deals[0].takerId = a;
  game.deals[0].partnerId = b;
  game.deals[0].bid = 'garde';
  game.deals[0].oudlers = 2;
  game.deals[0].takerPoints = 47;
  game.deals[0].entries[c].misere = true;
  game.deals[0].entries[c].misereTetes = true;
  game.deals[0].phase = M.PHASE.DONE;
  game.deals[0].recorded = true;

  const restored = await decodePayload(await encodeGame(game));
  assert.equal(restored.cfg.misereMode, 'flat');
  assert.equal(restored.cfg.misereBonus, 20);
  assert.equal(restored.cfg.misereTetesBonus, 15);
  const rc = restored.players[2].id;
  assert.equal(restored.deals[0].entries[rc].misere, true);
  assert.equal(restored.deals[0].entries[rc].misereTetes, true);
  assert.deepEqual(
    M.standings(restored).map((r) => [r.name, r.score]),
    M.standings(game).map((r) => [r.name, r.score])
  );
});
