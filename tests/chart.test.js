import assert from 'node:assert/strict';
import test from 'node:test';

import { axisTicks, buildSeries, scoreUnit } from '../src/chart.js';
import * as M from '../src/model.js';

/** Every gridline the axis would draw, for the range and unit given. */
function ticks(lo, hi, unit) {
  const axis = axisTicks(lo, hi, unit);
  const out = [];
  for (let v = axis.lo; v <= axis.hi + axis.step / 2; v += axis.step) out.push(v);
  return out;
}

function game(cfg = {}) {
  return M.createGame({
    name: 'T',
    players: [{ name: 'Ana' }, { name: 'Ben' }, { name: 'Cleo' }, { name: 'Dan' }],
    targetDeals: 4,
    cfg,
  });
}

function recordDeal(g, dealIndex, { takerIdx = 0, bid = 'garde', oudlers = 2, takerPoints = 46, adj = {} } = {}) {
  const deal = g.deals[dealIndex];
  deal.takerId = g.players[takerIdx].id;
  deal.bid = bid;
  deal.oudlers = oudlers;
  deal.takerPoints = takerPoints;
  for (const [idx, val] of Object.entries(adj)) {
    deal.entries[g.players[Number(idx)].id].adj = val;
  }
  deal.phase = M.PHASE.DONE;
  deal.recorded = true;
}

test('scoreUnit adapts to Official FFT large scores and Ultra-Simplified small scores', () => {
  const official = game({ mode: 'official' });
  // Garde (x2), 2 oudlers (target 41), 46 pts -> diff 5, base 25 -> unit = 60, taker +180, def -60 -> gcd = 60
  recordDeal(official, 0, { takerPoints: 46 });
  assert.equal(scoreUnit(official), 60);

  const simple = game({ mode: 'simple', ...M.SIMPLE_PRESETS.optimal });
  // 4p Solo scaling: optimal scales Taker to +(D+1) = +4 × mult (Garde x2 -> +8, Prise x1 -> +4)
  recordDeal(simple, 0, { bid: 'garde', takerPoints: 46 });
  assert.equal(scoreUnit(simple), 8);
  recordDeal(simple, 1, { bid: 'prise', takerPoints: 46 });
  assert.equal(scoreUnit(simple), 4);
});

test('an odd adjustment or carry-in pulls the scoreUnit down accordingly', () => {
  const g = game({ mode: 'official' });
  recordDeal(g, 0, { takerPoints: 46, adj: { 0: 1 } });
  assert.equal(scoreUnit(g), 1);

  const tidy = game({ mode: 'official' });
  recordDeal(tidy, 0, { takerPoints: 46 });
  tidy.players[1].carryIn = 30;
  assert.equal(scoreUnit(tidy), 30);
});

test('every gridline is a score that can be reached', () => {
  for (const unit of [1, 3, 5, 10, 20]) {
    for (const [lo, hi] of [
      [0, 47],
      [-12, 63],
      [-250, 900],
      [0, 4],
    ]) {
      for (const value of ticks(lo, hi, unit)) {
        assert.equal(value % unit || 0, 0, `${value} is not a multiple of ${unit}`);
      }
    }
  }
});

test('the axis always contains the data', () => {
  for (const [lo, hi, unit] of [
    [0, 47, 5],
    [-180, 540, 20],
    [-7, 41, 3],
    [0, 9, 1],
  ]) {
    const axis = axisTicks(lo, hi, unit);
    assert.ok(axis.lo <= lo, `${axis.lo} does not reach ${lo}`);
    assert.ok(axis.hi >= hi, `${axis.hi} does not reach ${hi}`);
  }
});

test('the step is a round number wherever one lands on the unit', () => {
  assert.deepEqual(ticks(-12, 63, 5), [-20, 0, 20, 40, 60, 80]);
  assert.deepEqual(ticks(0, 47, 5), [0, 10, 20, 30, 40, 50]);
  assert.deepEqual(ticks(0, 61, 3), [0, 15, 30, 45, 60, 75]);
});

test('the axis never draws more lines than it can fit', () => {
  for (const unit of [1, 3, 5, 10]) {
    for (let hi = 1; hi < 4000; hi = Math.ceil(hi * 1.7)) {
      assert.ok(ticks(-hi, hi, unit).length <= 6, `unit ${unit}, range ±${hi}`);
    }
  }
});

test('a game where nobody has scored still produces an axis', () => {
  assert.deepEqual(ticks(0, 0, 5), [-5, 0, 5]);
});

test('cumulative series start from carry-in, per-deal series do not, and live mode switches recompute curves', () => {
  const g = game({ mode: 'official' });
  g.players[0].carryIn = 20;
  recordDeal(g, 0, { takerIdx: 0, bid: 'garde', oudlers: 2, takerPoints: 47 });
  const expectedOff = M.calcDealScores(g, g.deals[0], g.cfg).scores[g.players[0].id];

  const cumulative = buildSeries(g, 'cumulative').series[0];
  assert.equal(cumulative.opening, 20);
  assert.equal(cumulative.values[0], 20 + expectedOff);

  const perDeal = buildSeries(g, 'deal').series[0];
  assert.equal(perDeal.values[0], expectedOff);

  // Switch live to simple mode: chart immediately reflects the new methodology
  g.cfg.mode = 'simple';
  const expectedSimple = M.calcDealScores(g, g.deals[0], g.cfg).scores[g.players[0].id];
  const perDealSimple = buildSeries(g, 'deal').series[0];
  assert.equal(perDealSimple.values[0], expectedSimple);
  assert.notEqual(expectedSimple, expectedOff);
});
