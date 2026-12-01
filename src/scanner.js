/**
 * French Tarot Card Counter & Two-Pile Verifier — pure math and deck-invariant
 * checks (78 cards, 91 points, 3 oudlers, 4 honors per rank).
 *
 * Completely DOM-free, network-free, and GPU-free so it is instant and 100%
 * safe on every mobile and desktop device.
 */

export const TOTAL_DECK_CARDS = 78;
export const TOTAL_DECK_POINTS = 91;
export const TOTAL_OUDLERS = 3;
export const TOTAL_PER_HONOR = 4;
export const TOTAL_LOW_CARDS = 59; // 78 - 3 oudlers - 16 honors (4K + 4Q + 4C + 4J)

export const OUDLER_IDS = Object.freeze(['21', '1', 'excuse']);

export const CARD_VALUES = Object.freeze({
  oudler: 4.5,
  king: 4.5,
  queen: 3.5,
  knight: 2.5,
  jack: 1.5,
  low: 0.5,
});

/** Create an empty pile tally. */
export function emptyPile() {
  return {
    oudlers: [], // subset of ['21', '1', 'excuse']
    kings: 0, // 0..4
    queens: 0, // 0..4
    knights: 0, // 0..4 (Cavaliers)
    jacks: 0, // 0..4 (Valets)
    lowCards: 0, // 0..59 (pips 1-10 & trumps 2-20)
  };
}

function clampInt(n, lo, hi) {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

/** Normalize a pile tally into valid French Tarot deck bounds. */
export function normalizePile(raw) {
  const base = emptyPile();
  if (!raw || typeof raw !== 'object') return base;

  const oudlerSet = new Set();
  if (Array.isArray(raw.oudlers)) {
    for (const item of raw.oudlers) {
      const s = String(item).trim().toLowerCase();
      if (s === '21' || s === 'twenty-one' || s === 'vingt-et-un' || s === 'trump 21') oudlerSet.add('21');
      else if (s === '1' || s === 'petit' || s === 'le petit' || s === 'trump 1' || s === 'one') oudlerSet.add('1');
      else if (s.includes('excuse') || s.includes('fool') || s === 'joker' || s === '★' || s === '*') oudlerSet.add('excuse');
    }
  }
  const oudlers = OUDLER_IDS.filter((id) => oudlerSet.has(id));

  return {
    oudlers,
    kings: clampInt(Number(raw.kings), 0, TOTAL_PER_HONOR),
    queens: clampInt(Number(raw.queens), 0, TOTAL_PER_HONOR),
    knights: clampInt(Number(raw.knights), 0, TOTAL_PER_HONOR),
    jacks: clampInt(Number(raw.jacks), 0, TOTAL_PER_HONOR),
    lowCards: clampInt(Number(raw.lowCards), 0, TOTAL_LOW_CARDS),
  };
}

/** Compute exact card count, honor count, oudler count, and French Tarot point total for a pile. */
export function pileSummary(pile) {
  const p = normalizePile(pile);
  const oudlerCount = p.oudlers.length;
  const highCount = oudlerCount + p.kings + p.queens + p.knights + p.jacks;
  const totalCards = highCount + p.lowCards;
  const points =
    oudlerCount * CARD_VALUES.oudler +
    p.kings * CARD_VALUES.king +
    p.queens * CARD_VALUES.queen +
    p.knights * CARD_VALUES.knight +
    p.jacks * CARD_VALUES.jack +
    p.lowCards * CARD_VALUES.low;

  const pairedHigh = Math.min(highCount, p.lowCards);
  const unpairedLow = Math.max(0, p.lowCards - highCount);

  return {
    oudlerCount,
    highCount,
    lowCards: p.lowCards,
    totalCards,
    points: Math.round(points * 2) / 2,
    complementPoints: Math.round((TOTAL_DECK_POINTS - points) * 2) / 2,
    complementCards: TOTAL_DECK_CARDS - totalCards,
    complementOudlers: TOTAL_OUDLERS - oudlerCount,
    pairedHigh,
    unpairedLow,
  };
}

/**
 * Cross-verify Attack and Defense piles against the exact mathematical
 * invariants of a 78-card, 91-point French Tarot deck.
 */
export function crossCheckPiles(attackPile, defensePile) {
  const att = normalizePile(attackPile);
  const def = normalizePile(defensePile);
  const aSum = pileSummary(att);
  const dSum = pileSummary(def);

  const totalCards = aSum.totalCards + dSum.totalCards;
  const totalPoints = Math.round((aSum.points + dSum.points) * 2) / 2;
  const duplicateOudlers = att.oudlers.filter((id) => def.oudlers.includes(id));
  const combinedOudlers = new Set([...att.oudlers, ...def.oudlers]);
  const missingOudlers = OUDLER_IDS.filter((id) => !combinedOudlers.has(id));

  const discrepancies = [];

  if (totalCards !== TOTAL_DECK_CARDS) {
    discrepancies.push({
      code: 'cards',
      actual: totalCards,
      expected: TOTAL_DECK_CARDS,
      diff: totalCards - TOTAL_DECK_CARDS,
    });
  }
  if (totalPoints !== TOTAL_DECK_POINTS) {
    discrepancies.push({
      code: 'points',
      actual: totalPoints,
      expected: TOTAL_DECK_POINTS,
      diff: Math.round((totalPoints - TOTAL_DECK_POINTS) * 2) / 2,
    });
  }
  if (duplicateOudlers.length > 0) {
    discrepancies.push({ code: 'dup_oudler', items: duplicateOudlers });
  }
  if (missingOudlers.length > 0) {
    discrepancies.push({ code: 'missing_oudler', items: missingOudlers });
  }

  for (const [rank, key] of [
    ['kings', 'kings'],
    ['queens', 'queens'],
    ['knights', 'knights'],
    ['jacks', 'jacks'],
  ]) {
    const sum = att[key] + def[key];
    if (sum !== TOTAL_PER_HONOR) {
      discrepancies.push({ code: rank, actual: sum, expected: TOTAL_PER_HONOR, diff: sum - TOTAL_PER_HONOR });
    }
  }

  const totalLow = att.lowCards + def.lowCards;
  if (totalLow !== TOTAL_LOW_CARDS) {
    discrepancies.push({ code: 'low_cards', actual: totalLow, expected: TOTAL_LOW_CARDS, diff: totalLow - TOTAL_LOW_CARDS });
  }

  const verified = discrepancies.length === 0;
  const closeEnough =
    !verified &&
    duplicateOudlers.length === 0 &&
    missingOudlers.length === 0 &&
    Math.abs(totalCards - TOTAL_DECK_CARDS) <= 2 &&
    Math.abs(totalPoints - TOTAL_DECK_POINTS) <= 1;

  const confidence = verified ? 'high' : closeEnough ? 'medium' : 'low';

  return {
    verified,
    confidence,
    totalCards,
    totalPoints,
    duplicateOudlers,
    missingOudlers,
    discrepancies,
    attackSummary: aSum,
    defenseSummary: dSum,
  };
}

/**
 * Single-pile validity check (verifies Tarot bounds and consistency with
 * `activePlayers` trick multiples + dog, or exact complement when the other
 * pile is already counted).
 */
export function checkSinglePile(pile, { activePlayers = 4, expectedCards = null } = {}) {
  const sum = pileSummary(pile);
  const warnings = [];

  if (sum.totalCards === 0) {
    warnings.push({ code: 'empty' });
  } else if (sum.totalCards > TOTAL_DECK_CARDS) {
    warnings.push({ code: 'too_many', actual: sum.totalCards });
  }
  if (sum.points > TOTAL_DECK_POINTS) {
    warnings.push({ code: 'points_over', actual: sum.points });
  }
  if (expectedCards !== null && sum.totalCards !== expectedCards) {
    warnings.push({ code: 'expected_mismatch', actual: sum.totalCards, expected: expectedCards, diff: sum.totalCards - expectedCards });
  } else if (sum.totalCards > 0 && activePlayers >= 3 && activePlayers <= 6) {
    // Valid pile sizes are multiples of `activePlayers` OR multiples of `activePlayers` + dogSize
    const dogSize = activePlayers === 5 ? 3 : 6;
    const modNoDog = sum.totalCards % activePlayers === 0;
    const modWithDog = sum.totalCards >= dogSize && (sum.totalCards - dogSize) % activePlayers === 0;
    if (!modNoDog && !modWithDog) {
      warnings.push({ code: 'trick_multiple', actual: sum.totalCards, activePlayers, dogSize });
    }
  }

  return {
    ok: warnings.length === 0,
    warnings,
    summary: sum,
  };
}
