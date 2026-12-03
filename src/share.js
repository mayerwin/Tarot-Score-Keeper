/**
 * Shareable game links.
 *
 * The entire Tarot game is packed into a positional array (no keys, seat
 * indices instead of player ids), deflated, and base64url-encoded into the URL
 * fragment. The fragment never reaches a server.
 *
 *   "A" + base64url(deflate-raw(utf8(json)))   compressed
 *   "B" + base64url(utf8(json))                fallback
 */

import {
  BELOTE_SPLITS,
  BIDS,
  CHELEMS,
  KING_SUITS,
  MAX_PLAYERS,
  MISERE_MODES,
  PALETTE,
  PETIT_SIDES,
  PHASE,
  POIGNEES,
  SCHEMA_VERSION,
  SCORING_MODES,
  sanitizeGame,
  uid,
} from './model.js';

export const PAYLOAD_KEY = 'g';

/** Generous for any real Tarot evening, and a hard stop for a hostile link. */
export const MAX_DEALS = 400;

const MAX_PAYLOAD_CHARS = 200_000;
const MAX_INFLATED_BYTES = 2_000_000;
const PHASE_ORDER = [PHASE.PENDING, PHASE.CONTRACT, PHASE.RESULT, PHASE.DONE, PHASE.SKIPPED];
const KING_ORDER = [...KING_SUITS, 'self'];

export const LONG_URL = 1800;

/* ------------------------------------------------------------------ pack */

function packEntry(entry) {
  const arr = [
    entry && entry.out ? 1 : 0,
    entry && Number.isFinite(entry.adj) ? entry.adj : 0,
    entry && entry.misere ? 1 : 0,
  ];
  if (entry && entry.misereTetes) arr.push(1);
  return arr;
}

function packConfig(cfg) {
  return [
    Math.max(0, SCORING_MODES.indexOf(cfg.mode)),
    cfg.multPrise,
    cfg.multGarde,
    cfg.multGardeSans,
    cfg.multGardeContre,
    cfg.baseContract,
    cfg.petitBonus,
    cfg.poigneeSimple,
    cfg.poigneeDouble,
    cfg.poigneeTriple,
    cfg.chelemAnnounced,
    cfg.chelemUnannounced,
    cfg.chelemFailed,
    cfg.misereBonus,
    Math.max(0, BELOTE_SPLITS.indexOf(cfg.beloteSplit)),
    cfg.beloteFailMult ? 1 : 0,
    cfg.simpleScaleByContract ? 1 : 0,
    cfg.simpleScaleSolo ? 1 : 0,
    cfg.simpleTakerWin,
    cfg.simpleTakerLose,
    cfg.simplePartnerWin,
    cfg.simplePartnerLose,
    cfg.simpleDefWin,
    cfg.simpleDefLose,
    cfg.autoMort ? 1 : 0,
    cfg.showCalledKing ? 1 : 0,
    cfg.showPoignee !== false ? 1 : 0,
    cfg.showChelem !== false ? 1 : 0,
    cfg.showPetitChelem ? 1 : 0,
    cfg.showMisere ? 1 : 0,
    cfg.petitChelemAnnounced,
    cfg.petitChelemUnannounced,
    cfg.petitChelemFailed,
    Math.max(0, MISERE_MODES.indexOf(cfg.misereMode)),
    cfg.misereTetesBonus,
  ];
}

function unpackConfig(arr) {
  if (!Array.isArray(arr)) return {};
  const [
    modeIdx,
    multPrise,
    multGarde,
    multGardeSans,
    multGardeContre,
    baseContract,
    petitBonus,
    poigneeSimple,
    poigneeDouble,
    poigneeTriple,
    chelemAnnounced,
    chelemUnannounced,
    chelemFailed,
    misereBonus,
    beloteSplitIdx,
    beloteFailMult,
    simpleScaleByContract,
    simpleScaleSolo,
    simpleTakerWin,
    simpleTakerLose,
    simplePartnerWin,
    simplePartnerLose,
    simpleDefWin,
    simpleDefLose,
    autoMort,
    showCalledKing,
    showPoignee,
    showChelem,
    showPetitChelem,
    showMisere,
    petitChelemAnnounced,
    petitChelemUnannounced,
    petitChelemFailed,
    misereModeIdx,
    misereTetesBonus,
  ] = arr;
  return {
    mode: SCORING_MODES[modeIdx] || 'official',
    multPrise,
    multGarde,
    multGardeSans,
    multGardeContre,
    baseContract,
    petitBonus,
    poigneeSimple,
    poigneeDouble,
    poigneeTriple,
    chelemAnnounced,
    chelemUnannounced,
    chelemFailed,
    ...(petitChelemAnnounced !== undefined ? { petitChelemAnnounced } : {}),
    ...(petitChelemUnannounced !== undefined ? { petitChelemUnannounced } : {}),
    ...(petitChelemFailed !== undefined ? { petitChelemFailed } : {}),
    misereBonus,
    ...(misereTetesBonus !== undefined ? { misereTetesBonus } : {}),
    ...(misereModeIdx !== undefined ? { misereMode: MISERE_MODES[misereModeIdx] || 'per_opponent' } : {}),
    beloteSplit: BELOTE_SPLITS[beloteSplitIdx] || 'role',
    beloteFailMult: beloteFailMult !== 0,
    simpleScaleByContract: simpleScaleByContract !== 0,
    simpleScaleSolo: simpleScaleSolo !== 0,
    simpleTakerWin,
    simpleTakerLose,
    simplePartnerWin,
    simplePartnerLose,
    simpleDefWin,
    simpleDefLose,
    autoMort: autoMort === 1,
    ...(showCalledKing !== undefined ? { showCalledKing: showCalledKing === 1 } : {}),
    ...(showPoignee !== undefined ? { showPoignee: showPoignee !== 0 } : {}),
    ...(showChelem !== undefined ? { showChelem: showChelem !== 0 } : {}),
    ...(showPetitChelem !== undefined ? { showPetitChelem: showPetitChelem === 1 } : {}),
    ...(showMisere !== undefined ? { showMisere: showMisere === 1 } : {}),
  };
}

/** Convert a game into its compact wire form. Pure; does not mutate the input. */
export function packGame(game) {
  const seat = new Map(game.players.map((p, i) => [p.id, i]));
  const seatOf = (id) => (seat.has(id) ? seat.get(id) : -1);

  return [
    SCHEMA_VERSION,
    game.name || '',
    game.created || Date.now(),
    game.finished ? 1 : 0,
    game.targetDeals || 0,
    packConfig(game.cfg),
    game.players.map((p) => {
      const idx = PALETTE.indexOf(p.color);
      return [p.name, idx >= 0 ? idx : p.color, p.carryIn || 0, p.withdrawn ? 1 : 0];
    }),
    seatOf(game.firstDealerId),
    game.deals.map((d) => [
      Math.max(0, PHASE_ORDER.indexOf(d.phase)),
      seatOf(d.dealerId),
      d.dealerLocked ? 1 : 0,
      d.recorded ? 1 : 0,
      d.passed ? 1 : 0,
      seatOf(d.takerId),
      BIDS.indexOf(d.bid),
      KING_ORDER.indexOf(d.calledKing),
      seatOf(d.partnerId),
      d.alone ? 1 : 0,
      d.oudlers === null ? -1 : d.oudlers,
      d.takerPoints === null ? -1 : Math.round(d.takerPoints * 2), // integer half-points!
      d.attackWon === null ? -1 : d.attackWon ? 1 : 0,
      Math.max(0, PETIT_SIDES.indexOf(d.petit)),
      Math.max(0, POIGNEES.indexOf(d.poignee)),
      Math.max(0, CHELEMS.indexOf(d.chelem)),
      game.players.map((p) => packEntry(d.entries[p.id])),
      Array.isArray(d.order) ? d.order.map(seatOf).filter((i) => i >= 0) : null,
    ]),
  ];
}

/** Rebuild a game from its wire form. Throws on anything malformed. */
export function unpackGame(data) {
  if (!Array.isArray(data) || data.length < 9) throw new Error('bad payload shape');
  const [, name, created, finished, targetDeals, cfgArr, playersArr, firstDealerSeat, dealsArr] = data;
  if (!Array.isArray(cfgArr) || !Array.isArray(playersArr) || !Array.isArray(dealsArr)) {
    throw new Error('bad payload fields');
  }
  if (playersArr.length === 0) throw new Error('no players');
  if (playersArr.length > MAX_PLAYERS) throw new Error('too many players');
  if (dealsArr.length > MAX_DEALS) throw new Error('too many deals');

  const players = playersArr.map((p, i) => {
    const [pname, color, carryIn, withdrawn] = Array.isArray(p) ? p : [];
    return {
      id: uid('p'),
      name: typeof pname === 'string' ? pname : `#${i + 1}`,
      color: typeof color === 'number' ? PALETTE[color] || PALETTE[i % PALETTE.length] : color,
      carryIn: Number.isFinite(carryIn) ? carryIn : 0,
      withdrawn: withdrawn === 1,
    };
  });
  const idAt = (seatIdx) => (Number.isInteger(seatIdx) && players[seatIdx] ? players[seatIdx].id : null);

  const deals = dealsArr.map((d) => {
    const [
      phaseCode,
      dealerSeat,
      dealerLocked,
      recorded,
      passed,
      takerSeat,
      bidIdx,
      kingIdx,
      partnerSeat,
      alone,
      oudlers,
      halfPts,
      attackWonCode,
      petitIdx,
      poigneeIdx,
      chelemIdx,
      seats,
      orderSeats,
    ] = Array.isArray(d) ? d : [];

    const entries = {};
    const seatList = Array.isArray(seats) ? seats : [];
    players.forEach((p, i) => {
      const [out, adj, misere, misereTetes] = Array.isArray(seatList[i]) ? seatList[i] : [];
      entries[p.id] = {
        out: out === 1,
        adj: Number.isFinite(adj) ? adj : 0,
        misere: misere === 1,
        misereTetes: misereTetes === 1,
      };
    });

    return {
      id: uid('d'),
      phase: PHASE_ORDER[phaseCode] || PHASE.PENDING,
      dealerId: idAt(dealerSeat),
      dealerLocked: dealerLocked === 1,
      recorded: recorded === 1,
      passed: passed === 1,
      takerId: idAt(takerSeat),
      bid: bidIdx >= 0 ? BIDS[bidIdx] || null : null,
      calledKing: kingIdx >= 0 ? KING_ORDER[kingIdx] || null : null,
      partnerId: idAt(partnerSeat),
      alone: alone === 1,
      oudlers: Number.isInteger(oudlers) && oudlers >= 0 && oudlers <= 3 ? oudlers : null,
      takerPoints: Number.isFinite(halfPts) && halfPts >= 0 ? halfPts / 2 : null,
      attackWon: attackWonCode === 1 ? true : attackWonCode === 0 ? false : null,
      petit: PETIT_SIDES[petitIdx] || 'none',
      poignee: POIGNEES[poigneeIdx] || 'none',
      chelem: CHELEMS[chelemIdx] || 'none',
      entries,
      order: Array.isArray(orderSeats) ? orderSeats.map(idAt).filter(Boolean) : null,
    };
  });

  const game = sanitizeGame({
    id: uid('g'),
    name: typeof name === 'string' ? name : '',
    created: Number.isFinite(created) ? created : Date.now(),
    updated: Date.now(),
    finished: finished === 1,
    targetDeals: Number.isFinite(targetDeals) ? targetDeals : 0,
    players,
    cfg: unpackConfig(cfgArr),
    firstDealerId: idAt(firstDealerSeat),
    deals,
  });
  if (!game) throw new Error('payload did not survive validation');
  return game;
}

/* ------------------------------------------------------------ base64url */

export function bytesToBase64Url(bytes) {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(text) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/* ---------------------------------------------------------- compression */

export function canCompress() {
  return typeof CompressionStream === 'function';
}

async function through(transform, bytes) {
  const writer = transform.writable.getWriter();
  const written = writer
    .write(bytes)
    .then(() => writer.close())
    .catch(() => {});
  const buffer = await new Response(transform.readable).arrayBuffer();
  await written;
  return new Uint8Array(buffer);
}

async function deflate(bytes) {
  return through(new CompressionStream('deflate-raw'), bytes);
}

async function inflate(bytes) {
  return through(new DecompressionStream('deflate-raw'), bytes);
}

/* -------------------------------------------------------------- payload */

export async function encodeGame(game) {
  const json = JSON.stringify(packGame(game));
  const bytes = new TextEncoder().encode(json);
  if (canCompress()) {
    try {
      return `A${bytesToBase64Url(await deflate(bytes))}`;
    } catch {
      /* fall through to uncompressed form */
    }
  }
  return `B${bytesToBase64Url(bytes)}`;
}

export async function decodePayload(payload) {
  if (typeof payload !== 'string' || payload.length < 2) throw new Error('empty payload');
  if (payload.length > MAX_PAYLOAD_CHARS) throw new Error('payload too large');

  const tag = payload[0];
  const body = payload.slice(1);
  let bytes = base64UrlToBytes(body);
  if (tag === 'A') {
    if (typeof DecompressionStream !== 'function') throw new Error('compression unsupported here');
    bytes = await inflate(bytes);
  } else if (tag !== 'B') {
    throw new Error(`unknown payload format "${tag}"`);
  }
  if (bytes.length > MAX_INFLATED_BYTES) throw new Error('payload too large');

  return unpackGame(JSON.parse(new TextDecoder().decode(bytes)));
}

/* ------------------------------------------------------------------ url */

export async function buildShareUrl(game, baseUrl) {
  const payload = await encodeGame(game);
  const base = String(baseUrl).split('#')[0];
  return `${base}#${PAYLOAD_KEY}=${payload}`;
}

export function readSharePayload(input) {
  if (typeof input !== 'string') return null;
  const hashAt = input.indexOf('#');
  const fragment = hashAt >= 0 ? input.slice(hashAt + 1) : input;
  if (!fragment) return null;
  for (const part of fragment.split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq) !== PAYLOAD_KEY) continue;
    const raw = part.slice(eq + 1);
    if (!raw) return null;
    if (!raw.includes('%')) return raw;
    try {
      return decodeURIComponent(raw) || null;
    } catch {
      return raw;
    }
  }
  return null;
}
