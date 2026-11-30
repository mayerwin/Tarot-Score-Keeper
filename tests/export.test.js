import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../src/model.js';
import { setLanguage } from '../src/i18n.js';
import { csvField, exportFilename, gameToCsv, gameToJson, gameToRows, gameToSummaryRows, toCsv } from '../src/export.js';

setLanguage('en');

function smallGame() {
  const game = M.createGame({
    name: 'Soirée du 24',
    players: [{ name: 'Ana' }, { name: 'Ben' }, { name: 'Cleo' }, { name: 'Dan' }],
    targetDeals: 2,
  });
  const [ana, ben] = game.players.map((p) => p.id);
  const d0 = game.deals[0];
  d0.takerId = ana;
  d0.bid = 'garde';
  d0.oudlers = 2;
  d0.takerPoints = 46; // target 41 -> +5 -> (25+5)*2 = 60 -> Ana +180, others -60
  d0.petit = 'attack'; // +10*2 = +20 -> unit = 80 -> Ana +240, others -80
  d0.entries[ben].adj = -3; // Ben = -83
  d0.phase = M.PHASE.DONE;
  d0.recorded = true;
  return game;
}

test('csvField quotes only what needs quoting', () => {
  assert.equal(csvField('Ana'), 'Ana');
  assert.equal(csvField(12), '12');
  assert.equal(csvField(null), '');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField('line\nbreak'), '"line\nbreak"');
});

test('csvField defuses spreadsheet formula injection', () => {
  assert.equal(csvField('=1+1'), "'=1+1");
  assert.equal(csvField('+x'), "'+x");
  assert.equal(csvField('-x'), "'-x");
  assert.equal(csvField('@x'), "'@x");
  assert.equal(csvField('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvField('   =1+1'), "'   =1+1");
  assert.equal(csvField('\t=1+1'), "'\t=1+1");
});

test('csvField leaves negative numbers importable as numbers', () => {
  assert.equal(csvField(-80), '-80');
  assert.equal(csvField('-80'), '-80');
  assert.equal(csvField(-8.5), '-8.5');
  assert.equal(csvField(0), '0');
  assert.equal(csvField('+5'), "'+5");
});

test('csvField will not let a crafted name break the row structure', () => {
  assert.equal(csvField('5\r\n'), '"5\r\n"');
  assert.equal(csvField('5\n6'), '"5\n6"');
  assert.equal(csvField(' 5 '), ' 5 ');
  assert.equal(toCsv([['a', '5\r\n', 'b'], ['c', 'd', 'e']]).split('\r\n').length, 3);
});

test('a CSV export of negative scores contains bare numbers', () => {
  const game = smallGame();
  const csv = gameToCsv(game);
  assert.ok(csv.includes(',-83,'), 'Ben -83 points cell should stay a bare number');
  assert.ok(csv.includes(',-80,'), 'defense -80 cells should stay bare numbers');
});

test('toCsv joins with CRLF as the format requires', () => {
  assert.equal(toCsv([['a', 'b'], [1, 2]]), 'a,b\r\n1,2');
});

test('the long export has one row per player per deal with Tarot metadata', () => {
  const game = smallGame();
  const rows = gameToRows(game);
  assert.equal(rows.length, 1 + game.deals.length * game.players.length);

  const header = rows[0];
  const playerAt = header.indexOf('Player');
  const roleAt = header.indexOf('role');
  const pointsAt = header.indexOf('points');
  const runningAt = header.indexOf('running');

  const played = rows.slice(1, 5);
  const anaRow = played.find((r) => r[playerAt] === 'Ana');
  assert.equal(anaRow[roleAt], 'taker');
  assert.equal(anaRow[pointsAt], 240);
  assert.equal(anaRow[runningAt], 240);

  const benRow = played.find((r) => r[playerAt] === 'Ben');
  assert.equal(benRow[roleAt], 'defense');
  assert.equal(benRow[pointsAt], -83);

  const pending = rows.slice(5);
  for (const row of pending) {
    assert.equal(row[pointsAt], '', 'unplayed deal has blank points');
    assert.equal(typeof row[runningAt], 'number');
  }
});

test('sat-out players are marked sat_out', () => {
  const game = smallGame();
  const dan = game.players[3].id;
  game.deals[0].entries[dan].out = true;
  const rows = gameToRows(game);
  const header = rows[0];
  const playerAt = header.indexOf('Player');
  const statusAt = header.indexOf('status');
  const roleAt = header.indexOf('role');
  const row = rows.slice(1, 5).find((r) => r[playerAt] === 'Dan');
  assert.equal(row[statusAt], 'sat_out');
  assert.equal(row[roleAt], 'sat_out');
});

test('the summary block ends with final totals', () => {
  const game = smallGame();
  const rows = gameToSummaryRows(game);
  assert.deepEqual(rows[0], ['deal', 'contract', 'Ana', 'Ben', 'Cleo', 'Dan']);
  const last = rows[rows.length - 1];
  assert.equal(last[0], 'Total');
  const totals = M.totals(game);
  assert.deepEqual(last.slice(2), game.players.map((p) => totals[p.id]));
});

test('gameToCsv contains both blocks and ends with CRLF', () => {
  const csv = gameToCsv(smallGame());
  assert.ok(csv.includes('deal,status,dealer'));
  assert.ok(csv.includes('Total'));
  assert.ok(csv.endsWith('\r\n'));
});

test('gameToJson is valid, complete, and self-describing for Le Tarot', () => {
  const game = smallGame();
  const parsed = JSON.parse(gameToJson(game));
  assert.equal(parsed.app, 'Le Tarot');
  assert.equal(parsed.game.name, 'Soirée du 24');
  assert.equal(parsed.game.scoring.mode, 'official');
  assert.equal(parsed.players.length, 4);
  assert.equal(parsed.deals.length, 2);
  assert.equal(parsed.deals[0].status, 'played');
  assert.equal(parsed.deals[0].contract, 'garde');
  assert.equal(parsed.deals[0].oudlers, 2);
  assert.equal(parsed.deals[0].takerPoints, 46);
  assert.equal(parsed.deals[0].petit, 'attack');
  assert.equal(parsed.deals[1].status, 'pending');
  assert.equal(parsed.deals[1].results[0].points, null);

  const totals = M.totals(game);
  for (const row of parsed.players) {
    const player = game.players.find((p) => p.name === row.name);
    assert.equal(row.total, totals[player.id]);
  }
});

test('exportFilename folds accents and defaults to tarot', () => {
  const game = smallGame();
  game.updated = Date.parse('2026-03-09T21:15:00Z');
  assert.equal(exportFilename(game, 'csv'), 'soiree-du-24-2026-03-09.csv');

  game.name = '  ***  ';
  assert.equal(exportFilename(game, 'json'), 'tarot-2026-03-09.json');

  game.name = 'Björn & Zoé / #1';
  assert.equal(exportFilename(game, 'csv'), 'bjorn-zoe-1-2026-03-09.csv');
});
