/**
 * Raw score export.
 *
 * Produces two formats from the same Tarot game:
 *   - CSV (long-form deal-by-player rows + wide summary table), RFC 4180 and
 *     formula-injection safe;
 *   - JSON, the complete structured game with Tarot deal metadata.
 */

import {
  PHASE,
  bidOrder,
  calcDealScores,
  dealAttackWon,
  dealMargin,
  entryOf,
  playerById,
  scoresAfter,
  totals,
} from './model.js';
import { t } from './i18n.js';

export function csvField(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (/^[\s\u00a0]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows) {
  return rows.map((row) => row.map(csvField).join(',')).join('\r\n');
}

function statusToken(deal) {
  if (deal.phase === PHASE.DONE) return deal.passed ? 'passed' : 'played';
  if (deal.phase === PHASE.SKIPPED) return 'skipped';
  if (deal.phase === PHASE.CONTRACT || deal.phase === PHASE.RESULT) return 'in_progress';
  return 'pending';
}

function roleToken(deal, playerId) {
  const entry = entryOf(deal, playerId);
  if (!entry || entry.out) return 'sat_out';
  if (deal.passed) return 'passed';
  if (deal.takerId === playerId) return 'taker';
  if (deal.partnerId === playerId && !deal.alone) return 'partner';
  return 'defense';
}

export function gameToRows(game) {
  const header = [
    t('export.header.deal'),
    t('export.header.status'),
    t('export.header.dealer'),
    t('export.header.contract'),
    t('export.header.oudlers'),
    t('export.header.cardPoints'),
    t('export.header.outcome'),
    t('export.header.bonuses'),
    t('common.player'),
    t('export.header.role'),
    t('export.header.adjust'),
    t('export.header.points'),
    t('export.header.running'),
  ];

  const rows = [header];
  game.deals.forEach((deal, index) => {
    const running = scoresAfter(game, index + 1);
    const dealer = playerById(game, deal.dealerId);
    const { scores } = deal.phase === PHASE.DONE ? calcDealScores(game, deal) : { scores: {} };
    const won = dealAttackWon(deal);
    const margin = dealMargin(deal);
    const bonusTokens = [];
    if (deal.petit && deal.petit !== 'none') bonusTokens.push(`petit:${deal.petit}`);
    if (deal.poignee && deal.poignee !== 'none') bonusTokens.push(`poignee:${deal.poignee}`);
    if (deal.chelem && deal.chelem !== 'none') bonusTokens.push(`chelem:${deal.chelem}`);
    const bonusStr = bonusTokens.join(';');

    for (const playerId of bidOrder(game, deal)) {
      const player = playerById(game, playerId);
      const entry = entryOf(deal, playerId);
      const out = entry && entry.out;
      rows.push([
        index + 1,
        out ? 'sat_out' : statusToken(deal),
        dealer ? dealer.name : '',
        deal.passed ? 'pass' : deal.bid || '',
        deal.passed || deal.oudlers === null ? '' : deal.oudlers,
        deal.passed || deal.takerPoints === null ? '' : deal.takerPoints,
        deal.passed ? 'pass' : won === null ? '' : won ? (margin ? `+${margin.diff}` : 'won') : (margin ? `-${margin.diff}` : 'lost'),
        deal.passed ? '' : bonusStr,
        player.name,
        roleToken(deal, playerId),
        entry && entry.adj ? entry.adj : 0,
        deal.phase === PHASE.DONE ? scores[playerId] ?? 0 : '',
        running[playerId],
      ]);
    }
  });
  return rows;
}

export function gameToSummaryRows(game) {
  const finals = totals(game);
  const rows = [[t('export.header.deal'), t('export.header.contract'), ...game.players.map((p) => p.name)]];
  game.deals.forEach((deal, index) => {
    const { scores } = deal.phase === PHASE.DONE ? calcDealScores(game, deal) : { scores: {} };
    rows.push([
      index + 1,
      deal.passed ? 'pass' : deal.bid || '',
      ...game.players.map((p) => {
        const entry = entryOf(deal, p.id);
        if (!entry || entry.out || deal.phase !== PHASE.DONE) return '';
        return scores[p.id] ?? 0;
      }),
    ]);
  });
  rows.push([t('common.total'), '', ...game.players.map((p) => finals[p.id])]);
  return rows;
}

export function gameToCsv(game) {
  return `${toCsv(gameToRows(game))}\r\n\r\n${toCsv(gameToSummaryRows(game))}\r\n`;
}

export function gameToJson(game) {
  const finals = totals(game);
  return JSON.stringify(
    {
      app: 'Le Tarot',
      schema: game.v,
      exported: new Date().toISOString(),
      game: {
        id: game.id,
        name: game.name,
        created: new Date(game.created).toISOString(),
        updated: new Date(game.updated).toISOString(),
        finished: game.finished,
        targetDeals: game.targetDeals,
        scoring: game.cfg,
      },
      players: game.players.map((p) => ({
        name: p.name,
        seat: game.players.indexOf(p) + 1,
        carryIn: p.carryIn,
        total: finals[p.id],
      })),
      deals: game.deals.map((deal, index) => {
        const { scores } = deal.phase === PHASE.DONE ? calcDealScores(game, deal) : { scores: {} };
        return {
          number: index + 1,
          status: statusToken(deal),
          dealer: (playerById(game, deal.dealerId) || {}).name || null,
          taker: (playerById(game, deal.takerId) || {}).name || null,
          partner: !deal.alone ? (playerById(game, deal.partnerId) || {}).name || null : null,
          alone: !!deal.alone,
          contract: deal.bid,
          calledKing: deal.calledKing,
          oudlers: deal.oudlers,
          takerPoints: deal.takerPoints,
          attackWon: dealAttackWon(deal),
          petit: deal.petit,
          poignee: deal.poignee,
          chelem: deal.chelem,
          results: game.players.map((p) => {
            const entry = entryOf(deal, p.id) || {};
            return {
              player: p.name,
              role: roleToken(deal, p.id),
              satOut: !!entry.out,
              misere: !!entry.misere,
              adjustment: entry.adj || 0,
              points: deal.phase === PHASE.DONE ? scores[p.id] ?? 0 : null,
            };
          }),
        };
      }),
    },
    null,
    2
  );
}

const COMBINING_LO = 0x300;
const COMBINING_HI = 0x36f;

function asciiFold(text) {
  return Array.from(text.normalize('NFD'))
    .filter((ch) => {
      const code = ch.codePointAt(0);
      return code < COMBINING_LO || code > COMBINING_HI;
    })
    .join('');
}

export function exportFilename(game, extension) {
  const stamp = new Date(game.updated || Date.now()).toISOString().slice(0, 10);
  const slug =
    asciiFold(game.name || 'tarot')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 40) || 'tarot';
  return `${slug}-${stamp}.${extension}`;
}
