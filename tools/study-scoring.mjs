/**
 * Reproducible 10,000-Game French Tarot Scoring Study.
 *
 * Imports the app's live `src/model.js` engine (`calcDealScores`,
 * `defaultConfig`, `SIMPLE_PRESETS`) directly so every reported correlation,
 * winner agreement rate, and expected value corresponds 1:1 with the scoring
 * code shipped to users.
 *
 * Usage:
 *   npm run study
 *   node tools/study-scoring.mjs --json   (also prints machine-readable JSON)
 */

import * as M from '../src/model.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261130);

function randn() {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function buildDeck() {
  const deck = [];
  deck.push({ type: 'excuse', rank: 0, pts: 4.5, oudler: true });
  for (let r = 1; r <= 21; r += 1) {
    deck.push({ type: 'trump', rank: r, pts: r === 1 || r === 21 ? 4.5 : 0.5, oudler: r === 1 || r === 21 });
  }
  for (let s = 0; s < 4; s += 1) {
    for (let r = 1; r <= 14; r += 1) {
      const pts = r === 14 ? 4.5 : r === 13 ? 3.5 : r === 12 ? 2.5 : r === 11 ? 1.5 : 0.5;
      deck.push({ type: 'suit', suit: s, rank: r, pts, oudler: false });
    }
  }
  return deck;
}

const BASE_DECK = buildDeck();
const MULT = { prise: 1, garde: 2, garde_sans: 4, garde_contre: 6 };

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function evaluateHand(cards, numPlayers) {
  const trumps = [];
  let hasExcuse = false;
  let has21 = false;
  let hasPetit = false;
  const suitCounts = [0, 0, 0, 0];
  const kings = [false, false, false, false];
  const queens = [false, false, false, false];
  let honorScore = 0;
  let cardPts = 0;

  for (const c of cards) {
    cardPts += c.pts;
    if (c.type === 'excuse') hasExcuse = true;
    else if (c.type === 'trump') {
      trumps.push(c.rank);
      if (c.rank === 21) has21 = true;
      if (c.rank === 1) hasPetit = true;
    } else {
      suitCounts[c.suit] += 1;
      if (c.rank === 14) {
        kings[c.suit] = true;
        honorScore += 6;
      } else if (c.rank === 13) {
        queens[c.suit] = true;
        honorScore += 3;
      } else if (c.rank === 12) honorScore += 2;
      else if (c.rank === 11) honorScore += 1;
    }
  }

  const numTrumps = trumps.length + (hasExcuse ? 1 : 0);
  const highTrumps = trumps.filter((r) => r >= 15).length;

  let score = 0;
  if (has21) score += 10;
  if (hasExcuse) score += 8;
  if (hasPetit) {
    if (trumps.length >= 6) score += 9;
    else if (trumps.length >= 5) score += 6;
    else if (trumps.length >= 4) score += 3;
    else score -= 3;
  }
  score += trumps.length * 2 + highTrumps * 1.5 + honorScore;
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] === 0) score += 5;
    else if (suitCounts[s] === 1) score += 3;
    if (suitCounts[s] >= 5) score += (suitCounts[s] - 4) * 3;
  }

  const expectedAvg = numPlayers === 3 ? 52 : numPlayers === 4 ? 39 : 33;
  const relativeStrength = score - expectedAvg;

  const [sT, dT, tT] = M.poigneeThresholds(numPlayers);
  let poignee = 'none';
  if (numTrumps >= tT) poignee = 'triple';
  else if (numTrumps >= dT) poignee = 'double';
  else if (numTrumps >= sT) poignee = 'simple';

  return {
    relativeStrength,
    numTrumps,
    has21,
    hasExcuse,
    hasPetit,
    oudlers: (has21 ? 1 : 0) + (hasExcuse ? 1 : 0) + (hasPetit ? 1 : 0),
    kings,
    queens,
    cardPts,
    poignee,
  };
}

function simulatePlayedDeal(numPlayers, skills, aggressions) {
  let passesBefore = 0;
  for (;;) {
    const deck = shuffle(BASE_DECK);
    const dogSize = numPlayers === 5 ? 3 : 6;
    const handSize = (78 - dogSize) / numPlayers;

    const hands = [];
    for (let i = 0; i < numPlayers; i += 1) {
      hands.push(deck.slice(i * handSize, (i + 1) * handSize));
    }
    const dog = deck.slice(numPlayers * handSize);

    const evals = hands.map((h) => evaluateHand(h, numPlayers));
    const dogEval = evaluateHand(dog, numPlayers);

    const thr =
      numPlayers === 5
        ? { p: 1.5, g: 7.2, gs: 17.5, gc: 24.5 }
        : numPlayers === 4
          ? { p: 2.5, g: 8.5, gs: 19.5, gc: 27.0 }
          : { p: 3.5, g: 10.5, gs: 23.0, gc: 31.5 };

    let bestBid = null;
    let bestLevel = 0;
    let taker = -1;
    const BID_ORDER = [null, 'prise', 'garde', 'garde_sans', 'garde_contre'];

    const start = Math.floor(rng() * numPlayers);
    for (let k = 0; k < numPlayers; k += 1) {
      const i = (start + k) % numPlayers;
      const str = evals[i].relativeStrength + aggressions[i] * 2.2 + randn() * 2.5;
      let level = 0;
      if (str >= thr.gc && evals[i].oudlers >= 2) level = 4;
      else if (str >= thr.gs && evals[i].oudlers >= 1) level = 3;
      else if (str >= thr.g) level = 2;
      else if (str >= thr.p) level = 1;

      if (level > bestLevel) {
        bestLevel = level;
        bestBid = BID_ORDER[level];
        taker = i;
      }
    }

    if (taker === -1) {
      passesBefore += 1;
      if (passesBefore < 10) continue;
      taker = evals.reduce((bi, e, i) => (e.relativeStrength > evals[bi].relativeStrength ? i : bi), 0);
      bestBid = 'prise';
    }

    let partner = -1;
    if (numPlayers === 5) {
      const missingKings = [0, 1, 2, 3].filter((s) => !evals[taker].kings[s]);
      let targetRank = 14;
      let targetSuit;
      if (missingKings.length > 0) {
        targetSuit = missingKings[Math.floor(rng() * missingKings.length)];
      } else {
        const missingQueens = [0, 1, 2, 3].filter((s) => !evals[taker].queens[s]);
        if (missingQueens.length > 0) {
          targetRank = 13;
          targetSuit = missingQueens[Math.floor(rng() * missingQueens.length)];
        } else {
          targetSuit = 0;
        }
      }
      for (let i = 0; i < numPlayers; i += 1) {
        if (hands[i].some((c) => c.type === 'suit' && c.suit === targetSuit && c.rank === targetRank)) {
          partner = i === taker ? -1 : i;
          break;
        }
      }
    }

    const attackIds = partner >= 0 ? [taker, partner] : [taker];
    const defenseIds = [];
    for (let i = 0; i < numPlayers; i += 1) {
      if (!attackIds.includes(i)) defenseIds.push(i);
    }

    const dogToAttack = bestBid !== 'garde_contre';
    const dogSeen = bestBid === 'prise' || bestBid === 'garde';

    const attTrumps = attackIds.reduce((s, i) => s + evals[i].numTrumps, 0) + (dogSeen ? dogEval.numTrumps : 0);
    const defTrumps = defenseIds.reduce((s, i) => s + evals[i].numTrumps, 0) + (!dogSeen ? dogEval.numTrumps * 0.5 : 0);

    const attHas21 = attackIds.some((i) => evals[i].has21) || (dogToAttack && dogEval.has21);
    const attHasExcuse = attackIds.some((i) => evals[i].hasExcuse) || (dogToAttack && dogEval.hasExcuse);
    const attStartsPetit = attackIds.some((i) => evals[i].hasPetit) || (dogToAttack && dogEval.hasPetit);

    const trumpAdv = attTrumps - defTrumps;
    let attEndsPetit = attStartsPetit;
    if (attStartsPetit) {
      const loseProb = Math.max(0.05, Math.min(0.45, 0.22 - trumpAdv * 0.025));
      if (rng() < loseProb) attEndsPetit = false;
    } else {
      const huntProb = Math.max(0.04, Math.min(0.42, 0.14 + trumpAdv * 0.022));
      if (rng() < huntProb) attEndsPetit = true;
    }

    const oudlers = (attHas21 ? 1 : 0) + (attHasExcuse ? 1 : 0) + (attEndsPetit ? 1 : 0);
    const threshold = M.targetForOudlers(oudlers);

    const attRawPts = attackIds.reduce((s, i) => s + evals[i].cardPts, 0) + (dogToAttack ? dogEval.cardPts : 0);
    const attStrength = attackIds.reduce((s, i) => s + evals[i].relativeStrength, 0);
    const defStrength = defenseIds.reduce((s, i) => s + evals[i].relativeStrength, 0);
    const attSkill = attackIds.reduce((s, i) => s + skills[i], 0) / attackIds.length;
    const defSkill = defenseIds.reduce((s, i) => s + skills[i], 0) / defenseIds.length;

    const ecartAdvantage = dogSeen ? 4.2 : bestBid === 'garde_sans' ? 0.5 : -7.0;
    const soloPenalty = numPlayers === 5 && partner === -1 ? -6.5 : 0;
    const nOffset = numPlayers === 5 ? 16.5 : numPlayers === 4 ? 15.8 : 14.5;
    const meanPts =
      0.56 * attRawPts +
      nOffset +
      0.32 * (attStrength - defStrength * (attackIds.length / defenseIds.length)) +
      ecartAdvantage +
      soloPenalty +
      2.8 * (attSkill - defSkill);

    let takerPoints = M.roundHalf(meanPts + randn() * 9.5);

    let chelem = 'none';
    if (takerPoints >= 85 && attTrumps >= 12 && rng() < 0.35) {
      takerPoints = 91;
      chelem = rng() < 0.55 ? 'announced_made' : 'unannounced_made';
    } else if (bestBid === 'garde_contre' && attTrumps >= 13 && rng() < 0.08) {
      if (takerPoints >= 76) {
        takerPoints = 91;
        chelem = 'announced_made';
      } else {
        chelem = 'announced_failed';
      }
    } else if (takerPoints <= 5 && defTrumps >= 13 && rng() < 0.15) {
      takerPoints = 0;
      chelem = 'defense_made';
    }

    const attackWon = takerPoints >= threshold;

    let petit = 'none';
    if (rng() < 0.15) {
      const attPetitProb = attEndsPetit ? (attackWon ? 0.8 : 0.42) : attackWon ? 0.28 : 0.12;
      petit = rng() < attPetitProb ? 'attack' : 'defense';
    }

    const pRank = { none: 0, simple: 1, double: 2, triple: 3 };
    let poignee = 'none';
    for (let i = 0; i < numPlayers; i += 1) {
      if (evals[i].poignee !== 'none' && rng() < 0.85) {
        if (pRank[evals[i].poignee] > pRank[poignee]) poignee = evals[i].poignee;
      }
    }

    return {
      passesBefore,
      numPlayers,
      taker,
      partner,
      bid: bestBid,
      oudlers,
      threshold,
      takerPoints,
      attackWon,
      petit,
      poignee,
      chelem,
    };
  }
}

/* ----------------------------------------------------- metrics */

function ranks(arr) {
  const n = arr.length;
  const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const r = new Array(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && idx[j + 1].v === idx[i].v) j += 1;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) r[idx[k].i] = avg;
    i = j + 1;
  }
  return r;
}

function pearson(x, y) {
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i += 1) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const ax = x[i] - mx;
    const ay = y[i] - my;
    num += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
}

function spearman(x, y) {
  return pearson(ranks(x), ranks(y));
}

function kendall(x, y) {
  const n = x.length;
  let conc = 0;
  let disc = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const s = (x[i] - x[j]) * (y[i] - y[j]);
      if (s > 0) conc += 1;
      else if (s < 0) disc += 1;
    }
  }
  return conc + disc > 0 ? (conc - disc) / (conc + disc) : 0;
}

function winnerAgrees(ref, test) {
  const maxRef = Math.max(...ref);
  const maxTest = Math.max(...test);
  const refW = ref.map((v, i) => (v === maxRef ? i : -1)).filter((i) => i >= 0);
  const testW = test.map((v, i) => (v === maxTest ? i : -1)).filter((i) => i >= 0);
  const overlap = testW.filter((w) => refW.includes(w)).length;
  return overlap / Math.max(refW.length, testW.length);
}

function exactOrderMatch(ref, test) {
  const r1 = ranks(ref);
  const r2 = ranks(test);
  return r1.every((v, i) => v === r2[i]) ? 1 : 0;
}

function relRmse(ref, test) {
  const n = ref.length;
  const mean = (a) => a.reduce((s, v) => s + v, 0) / n;
  const std = (a, m) => Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / n);
  const m1 = mean(ref);
  const m2 = mean(test);
  const s1 = std(ref, m1);
  const s2 = std(test, m2);
  if (s1 === 0 || s2 === 0) return 1;
  let err = 0;
  for (let i = 0; i < n; i += 1) {
    err += ((ref[i] - m1) / s1 - (test[i] - m2) / s2) ** 2;
  }
  return Math.sqrt(err / n);
}

/* --------------------------------------------------- build 10,000 games */

const SHELLS = {};
for (const n of [3, 4, 5]) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, withdrawn: false, carryIn: 0 }));
  const entries = {};
  for (const p of players) entries[p.id] = M.makeEntry();
  SHELLS[n] = { players, entries, ids: players.map((p) => p.id) };
}

function toAppDeal(sim) {
  const shell = SHELLS[sim.numPlayers];
  return {
    passed: false,
    takerId: shell.ids[sim.taker],
    partnerId: sim.partner >= 0 ? shell.ids[sim.partner] : null,
    alone: sim.numPlayers >= 5 && sim.partner < 0,
    bid: sim.bid,
    oudlers: sim.oudlers,
    takerPoints: sim.takerPoints,
    attackWon: sim.attackWon,
    petit: sim.petit,
    poignee: sim.poignee,
    chelem: sim.chelem,
    entries: shell.entries,
  };
}

function scoreWithAppCfg(sim, cfg) {
  const shell = SHELLS[sim.numPlayers];
  const { scores } = M.calcDealScores(shell, sim.appDeal, cfg);
  return shell.ids.map((id) => scores[id]);
}

const NUM_GAMES = 10000;
const games = [];
let playedDeals = 0;
let passedDeals = 0;
const bidCounts = { prise: 0, garde: 0, garde_sans: 0, garde_contre: 0 };
const bidWins = { prise: 0, garde: 0, garde_sans: 0, garde_contre: 0 };
let petitCount = 0;
let poigneeCount = 0;
let chelemCount = 0;
let solo5Count = 0;
let partner5Count = 0;

const OFFICIAL_CFG = M.defaultConfig();

for (let g = 0; g < NUM_GAMES; g += 1) {
  const numPlayers = g < 5000 ? 5 : g < 8500 ? 4 : 3;
  const numDeals = 12 + Math.floor(rng() * 9); // 12..20 played deals (mean 16)
  const skills = Array.from({ length: numPlayers }, () => randn() * 0.9);
  const aggressions = Array.from({ length: numPlayers }, () => randn() * 0.7);

  const deals = [];
  const refTot = new Array(numPlayers).fill(0);
  for (let d = 0; d < numDeals; d += 1) {
    const sim = simulatePlayedDeal(numPlayers, skills, aggressions);
    sim.appDeal = toAppDeal(sim);
    const refScores = scoreWithAppCfg(sim, OFFICIAL_CFG);
    for (let i = 0; i < numPlayers; i += 1) refTot[i] += refScores[i];
    deals.push(sim);

    playedDeals += 1;
    passedDeals += sim.passesBefore;
    bidCounts[sim.bid] += 1;
    if (sim.attackWon) bidWins[sim.bid] += 1;
    if (sim.petit !== 'none') petitCount += 1;
    if (sim.poignee !== 'none') poigneeCount += 1;
    if (sim.chelem !== 'none') chelemCount += 1;
    if (numPlayers === 5) {
      if (sim.partner >= 0) partner5Count += 1;
      else solo5Count += 1;
    }
  }
  games.push({ numPlayers, skills, deals, refTot });
}

function evalCfg(name, cfg, filterN = null) {
  let nGames = 0;
  let sumPearson = 0;
  let sumSpearman = 0;
  let sumKendall = 0;
  let sumWinner = 0;
  let sumExact = 0;
  let sumRmse = 0;
  let skillCorrSum = 0;
  let takerRelWinSum = 0;
  let takerRelWinN = 0;
  let takerRelLossSum = 0;
  let takerRelLossN = 0;

  for (const game of games) {
    if (filterN && game.numPlayers !== filterN) continue;
    nGames += 1;
    const tstTot = new Array(game.numPlayers).fill(0);
    for (const deal of game.deals) {
      const s = scoreWithAppCfg(deal, cfg);
      for (let i = 0; i < game.numPlayers; i += 1) tstTot[i] += s[i];
      const meanT = s.reduce((a, b) => a + b, 0) / game.numPlayers;
      const takerRel = s[deal.taker] - meanT;
      if (deal.attackWon) {
        takerRelWinSum += takerRel;
        takerRelWinN += 1;
      } else {
        takerRelLossSum += takerRel;
        takerRelLossN += 1;
      }
    }
    sumPearson += pearson(game.refTot, tstTot);
    sumSpearman += spearman(game.refTot, tstTot);
    sumKendall += kendall(game.refTot, tstTot);
    sumWinner += winnerAgrees(game.refTot, tstTot);
    sumExact += exactOrderMatch(game.refTot, tstTot);
    sumRmse += relRmse(game.refTot, tstTot);
    skillCorrSum += spearman(game.skills, tstTot);
  }

  const pWin = takerRelWinN / (takerRelWinN + takerRelLossN);
  const takerEV = pWin * (takerRelWinSum / takerRelWinN) + (1 - pWin) * (takerRelLossSum / takerRelLossN);

  return {
    name,
    nGames,
    pearson: sumPearson / nGames,
    spearman: sumSpearman / nGames,
    kendall: sumKendall / nGames,
    winnerPct: (100 * sumWinner) / nGames,
    exactPct: (100 * sumExact) / nGames,
    rmse: sumRmse / nGames,
    skillSpearman: skillCorrSum / nGames,
    takerEV,
  };
}

const METHODS = [
  ['Official FFT (Ground Truth)', OFFICIAL_CFG],
  ['Belote — Role-weighted (App default)', { ...OFFICIAL_CFG, mode: 'belote', beloteSplit: 'role', beloteFailMult: true }],
  ['Belote — Role-weighted (Flat 91 fail)', { ...OFFICIAL_CFG, mode: 'belote', beloteSplit: 'role', beloteFailMult: false }],
  ['Belote — Shared pool (2/3, 1/3, ÷D)', { ...OFFICIAL_CFG, mode: 'belote', beloteSplit: 'pool', beloteFailMult: true }],
  ['Belote — Flat team total (Raw)', { ...OFFICIAL_CFG, mode: 'belote', beloteSplit: 'flat', beloteFailMult: true }],
  ['Simple — Optimal FFT Proxy (App default)', { ...OFFICIAL_CFG, mode: 'simple', ...M.SIMPLE_PRESETS.optimal }],
  ['Simple — Zero-Sum × Contract', { ...OFFICIAL_CFG, mode: 'simple', ...M.SIMPLE_PRESETS.zerosum }],
  ['Simple — Shifted D=0/+1 Flat (no ×bid)', { ...OFFICIAL_CFG, mode: 'simple', ...M.SIMPLE_PRESETS.optimal, simpleScaleByContract: false }],
  ['Simple — Classic +2/+1/+1 × Contract', { ...OFFICIAL_CFG, mode: 'simple', ...M.SIMPLE_PRESETS.classic, simpleScaleByContract: true }],
  ['Simple — Classic +2/+1/+1 Flat (User initial)', { ...OFFICIAL_CFG, mode: 'simple', ...M.SIMPLE_PRESETS.classic }],
];

function printRow(r) {
  console.log(
    `${r.name.padEnd(46)} | r=${r.pearson.toFixed(4)} | ρ=${r.spearman.toFixed(4)} | τ=${r.kendall.toFixed(4)} | Win1=${r.winnerPct.toFixed(1).padStart(5)}% | Exact=${r.exactPct.toFixed(1).padStart(5)}% | zRMSE=${r.rmse.toFixed(3)} | Skillρ=${r.skillSpearman.toFixed(3)} | TakerEV=${r.takerEV.toFixed(1).padStart(6)}`
  );
}

const summary = {
  games: NUM_GAMES,
  breakdown: { fivePlayer: 5000, fourPlayer: 3500, threePlayer: 1500 },
  playedDeals,
  passedDeals,
  passRatePct: +(100 * passedDeals / (playedDeals + passedDeals)).toFixed(1),
  bids: Object.fromEntries(
    ['prise', 'garde', 'garde_sans', 'garde_contre'].map((b) => [
      b,
      {
        count: bidCounts[b],
        sharePct: +((100 * bidCounts[b]) / playedDeals).toFixed(1),
        winRatePct: +((100 * bidWins[b]) / bidCounts[b]).toFixed(1),
      },
    ])
  ),
  overallWinRatePct: +((100 * Object.values(bidWins).reduce((a, b) => a + b, 0)) / playedDeals).toFixed(1),
  fivePlayerPartnerPct: +((100 * partner5Count) / (partner5Count + solo5Count)).toFixed(1),
  bonusesPct: {
    petit: +((100 * petitCount) / playedDeals).toFixed(1),
    poignee: +((100 * poigneeCount) / playedDeals).toFixed(1),
    chelem: +((100 * chelemCount) / playedDeals).toFixed(2),
  },
  overall: METHODS.map(([name, cfg]) => evalCfg(name, cfg)),
  byPlayers: {
    5: METHODS.map(([name, cfg]) => evalCfg(name, cfg, 5)),
    4: METHODS.map(([name, cfg]) => evalCfg(name, cfg, 4)),
    3: METHODS.map(([name, cfg]) => evalCfg(name, cfg, 3)),
  },
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log('=== LE TAROT — 10,000-GAME SCORING METHODOLOGY STUDY (Live src/model.js Engine) ===');
  console.log(`Games: ${NUM_GAMES} (5p: 5000, 4p: 3500, 3p: 1500) | Played deals: ${playedDeals} (mean ${(playedDeals / NUM_GAMES).toFixed(1)}/game)`);
  console.log(`Overall attack win rate: ${summary.overallWinRatePct}% | 5p partner rate: ${summary.fivePlayerPartnerPct}%`);
  console.log(`Bonuses: Petit au bout ${summary.bonusesPct.petit}% | Poignée ${summary.bonusesPct.poignee}% | Chelem ${summary.bonusesPct.chelem}%`);
  console.log('\n--- ALL 10,000 GAMES COMBINED ---');
  for (const r of summary.overall) printRow(r);
  for (const n of [5, 4, 3]) {
    console.log(`\n--- ${n}-PLAYER TABLES (n=${summary.byPlayers[n][0].nGames}) ---`);
    for (const r of summary.byPlayers[n]) printRow(r);
  }
}
