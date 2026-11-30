import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOTAL_DECK_CARDS,
  TOTAL_DECK_POINTS,
  analyzeImageQuality,
  buildTarotVisionPrompt,
  checkSinglePile,
  crossCheckPiles,
  emptyPile,
  normalizePile,
  parseScanOutput,
  pileSummary,
} from '../src/scanner.js';

/** Generate a synthetic RGBA canvas buffer (dark baize table with sharp white cards drawn on it). */
function makeSyntheticTable({ width = 200, height = 150, bg = [24, 52, 36], cards = [] } = {}) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  for (const [x0, y0, w, h] of cards) {
    for (let y = y0; y < Math.min(height, y0 + h); y += 1) {
      for (let x = x0; x < Math.min(width, x0 + w); x += 1) {
        const idx = (y * width + x) * 4;
        // Crisp border & inner pip contrast so Laplacian sharpness is realistic
        const isPip = (x - x0) % 4 === 1 && (y - y0) % 4 === 1;
        const c = isPip ? 40 : 230;
        rgba[idx] = c;
        rgba[idx + 1] = c;
        rgba[idx + 2] = c - 6;
        rgba[idx + 3] = 255;
      }
    }
  }
  return rgba;
}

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

  // Add one low card -> 40.5 pts
  const half = pileSummary({ oudlers: ['21', 'excuse'], kings: 2, queens: 1, knights: 1, jacks: 1, lowCards: 30 });
  assert.equal(half.points, 40.5);
  assert.equal(half.complementPoints, 50.5);
});

test('Stage-1 quality gate rejects low-res, dark, glared, and blurry photos immediately', () => {
  // 1. Low resolution
  const tiny = makeSyntheticTable({ width: 40, height: 30 });
  const qLowRes = analyzeImageQuality({ rgba: tiny, width: 40, height: 30, origWidth: 200, origHeight: 150 });
  assert.equal(qLowRes.level, 'poor');
  assert.ok(qLowRes.issues.some((i) => i.code === 'low_res'));

  // 2. Pitch dark & featureless (dark + blurry + no cards)
  const dark = makeSyntheticTable({ width: 120, height: 90, bg: [8, 8, 8], cards: [] });
  const qDark = analyzeImageQuality({ rgba: dark, width: 120, height: 90, origWidth: 1200, origHeight: 900 });
  assert.equal(qDark.level, 'poor');
  assert.ok(qDark.issues.some((i) => i.code === 'too_dark'));
  assert.ok(qDark.issues.some((i) => i.code === 'blurry'));
  assert.ok(qDark.issues.some((i) => i.code === 'no_cards'));

  // 3. Heavy flash glare
  const glared = makeSyntheticTable({ width: 120, height: 90, bg: [252, 252, 252], cards: [] });
  const qGlare = analyzeImageQuality({ rgba: glared, width: 120, height: 90, origWidth: 1200, origHeight: 900 });
  assert.equal(qGlare.level, 'poor');
  assert.ok(qGlare.issues.some((i) => i.code === 'glare'));
});

test('Stage-1 quality gate approves a well-lit sharp table of cards and flags severe card-count mismatch', () => {
  const cards = [];
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      cards.push([12 + c * 46, 18 + r * 60, 18, 26]);
    }
  }
  const rgba = makeSyntheticTable({ width: 200, height: 140, bg: [75, 110, 88], cards });
  const qGood = analyzeImageQuality({ rgba, width: 200, height: 140, origWidth: 1200, origHeight: 840 });
  assert.equal(qGood.level, 'good');
  assert.ok(qGood.estimatedCards >= 6);

  // If the user expects 50 cards on the second pile but only ~8 bright cards are visible -> suspect warning
  const qSuspect = analyzeImageQuality({
    rgba,
    width: 200,
    height: 140,
    origWidth: 1200,
    origHeight: 840,
    expectedCards: 50,
  });
  assert.ok(qSuspect.issues.some((i) => i.code === 'card_count_suspect'));
});

test('parseScanOutput handles clean JSON, markdown fences, French keys, inferred low cards, and garbage', () => {
  const fenced = 'Here is the tally:\n```json\n{"oudlers":["21","excuse"],"kings":2,"queens":1,"knights":1,"jacks":2,"low_cards":24,"total_cards":32,"quality":"good","notes":""}\n```';
  const r1 = parseScanOutput(fenced);
  assert.equal(r1.ok, true);
  assert.equal(r1.modelQuality, 'good');
  assert.deepEqual(r1.pile.oudlers, ['21', 'excuse']);
  assert.equal(r1.pile.lowCards, 24);
  assert.equal(pileSummary(r1.pile).totalCards, 32);

  // French keys + low_cards omitted (inferred from total_cards - high)
  const french = '{"bouts":["petit"],"rois":3,"dames":2,"cavaliers":1,"valets":0,"total_cards":25,"quality":"fair"}';
  const r2 = parseScanOutput(french);
  assert.equal(r2.ok, true);
  assert.equal(r2.modelQuality, 'fair');
  assert.deepEqual(r2.pile.oudlers, ['1']);
  assert.equal(r2.pile.lowCards, 18); // 25 - (1+3+2+1+0)

  // Tolerates accidental JS line comments or trailing commas from small VLMs
  const commented = '{\n  // oudlers\n  "oudlers": ["21",],\n  "kings": 1,\n  "queens": 0,\n  "knights": 0,\n  "jacks": 0,\n  "low_cards": 10,\n}';
  const r3 = parseScanOutput(commented);
  assert.equal(r3.ok, true);
  assert.deepEqual(r3.pile.oudlers, ['21']);
  assert.equal(r3.pile.kings, 1);
  assert.equal(r3.pile.lowCards, 10);

  // Garbage rejected cleanly
  assert.equal(parseScanOutput('not json at all').ok, false);
  assert.equal(parseScanOutput('').ok, false);
  assert.equal(parseScanOutput('{broken').ok, false);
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

  // Duplicate oudler (both piles claim Excuse) + missing 1 -> low confidence
  const badOudler = crossCheckPiles(
    { ...attack, oudlers: ['21', 'excuse'] },
    defense
  );
  assert.equal(badOudler.verified, false);
  assert.equal(badOudler.confidence, 'low');
  assert.deepEqual(badOudler.duplicateOudlers, ['excuse']);
  assert.deepEqual(badOudler.missingOudlers, ['1']);

  // Off by 1 low card (77 cards, 90.5 pts, all 3 oudlers accounted for) -> medium confidence
  const offByOne = crossCheckPiles(attack, { ...defense, lowCards: 26 });
  assert.equal(offByOne.verified, false);
  assert.equal(offByOne.confidence, 'medium');
  assert.ok(offByOne.discrepancies.some((d) => d.code === 'cards' && d.diff === -1));
  assert.ok(offByOne.discrepancies.some((d) => d.code === 'points' && d.diff === -0.5));
});

test('checkSinglePile enforces trick multiples (with or without dog) and expected card counts', () => {
  // 4-player game (dog = 6): 30 cards = 6 tricks + 6 dog -> valid!
  const p30 = { ...emptyPile(), lowCards: 30 };
  assert.equal(checkSinglePile(p30, { activePlayers: 4 }).ok, true);

  // 4-player game: 31 cards is neither 4k nor 4k+6 -> trick_multiple warning!
  const p31 = { ...emptyPile(), lowCards: 31 };
  const w31 = checkSinglePile(p31, { activePlayers: 4 });
  assert.equal(w31.ok, false);
  assert.ok(w31.warnings.some((w) => w.code === 'trick_multiple'));

  // Second pile with known expectedCards = 48: 46 triggers expected_mismatch
  const p46 = { ...emptyPile(), lowCards: 46 };
  const wExp = checkSinglePile(p46, { activePlayers: 4, expectedCards: 48 });
  assert.equal(wExp.ok, false);
  assert.ok(wExp.warnings.some((w) => w.code === 'expected_mismatch' && w.diff === -2));

  // Prompt builder embeds expected card count when provided
  assert.ok(buildTarotVisionPrompt(36).includes('36'));
  assert.ok(!buildTarotVisionPrompt(null).includes('approximately'));
});
