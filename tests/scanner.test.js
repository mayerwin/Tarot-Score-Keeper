import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOTAL_DECK_CARDS,
  TOTAL_DECK_POINTS,
  checkSinglePile,
  crossCheckPiles,
  emptyPile,
  normalizePile,
  pileSummary,
} from '../src/scanner.js';

test('a full 78-card French Tarot deck sums to exactly 91.0 points', () => {
  const fullDeck = {
    oudlers: ['21', '1', 'excuse'],
    kings: 4,
    queens: 4,
    knights: 4,
    jacks: 4,
    lowCards: 59,
  };
  const sum = pileSummary(fullDeck);
  assert.equal(sum.totalCards, TOTAL_DECK_CARDS);
  assert.equal(sum.points, TOTAL_DECK_POINTS);
  assert.equal(sum.oudlerCount, 3);
  assert.equal(sum.complementCards, 0);
  assert.equal(sum.complementPoints, 0);
});

test('normalizePile parses French/English oudler aliases and clamps counts into deck bounds', () => {
  const norm = normalizePile({
    oudlers: ['Vingt-et-un', 'Le Petit', 'Fool', '21'],
    kings: 9,
    queens: -2,
    knights: 2,
    jacks: 1,
    lowCards: 100,
  });
  assert.deepEqual(norm.oudlers, ['21', '1', 'excuse']);
  assert.equal(norm.kings, 4);
  assert.equal(norm.queens, 0);
  assert.equal(norm.knights, 2);
  assert.equal(norm.jacks, 1);
  assert.equal(norm.lowCards, 59);
});

test('pileSummary computes exact half-points and complement totals', () => {
  // 2 oudlers (9) + 2 Kings (9) + 1 Queen (3.5) + 1 Knight (2.5) + 1 Jack (1.5) + 29 low (14.5) = 40.0 pts, 36 cards
  const sum = pileSummary({
    oudlers: ['21', 'excuse'],
    kings: 2,
    queens: 1,
    knights: 1,
    jacks: 1,
    lowCards: 29,
  });
  assert.equal(sum.totalCards, 36);
  assert.equal(sum.points, 40);
  assert.equal(sum.complementCards, 42);
  assert.equal(sum.complementPoints, 51);
  assert.equal(sum.complementOudlers, 1);

  const half = pileSummary({ oudlers: ['21', 'excuse'], kings: 2, queens: 1, knights: 1, jacks: 1, lowCards: 30 });
  assert.equal(half.points, 40.5);
  assert.equal(half.complementPoints, 50.5);
});

test('crossCheckPiles verifies exact 78-card / 91-point complement and pinpoints discrepancies', () => {
  const attack = { oudlers: ['21', '1'], kings: 3, queens: 2, knights: 1, jacks: 2, lowCards: 32 }; // 42 cards, 46.5 pts
  const defense = { oudlers: ['excuse'], kings: 1, queens: 2, knights: 3, jacks: 2, lowCards: 27 }; // 36 cards, 44.5 pts

  const ok = crossCheckPiles(attack, defense);
  assert.equal(ok.verified, true);
  assert.equal(ok.confidence, 'high');
  assert.equal(ok.totalCards, 78);
  assert.equal(ok.totalPoints, 91);
  assert.deepEqual(ok.discrepancies, []);

  const badOudler = crossCheckPiles({ ...attack, oudlers: ['21', 'excuse'] }, defense);
  assert.equal(badOudler.verified, false);
  assert.equal(badOudler.confidence, 'low');
  assert.deepEqual(badOudler.duplicateOudlers, ['excuse']);
  assert.deepEqual(badOudler.missingOudlers, ['1']);

  const offByOne = crossCheckPiles(attack, { ...defense, lowCards: 26 });
  assert.equal(offByOne.verified, false);
  assert.equal(offByOne.confidence, 'medium');
  assert.ok(offByOne.discrepancies.some((d) => d.code === 'cards' && d.diff === -1));
  assert.ok(offByOne.discrepancies.some((d) => d.code === 'points' && d.diff === -0.5));
});

test('checkSinglePile enforces trick multiples (with or without dog) and expected card counts', () => {
  const p30 = { ...emptyPile(), lowCards: 30 };
  assert.equal(checkSinglePile(p30, { activePlayers: 4 }).ok, true);

  const p31 = { ...emptyPile(), lowCards: 31 };
  const w31 = checkSinglePile(p31, { activePlayers: 4 });
  assert.equal(w31.ok, false);
  assert.ok(w31.warnings.some((w) => w.code === 'trick_multiple'));

  const p46 = { ...emptyPile(), lowCards: 46 };
  const wExp = checkSinglePile(p46, { activePlayers: 4, expectedCards: 48 });
  assert.equal(wExp.ok, false);
  assert.ok(wExp.warnings.some((w) => w.code === 'expected_mismatch' && w.diff === -2));
});
