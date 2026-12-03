import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../src/model.js';

function makeGame(n = 5, cfg = {}, opts = {}) {
  const names = ['Ana', 'Ben', 'Cleo', 'Dan', 'Eva', 'Fay', 'Gus'].slice(0, n);
  return M.createGame({
    name: 'Test Tarot',
    players: names.map((name) => ({ name })),
    targetDeals: opts.targetDeals ?? 0,
    cfg,
  });
}

function playDeal(game, dealIndex, spec) {
  const d = game.deals[dealIndex];
  const ids = game.players.map((p) => p.id);
  if (spec.passed) {
    d.passed = true;
    d.phase = M.PHASE.DONE;
    d.recorded = true;
    return d;
  }
  d.takerId = ids[spec.taker ?? 0];
  d.bid = spec.bid ?? 'garde';
  d.alone = !!spec.alone;
  d.partnerId = spec.partner != null ? ids[spec.partner] : null;
  d.oudlers = spec.oudlers ?? 2;
  d.takerPoints = spec.takerPoints ?? 46;
  d.attackWon = spec.attackWon ?? null;
  d.petit = spec.petit ?? 'none';
  d.poignee = spec.poignee ?? 'none';
  d.chelem = spec.chelem ?? 'none';
  if (spec.misere) {
    for (const idx of spec.misere) d.entries[ids[idx]].misere = true;
  }
  if (spec.adj) {
    for (const [idx, val] of Object.entries(spec.adj)) d.entries[ids[Number(idx)]].adj = val;
  }
  d.phase = M.PHASE.DONE;
  d.recorded = true;
  return d;
}

/* ----------------------------------------------------- FFT Official Scoring */

test('Official FFT: 4-player standard win and loss are strictly zero-sum', () => {
  const g = makeGame(4);
  const [a, b, c, d] = g.players.map((p) => p.id);

  // Garde (x2), 2 oudlers (target 41), Attack scores 47 -> diff +6 -> unit = (25+6)*2 = 62
  playDeal(g, 0, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 47 });
  const rWin = M.calcDealScores(g, g.deals[0]);
  assert.equal(rWin.detail.won, true);
  assert.equal(rWin.detail.unit, 62);
  assert.equal(rWin.scores[a], 186);
  assert.equal(rWin.scores[b], -62);
  assert.equal(rWin.scores[c], -62);
  assert.equal(rWin.scores[d], -62);
  assert.equal(Object.values(rWin.scores).reduce((s, v) => s + v, 0), 0);

  // Garde (x2), 2 oudlers (target 41), Attack scores 36 -> diff -5 -> unit = -(25+5)*2 = -60
  const deal2 = M.appendDeal(g);
  playDeal(g, 1, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 36 });
  const rLose = M.calcDealScores(g, deal2);
  assert.equal(rLose.detail.won, false);
  assert.equal(rLose.detail.unit, -60);
  assert.equal(rLose.scores[a], -180);
  assert.equal(rLose.scores[b], 60);
  assert.equal(Object.values(rLose.scores).reduce((s, v) => s + v, 0), 0);
});

test('Official FFT: 5-player with partner (2:1) vs solo (4:1) and 3-player (2:1)', () => {
  // 5-player with partner: Prise (x1), 1 oudler (target 51), 56 pts -> unit = 30
  // Taker +60, Partner +30, 3 Defenders -30 each (sum = 0)
  const g5 = makeGame(5);
  const [a, b, c, d, e] = g5.players.map((p) => p.id);
  playDeal(g5, 0, { taker: 0, partner: 1, bid: 'prise', oudlers: 1, takerPoints: 56 });
  const rPartner = M.calcDealScores(g5, g5.deals[0]);
  assert.equal(rPartner.scores[a], 60);
  assert.equal(rPartner.scores[b], 30);
  assert.equal(rPartner.scores[c], -30);
  assert.equal(rPartner.scores[d], -30);
  assert.equal(rPartner.scores[e], -30);
  assert.equal(Object.values(rPartner.scores).reduce((s, v) => s + v, 0), 0);

  // 5-player Solo: Taker vs 4 Defenders -> Taker +120, 4 Defenders -30 each
  M.appendDeal(g5);
  playDeal(g5, 1, { taker: 0, alone: true, bid: 'prise', oudlers: 1, takerPoints: 56 });
  const rSolo = M.calcDealScores(g5, g5.deals[1]);
  assert.equal(rSolo.scores[a], 120);
  assert.equal(rSolo.scores[b], -30);
  assert.equal(Object.values(rSolo.scores).reduce((s, v) => s + v, 0), 0);

  // 3-player: Taker vs 2 Defenders -> Taker +60, 2 Defenders -30 each
  const g3 = makeGame(3);
  playDeal(g3, 0, { taker: 0, bid: 'prise', oudlers: 1, takerPoints: 56 });
  const r3 = M.calcDealScores(g3, g3.deals[0]);
  assert.equal(r3.scores[g3.players[0].id], 60);
  assert.equal(r3.scores[g3.players[1].id], -30);
  assert.equal(r3.scores[g3.players[2].id], -30);
});

test('Official FFT half-point rule: half-point always favors the winning side', () => {
  // 2 oudlers -> target 41
  // 41.5 pts -> Attack wins, rounded UP to 42 -> margin +1 (not +0.5)
  const mWin = M.dealMargin({ oudlers: 2, takerPoints: 41.5 });
  assert.equal(mWin.won, true);
  assert.equal(mWin.diff, 1);

  // 40.5 pts -> Attack loses, rounded DOWN to 40 -> margin -1 (down by 1)
  const mLose = M.dealMargin({ oudlers: 2, takerPoints: 40.5 });
  assert.equal(mLose.won, false);
  assert.equal(mLose.diff, 1);

  // Exact target 41.0 -> Attack wins by 0 -> unit = base * mult
  const mExact = M.dealMargin({ oudlers: 2, takerPoints: 41 });
  assert.equal(mExact.won, true);
  assert.equal(mExact.diff, 0);
});

test('Official FFT bonuses: Petit au bout, Poignée, Chelem, and Misère', () => {
  const g = makeGame(4);
  const [a, b, c, d] = g.players.map((p) => p.id);

  // Petit au bout by Defense while Attack wins Garde (x2), 2 oudlers, 46 pts:
  // contract = +(25 + 5) * 2 = +60; petit = -10 * 2 = -20; poignee simple = +20 (to winner = Attack)
  // unit = 60 - 20 + 20 = +60 -> Taker +180, Def -60
  playDeal(g, 0, {
    taker: 0,
    bid: 'garde',
    oudlers: 2,
    takerPoints: 46,
    petit: 'defense',
    poignee: 'simple',
  });
  const r1 = M.calcDealScores(g, g.deals[0]);
  assert.equal(r1.detail.unit, 60);
  assert.equal(r1.scores[a], 180);
  assert.equal(r1.scores[b], -60);

  // Poignée when Attack LOSES goes to Defense (the deal winner)!
  // Garde (x2), 2 oudlers, 36 pts -> contract = -(25+5)*2 = -60; poignee double = -30 -> unit = -90
  M.appendDeal(g);
  playDeal(g, 1, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 36, poignee: 'double' });
  const r2 = M.calcDealScores(g, g.deals[1]);
  assert.equal(r2.detail.unit, -90);
  assert.equal(r2.scores[a], -270);
  assert.equal(r2.scores[b], 90);

  // Chelem announced made (+400) & announced failed (-200)
  M.appendDeal(g);
  playDeal(g, 2, { taker: 0, bid: 'garde_sans', oudlers: 3, takerPoints: 91, chelem: 'announced_made' });
  // (25 + 55) * 4 + 400 = 320 + 400 = 720
  assert.equal(M.calcDealScores(g, g.deals[2]).detail.unit, 720);

  M.appendDeal(g);
  playDeal(g, 3, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 41, chelem: 'announced_failed' });
  // Made contract (25+0)*2 = +50, failed announced chelem -200 -> unit = -150
  assert.equal(M.calcDealScores(g, g.deals[3]).detail.unit, -150);

  // Misère house rule is OFF by default (not an official FFT rule)
  M.appendDeal(g);
  playDeal(g, 4, { taker: 0, bid: 'prise', oudlers: 2, takerPoints: 41, misere: [1] });
  const r5Off = M.calcDealScores(g, g.deals[4]);
  assert.equal(r5Off.scores[a], 75);
  assert.equal(r5Off.scores[b], -25);

  // When showMisere is enabled, Misère adds +10 from every other active player (zero-sum!)
  g.cfg.showMisere = true;
  // Contract: a +75, b/c/d -25; Misère by b: b +30, a/c/d -10 -> a +65, b +5, c -35, d -35
  const r5 = M.calcDealScores(g, g.deals[4]);
  assert.equal(r5.scores[a], 65);
  assert.equal(r5.scores[b], 5);
  assert.equal(r5.scores[c], -35);
  assert.equal(r5.scores[d], -35);
  assert.equal(Object.values(r5.scores).reduce((s, v) => s + v, 0), 0);
});

/* ----------------------------------------------------- Belote-Style Scoring */

test('Belote-style scoring: Attack earns points × mult + bonuses, Defense earns rest; failure gives Defense all 91', () => {
  const g = makeGame(5, { mode: 'belote', beloteSplit: 'role', beloteFailMult: true });
  const [a, b, c, d, e] = g.players.map((p) => p.id);

  // Win: Garde (x2), 2 oudlers (target 41), 47 pts -> Attack pool = 47*2 = 94, Def = 91-47 = 44
  // Role split (5p with partner): Taker = 94*2 = 188, Partner = 94, each Def = 44
  playDeal(g, 0, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 47 });
  const rRole = M.calcDealScores(g, g.deals[0]);
  assert.equal(rRole.scores[a], 188);
  assert.equal(rRole.scores[b], 94);
  assert.equal(rRole.scores[c], 44);
  assert.equal(rRole.scores[d], 44);
  assert.equal(rRole.scores[e], 44);

  // Loss (chute): Garde (x2), 2 oudlers, 36 pts -> Attack gets 0, Defense gets 91*2 = 182 each
  M.appendDeal(g);
  playDeal(g, 1, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 36 });
  const rFail = M.calcDealScores(g, g.deals[1]);
  assert.equal(rFail.scores[a], 0);
  assert.equal(rFail.scores[b], 0);
  assert.equal(rFail.scores[c], 182);

  // beloteFailMult = false -> Defense gets flat 91 on chute
  const rFailNoMult = M.calcDealScores(g, g.deals[1], { ...g.cfg, beloteFailMult: false });
  assert.equal(rFailNoMult.scores[c], 91);

  // Pool split: Attack pool divided 2/3 & 1/3, Defense divided by 3
  const rPool = M.calcDealScores(g, g.deals[0], { ...g.cfg, beloteSplit: 'pool' });
  assert.equal(rPool.scores[a], Math.round((94 * 2) / 3));
  assert.equal(rPool.scores[b], Math.round(94 / 3));
  assert.equal(rPool.scores[c], Math.round(44 / 3));

  // Flat split: everyone on team receives team total
  const rFlat = M.calcDealScores(g, g.deals[0], { ...g.cfg, beloteSplit: 'flat' });
  assert.equal(rFlat.scores[a], 94);
  assert.equal(rFlat.scores[b], 94);
  assert.equal(rFlat.scores[c], 44);
});

/* ----------------------------------------------------- Ultra-Simplified Scoring */

test('Ultra-Simplified scoring: optimal proxy, zero-sum twin, user classic baseline, and solo scaling', () => {
  const g5 = makeGame(5, { mode: 'simple', ...M.SIMPLE_PRESETS.optimal });
  const [a, b, c] = g5.players.map((p) => p.id);

  // Optimal proxy (T +3/-2, P +2/-1, D 0/+1, scaled by contract x2 for Garde):
  playDeal(g5, 0, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 47 });
  const optWin = M.calcDealScores(g5, g5.deals[0]);
  assert.equal(optWin.scores[a], 6);
  assert.equal(optWin.scores[b], 4);
  assert.equal(optWin.scores[c], 0);

  // Optimal proxy on loss:
  M.appendDeal(g5);
  playDeal(g5, 1, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 36 });
  const optLose = M.calcDealScores(g5, g5.deals[1]);
  assert.equal(optLose.scores[a], -4);
  assert.equal(optLose.scores[b], -2);
  assert.equal(optLose.scores[c], 2);

  // Zero-sum twin (T ±2, P ±1, D ∓1 × contract) sums strictly to 0!
  const zsWin = M.calcDealScores(g5, g5.deals[0], { ...g5.cfg, ...M.SIMPLE_PRESETS.zerosum });
  assert.equal(zsWin.scores[a], 4);
  assert.equal(zsWin.scores[b], 2);
  assert.equal(zsWin.scores[c], -2);
  assert.equal(Object.values(zsWin.scores).reduce((s, v) => s + v, 0), 0);

  // Classic baseline (T +2/-2, P +1/-1, D 0/+1, flat — ignores contract multiplier)
  const clWin = M.calcDealScores(g5, g5.deals[0], { ...g5.cfg, ...M.SIMPLE_PRESETS.classic });
  assert.equal(clWin.scores[a], 2);
  assert.equal(clWin.scores[b], 1);
  assert.equal(clWin.scores[c], 0);
  const clLose = M.calcDealScores(g5, g5.deals[1], { ...g5.cfg, ...M.SIMPLE_PRESETS.classic });
  assert.equal(clLose.scores[a], -2);
  assert.equal(clLose.scores[b], -1);
  assert.equal(clLose.scores[c], 1);

  // 4-player Solo scaling: with 3 defenders, optimal scales Taker to +(D+1)/-D = +4/-3 × mult!
  const g4 = makeGame(4, { mode: 'simple', ...M.SIMPLE_PRESETS.optimal });
  playDeal(g4, 0, { taker: 0, bid: 'prise', attackWon: true, oudlers: null, takerPoints: null });
  const r4Win = M.calcDealScores(g4, g4.deals[0]);
  assert.equal(r4Win.scores[g4.players[0].id], 4);
  assert.equal(r4Win.scores[g4.players[1].id], 0);
});

test('Live mid-game scoring methodology switching recomputes all recorded deals from atomic data', () => {
  const g = makeGame(5, { mode: 'official' });
  playDeal(g, 0, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 47 });
  M.appendDeal(g);
  playDeal(g, 1, { taker: 2, partner: 3, bid: 'prise', oudlers: 1, takerPoints: 45 });

  const offTotals = M.totals(g);
  assert.equal(Object.values(offTotals).reduce((s, v) => s + v, 0), 0);

  // Switch live to Belote
  g.cfg.mode = 'belote';
  const belTotals = M.totals(g);
  assert.ok(Object.values(belTotals).every((v) => v >= 0));
  assert.notDeepEqual(belTotals, offTotals);

  // Switch live to Ultra-Simplified
  g.cfg.mode = 'simple';
  const simpTotals = M.totals(g);
  assert.notDeepEqual(simpTotals, belTotals);

  // Switch back to Official -> exact original totals restored without any loss!
  g.cfg.mode = 'official';
  assert.deepEqual(M.totals(g), offTotals);
});

/* ----------------------------------------------------- Table & Mid-Game Edits */

test('Passed deals score 0 for everyone and advance cleanly', () => {
  const g = makeGame(4);
  playDeal(g, 0, { passed: true });
  const res = M.calcDealScores(g, g.deals[0]);
  assert.equal(res.detail.passed, true);
  assert.deepEqual(Object.values(res.scores), [0, 0, 0, 0]);
});

test('6-player table with autoMort rotates the sitting-out dealer each deal', () => {
  const g = makeGame(6, { autoMort: true }, { targetDeals: 3 });
  assert.equal(g.deals.length, 3);
  assert.equal(M.activePlayerIds(g, g.deals[0]).length, 5);
  assert.equal(g.deals[0].entries[g.deals[0].dealerId].out, true);
  assert.equal(g.deals[1].entries[g.deals[1].dealerId].out, true);
  assert.notEqual(g.deals[0].dealerId, g.deals[1].dealerId);
});

test('Mid-game player add, withdraw, restore, remove, and reorder maintain consistency', () => {
  const g = makeGame(4, {}, { targetDeals: 2 });
  playDeal(g, 0, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 47 });

  // Add late arrival
  const added = M.addPlayer(g, 'Eva', { carryIn: 10 });
  assert.equal(g.players.length, 5);
  assert.equal(g.deals[0].entries[added.id].out, true, 'absent on past completed deals');
  assert.equal(g.deals[1].entries[added.id].out, false, 'dealt into upcoming deals');
  assert.equal(M.totals(g)[added.id], 10);

  // Withdraw and restore
  M.setWithdrawn(g, added.id, true);
  assert.equal(g.deals[1].entries[added.id].out, true);
  M.setWithdrawn(g, added.id, false);
  assert.equal(g.deals[1].entries[added.id].out, false);

  // Reorder seats updates order cleanly
  const firstId = g.players[0].id;
  M.movePlayer(g, 0, 2);
  assert.equal(g.players[2].id, firstId);

  // Remove player cleans up entries cleanly
  assert.equal(M.removePlayer(g, added.id), true);
  assert.equal(g.players.length, 4);
  assert.equal(g.deals[0].entries[added.id], undefined);
});

test('Deal management: insert, skip, unskip, delete, and dealer lock', () => {
  const g = makeGame(4, {}, { targetDeals: 2 });
  M.insertDeal(g, 1);
  assert.equal(g.deals.length, 3);

  assert.equal(M.toggleSkip(g, 1), true);
  assert.equal(g.deals[1].phase, M.PHASE.SKIPPED);
  assert.equal(M.toggleSkip(g, 1), true);
  assert.equal(g.deals[1].phase, M.PHASE.PENDING);

  // Lock dealer on deal 0 and ensure dealer rotation cascades from it
  const thirdId = g.players[2].id;
  M.setDealer(g, 0, thirdId);
  assert.equal(g.deals[0].dealerLocked, true);
  assert.equal(g.deals[0].dealerId, thirdId);
  assert.equal(g.deals[1].dealerId, g.players[3].id);

  assert.equal(M.removeDeal(g, 2), true);
  assert.equal(g.deals.length, 2);
});

test('sanitizeGame rejects malformed payloads, future schema versions, and prototype pollution', () => {
  assert.equal(M.sanitizeGame(null), null);
  assert.equal(M.sanitizeGame({ v: 999, players: [] }), null);

  const g = makeGame(4);
  const raw = JSON.parse(JSON.stringify(g));
  raw.cfg.mode = 'invalid_mode';
  raw.cfg.baseContract = 999999;
  raw.deals[0].takerPoints = 150;
  raw.deals[0].oudlers = 9;
  raw.deals[0].entries.__proto__ = { polluted: true };

  const clean = M.sanitizeGame(raw);
  assert.equal(clean.cfg.mode, 'official');
  assert.equal(clean.cfg.baseContract, 200);
  assert.equal(clean.deals[0].takerPoints, 91);
  assert.equal(clean.deals[0].oudlers, null);
  assert.equal(({}).polluted, undefined);
});

test('Default visibility options match official FFT rules and legacy games sanitize cleanly', () => {
  const cfg = M.defaultConfig();
  assert.equal(cfg.showCalledKing, false);
  assert.equal(cfg.showPoignee, true); // Official FFT rule (Article 15)
  assert.equal(cfg.showChelem, true); // Official FFT rule
  assert.equal(cfg.showPetitChelem, false); // House variant
  assert.equal(cfg.showMisere, false); // Not an official FFT rule

  const legacy = JSON.parse(JSON.stringify(makeGame(5)));
  delete legacy.cfg.showCalledKing;
  delete legacy.cfg.showPoignee;
  delete legacy.cfg.showChelem;
  delete legacy.cfg.showPetitChelem;
  delete legacy.cfg.showMisere;
  delete legacy.cfg.petitChelemAnnounced;
  const clean = M.sanitizeGame(legacy);
  assert.equal(clean.cfg.showCalledKing, false);
  assert.equal(clean.cfg.showPoignee, true);
  assert.equal(clean.cfg.showChelem, true);
  assert.equal(clean.cfg.showPetitChelem, false);
  assert.equal(clean.cfg.showMisere, false);
  assert.equal(clean.cfg.petitChelemAnnounced, 200);
});

test('availableChelems restricts choices strictly to what is technically possible', () => {
  const defCfg = M.defaultConfig(); // showChelem: true, showPetitChelem: false
  // Unset points, passed deal, or disabled rules -> hidden completely
  assert.deepEqual(M.availableChelems({ takerPoints: null, oudlers: 2, passed: false }, defCfg), []);
  assert.deepEqual(M.availableChelems({ takerPoints: 91, oudlers: 3, passed: true }, defCfg), []);
  assert.deepEqual(
    M.availableChelems({ takerPoints: 91, oudlers: 3, passed: false }, { ...defCfg, showChelem: false }),
    []
  );

  // Default (Grand Chelem only):
  // - 91 pts: ONLY made slams (never failed, never defense slam)
  assert.deepEqual(
    M.availableChelems({ takerPoints: 91, oudlers: 3, passed: false }, defCfg),
    ['none', 'announced_made', 'unannounced_made']
  );
  // - 47 pts (< 91, > 0): ONLY announced_failed (never made, never defense slam)
  assert.deepEqual(
    M.availableChelems({ takerPoints: 47, oudlers: 2, passed: false }, defCfg),
    ['none', 'announced_failed']
  );
  // - 0 pts (Defense took all 91): announced_failed + defense_made (never Attack made)
  assert.deepEqual(
    M.availableChelems({ takerPoints: 0, oudlers: 0, passed: false }, defCfg),
    ['none', 'announced_failed', 'defense_made']
  );

  // Grand + Petit Chelem both enabled:
  const bothCfg = { ...defCfg, showChelem: true, showPetitChelem: true };
  // - 91 pts: Grand Chelem made only (not Petit Chelem)
  assert.deepEqual(
    M.availableChelems({ takerPoints: 91, oudlers: 3, passed: false }, bothCfg),
    ['none', 'announced_made', 'unannounced_made']
  );
  // - 80 pts won: Grand failed + Petit made (announced/unannounced) + Petit failed
  assert.deepEqual(
    M.availableChelems({ takerPoints: 80, oudlers: 2, passed: false }, bothCfg),
    ['none', 'announced_failed', 'petit_announced_made', 'petit_unannounced_made', 'petit_announced_failed']
  );
  // - 80 pts with oudlers unset (>= 56 guarantees win): Petit made still offered immediately
  assert.deepEqual(
    M.availableChelems({ takerPoints: 80, oudlers: null, passed: false }, bothCfg),
    ['none', 'announced_failed', 'petit_announced_made', 'petit_unannounced_made', 'petit_announced_failed']
  );
  // - 35 pts lost: NO Petit made (only failed choices)
  assert.deepEqual(
    M.availableChelems({ takerPoints: 35, oudlers: 2, passed: false }, bothCfg),
    ['none', 'announced_failed', 'petit_announced_failed']
  );
  // - 0 pts: Grand failed + defense_made + Petit failed
  assert.deepEqual(
    M.availableChelems({ takerPoints: 0, oudlers: 0, passed: false }, bothCfg),
    ['none', 'announced_failed', 'defense_made', 'petit_announced_failed']
  );

  // Petit Chelem ONLY (Grand Chelem hidden):
  const petitOnly = { ...defCfg, showChelem: false, showPetitChelem: true };
  assert.deepEqual(M.availableChelems({ takerPoints: 91, oudlers: 3, passed: false }, petitOnly), []);
  assert.deepEqual(
    M.availableChelems({ takerPoints: 80, oudlers: 2, passed: false }, petitOnly),
    ['none', 'petit_announced_made', 'petit_unannounced_made', 'petit_announced_failed']
  );
});

test('Petit Chelem scoring and visibility toggles gate Poignée, Chelem, Petit Chelem, and Misère', () => {
  const g = makeGame(4, { showPetitChelem: true });
  // Garde (x2), 2 oudlers (41), 81 pts -> contract = (25+40)*2 = +130
  playDeal(g, 0, { taker: 0, bid: 'garde', oudlers: 2, takerPoints: 81, chelem: 'petit_announced_made' });
  assert.equal(M.calcDealScores(g, g.deals[0]).detail.unit, 130 + 200);

  g.deals[0].chelem = 'petit_unannounced_made';
  assert.equal(M.calcDealScores(g, g.deals[0]).detail.unit, 130 + 100);

  g.deals[0].chelem = 'petit_announced_failed';
  assert.equal(M.calcDealScores(g, g.deals[0]).detail.unit, 130 - 100);

  // Hiding Petit Chelem zeroes its score cleanly
  g.cfg.showPetitChelem = false;
  assert.equal(M.calcDealScores(g, g.deals[0]).detail.unit, 130);

  // Hiding Poignée and Grand Chelem zeroes their scores cleanly
  M.appendDeal(g);
  playDeal(g, 1, { taker: 0, bid: 'garde', oudlers: 3, takerPoints: 91, poignee: 'double', chelem: 'announced_made' });
  // Contract = (25 + 55) * 2 = 160; double poignee = +30; chelem = +400 -> 590
  assert.equal(M.calcDealScores(g, g.deals[1]).detail.unit, 590);
  g.cfg.showPoignee = false;
  assert.equal(M.calcDealScores(g, g.deals[1]).detail.unit, 560);
  g.cfg.showChelem = false;
  assert.equal(M.calcDealScores(g, g.deals[1]).detail.unit, 160);
});

test('5-player Garde failed by 5 with Petit au bout Defense scores exact FFT -160 / -80 / +80 and reopened deals stay consistent', () => {
  const g = makeGame(5);
  const [m, j, l, c, e] = g.players.map((p) => p.id);
  // Garde (x2), 1 oudler (target 51), 46 pts (-5) + Petit au bout Defense (-10*2 = -20)
  // unit = -(25 + 5)*2 - 20 = -80 -> Taker -160, Partner -80, 3 Defenders +80 each
  playDeal(g, 0, { taker: 4, partner: 2, bid: 'garde', oudlers: 1, takerPoints: 46, petit: 'defense' });
  const r = M.calcDealScores(g, g.deals[0]);
  assert.equal(r.detail.contractScore, -60);
  assert.equal(r.detail.petitPts, -20);
  assert.equal(r.detail.unit, -80);
  assert.equal(r.scores[e], -160);
  assert.equal(r.scores[l], -80);
  assert.equal(r.scores[m], 80);
  assert.equal(r.scores[j], 80);
  assert.equal(r.scores[c], 80);

  // Reopening a recorded deal keeps standings, progress, and takerStats in sync
  g.deals[0].phase = M.PHASE.RESULT;
  assert.equal(M.dealCounts(g.deals[0]), true);
  assert.equal(M.progress(g).done, 1);
  assert.equal(M.takerStats(g, e).taken, 1);
  assert.equal(M.takerStats(g, e).won, 0);
  assert.equal(M.standings(g).find((row) => row.id === e).score, -160);
});

test('5-player failed Garde with Defense Petit au bout scores exactly -160 / -80 / +80 and reopened deals stay consistent across standings, stats, and progress', () => {
  const g = makeGame(5);
  const [a, b, c, d, e] = g.players.map((p) => p.id);
  // Garde (x2), 1 oudler (target 51), 46 pts (-5), Petit au bout by Defense (-10*2=-20)
  // unit = -(25+5)*2 - 20 = -80 -> Taker -160, Partner -80, 3 Defenders +80 each
  playDeal(g, 0, { taker: 4, partner: 2, bid: 'garde', oudlers: 1, takerPoints: 46, petit: 'defense' });
  const r = M.calcDealScores(g, g.deals[0]);
  assert.equal(r.detail.unit, -80);
  assert.equal(r.scores[e], -160);
  assert.equal(r.scores[c], -80);
  assert.equal(r.scores[a], 80);
  assert.equal(r.scores[b], 80);
  assert.equal(r.scores[d], 80);
  assert.equal(Object.values(r.scores).reduce((s, x) => s + x, 0), 0);

  // Reopen Deal 1 for editing (recorded stays true, phase = RESULT)
  g.deals[0].phase = M.PHASE.RESULT;
  assert.equal(M.dealCounts(g.deals[0]), true);
  assert.equal(M.progress(g).done, 1);
  assert.equal(M.takerStats(g, e).taken, 1);
  assert.equal(M.standings(g).find((row) => row.id === e).score, -160);
});

test('Flexible Misère supports Misère d’atouts, Misère de têtes, custom amounts (10/20), and per_opponent vs flat payout', () => {
  const g = makeGame(5, {
    showMisere: true,
    misereMode: 'per_opponent',
    misereBonus: 20,
    misereTetesBonus: 10,
  });
  const [a, b, c, d, e] = g.players.map((p) => p.id);
  // Garde (x2), 2 oudlers (41), 60.5 pts (+20) -> unit = 90 -> a +180, b +90, c/d/e -90
  playDeal(g, 0, { taker: 0, partner: 1, bid: 'garde', oudlers: 2, takerPoints: 60.5 });
  g.deals[0].entries[c].misere = true; // +20 per opponent -> c +80, others -20
  g.deals[0].entries[c].misereTetes = true; // +10 per opponent -> c +40, others -10

  // 1. Per-opponent (zero-sum): total Misère for c = +120, each other -30
  const rZeroSum = M.calcDealScores(g, g.deals[0]);
  assert.equal(rZeroSum.scores[a], 180 - 30);
  assert.equal(rZeroSum.scores[b], 90 - 30);
  assert.equal(rZeroSum.scores[c], -90 + 120);
  assert.equal(rZeroSum.scores[d], -90 - 30);
  assert.equal(rZeroSum.scores[e], -90 - 30);
  assert.equal(Object.values(rZeroSum.scores).reduce((s, x) => s + x, 0), 0);

  // 2. Flat payout: c gets exactly +20 + +10 = +30, other players untouched!
  g.cfg.misereMode = 'flat';
  const rFlat = M.calcDealScores(g, g.deals[0]);
  assert.equal(rFlat.scores[a], 180);
  assert.equal(rFlat.scores[b], 90);
  assert.equal(rFlat.scores[c], -90 + 30);
  assert.equal(rFlat.scores[d], -90);
  assert.equal(rFlat.scores[e], -90);

  // 3. Disabling Misère de têtes (0) keeps only Misère d'atouts (+20 flat)
  g.cfg.misereTetesBonus = 0;
  const rOnlyAtouts = M.calcDealScores(g, g.deals[0]);
  assert.equal(rOnlyAtouts.scores[c], -90 + 20);
});
