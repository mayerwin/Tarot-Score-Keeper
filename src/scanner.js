/**
 * Client-side French Tarot card scanner logic — pure math, quality gates,
 * VLM JSON parsing, Tarot point calculation, and dual-pile cross-verification.
 *
 * Kept DOM- and worker-free so every quality metric, parser edge case, and
 * 78-card / 91-point invariant check is thoroughly unit-tested under Node.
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

/** Available client-side ONNX Vision-Language Models (hosted on Hugging Face, cached locally). */
export const VISION_MODELS = Object.freeze([
  {
    id: 'onnx-community/FastVLM-0.5B-ONNX',
    key: 'fastvlm',
    sizeLabel: '~350 MB',
    dtype: { embed_tokens: 'fp16', vision_encoder: 'q4', decoder_model_merged: 'q4' },
  },
  {
    id: 'onnx-community/Qwen2-VL-2B-Instruct',
    key: 'qwen2vl',
    sizeLabel: '~1.3 GB',
    dtype: 'q4',
  },
]);

/** Create an empty recognized-pile tally. */
export function emptyPile() {
  return {
    oudlers: [], // subset of ['21', '1', 'excuse']
    kings: 0, // 0..4
    queens: 0, // 0..4
    knights: 0, // 0..4 (Cavaliers)
    jacks: 0, // 0..4 (Valets)
    lowCards: 0, // 0..59 (pips 1-10 & trumps 2-20)
    quality: null, // quality report from Stage 1
    modelNotes: '', // optional warning from VLM
    estimatedCards: null, // pixel-segmented card estimate from Stage 1
  };
}

function clampInt(n, lo, hi) {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

/** Normalize a pile tally into valid French Tarot bounds. */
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
    quality: raw.quality || null,
    modelNotes: typeof raw.modelNotes === 'string' ? raw.modelNotes.trim() : '',
    estimatedCards: Number.isFinite(raw.estimatedCards) ? Math.round(raw.estimatedCards) : null,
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

  // Pair breakdown (how French players count in pairs of high + low):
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
 * Pure-JS Stage-1 Image Quality & Card-Region Gate.
 *
 * Accepts raw RGBA pixels (`Uint8ClampedArray` or `Uint8Array`) of a downscaled
 * analysis frame plus original dimensions `(origWidth, origHeight)` and optional
 * `expectedCards` (known exactly when scanning the second pile!).
 *
 * Evaluates:
 *   1. Resolution floor (must be large enough to read corner indices).
 *   2. Sharpness via 2D Laplacian variance (catches blur / motion shake).
 *   3. Exposure & flash glare (mean luminance + blown highlight fraction).
 *   4. Rough card-region count via adaptive bright-card connected components.
 */
export function analyzeImageQuality({ rgba, width, height, origWidth = width, origHeight = height, expectedCards = null }) {
  const issues = [];
  const minDim = Math.min(origWidth, origHeight);
  const maxDim = Math.max(origWidth, origHeight);

  if (minDim < 360 || maxDim < 480) {
    issues.push({ code: 'low_res', severity: 'poor' });
  }

  const n = width * height;
  if (!rgba || rgba.length < n * 4 || width < 8 || height < 8) {
    return { level: 'poor', issues: [{ code: 'invalid', severity: 'poor' }], sharpness: 0, brightness: 0, glarePct: 0, estimatedCards: 0 };
  }

  // Convert to grayscale luminance & measure exposure / saturation
  const gray = new Float32Array(n);
  const isCardPx = new Uint8Array(n);
  let sumLum = 0;
  let blown = 0;

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    sumLum += lum;
    if (lum > 246) blown += 1;
    // Card stock heuristic: relatively bright & low-to-moderate saturation white/cream face
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    if (lum > 155 && sat < 0.32) isCardPx[i] = 1;
  }

  const brightness = sumLum / n;
  const glarePct = (100 * blown) / n;

  if (brightness < 45) issues.push({ code: 'too_dark', severity: 'poor' });
  else if (brightness < 70) issues.push({ code: 'dim', severity: 'warn' });

  if (glarePct > 38) issues.push({ code: 'glare', severity: 'poor' });
  else if (glarePct > 22) issues.push({ code: 'glare', severity: 'warn' });

  // Laplacian variance for sharpness: L(x,y) = -4*c + l + r + u + d
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = row + x;
      const lap = -4 * gray[idx] + gray[idx - 1] + gray[idx + 1] + gray[idx - width] + gray[idx + width];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }
  const lapMean = lapCount ? lapSum / lapCount : 0;
  const sharpness = lapCount ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

  if (sharpness < 35) issues.push({ code: 'blurry', severity: 'poor' });
  else if (sharpness < 85) issues.push({ code: 'soft_focus', severity: 'warn' });

  // Connected-component estimation of visible bright card regions
  const visited = new Uint8Array(n);
  const stack = [];
  const minCardArea = Math.max(18, Math.floor(n * 0.0025));
  const typicalCardArea = Math.max(60, Math.floor(n * 0.014));
  let estimatedCards = 0;
  let cardCoverage = 0;

  for (let i = 0; i < n; i += 1) {
    if (!isCardPx[i] || visited[i]) continue;
    let area = 0;
    visited[i] = 1;
    stack.push(i);
    while (stack.length) {
      const cur = stack.pop();
      area += 1;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx > 0 && isCardPx[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack.push(cur - 1); }
      if (cx + 1 < width && isCardPx[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack.push(cur + 1); }
      if (cy > 0 && isCardPx[cur - width] && !visited[cur - width]) { visited[cur - width] = 1; stack.push(cur - width); }
      if (cy + 1 < height && isCardPx[cur + width] && !visited[cur + width]) { visited[cur + width] = 1; stack.push(cur + width); }
    }
    if (area >= minCardArea) {
      cardCoverage += area;
      // Large merged blobs likely contain touching/overlapping cards
      estimatedCards += Math.max(1, Math.round(area / typicalCardArea));
    }
  }

  const coveragePct = (100 * cardCoverage) / n;
  if (coveragePct < 2) {
    issues.push({ code: 'no_cards', severity: 'poor' });
  } else if (expectedCards !== null && expectedCards > 0) {
    // Only warn softly from pixel heuristic; exact count check runs after VLM recognition too
    const ratio = estimatedCards / expectedCards;
    if (ratio < 0.35 || ratio > 2.4) {
      issues.push({ code: 'card_count_suspect', severity: 'warn', expected: expectedCards, estimated: estimatedCards });
    }
  }

  const hasPoor = issues.some((x) => x.severity === 'poor');
  const hasWarn = issues.some((x) => x.severity === 'warn');
  const level = hasPoor ? 'poor' : hasWarn ? 'fair' : 'good';

  return {
    level,
    issues,
    sharpness: Math.round(sharpness),
    brightness: Math.round(brightness),
    glarePct: Math.round(glarePct),
    coveragePct: Math.round(coveragePct),
    estimatedCards,
  };
}

/**
 * Structured prompt sent to the client-side Vision-Language Model.
 * Tightly specifies French Tarot 78-card deck semantics (Oudlers 21/1/Excuse,
 * French court indices R/D/C/V or K/Q/N/J, and low cards).
 */
export function buildTarotVisionPrompt(expectedCards = null) {
  const hintLine =
    expectedCards !== null
      ? `There should be approximately ${expectedCards} cards in this pile.\n`
      : '';
  return (
    'You are counting French Tarot (78-card deck) cards laid flat on a table. ' +
    hintLine +
    'Inspect every visible card carefully and return ONLY valid JSON with these exact keys:\n' +
    '{\n' +
    '  "oudlers": [], // list any of "21", "1", "excuse" visible (21 of trumps, 1/Petit of trumps, Excuse/Fool with star)\n' +
    '  "kings": 0, // number of Kings (R / Roi / K), 0 to 4\n' +
    '  "queens": 0, // number of Queens (D / Dame / Q), 0 to 4\n' +
    '  "knights": 0, // number of Knights/Cavaliers (C / Cavalier), 0 to 4\n' +
    '  "jacks": 0, // number of Jacks/Valets (V / Valet / J), 0 to 4\n' +
    '  "low_cards": 0, // number of all other cards (suit pips 1-10 and trumps 2-20)\n' +
    '  "total_cards": 0, // total number of cards visible in the photo\n' +
    '  "quality": "good", // "good", "fair", or "poor" (if blurry, cut off, or heavily overlapping)\n' +
    '  "notes": "" // short note if any card is obscured or uncertain\n' +
    '}\n' +
    'Return ONLY the JSON object, no other text.'
  );
}

/**
 * Parse the raw text generated by a client-side VLM into a normalized pile
 * tally plus any model-reported quality warnings.
 */
export function parseScanOutput(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, pile: emptyPile(), modelQuality: 'poor', raw: '' };
  }

  // Extract first JSON object (handles ```json ... ``` fences or preamble)
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    return { ok: false, pile: emptyPile(), modelQuality: 'poor', raw: text };
  }

  let obj;
  try {
    obj = JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return { ok: false, pile: emptyPile(), modelQuality: 'poor', raw: text };
  }

  const oudlersRaw = obj.oudlers ?? obj.bouts ?? [];
  const kings = Number(obj.kings ?? obj.rois ?? 0);
  const queens = Number(obj.queens ?? obj.dames ?? 0);
  const knights = Number(obj.knights ?? obj.cavaliers ?? 0);
  const jacks = Number(obj.jacks ?? obj.valets ?? 0);
  let lowCards = Number(obj.low_cards ?? obj.lowCards ?? obj.basses ?? NaN);
  const totalReported = Number(obj.total_cards ?? obj.totalCards ?? NaN);

  const prelim = normalizePile({ oudlers: Array.isArray(oudlersRaw) ? oudlersRaw : [], kings, queens, knights, jacks, lowCards: 0 });
  const highCount = prelim.oudlers.length + prelim.kings + prelim.queens + prelim.knights + prelim.jacks;

  if (!Number.isFinite(lowCards) && Number.isFinite(totalReported) && totalReported >= highCount) {
    lowCards = totalReported - highCount;
  }

  const pile = normalizePile({
    oudlers: prelim.oudlers,
    kings,
    queens,
    knights,
    jacks,
    lowCards: Number.isFinite(lowCards) ? lowCards : 0,
    modelNotes: typeof obj.notes === 'string' ? obj.notes : '',
  });

  const qRaw = String(obj.quality || 'good').toLowerCase();
  const modelQuality = qRaw === 'poor' ? 'poor' : qRaw === 'fair' ? 'fair' : 'good';

  return { ok: true, pile, modelQuality, totalReported: Number.isFinite(totalReported) ? Math.round(totalReported) : null, raw: text };
}

/**
 * Cross-verify Attack and Defense piles against the exact mathematical
 * invariants of a 78-card, 91-point French Tarot deck.
 *
 * Returns `{ verified, confidence, checks, discrepancies, attackSummary, defenseSummary }`.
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
 * Expected single-pile validity check (when scanning only one pile, verify it
 * is within sane French Tarot bounds and consistent with `activePlayers` trick
 * multiples + dog).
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
