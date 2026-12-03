/**
 * Le Tarot — pure game engine.
 *
 * Deliberately free of DOM and storage concerns so it can be unit-tested under
 * plain Node and run directly inside Monte Carlo scoring simulations. Every
 * exported function is either a pure calculation or a well-scoped mutation of
 * a game object passed in.
 *
 * Scoring methods
 * ---------------
 * Three counting methods are supported and can be switched retroactively at
 * any time:
 *   1. `official` — Fédération Française de Tarot (FFT) zero-sum scoring:
 *      (base + |points - target|) × contract ± Petit au bout ± Poignée ± Chelem.
 *   2. `belote`   — Simplified friends / Belote-style non-negative scoring:
 *      Attack earns its card points × contract + bonuses and Defense earns the
 *      rest (91 − Attack); if Attack fails, Defense takes all 91 points.
 *   3. `simple`   — Ultra-simplified binary win/loss scoring with configurable
 *      per-role points and presets (including the empirically optimal FFT proxy).
 */

export const SCHEMA_VERSION = 1;

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const TOTAL_CARD_POINTS = 91;

/** Target card points required by Attack for 0, 1, 2, or 3 oudlers (bouts). */
export const OUDLER_TARGETS = Object.freeze([56, 51, 41, 36]);

export const BIDS = Object.freeze(['prise', 'garde', 'garde_sans', 'garde_contre']);
export const KING_SUITS = Object.freeze(['spades', 'hearts', 'diamonds', 'clubs']);
export const POIGNEES = Object.freeze(['none', 'simple', 'double', 'triple']);
export const PETIT_SIDES = Object.freeze(['none', 'attack', 'defense']);
export const CHELEMS = Object.freeze([
  'none',
  'announced_made',
  'unannounced_made',
  'announced_failed',
  'defense_made',
  'petit_announced_made',
  'petit_unannounced_made',
  'petit_announced_failed',
]);

export const SCORING_MODES = Object.freeze(['official', 'belote', 'simple']);
export const BELOTE_SPLITS = Object.freeze(['role', 'pool', 'flat']);
export const MISERE_MODES = Object.freeze(['per_opponent', 'flat']);

/** Deal lifecycle. `skipped` deals stay in the list but are never played. */
export const PHASE = Object.freeze({
  PENDING: 'pending',
  CONTRACT: 'contract',
  RESULT: 'result',
  DONE: 'done',
  SKIPPED: 'skipped',
});

/**
 * Trump count required to declare a Poignée (Simple / Double / Triple),
 * indexed by active player count (3, 4, 5, 6).
 */
export const POIGNEE_TRUMPS = Object.freeze({
  3: [13, 15, 18],
  4: [10, 13, 15],
  5: [8, 10, 13],
  6: [7, 9, 11],
});

/**
 * Player colours. Chosen to stay distinguishable against both the light
 * "ledger paper" and dark "baize" themes, and to remain separable for common
 * colour-vision deficiencies.
 */
export const PALETTE = Object.freeze([
  '#c0392b', // vermilion
  '#2467a8', // ink blue
  '#2f8f5b', // baize green
  '#8e44ad', // aubergine
  '#d68910', // amber
  '#12897e', // teal
  '#c0398b', // magenta
  '#6d4c41', // walnut
  '#4b6cb7', // periwinkle
  '#7f8c1f', // olive
]);

/**
 * Presets for the Ultra-Simplified binary win/loss scoring method.
 *
 * Derived from a 10,000-game French Tarot Monte Carlo study comparing binary
 * rules against Official FFT:
 *   - `optimal`: Taker +3/−2, Partner +2/−1, Defender 0/+1 × Contract (r = 0.958)
 *   - `zerosum`: Taker +2/−2, Partner +1/−1, Defender −1/+1 × Contract (r = 0.958, zero-sum)
 *   - `classic`: Taker +2/−2, Partner +1/−1, Defender 0/+1 flat (no contract multiplier)
 */
export const SIMPLE_PRESETS = Object.freeze({
  optimal: Object.freeze({
    simpleScaleByContract: true,
    simpleScaleSolo: true,
    simpleTakerWin: 3,
    simpleTakerLose: -2,
    simplePartnerWin: 2,
    simplePartnerLose: -1,
    simpleDefWin: 1,
    simpleDefLose: 0,
  }),
  zerosum: Object.freeze({
    simpleScaleByContract: true,
    simpleScaleSolo: true,
    simpleTakerWin: 2,
    simpleTakerLose: -2,
    simplePartnerWin: 1,
    simplePartnerLose: -1,
    simpleDefWin: 1,
    simpleDefLose: -1,
  }),
  classic: Object.freeze({
    simpleScaleByContract: false,
    simpleScaleSolo: false,
    simpleTakerWin: 2,
    simpleTakerLose: -2,
    simplePartnerWin: 1,
    simplePartnerLose: -1,
    simpleDefWin: 1,
    simpleDefLose: 0,
  }),
});

let idCounter = 0;

/**
 * Collision-resistant id that does not depend on crypto being available
 * (some browsers withhold crypto.randomUUID on insecure origins).
 */
export function uid(prefix = 'x') {
  idCounter = (idCounter + 1) % 0xffff;
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  const seq = idCounter.toString(36);
  return `${prefix}_${time}${seq}${rand}`;
}

export function __resetIdCounter() {
  idCounter = 0;
}

export function defaultConfig() {
  return {
    mode: 'official',
    // Contract multipliers (FFT standard: 1 / 2 / 4 / 6)
    multPrise: 1,
    multGarde: 2,
    multGardeSans: 4,
    multGardeContre: 6,
    // Official FFT bonuses & base
    baseContract: 25,
    petitBonus: 10,
    poigneeSimple: 20,
    poigneeDouble: 30,
    poigneeTriple: 40,
    chelemAnnounced: 400,
    chelemUnannounced: 200,
    chelemFailed: 200,
    petitChelemAnnounced: 200,
    petitChelemUnannounced: 100,
    petitChelemFailed: 100,
    misereBonus: 10,
    misereTetesBonus: 10,
    misereMode: 'per_opponent', // 'per_opponent' (zero-sum) | 'flat' (+X to declarer)
    // Simplified (Belote-style)
    beloteSplit: 'role', // 'role' | 'pool' | 'flat'
    beloteFailMult: true,
    // Ultra-simplified (Binary win/loss) — defaults to Optimal FFT Proxy
    ...SIMPLE_PRESETS.optimal,
    // Table & optional-rule visibility toggles (persisted across New Game & shared in links)
    showCalledKing: false, // hidden by default
    showPoignee: true, // official FFT rule -> shown by default
    showChelem: true, // official FFT rule -> shown by default
    showPetitChelem: false, // house variant -> hidden by default
    showMisere: false, // NOT an official FFT rule -> hidden by default
    // Table rule: sit out dealer(s) as "mort" automatically when 6+ players
    autoMort: false,
  };
}

export function clamp(value, lo, hi) {
  if (!Number.isFinite(value)) return lo;
  return Math.min(hi, Math.max(lo, value));
}

/** Round a card-point total to the nearest half-point within [0, 91]. */
export function roundHalf(value) {
  if (!Number.isFinite(value)) return null;
  return clamp(Math.round(value * 2) / 2, 0, TOTAL_CARD_POINTS);
}

export function makePlayer(name, color, extra = {}) {
  return { id: uid('p'), name, color, carryIn: 0, withdrawn: false, ...extra };
}

export function makeEntry() {
  return { out: false, adj: 0, misere: false, misereTetes: false };
}

export function makeDeal(overrides = {}) {
  return {
    id: uid('d'),
    dealerId: null,
    dealerLocked: false,
    phase: PHASE.PENDING,
    /**
     * Set once a deal is recorded and never cleared. Reopening a deal for
     * correction keeps its scores in the standings until re-recorded.
     */
    recorded: false,
    /** True when all players passed ("Passe générale" — 0 pts, deal passes). */
    passed: false,
    /** Seating / bidding order frozen when the deal is recorded. */
    order: null,
    // Phase 1: Contract
    takerId: null,
    bid: null,
    calledKing: null, // null | 'spades' | 'hearts' | 'diamonds' | 'clubs' | 'self'
    // Phase 2: Result
    partnerId: null,
    alone: false,
    oudlers: null, // null | 0 | 1 | 2 | 3
    takerPoints: null, // null | 0..91 (0.5 steps)
    attackWon: null, // null | boolean (used directly in simple mode, or derived from points)
    // Bonuses
    petit: 'none',
    poignee: 'none',
    chelem: 'none',
    entries: {},
    ...overrides,
  };
}

/**
 * Build a fresh Tarot game.
 * `targetDeals === 0` means open-ended (starts with 1 pending deal and adds
 * a fresh deal whenever the last one is recorded). `targetDeals > 0` creates
 * that many planned deals upfront.
 */
export function createGame({
  name = '',
  players = [],
  cfg = {},
  targetDeals = 0,
  firstDealerId = null,
} = {}) {
  const cleanTarget = clamp(Math.round(targetDeals || 0), 0, 200);
  const initialCount = cleanTarget > 0 ? cleanTarget : 1;
  const game = {
    v: SCHEMA_VERSION,
    id: uid('g'),
    name,
    created: Date.now(),
    updated: Date.now(),
    finished: false,
    targetDeals: cleanTarget,
    players: players.map((p, i) =>
      p.id
        ? { carryIn: 0, withdrawn: false, ...p }
        : makePlayer(p.name, p.color || PALETTE[i % PALETTE.length])
    ),
    cfg: { ...defaultConfig(), ...cfg },
    firstDealerId,
    deals: Array.from({ length: initialCount }, () => makeDeal()),
  };
  if (!game.firstDealerId && game.players.length) game.firstDealerId = game.players[0].id;
  syncEntries(game);
  normalizeDealers(game);
  applyAutoMort(game);
  return game;
}

/* ------------------------------------------------------------------ seats */

export function playerById(game, id) {
  return game.players.find((p) => p.id === id) || null;
}

export function seatIndex(game, id) {
  return game.players.findIndex((p) => p.id === id);
}

export function seatAt(game, id, step = 1) {
  const n = game.players.length;
  if (n === 0) return null;
  const i = seatIndex(game, id);
  if (i < 0) return game.players[0].id;
  const j = (((i + step) % n) + n) % n;
  return game.players[j].id;
}

export function nextSeat(game, id) {
  return seatAt(game, id, 1);
}

export function prevSeat(game, id) {
  return seatAt(game, id, -1);
}

/** Next non-withdrawn seat (falls back to plain nextSeat if everyone withdrew). */
function nextActiveSeat(game, id) {
  const n = game.players.length;
  if (n === 0) return null;
  const start = seatIndex(game, id);
  if (start < 0) {
    const first = game.players.find((p) => !p.withdrawn);
    return first ? first.id : game.players[0].id;
  }
  for (let step = 1; step <= n; step += 1) {
    const candidate = game.players[(start + step) % n];
    if (!candidate.withdrawn) return candidate.id;
  }
  return game.players[(start + 1) % n].id;
}

/**
 * Reassign dealers across every deal.
 *
 * Deals already played, or whose dealer the user pinned manually, act as
 * anchors and are never rewritten. Skipped deals do not consume a turn.
 */
export function normalizeDealers(game) {
  if (!game.players.length) {
    game.deals.forEach((d) => {
      d.dealerId = null;
    });
    return game;
  }
  if (!playerById(game, game.firstDealerId)) game.firstDealerId = game.players[0].id;

  let prev = null;
  for (const deal of game.deals) {
    if (deal.phase === PHASE.SKIPPED) {
      deal.dealerId = null;
      continue;
    }
    const anchored = deal.phase === PHASE.DONE || deal.dealerLocked;
    if (anchored && playerById(game, deal.dealerId)) {
      prev = deal.dealerId;
      continue;
    }
    if (prev === null) {
      const first = playerById(game, game.firstDealerId);
      deal.dealerId = first && !first.withdrawn ? first.id : nextActiveSeat(game, game.firstDealerId);
    } else {
      deal.dealerId = nextActiveSeat(game, prev);
    }
    prev = deal.dealerId;
  }
  return game;
}

/**
 * When `autoMort` is enabled and more than 5 non-withdrawn players sit at the
 * table, automatically sit out the dealer (and subsequent seats if 7+) on
 * fresh `pending` deals so 5 active players play each hand.
 */
export function applyAutoMort(game) {
  if (!game.cfg || !game.cfg.autoMort) return game;
  const seated = game.players.filter((p) => !p.withdrawn);
  const extra = seated.length - 5;
  if (extra <= 0) return game;

  for (const deal of game.deals) {
    if (deal.phase !== PHASE.PENDING) continue;
    // Reset non-withdrawn players on untouched pending deals, then mark morts
    for (const p of seated) {
      if (deal.entries[p.id]) deal.entries[p.id].out = false;
    }
    const startIdx = Math.max(0, seated.findIndex((p) => p.id === deal.dealerId));
    for (let k = 0; k < extra; k += 1) {
      // Dealer sits out first; if 2+ extra, spread them around the table
      const mortIdx = (startIdx + Math.floor((k * seated.length) / extra)) % seated.length;
      const mortId = seated[mortIdx].id;
      if (deal.entries[mortId]) deal.entries[mortId].out = true;
    }
  }
  return game;
}

/** Who speaks / leads first on this deal (the active seat after the dealer). */
export function leadOf(game, deal) {
  if (!deal) return null;
  if (!deal.dealerId) return game.players.length ? game.players[0].id : null;
  const n = game.players.length;
  const start = seatIndex(game, deal.dealerId);
  if (start < 0) return game.players[0].id;
  for (let step = 1; step <= n; step += 1) {
    const p = game.players[(start + step) % n];
    const entry = entryOf(deal, p.id);
    if (entry && !entry.out) return p.id;
  }
  return nextSeat(game, deal.dealerId);
}

/** Player ids in bidding order: opener first, dealer last. */
export function bidOrder(game, deal) {
  const n = game.players.length;
  if (!n) return [];

  if (deal && Array.isArray(deal.order) && deal.order.length) {
    const present = new Set(game.players.map((p) => p.id));
    const kept = deal.order.filter((id) => present.has(id));
    if (kept.length) {
      const seen = new Set(kept);
      return kept.concat(game.players.map((p) => p.id).filter((id) => !seen.has(id)));
    }
  }

  const anchor = deal && deal.dealerId ? nextSeat(game, deal.dealerId) : game.players[0].id;
  const start = Math.max(0, seatIndex(game, anchor));
  const order = [];
  for (let k = 0; k < n; k += 1) {
    order.push(game.players[(start + k) % n].id);
  }
  return order;
}

/* ---------------------------------------------------------------- entries */

/** Guarantee every deal has exactly one entry per current player. */
export function syncEntries(game) {
  const ids = new Set(game.players.map((p) => p.id));
  const withdrawn = new Set(game.players.filter((p) => p.withdrawn).map((p) => p.id));
  for (const deal of game.deals) {
    if (!deal.entries || typeof deal.entries !== 'object') deal.entries = {};
    for (const id of ids) {
      if (!deal.entries[id]) {
        const entry = makeEntry();
        if (withdrawn.has(id) && deal.phase !== PHASE.DONE) entry.out = true;
        deal.entries[id] = entry;
      }
    }
    for (const key of Object.keys(deal.entries)) {
      if (!ids.has(key)) delete deal.entries[key];
    }
    // Clear dangling taker/partner references
    if (deal.takerId && (!ids.has(deal.takerId) || deal.entries[deal.takerId]?.out)) {
      deal.takerId = null;
    }
    if (deal.partnerId && (!ids.has(deal.partnerId) || deal.entries[deal.partnerId]?.out || deal.partnerId === deal.takerId)) {
      deal.partnerId = null;
    }
  }
  return game;
}

export function entryOf(deal, playerId) {
  return (deal && deal.entries && deal.entries[playerId]) || null;
}

export function activePlayerIds(game, deal) {
  return bidOrder(game, deal).filter((id) => {
    const e = entryOf(deal, id);
    return e && !e.out;
  });
}

/** True when this deal has 5+ active players (i.e. partner / Appel au Roi applies). */
export function dealHasPartnerRole(game, deal) {
  return activePlayerIds(game, deal).length >= 5;
}

/** Cards dealt per active player and in the dog for a given active player count. */
export function deckDistribution(activeCount) {
  if (activeCount === 3) return { hand: 24, dog: 6 };
  if (activeCount === 4) return { hand: 18, dog: 6 };
  if (activeCount === 5) return { hand: 15, dog: 3 };
  if (activeCount === 6) return { hand: 12, dog: 6 };
  return { hand: Math.floor(78 / Math.max(1, activeCount)), dog: 78 % Math.max(1, activeCount) };
}

/** Poignée trump thresholds `[simple, double, triple]` for `activeCount` players. */
export function poigneeThresholds(activeCount) {
  return POIGNEE_TRUMPS[activeCount] || POIGNEE_TRUMPS[4];
}

/* ---------------------------------------------------------------- scoring */

export function bidMultiplier(bid, cfg) {
  switch (bid) {
    case 'prise':
      return cfg.multPrise;
    case 'garde':
      return cfg.multGarde;
    case 'garde_sans':
      return cfg.multGardeSans;
    case 'garde_contre':
      return cfg.multGardeContre;
    default:
      return 1;
  }
}

export function targetForOudlers(oudlers) {
  if (!Number.isInteger(oudlers) || oudlers < 0 || oudlers > 3) return null;
  return OUDLER_TARGETS[oudlers];
}

export function poigneeValue(poignee, cfg) {
  if (cfg && cfg.showPoignee === false) return 0;
  switch (poignee) {
    case 'simple':
      return cfg.poigneeSimple;
    case 'double':
      return cfg.poigneeDouble;
    case 'triple':
      return cfg.poigneeTriple;
    default:
      return 0;
  }
}

export function chelemValue(chelem, cfg) {
  const grandOn = !cfg || cfg.showChelem !== false;
  const petitOn = !!(cfg && cfg.showPetitChelem);
  switch (chelem) {
    case 'announced_made':
      return grandOn ? cfg.chelemAnnounced : 0;
    case 'unannounced_made':
      return grandOn ? cfg.chelemUnannounced : 0;
    case 'announced_failed':
      return grandOn ? -cfg.chelemFailed : 0;
    case 'defense_made':
      return grandOn ? -cfg.chelemUnannounced : 0;
    case 'petit_announced_made':
      return petitOn ? cfg.petitChelemAnnounced : 0;
    case 'petit_unannounced_made':
      return petitOn ? cfg.petitChelemUnannounced : 0;
    case 'petit_announced_failed':
      return petitOn ? -cfg.petitChelemFailed : 0;
    default:
      return 0;
  }
}

/**
 * Return the Chelem / Petit Chelem choices technically possible for `deal`
 * given `cfg` and Attack's card points (`takerPoints`).
 *
 * Returns `[]` when neither Chelem nor Petit Chelem is enabled or when points
 * have not yet been entered — keeping the Result UI minimal.
 */
export function availableChelems(deal, cfg) {
  if (!deal || !cfg || deal.passed) return [];
  const showGrand = cfg.showChelem !== false;
  const showPetit = cfg.showPetitChelem === true;
  if (!showGrand && !showPetit) return [];

  const pts = Number.isFinite(deal.takerPoints) ? deal.takerPoints : null;
  if (pts === null) return [];

  const won = dealAttackWon(deal);
  const options = [];

  if (showGrand) {
    if (pts === TOTAL_CARD_POINTS) {
      options.push('announced_made', 'unannounced_made');
    } else {
      options.push('announced_failed');
      if (pts === 0) options.push('defense_made');
    }
  }

  if (showPetit && pts < TOTAL_CARD_POINTS) {
    if (won === true || (won === null && pts >= 56)) {
      options.push('petit_announced_made', 'petit_unannounced_made');
    }
    options.push('petit_announced_failed');
  }

  return options.length ? ['none', ...options] : [];
}

/**
 * Resolve whether Attack won this deal, returning `true`, `false`, or `null`
 * if not yet knowable. Exact card points + oudlers always take precedence over
 * a stored binary `attackWon` flag so switching modes stays consistent.
 */
export function dealAttackWon(deal) {
  if (!deal || deal.passed) return null;
  const target = targetForOudlers(deal.oudlers);
  if (target !== null && Number.isFinite(deal.takerPoints)) {
    return deal.takerPoints >= target;
  }
  return typeof deal.attackWon === 'boolean' ? deal.attackWon : null;
}

/**
 * Signed card-point margin relative to the oudler threshold, rounded by the
 * official FFT half-point rule (the winning camp receives the 0.5 point).
 * Returns `{ target, won, diff, signedDiff }` or null if points are unset.
 */
export function dealMargin(deal) {
  const target = targetForOudlers(deal.oudlers);
  if (target === null || !Number.isFinite(deal.takerPoints)) return null;
  const won = deal.takerPoints >= target;
  const raw = deal.takerPoints - target;
  // FFT rule: half-point always goes to the winning camp.
  // E.g. 41.5 vs 41 -> +1 (Attack gets 0.5 -> 42); 40.5 vs 41 -> -1 (Defense gets 0.5 -> Attack 40).
  const diff = Math.ceil(Math.abs(raw));
  return {
    target,
    won,
    raw,
    diff,
    signedDiff: won ? diff : -diff,
  };
}

/**
 * Compute per-player scores for a single deal under `cfg` (including Misère
 * and manual per-player adjustments).
 *
 * Returns `{ scores: { [playerId]: number }, detail }` where `detail` carries
 * the formula breakdown for live previews and explanations.
 */
export function calcDealScores(game, deal, cfg = game.cfg) {
  const scores = {};
  for (const p of game.players) scores[p.id] = 0;

  if (!deal) return { scores, detail: null };

  // Manual per-player adjustments always apply (even on passed/sitting-out entries)
  for (const p of game.players) {
    const entry = entryOf(deal, p.id);
    if (entry && Number.isFinite(entry.adj)) scores[p.id] += Math.round(entry.adj);
  }

  if (deal.passed) {
    return { scores, detail: { passed: true } };
  }

  const active = activePlayerIds(game, deal);
  const won = dealAttackWon(deal);
  if (!deal.takerId || !active.includes(deal.takerId) || !deal.bid || won === null || active.length < MIN_PLAYERS) {
    return { scores, detail: null };
  }

  const partnerActive =
    active.length >= 5 && !deal.alone && deal.partnerId && deal.partnerId !== deal.takerId && active.includes(deal.partnerId);
  const partnerId = partnerActive ? deal.partnerId : null;
  const defenders = active.filter((id) => id !== deal.takerId && id !== partnerId);
  const numDef = defenders.length;
  if (numDef <= 0) return { scores, detail: null };

  const mult = bidMultiplier(deal.bid, cfg);
  const margin = dealMargin(deal);
  const diff = margin ? margin.diff : 0;
  const sign = won ? 1 : -1;

  // Bonuses
  const petitBase = deal.petit === 'attack' ? cfg.petitBonus : deal.petit === 'defense' ? -cfg.petitBonus : 0;
  const petitPts = petitBase * mult;
  const pVal = poigneeValue(deal.poignee, cfg);
  const cVal = chelemValue(deal.chelem, cfg);

  let detail = {
    mode: cfg.mode,
    won,
    mult,
    diff,
    target: margin ? margin.target : null,
    takerPoints: deal.takerPoints,
    hasPartner: !!partnerId,
    numDef,
    unit: 0,
    takerBase: 0,
    partnerBase: 0,
    defBase: 0,
  };

  if (cfg.mode === 'official') {
    // Official FFT zero-sum formula
    const contractScore = sign * (cfg.baseContract + diff) * mult;
    const poigneeScore = sign * pVal;
    const unit = contractScore + petitPts + poigneeScore + cVal;
    const takerDelta = partnerId ? (numDef - 1) * unit : numDef * unit;
    const partnerDelta = partnerId ? unit : 0;
    const defDelta = -unit;

    scores[deal.takerId] += takerDelta;
    if (partnerId) scores[partnerId] += partnerDelta;
    for (const id of defenders) scores[id] += defDelta;

    detail = {
      ...detail,
      unit,
      contractScore,
      petitPts,
      poigneeScore,
      chelemScore: cVal,
      takerBase: takerDelta,
      partnerBase: partnerDelta,
      defBase: defDelta,
    };
  } else if (cfg.mode === 'belote') {
    // Simplified Friends / Belote-style non-negative scoring
    const rawPts = Number.isFinite(deal.takerPoints) ? deal.takerPoints : won ? 46 : 40;
    const attCards = won ? Math.ceil(rawPts) : Math.floor(rawPts);
    const defCards = TOTAL_CARD_POINTS - attCards;

    const attPetit = deal.petit === 'attack' ? cfg.petitBonus * mult : 0;
    const defPetit = deal.petit === 'defense' ? cfg.petitBonus * mult : 0;
    const attPoignee = won ? pVal : 0;
    const defPoignee = !won ? pVal : 0;
    const attChelem = cVal > 0 ? cVal : 0;
    const defChelem = cVal < 0 ? -cVal : 0;

    let attPool = 0;
    let defPool = 0;
    if (won) {
      attPool = attCards * mult + attPetit + attPoignee + attChelem;
      defPool = defCards + defPetit + defPoignee + defChelem;
    } else {
      // Belote "chute / dedans": Attack gets 0, Defense takes all 91 pts (× mult if enabled)
      attPool = 0;
      defPool = TOTAL_CARD_POINTS * (cfg.beloteFailMult ? mult : 1) + defPetit + defPoignee + defChelem;
    }

    let takerDelta = 0;
    let partnerDelta = 0;
    let defDelta = 0;

    if (cfg.beloteSplit === 'pool') {
      // Split each team's pool across its members (2/3 Taker, 1/3 Partner; Defense / numDef)
      takerDelta = Math.round(partnerId ? (attPool * (numDef - 1)) / numDef : attPool);
      partnerDelta = partnerId ? Math.round(attPool / numDef) : 0;
      defDelta = Math.round(defPool / numDef);
    } else if (cfg.beloteSplit === 'flat') {
      // Classic equal-per-player Belote: every Attack player gets attPool, every Defender gets defPool
      takerDelta = Math.round(attPool);
      partnerDelta = partnerId ? Math.round(attPool) : 0;
      defDelta = Math.round(defPool);
    } else {
      // 'role' (recommended, r = 0.940 vs FFT): Taker gets (D-1) or D shares, Partner 1, each Defender 1
      takerDelta = Math.round(attPool * (partnerId ? numDef - 1 : numDef));
      partnerDelta = partnerId ? Math.round(attPool) : 0;
      defDelta = Math.round(defPool);
    }

    scores[deal.takerId] += takerDelta;
    if (partnerId) scores[partnerId] += partnerDelta;
    for (const id of defenders) scores[id] += defDelta;

    detail = {
      ...detail,
      attCards,
      defCards,
      attPool,
      defPool,
      takerBase: takerDelta,
      partnerBase: partnerDelta,
      defBase: defDelta,
    };
  } else {
    // Ultra-Simplified Binary Win/Loss
    const factor = cfg.simpleScaleByContract ? mult : 1;
    let takerRaw;
    let partnerRaw = 0;
    const defRaw = won ? cfg.simpleDefLose : cfg.simpleDefWin;

    if (partnerId) {
      takerRaw = won ? cfg.simpleTakerWin : cfg.simpleTakerLose;
      partnerRaw = won ? cfg.simplePartnerWin : cfg.simplePartnerLose;
    } else if (cfg.simpleScaleSolo) {
      // Preserves exact FFT 3p / 4p / 5p-solo proportions and exact zero-sum if inputs are zero-sum
      const stepW = Math.max(1, cfg.simpleTakerWin - cfg.simplePartnerWin);
      const stepL = Math.min(-1, cfg.simpleTakerLose - cfg.simplePartnerLose);
      takerRaw = won
        ? cfg.simpleTakerWin + (numDef - 2) * stepW
        : cfg.simpleTakerLose + (numDef - 2) * stepL;
    } else {
      takerRaw = won ? cfg.simpleTakerWin : cfg.simpleTakerLose;
    }

    const takerDelta = Math.round(takerRaw * factor);
    const partnerDelta = partnerId ? Math.round(partnerRaw * factor) : 0;
    const defDelta = Math.round(defRaw * factor);

    scores[deal.takerId] += takerDelta;
    if (partnerId) scores[partnerId] += partnerDelta;
    for (const id of defenders) scores[id] += defDelta;

    detail = {
      ...detail,
      factor,
      takerBase: takerDelta,
      partnerBase: partnerDelta,
      defBase: defDelta,
    };
  }

  // Optional Misère house rules (Misère d'atouts & Misère de têtes, official & belote)
  if (cfg.mode !== 'simple' && cfg.showMisere && active.length > 1) {
    const flat = cfg.misereMode === 'flat';
    for (const id of active) {
      const entry = entryOf(deal, id);
      if (!entry) continue;
      const bonus =
        (entry.misere && cfg.misereBonus > 0 ? cfg.misereBonus : 0) +
        (entry.misereTetes && cfg.misereTetesBonus > 0 ? cfg.misereTetesBonus : 0);
      if (bonus <= 0) continue;
      if (flat) {
        scores[id] += bonus;
      } else if (cfg.mode === 'official') {
        scores[id] += bonus * (active.length - 1);
        for (const other of active) {
          if (other !== id) scores[other] -= bonus;
        }
      } else {
        // Non-negative in Belote mode: declarer receives the misère bonus
        scores[id] += bonus * (active.length - 1);
      }
    }
  }

  return { scores, detail };
}

/**
 * Pure worked-example helper for Setup & Settings previews.
 * Builds a synthetic deal matching `playerCount` players and returns the
 * resulting role scores (`taker`, `partner`, `defender`, `detail`).
 */
export function exampleDealScores(cfg, {
  playerCount = 5,
  bid = 'garde',
  oudlers = 2,
  takerPoints = 47,
  alone = false,
  petit = 'none',
  poignee = 'none',
} = {}) {
  const n = clamp(Math.round(playerCount), MIN_PLAYERS, 6);
  const players = Array.from({ length: n }, (_, i) => ({
    id: `ex_${i}`,
    name: `P${i + 1}`,
    color: PALETTE[i],
    carryIn: 0,
    withdrawn: false,
  }));
  const entries = {};
  for (const p of players) entries[p.id] = makeEntry();
  const hasPartner = n >= 5 && !alone;
  const deal = makeDeal({
    takerId: 'ex_0',
    partnerId: hasPartner ? 'ex_1' : null,
    alone: !hasPartner,
    bid,
    oudlers,
    takerPoints,
    attackWon: takerPoints >= OUDLER_TARGETS[oudlers],
    petit,
    poignee,
    entries,
  });
  const game = { players, cfg, deals: [deal] };
  const { scores, detail } = calcDealScores(game, deal, cfg);
  return {
    taker: scores.ex_0,
    partner: hasPartner ? scores.ex_1 : null,
    defender: scores[hasPartner ? 'ex_2' : 'ex_1'],
    detail,
  };
}

/** True when a deal's result counts towards the standings. */
export function dealCounts(deal) {
  return deal.phase === PHASE.DONE || deal.recorded === true;
}

/** Running totals after the first `count` deals (default: all). */
export function scoresAfter(game, count = game.deals.length) {
  const out = {};
  for (const p of game.players) out[p.id] = Number.isFinite(p.carryIn) ? p.carryIn : 0;
  const limit = clamp(count, 0, game.deals.length);
  for (let i = 0; i < limit; i += 1) {
    const deal = game.deals[i];
    if (!dealCounts(deal)) continue;
    const { scores } = calcDealScores(game, deal, game.cfg);
    for (const p of game.players) {
      out[p.id] += scores[p.id] || 0;
    }
  }
  return out;
}

export function totals(game) {
  return scoresAfter(game, game.deals.length);
}

/** Standings, best first. Ties share a rank and break deterministically by seat. */
export function standings(game) {
  const scores = totals(game);
  const rows = game.players.map((p, seat) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    seat,
    score: scores[p.id] || 0,
  }));
  rows.sort((a, b) => b.score - a.score || a.seat - b.seat);
  let rank = 0;
  let prevScore = null;
  rows.forEach((row, i) => {
    if (prevScore === null || row.score !== prevScore) rank = i + 1;
    row.rank = rank;
    prevScore = row.score;
  });
  return rows;
}

/** Per-player Tarot stats across recorded deals (contracts taken & won). */
export function takerStats(game, playerId) {
  let taken = 0;
  let won = 0;
  let partnered = 0;
  let partnerWon = 0;
  for (const deal of game.deals) {
    if (!dealCounts(deal) || deal.passed) continue;
    const w = dealAttackWon(deal);
    if (deal.takerId === playerId) {
      taken += 1;
      if (w) won += 1;
    } else if (deal.partnerId === playerId && !deal.alone) {
      partnered += 1;
      if (w) partnerWon += 1;
    }
  }
  return { taken, won, partnered, partnerWon };
}

/* ------------------------------------------------------------- deal flow */

export function playableDeals(game) {
  return game.deals.filter((d) => d.phase !== PHASE.SKIPPED);
}

export function currentDealIndex(game) {
  return game.deals.findIndex((d) => d.phase !== PHASE.DONE && d.phase !== PHASE.SKIPPED);
}

export function currentDeal(game) {
  const i = currentDealIndex(game);
  return i < 0 ? null : game.deals[i];
}

export function isComplete(game) {
  return currentDealIndex(game) < 0 && game.deals.some((d) => d.phase === PHASE.DONE);
}

export function progress(game) {
  const playable = playableDeals(game);
  const done = playable.filter((d) => dealCounts(d)).length;
  return { done, total: playable.length, openEnded: game.targetDeals === 0 };
}

/* ------------------------------------------------------------ validation */

export function contractState(game, deal) {
  const active = activePlayerIds(game, deal);
  const enoughPlayers = active.length >= MIN_PLAYERS;
  const hasTaker = !!deal.takerId && active.includes(deal.takerId);
  const hasBid = BIDS.includes(deal.bid);
  return {
    activeCount: active.length,
    enoughPlayers,
    hasTaker,
    hasBid,
    ok: enoughPlayers && hasTaker && hasBid,
  };
}

export function resultState(game, deal) {
  const contract = contractState(game, deal);
  const active = activePlayerIds(game, deal);
  const needsPartner = active.length >= 5;
  const hasPartnerChoice =
    !needsPartner ||
    deal.alone === true ||
    (!!deal.partnerId && deal.partnerId !== deal.takerId && active.includes(deal.partnerId));

  const isSimple = game.cfg.mode === 'simple';
  const hasOudlers = Number.isInteger(deal.oudlers) && deal.oudlers >= 0 && deal.oudlers <= 3;
  const hasPoints = Number.isFinite(deal.takerPoints) && deal.takerPoints >= 0 && deal.takerPoints <= TOTAL_CARD_POINTS;
  const hasExact = hasOudlers && hasPoints;
  const hasBinary = typeof deal.attackWon === 'boolean';
  const hasOutcome = isSimple ? hasExact || hasBinary : hasExact;

  return {
    contractOk: contract.ok,
    needsPartner,
    hasPartnerChoice,
    hasOudlers,
    hasPoints,
    hasOutcome,
    won: dealAttackWon(deal),
    margin: dealMargin(deal),
    ok: contract.ok && hasPartnerChoice && hasOutcome,
  };
}

/* ------------------------------------------------- structural deal edits */

export function insertDeal(game, at) {
  const index = clamp(Math.round(at), 0, game.deals.length);
  const deal = makeDeal();
  game.deals.splice(index, 0, deal);
  if (game.targetDeals > 0) game.targetDeals = game.deals.filter((d) => d.phase !== PHASE.SKIPPED).length;
  syncEntries(game);
  normalizeDealers(game);
  applyAutoMort(game);
  return deal;
}

export function appendDeal(game) {
  return insertDeal(game, game.deals.length);
}

export function duplicateDeal(game, index) {
  const src = game.deals[index];
  if (!src) return null;
  return insertDeal(game, index + 1);
}

export function removeDeal(game, index) {
  if (index < 0 || index >= game.deals.length) return false;
  game.deals.splice(index, 1);
  if (game.targetDeals > 0) game.targetDeals = Math.max(1, game.deals.filter((d) => d.phase !== PHASE.SKIPPED).length);
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function toggleSkip(game, index) {
  const deal = game.deals[index];
  if (!deal || deal.phase === PHASE.DONE) return false;
  deal.phase = deal.phase === PHASE.SKIPPED ? PHASE.PENDING : PHASE.SKIPPED;
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function setDealer(game, index, playerId) {
  const deal = game.deals[index];
  if (!deal || !playerById(game, playerId)) return false;
  deal.dealerId = playerId;
  deal.dealerLocked = true;
  deal.order = null;
  if (index === 0) game.firstDealerId = playerId;
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function setOpener(game, index, playerId) {
  if (!playerById(game, playerId)) return false;
  return setDealer(game, index, prevSeat(game, playerId));
}

/**
 * Adjust the planned target deal count mid-game.
 * Played deals are always preserved.
 */
export function setTargetDeals(game, target) {
  const clean = clamp(Math.round(target || 0), 0, 200);
  game.targetDeals = clean;
  const kept = game.deals.filter((d) => d.phase === PHASE.DONE || d.recorded);
  const unplayed = game.deals.filter((d) => d.phase !== PHASE.DONE && !d.recorded);

  if (clean === 0) {
    // Open-ended: ensure there is at least one unplayed deal ready
    if (unplayed.length === 0) game.deals.push(makeDeal());
  } else {
    const needed = Math.max(0, clean - kept.length);
    if (unplayed.length < needed) {
      const add = needed - unplayed.length;
      for (let i = 0; i < add; i += 1) game.deals.push(makeDeal());
    } else if (unplayed.length > needed) {
      // Trim trailing untouched pending deals from the end
      let excess = unplayed.length - needed;
      for (let i = game.deals.length - 1; i >= 0 && excess > 0; i -= 1) {
        const d = game.deals[i];
        if (d.phase === PHASE.PENDING || d.phase === PHASE.SKIPPED) {
          game.deals.splice(i, 1);
          excess -= 1;
        }
      }
    }
  }

  syncEntries(game);
  normalizeDealers(game);
  applyAutoMort(game);
  return game;
}

/* ----------------------------------------------------------- player edits */

export function nextColor(game) {
  const used = new Set(game.players.map((p) => p.color));
  return PALETTE.find((c) => !used.has(c)) || PALETTE[game.players.length % PALETTE.length];
}

export function addPlayer(game, name, { carryIn = 0, markPastDealsOut = true } = {}) {
  if (game.players.length >= MAX_PLAYERS) return null;
  const player = makePlayer(name, nextColor(game), { carryIn });
  game.players.push(player);
  syncEntries(game);
  if (markPastDealsOut) {
    for (const deal of game.deals) {
      if (deal.phase === PHASE.DONE) deal.entries[player.id].out = true;
    }
  }
  normalizeDealers(game);
  applyAutoMort(game);
  return player;
}

export function setWithdrawn(game, playerId, withdrawn = true) {
  const player = playerById(game, playerId);
  if (!player) return false;
  player.withdrawn = !!withdrawn;

  for (const deal of game.deals) {
    if (deal.phase === PHASE.DONE) continue;
    const entry = deal.entries[playerId];
    if (!entry) continue;
    entry.out = !!withdrawn;
    if (withdrawn) {
      entry.misere = false;
      if (deal.takerId === playerId) deal.takerId = null;
      if (deal.partnerId === playerId) deal.partnerId = null;
    }
  }
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function removePlayer(game, playerId) {
  if (game.players.length <= MIN_PLAYERS) return false;
  const i = seatIndex(game, playerId);
  if (i < 0) return false;
  game.players.splice(i, 1);
  syncEntries(game);
  for (const deal of game.deals) {
    if (deal.dealerId === playerId) {
      deal.dealerId = null;
      deal.dealerLocked = false;
    }
  }
  if (game.firstDealerId === playerId) {
    game.firstDealerId = game.players.length ? game.players[0].id : null;
  }
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function movePlayer(game, from, to) {
  const n = game.players.length;
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return false;
  const [p] = game.players.splice(from, 1);
  game.players.splice(to, 0, p);
  normalizeDealers(game);
  applyAutoMort(game);
  return true;
}

export function renamePlayer(game, playerId, name) {
  const p = playerById(game, playerId);
  if (!p) return false;
  p.name = name;
  return true;
}

/* -------------------------------------------------------------- integrity */

export function sanitizeGame(game) {
  if (!game || typeof game !== 'object') return null;
  if (Number.isFinite(game.v) && game.v > SCHEMA_VERSION) return null;
  game.v = SCHEMA_VERSION;
  game.id = typeof game.id === 'string' && game.id ? game.id : uid('g');
  game.name = typeof game.name === 'string' ? game.name : '';
  game.created = Number.isFinite(game.created) ? game.created : Date.now();
  game.updated = Number.isFinite(game.updated) ? game.updated : game.created;
  game.finished = !!game.finished;
  game.targetDeals = Number.isFinite(game.targetDeals) ? clamp(Math.round(game.targetDeals), 0, 200) : 0;

  const cfgDef = defaultConfig();
  game.cfg = { ...cfgDef, ...(game.cfg || {}) };
  if (!SCORING_MODES.includes(game.cfg.mode)) game.cfg.mode = cfgDef.mode;
  if (!BELOTE_SPLITS.includes(game.cfg.beloteSplit)) game.cfg.beloteSplit = cfgDef.beloteSplit;
  if (!MISERE_MODES.includes(game.cfg.misereMode)) game.cfg.misereMode = cfgDef.misereMode;
  game.cfg.beloteFailMult = !!game.cfg.beloteFailMult;
  game.cfg.simpleScaleByContract = !!game.cfg.simpleScaleByContract;
  game.cfg.simpleScaleSolo = !!game.cfg.simpleScaleSolo;
  game.cfg.showCalledKing = typeof game.cfg.showCalledKing === 'boolean' ? game.cfg.showCalledKing : cfgDef.showCalledKing;
  game.cfg.showPoignee = typeof game.cfg.showPoignee === 'boolean' ? game.cfg.showPoignee : cfgDef.showPoignee;
  game.cfg.showChelem = typeof game.cfg.showChelem === 'boolean' ? game.cfg.showChelem : cfgDef.showChelem;
  game.cfg.showPetitChelem = typeof game.cfg.showPetitChelem === 'boolean' ? game.cfg.showPetitChelem : cfgDef.showPetitChelem;
  game.cfg.showMisere = typeof game.cfg.showMisere === 'boolean' ? game.cfg.showMisere : cfgDef.showMisere;
  game.cfg.autoMort = !!game.cfg.autoMort;

  const repairInt = (key, lo, hi) => {
    const raw = game.cfg[key];
    game.cfg[key] = typeof raw === 'number' && Number.isFinite(raw) ? clamp(Math.round(raw), lo, hi) : cfgDef[key];
  };
  repairInt('multPrise', 1, 20);
  repairInt('multGarde', 1, 20);
  repairInt('multGardeSans', 1, 20);
  repairInt('multGardeContre', 1, 20);
  repairInt('baseContract', 0, 200);
  repairInt('petitBonus', 0, 100);
  repairInt('poigneeSimple', 0, 200);
  repairInt('poigneeDouble', 0, 200);
  repairInt('poigneeTriple', 0, 200);
  repairInt('chelemAnnounced', 0, 1000);
  repairInt('chelemUnannounced', 0, 1000);
  repairInt('chelemFailed', 0, 1000);
  repairInt('petitChelemAnnounced', 0, 1000);
  repairInt('petitChelemUnannounced', 0, 1000);
  repairInt('petitChelemFailed', 0, 1000);
  repairInt('misereBonus', 0, 100);
  repairInt('misereTetesBonus', 0, 100);
  repairInt('simpleTakerWin', -20, 20);
  repairInt('simpleTakerLose', -20, 20);
  repairInt('simplePartnerWin', -20, 20);
  repairInt('simplePartnerLose', -20, 20);
  repairInt('simpleDefWin', -20, 20);
  repairInt('simpleDefLose', -20, 20);

  const seen = new Set();
  game.players = (Array.isArray(game.players) ? game.players : [])
    .filter((p) => p && typeof p === 'object')
    .slice(0, MAX_PLAYERS)
    .map((p, i) => {
      let id = typeof p.id === 'string' && p.id ? p.id : uid('p');
      while (seen.has(id)) id = uid('p');
      seen.add(id);
      return {
        id,
        name: typeof p.name === 'string' && p.name.trim() ? p.name.slice(0, 24) : `#${i + 1}`,
        color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : PALETTE[i % PALETTE.length],
        carryIn: Number.isFinite(p.carryIn) ? Math.round(p.carryIn) : 0,
        withdrawn: !!p.withdrawn,
      };
    });

  const phases = new Set(Object.values(PHASE));
  const validKings = new Set([...KING_SUITS, 'self']);
  const dealIds = new Set();

  game.deals = (Array.isArray(game.deals) ? game.deals : [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => {
      let id = typeof d.id === 'string' && d.id ? d.id : uid('d');
      while (dealIds.has(id)) id = uid('d');
      dealIds.add(id);
      const entries = {};
      const src = d.entries && typeof d.entries === 'object' ? d.entries : {};
      for (const [pid, raw] of Object.entries(src)) {
        if (!raw || typeof raw !== 'object') continue;
        if (pid === '__proto__' || pid === 'constructor' || pid === 'prototype') continue;
        entries[pid] = {
          out: !!raw.out,
          adj: Number.isFinite(raw.adj) ? Math.round(raw.adj) : 0,
          misere: !!raw.misere,
          misereTetes: !!raw.misereTetes,
        };
      }
      const phase = phases.has(d.phase) ? d.phase : PHASE.PENDING;
      const oudlers =
        typeof d.oudlers === 'number' && Number.isInteger(d.oudlers) && d.oudlers >= 0 && d.oudlers <= 3
          ? d.oudlers
          : null;
      const takerPoints = typeof d.takerPoints === 'number' && Number.isFinite(d.takerPoints) ? roundHalf(d.takerPoints) : null;
      return {
        id,
        dealerId: typeof d.dealerId === 'string' ? d.dealerId : null,
        dealerLocked: !!d.dealerLocked,
        phase,
        recorded: !!d.recorded || phase === PHASE.DONE,
        passed: !!d.passed,
        order: Array.isArray(d.order) && d.order.every((x) => typeof x === 'string') ? d.order.slice() : null,
        takerId: typeof d.takerId === 'string' ? d.takerId : null,
        bid: BIDS.includes(d.bid) ? d.bid : null,
        calledKing: validKings.has(d.calledKing) ? d.calledKing : null,
        partnerId: typeof d.partnerId === 'string' ? d.partnerId : null,
        alone: !!d.alone,
        oudlers,
        takerPoints,
        attackWon: typeof d.attackWon === 'boolean' ? d.attackWon : null,
        petit: PETIT_SIDES.includes(d.petit) ? d.petit : 'none',
        poignee: POIGNEES.includes(d.poignee) ? d.poignee : 'none',
        chelem: CHELEMS.includes(d.chelem) ? d.chelem : 'none',
        entries,
      };
    });

  const ids = new Set(game.players.map((p) => p.id));
  for (const deal of game.deals) {
    if (deal.dealerId && !ids.has(deal.dealerId)) {
      deal.dealerId = null;
      deal.dealerLocked = false;
    }
  }
  if (!ids.has(game.firstDealerId)) {
    game.firstDealerId = game.players.length ? game.players[0].id : null;
  }

  syncEntries(game);
  normalizeDealers(game);
  return game;
}
