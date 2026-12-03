/**
 * The active deal view — where Tarot is actually scored.
 *
 * Explicit two-phase rhythm for every Tarot deal:
 *   1. Contract  pick the Taker, the Bid (Prise / Garde / Garde Sans / Garde
 *                Contre), and optionally the Called King reminder at 5+ players
 *                (or record an "All pass" to advance the deal).
 *   2. Result    pick the Partner (at 5+ players), enter Oudlers & Card Points
 *                (from either Attack's or Defense's pile — or simply tap Won /
 *                Lost in Ultra-Simplified mode), add any Bonuses (Petit au
 *                bout, Poignée, Chelem, Misère), verify the live score preview
 *                for every seat, and record the deal.
 */

import { el, icon } from './../dom.js';
import { formatNumber, formatSigned, t } from './../i18n.js';
import { toast } from './../sheet.js';
import * as M from './../model.js';
import * as store from './../store.js';
import { badge, dealTimeline, heading, hint, panel, pip, status } from './../ui.js';
import { openDealSheet, openPlayerDealSheet } from './dealsheet.js';

const SUIT_GLYPH = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };

/** Session-local flag for optional exact points disclosure inside Ultra-Simplified mode. */
let showExactInSimple = false;
/** Undo stack for the +0.5 / +1 / +2 / +3 / +4 / +5 quick pair-counting tap pad. */
let tapStack = { dealId: null, side: null, steps: [] };

function phaseBar(phase) {
  const isContract = phase === M.PHASE.CONTRACT;

  const step1 = isContract
    ? el(
        'div',
        { class: 'phase', 'aria-current': 'step' },
        el('span', { class: 'phase__num', text: '1' }),
        el('span', { text: t('play.phase.contract') })
      )
    : el(
        'button',
        {
          type: 'button',
          class: 'phase is-complete',
          title: t('play.result.back'),
          'aria-label': t('play.result.back'),
          dataset: { fk: 'phase:contract' },
          onClick: () => store.backToContract(),
        },
        el('span', { class: 'phase__num' }, icon('check', { weight: 3 })),
        el('span', { text: t('play.phase.contract') })
      );

  return el(
    'div',
    { class: 'phases', role: 'group', 'aria-label': t('play.step', { n: isContract ? 1 : 2 }) },
    step1,
    el(
      'div',
      { class: 'phase', 'aria-current': isContract ? null : 'step' },
      el('span', { class: 'phase__num', text: '2' }),
      el('span', { text: t('play.phase.result') })
    )
  );
}

function dealHeader(game, deal, dealIndex, phase) {
  const dealer = M.playerById(game, deal.dealerId);
  const lead = M.playerById(game, M.leadOf(game, deal));
  const activeCount = M.activePlayerIds(game, deal).length;
  const dist = M.deckDistribution(activeCount);

  const sub = el('p', { class: 'roundhead__sub' });
  if (dealer) {
    sub.appendChild(el('span', { title: t('common.dealer') }, icon('deal'), ' ', el('b', { text: dealer.name })));
  }
  if (lead && (!dealer || lead.id !== dealer.id)) {
    sub.appendChild(el('span', { title: t('common.opens') }, icon('arrowRight'), ' ', el('b', { text: lead.name })));
  }
  sub.appendChild(
    el('span', {
      class: 'modepill',
      text: t(`scoring.mode.${game.cfg.mode}.pill`),
    })
  );

  // Left hero badge: shows contract multiplier once a bid is chosen (or bid code if flat Simple), or cards/hand before bidding
  const isFlatSimple = game.cfg.mode === 'simple' && !game.cfg.simpleScaleByContract;
  const badgeTop = deal.bid ? (isFlatSimple ? t('play.contract.bidTitle') : t(`bid.short.${deal.bid}`)) : t('play.cards');
  const badgeMain = deal.bid
    ? isFlatSimple
      ? t(`bid.short.${deal.bid}`)
      : `×${formatNumber(M.bidMultiplier(deal.bid, game.cfg))}`
    : formatNumber(dist.hand);

  const titleChildren = [
    el('span', { text: `${t('common.deal')} ` }),
    el('em', { text: formatNumber(dealIndex + 1) }),
  ];
  if (game.targetDeals > 0) {
    titleChildren.push(el('span', { class: 'muted', text: ` / ${formatNumber(game.deals.length)}` }));
  }

  const showMiniTimeline = game.deals.length > 1 || game.targetDeals > 0;

  return el(
    'section',
    { class: 'panel roundhead' },
    el(
      'div',
      { class: 'roundhead__top' },
      el(
        'div',
        { class: 'cardcount' },
        el('span', { class: 'cardcount__label', text: badgeTop }),
        el('span', { class: 'cardcount__n', text: badgeMain })
      ),
      el('div', { class: 'roundhead__text' }, el('h1', { class: 'roundhead__title', tabindex: '-1' }, ...titleChildren), sub),
      el(
        'button',
        {
          type: 'button',
          class: 'iconbtn',
          'aria-label': t('deals.detail.title', { n: dealIndex + 1 }),
          title: t('deals.detail.title', { n: dealIndex + 1 }),
          dataset: { fk: 'dealtune' },
          onClick: () => openDealSheet(dealIndex),
        },
        icon('tune')
      )
    ),
    showMiniTimeline ? dealTimeline(game, dealIndex, { mini: true }) : null,
    phaseBar(phase)
  );
}

/* ----------------------------------------------------- Phase 1: Contract */

function contractStatus(game, deal) {
  const st = M.contractState(game, deal);
  if (!st.enoughPlayers) {
    return status('bad', 'alert', t('play.contract.minPlayers', { n: M.MIN_PLAYERS }));
  }
  if (!st.hasTaker && !st.hasBid) {
    const active = M.activePlayerIds(game, deal).length;
    const dist = M.deckDistribution(active);
    return status('info', 'info', t('play.contract.hint', { n: active, hand: dist.hand, dog: dist.dog }));
  }
  if (!st.hasTaker) return status('info', 'info', t('play.contract.pickTaker'));
  if (!st.hasBid) return status('info', 'info', t('play.contract.pickBid'));

  const taker = M.playerById(game, deal.takerId);
  const kingNote =
    game.cfg.showCalledKing && M.dealHasPartnerRole(game, deal) && deal.calledKing
      ? deal.calledKing === 'self'
        ? ` · ${t('play.alone')}`
        : ` · ${SUIT_GLYPH[deal.calledKing]} ${t(`suit.${deal.calledKing}`)}`
      : '';
  return status(
    'ok',
    'check',
    t('play.contract.ready', {
      name: taker ? taker.name : '',
      bid: t(`bid.${deal.bid}`),
      mult: formatNumber(M.bidMultiplier(deal.bid, game.cfg)),
    }),
    kingNote
  );
}

function scrollContractNext(selector) {
  requestAnimationFrame(() => {
    const target = document.querySelector(selector);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const topbar = document.querySelector('.topbar');
    const tabbar = document.querySelector('.tabbar');
    const safeTop = (topbar ? topbar.getBoundingClientRect().bottom : 0) + 12;
    const safeBottom = (tabbar ? tabbar.getBoundingClientRect().top : window.innerHeight) - 12;
    if (rect.top >= safeTop && rect.bottom <= safeBottom) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  });
}

function renderContractPhase(game, deal, dealIndex, running) {
  const order = M.bidOrder(game, deal);
  const needsPartner = M.dealHasPartnerRole(game, deal);
  const fragNodes = [];

  fragNodes.push(contractStatus(game, deal));

  /* ---- Taker selection (players in bidding order as one ledger) ---- */
  const list = el('section', { class: 'panel ledger', dataset: { section: 'contract-taker' } });
  list.appendChild(
    el('div', { class: 'colhead colhead--tarot' }, el('span', { text: '#' }), el('span', { text: t('play.contract.whoTakes') }), el('span', { text: t('common.total') }), el('span'))
  );

  for (const playerId of order) {
    const player = M.playerById(game, playerId);
    const entry = deal.entries[playerId];
    const isTaker = deal.takerId === playerId;
    const seat = M.seatIndex(game, playerId) + 1;

    const marks = el('span', { class: 'entry__marks' });
    if (entry.adj) marks.appendChild(badge('lead', null, formatSigned(entry.adj), t('play.adjust')));
    if (entry.out) {
      marks.appendChild(badge('out', null, t('board.absent')));
    } else {
      if (isTaker) marks.appendChild(badge('taker', 'star', t('role.taker')));
      if (deal.dealerId === playerId) marks.appendChild(badge('dealer', 'deal', t('play.dealsBadge')));
      if (M.leadOf(game, deal) === playerId && deal.dealerId !== playerId) {
        marks.appendChild(badge('lead', 'arrowRight', t('play.opensBadge')));
      }
    }

    if (entry.out) {
      list.appendChild(
        el(
          'div',
          { class: 'takerrow is-out' },
          pip(player.color, seat),
          el('span', { class: 'entry__name', text: player.name }),
          marks,
          el('button', {
            type: 'button',
            class: 'btn btn--ghost btn--inrow',
            text: t('play.dealIn'),
            onClick: () => store.setOut(dealIndex, playerId, false),
          }),
          el(
            'button',
            {
              type: 'button',
              class: 'iconbtn',
              'aria-label': `${player.name}${t('common.joiner')}${t('common.edit')}`,
              dataset: { fk: `entrymenu:${playerId}` },
              onClick: () => openPlayerDealSheet(dealIndex, playerId),
            },
            icon('dots')
          )
        )
      );
      continue;
    }

    list.appendChild(
      el(
        'div',
        { class: ['takerrow', isTaker ? 'is-selected' : null] },
        el(
          'button',
          {
            type: 'button',
            class: 'takerrow__pick',
            'aria-pressed': String(isTaker),
            'aria-label': t('a11y.selectTaker', { name: player.name }),
            dataset: { fk: `taker:${playerId}` },
            onClick: () => {
              const selecting = deal.takerId !== playerId;
              store.setTaker(playerId);
              if (!selecting) return;
              if (!deal.bid) scrollContractNext('[data-section="contract-bid"]');
              else if (needsPartner && game.cfg.showCalledKing && !deal.calledKing) {
                scrollContractNext('[data-section="contract-king"]');
              } else {
                scrollContractNext('[data-section="contract-dock"]');
              }
            },
          },
          pip(player.color, seat),
          el('span', { class: 'takerrow__who' }, el('span', { class: 'entry__name', text: player.name }), marks),
          el('span', { class: 'entry__score' }, el('b', { text: formatNumber(running[playerId] || 0) }))
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'iconbtn',
            'aria-label': `${player.name}${t('common.joiner')}${t('common.edit')}`,
            dataset: { fk: `entrymenu:${playerId}` },
            onClick: () => openPlayerDealSheet(dealIndex, playerId),
          },
          icon('dots')
        )
      )
    );
  }
  fragNodes.push(list);

  /* ---- Contract / Bid chips ---- */
  const bidGrid = el('div', { class: 'bidgrid', role: 'group', 'aria-label': t('play.contract.bidTitle') });
  for (const bid of M.BIDS) {
    const selected = deal.bid === bid;
    const mult = M.bidMultiplier(bid, game.cfg);
    bidGrid.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: ['bidchip', selected ? 'is-selected' : null],
          'aria-pressed': String(selected),
          dataset: { fk: `bid:${bid}` },
          onClick: () => {
            const selecting = deal.bid !== bid;
            store.setBid(bid);
            if (!selecting) return;
            if (needsPartner && game.cfg.showCalledKing && !deal.calledKing) {
              scrollContractNext('[data-section="contract-king"]');
            } else if (deal.takerId) {
              scrollContractNext('[data-section="contract-dock"]');
            } else {
              scrollContractNext('[data-section="contract-taker"]');
            }
          },
        },
        el('strong', { text: t(`bid.${bid}`) }),
        el('span', {
          class: 'bidchip__mult',
          text:
            game.cfg.mode === 'simple' && !game.cfg.simpleScaleByContract
              ? t(`bid.short.${bid}`)
              : `×${formatNumber(mult)}`,
        })
      )
    );
  }
  const bidPanel = panel(
    el('div', { class: 'panel__pad' }, el('div', { class: 'picker__label', text: t('play.contract.bidTitle') }), bidGrid)
  );
  bidPanel.dataset.section = 'contract-bid';
  fragNodes.push(bidPanel);

  /* ---- Optional Called King reminder (5+ active players, when enabled in options) ---- */
  if (needsPartner && game.cfg.showCalledKing) {
    const kingRow = el('div', { class: 'picker', role: 'group', 'aria-label': t('play.contract.kingTitle') });
    for (const suit of M.KING_SUITS) {
      const isRed = suit === 'hearts' || suit === 'diamonds';
      kingRow.appendChild(
        el(
          'button',
          {
            type: 'button',
            class: isRed ? 'suit--red' : null,
            'aria-pressed': String(deal.calledKing === suit),
            dataset: { fk: `king:${suit}` },
            onClick: () => {
              const selecting = deal.calledKing !== suit;
              store.setCalledKing(suit);
              if (!selecting) return;
              if (deal.takerId && deal.bid) scrollContractNext('[data-section="contract-dock"]');
              else if (!deal.bid) scrollContractNext('[data-section="contract-bid"]');
              else scrollContractNext('[data-section="contract-taker"]');
            },
          },
          el('span', { class: 'suitglyph', text: SUIT_GLYPH[suit] }),
          el('span', { text: t(`suit.${suit}`) })
        )
      );
    }
    kingRow.appendChild(
      el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(deal.calledKing === 'self'),
          dataset: { fk: 'king:self' },
          onClick: () => {
            const selecting = deal.calledKing !== 'self';
            store.setCalledKing('self');
            if (!selecting) return;
            if (deal.takerId && deal.bid) scrollContractNext('[data-section="contract-dock"]');
            else if (!deal.bid) scrollContractNext('[data-section="contract-bid"]');
            else scrollContractNext('[data-section="contract-taker"]');
          },
        },
        el('span', { text: t('play.alone') })
      )
    );

    const kingPanel = panel(
      el(
        'div',
        { class: 'panel__pad' },
        el('div', { class: 'picker__label', text: t('play.contract.kingTitle') }),
        kingRow,
        el('p', { class: 'hint spaced--sm', text: t('play.contract.kingHint') })
      )
    );
    kingPanel.dataset.section = 'contract-king';
    fragNodes.push(kingPanel);
  }

  /* ---- Dock ---- */
  const st = M.contractState(game, deal);
  fragNodes.push(
    el(
      'div',
      { class: 'dock', dataset: { section: 'contract-dock' } },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary btn--block',
          disabled: !st.ok,
          dataset: { fk: 'lockcontract' },
          onClick: () => {
            store.lockContract();
            const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
          },
        },
        el('span', { text: t('play.contract.lock') }),
        icon('arrowRight')
      ),
      el('button', {
        type: 'button',
        class: 'btn btn--ghost btn--block',
        dataset: { fk: 'passdeal' },
        text: t('play.contract.allPass'),
        onClick: () => {
          const idx = store.passDeal();
          if (idx !== null) toast(t('play.passed', { n: idx + 1 }));
        },
      })
    )
  );

  return fragNodes;
}

/* ------------------------------------------------------- Phase 2: Result */

function resultStatus(game, deal) {
  const st = M.resultState(game, deal);
  if (!st.contractOk) return status('bad', 'alert', t('play.contract.incomplete'));
  if (!st.hasPartnerChoice) return status('info', 'info', t('play.result.pickPartner'));

  if (game.cfg.mode === 'simple' && !showExactInSimple && st.won !== null && !st.margin) {
    return status(
      st.won ? 'ok' : 'warn',
      st.won ? 'check' : 'shield',
      st.won ? t('play.result.simpleWon') : t('play.result.simpleLost')
    );
  }

  if (!st.hasOutcome) {
    if (game.cfg.mode === 'simple') return status('info', 'info', t('play.result.simpleHint'));
    if (!st.hasOudlers) return status('info', 'info', t('play.result.pickOudlers'));
    return status('info', 'info', t('play.result.pickPoints', { target: formatNumber(M.targetForOudlers(deal.oudlers)) }));
  }

  if (st.margin) {
    const halfNote =
      !Number.isInteger(deal.takerPoints) && game.cfg.mode === 'official'
        ? ` (${t('play.result.halfPoint')})`
        : '';
    if (st.margin.won) {
      return status(
        'ok',
        'check',
        t('play.result.madeBy', {
          diff: formatNumber(st.margin.diff),
          pts: formatNumber(deal.takerPoints),
          target: formatNumber(st.margin.target),
        }),
        halfNote
      );
    }
    return status(
      'warn',
      'shield',
      t('play.result.downBy', {
        diff: formatNumber(st.margin.diff),
        pts: formatNumber(deal.takerPoints),
        target: formatNumber(st.margin.target),
      }),
      halfNote
    );
  }

  return status(
    st.won ? 'ok' : 'warn',
    st.won ? 'check' : 'shield',
    st.won ? t('play.result.simpleWon') : t('play.result.simpleLost')
  );
}

const TAP_STEPS = Object.freeze([
  { value: 0.5, label: '+0.5', key: 'half' },
  { value: 1, label: '+1', key: 'one' },
  { value: 2, label: '+2', key: 'two' },
  { value: 3, label: '+3', key: 'three' },
  { value: 4, label: '+4', key: 'four' },
  { value: 5, label: '+5', key: 'five' },
]);

/**
 * Parse a user-typed card-point string accepting either comma or dot as decimal
 * separator (`"47"`, `"47,5"`, `"47.5"`, `",5"`, `"47,"`).
 */
function parsePointsInput(raw) {
  const s = String(raw ?? '').trim().replace(/\s+/g, '');
  if (s === '') return { empty: true, valid: true, outOfRange: false, value: null };
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) {
    return { empty: false, valid: false, outOfRange: false, value: null };
  }
  const normalized = s.replace(',', '.');
  const num = Number(normalized.endsWith('.') ? normalized.slice(0, -1) : normalized);
  if (!Number.isFinite(num)) return { empty: false, valid: false, outOfRange: false, value: null };
  if (num < 0 || num > M.TOTAL_CARD_POINTS) {
    return { empty: false, valid: false, outOfRange: true, value: null };
  }
  return { empty: false, valid: true, outOfRange: false, value: M.roundHalf(num) };
}

function pointsEntryCard(game, deal, onLiveUpdate = () => {}) {
  const side = store.state.settings.pointsSide || 'attack';
  const target = M.targetForOudlers(deal.oudlers);
  const currentAttVal = () => (Number.isFinite(deal.takerPoints) ? deal.takerPoints : null);
  const currentShownVal = () => {
    const a = currentAttVal();
    return a === null ? null : side === 'attack' ? a : M.TOTAL_CARD_POINTS - a;
  };
  const attPts = currentAttVal();
  const defPts = attPts !== null ? M.TOTAL_CARD_POINTS - attPts : null;
  const shownVal = currentShownVal();
  const defTarget = target !== null ? M.TOTAL_CARD_POINTS - target + 0.5 : null;
  const sideTarget = target !== null ? (side === 'attack' ? target : defTarget) : null;

  if (tapStack.dealId !== deal.id || tapStack.side !== side) {
    tapStack = { dealId: deal.id, side, steps: [] };
  }

  const setFromSide = (v, options) => {
    const clean = M.roundHalf(v);
    if (clean === null) return;
    store.setTakerPoints(side === 'attack' ? clean : M.TOTAL_CARD_POINTS - clean, options);
  };

  const addTap = (delta) => {
    const cur = currentShownVal();
    const base = cur !== null ? cur : 0;
    const next = M.roundHalf(base + delta);
    const applied = Math.round((next - base) * 2) / 2;
    if (applied > 0) tapStack.steps.push(applied);
    setFromSide(next);
  };

  const undoTap = () => {
    if (!tapStack.steps.length) return;
    const last = tapStack.steps.pop();
    const cur = currentShownVal();
    const base = cur !== null ? cur : 0;
    setFromSide(Math.max(0, base - last));
  };

  const clearPoints = () => {
    tapStack = { dealId: deal.id, side, steps: [] };
    store.setTakerPoints(null);
  };

  /* ---- Oudlers chips (0 / 1 / 2 / 3) ---- */
  const oudlerChips = el('div', { class: 'oudlergrid', role: 'group', 'aria-label': t('play.result.oudlers') });
  for (let o = 0; o <= 3; o += 1) {
    const selected = deal.oudlers === o;
    oudlerChips.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: ['bidchip bidchip--compact', selected ? 'is-selected' : null],
          'aria-pressed': String(selected),
          dataset: { fk: `oudler:${o}` },
          onClick: () => store.setOudlers(o),
        },
        el('strong', { text: t('play.result.oudlerCount', { n: o }) }),
        el('span', { class: 'bidchip__mult', text: `${t('play.result.need')} ${formatNumber(M.OUDLER_TARGETS[o])}` })
      )
    );
  }

  /* ---- Interactive Attack / Defense live split readout (updates at 60fps!) ---- */
  const attNumEl = el('strong', { class: 'ptsplit__val', text: attPts !== null ? formatNumber(attPts) : '—' });
  const defNumEl = el('strong', { class: 'ptsplit__val', text: defPts !== null ? formatNumber(defPts) : '—' });
  const attBadgeEl = el('span', { class: 'ptsplit__meta' });
  const defMetaEl = el('span', {
    class: 'ptsplit__meta',
    text: defTarget !== null ? `${t('play.result.need')} ${formatNumber(defTarget)}` : `/ ${formatNumber(M.TOTAL_CARD_POINTS)}`,
  });

  const syncSplitVisual = (aVal) => {
    if (aVal === null) {
      attNumEl.textContent = '—';
      defNumEl.textContent = '—';
      attBadgeEl.textContent = target !== null ? `${t('play.result.need')} ${formatNumber(target)}` : `/ ${formatNumber(M.TOTAL_CARD_POINTS)}`;
      attBadgeEl.className = 'ptsplit__meta';
      return;
    }
    const dVal = Math.round((M.TOTAL_CARD_POINTS - aVal) * 2) / 2;
    attNumEl.textContent = formatNumber(aVal);
    defNumEl.textContent = formatNumber(dVal);
    if (target !== null) {
      const won = aVal >= target;
      const diff = Math.ceil(Math.abs(aVal - target));
      attBadgeEl.textContent = won ? `+${formatNumber(diff)}` : `−${formatNumber(diff)}`;
      attBadgeEl.className = `ptsplit__meta ${won ? 'pts--pos' : 'pts--neg'}`;
    } else {
      attBadgeEl.textContent = `/ ${formatNumber(M.TOTAL_CARD_POINTS)}`;
      attBadgeEl.className = 'ptsplit__meta';
    }
  };
  syncSplitVisual(attPts);

  const switchSide = (s) => {
    if (s === side) return;
    tapStack = { dealId: deal.id, side: s, steps: [] };
    store.setSetting('pointsSide', s);
    store.render();
  };

  const splitBar = el(
    'div',
    { class: 'ptsplit', role: 'group', 'aria-label': t('play.result.pointsSide') },
    el(
      'button',
      {
        type: 'button',
        class: ['ptsplit__side', side === 'attack' ? 'is-active' : null],
        'aria-pressed': String(side === 'attack'),
        dataset: { fk: 'ptside:attack' },
        onClick: () => switchSide('attack'),
      },
      el('span', { class: 'ptsplit__eyebrow', text: t('play.result.side.attack') }),
      el('span', { class: 'ptsplit__row' }, attNumEl, attBadgeEl)
    ),
    el(
      'button',
      {
        type: 'button',
        class: ['ptsplit__side', side === 'defense' ? 'is-active' : null],
        'aria-pressed': String(side === 'defense'),
        dataset: { fk: 'ptside:defense' },
        onClick: () => switchSide('defense'),
      },
      el('span', { class: 'ptsplit__eyebrow', text: t('play.result.side.defense') }),
      el('span', { class: 'ptsplit__row' }, defNumEl, defMetaEl)
    )
  );

  /* ---- Numeric Input (left, localized decimal + auto-select) + 60fps Range Slider (right) ---- */
  const sliderVal = shownVal !== null ? shownVal : sideTarget !== null ? sideTarget : 45.5;
  const sliderPct = (100 * sliderVal) / M.TOTAL_CARD_POINTS;
  let tapUndoBtn = null;
  let tapClearBtn = null;
  let trailEl = null;
  let selectOnNextClick = false;
  let freshFocusValue = null;

  const clearTapHistoryUI = () => {
    tapStack = { dealId: deal.id, side, steps: [] };
    if (tapUndoBtn) tapUndoBtn.disabled = true;
    if (trailEl) trailEl.hidden = true;
  };

  const syncSliderVisual = (sideVal) => {
    const visual = sideVal !== null ? sideVal : sideTarget !== null ? sideTarget : 45.5;
    const pct = `${((100 * visual) / M.TOTAL_CARD_POINTS).toFixed(2)}%`;
    slider.value = String(visual);
    sliderTrack.style.setProperty('--pct', pct);
    sliderBubbleVal.textContent = formatNumber(visual);
  };

  const applySilentSideValue = (sideVal, { syncInput = false } = {}) => {
    const clean = sideVal === null ? null : M.roundHalf(sideVal);
    const attVal = clean === null ? null : side === 'attack' ? clean : M.TOTAL_CARD_POINTS - clean;
    store.setTakerPoints(attVal, { silent: true });

    syncSliderVisual(clean);
    if (syncInput) {
      numInput.removeAttribute('aria-invalid');
      numInput.value = clean !== null ? formatNumber(clean) : '';
    }
    syncSplitVisual(attVal);
    if (tapClearBtn) tapClearBtn.disabled = clean === null;
    onLiveUpdate();
  };

  const nudgeSide = (delta) => {
    freshFocusValue = null;
    clearTapHistoryUI();
    const cur = currentShownVal();
    const base = cur !== null ? cur : sideTarget !== null ? sideTarget : 45.5;
    const next = M.roundHalf(base + delta);
    if (next === null) return;
    applySilentSideValue(next, { syncInput: true });
  };

  // Hidden/accessible native range kept in sync for keyboard & screen-reader users
  // (plus programmatic input/change events), while touch & mouse drag our custom
  // full-width precision scrubber with floating bubble and 4× vertical fine gearing!
  let touchGuard = null;

  const applySliderReading = (rawVal) => {
    const v = M.roundHalf(Number(rawVal));
    if (v === null) return;
    if (touchGuard) {
      if (touchGuard.locked === 'scroll') {
        syncSliderVisual(touchGuard.prevSide);
        return;
      }
      if (touchGuard.locked === 'pending') {
        touchGuard.pendingVal = v;
        syncSliderVisual(touchGuard.prevSide);
        return;
      }
    }
    freshFocusValue = null;
    clearTapHistoryUI();
    applySilentSideValue(v, { syncInput: true });
  };

  const slider = el('input', {
    class: 'ptslider__native',
    type: 'range',
    min: 0,
    max: M.TOTAL_CARD_POINTS,
    step: 0.5,
    value: String(sliderVal),
    'aria-label': t('play.result.sliderLabel', { side: t(`play.result.side.${side}`) }),
    dataset: { fk: 'ptsslider' },
    onInput: (event) => applySliderReading(event.target.value),
    onChange: (event) => applySliderReading(event.target.value),
  });

  // Keep touch-scroll guard on native range too in case programmatic touch events hit it
  slider.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      const rect = slider.getBoundingClientRect();
      const thumbX = rect.left + (Number(slider.value) / M.TOTAL_CARD_POINTS) * rect.width;
      const nearThumb = Math.abs(touch.clientX - thumbX) <= 28;
      touchGuard = {
        startX: touch.clientX,
        startY: touch.clientY,
        prevSide: currentShownVal(),
        pendingVal: null,
        locked: nearThumb ? 'drag' : 'pending',
      };
    },
    { passive: true }
  );
  slider.addEventListener(
    'touchmove',
    (event) => {
      if (!touchGuard || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = Math.abs(touch.clientX - touchGuard.startX);
      const dy = Math.abs(touch.clientY - touchGuard.startY);
      if (touchGuard.locked === 'pending') {
        if (dy > 8 && dy > dx) {
          touchGuard.locked = 'scroll';
          touchGuard.pendingVal = null;
          syncSliderVisual(touchGuard.prevSide);
        } else if (dx > 8 && dx >= dy) {
          touchGuard.locked = 'drag';
          const v = touchGuard.pendingVal !== null ? touchGuard.pendingVal : M.roundHalf(Number(slider.value));
          touchGuard.pendingVal = null;
          if (v !== null) {
            freshFocusValue = null;
            clearTapHistoryUI();
            applySilentSideValue(v, { syncInput: true });
          }
        }
      }
    },
    { passive: true }
  );
  slider.addEventListener(
    'touchend',
    () => {
      if (!touchGuard) return;
      const guard = touchGuard;
      touchGuard = null;
      if (guard.locked === 'pending' && guard.pendingVal !== null) {
        freshFocusValue = null;
        clearTapHistoryUI();
        applySilentSideValue(guard.pendingVal, { syncInput: true });
      } else if (guard.locked === 'scroll') {
        syncSliderVisual(guard.prevSide);
      }
    },
    { passive: true }
  );
  slider.addEventListener(
    'touchcancel',
    () => {
      if (!touchGuard) return;
      const prev = touchGuard.prevSide;
      touchGuard = null;
      syncSliderVisual(prev);
    },
    { passive: true }
  );

  const sliderBubbleVal = el('strong', { text: formatNumber(sliderVal) });
  const sliderBubbleGear = el('small', { class: 'ptslider__gear', text: t('play.result.sliderPrecision') });
  const sliderBubble = el('div', { class: 'ptslider__bubble', 'aria-hidden': 'true' }, sliderBubbleVal, sliderBubbleGear);
  const sliderThumb = el('span', { class: 'ptslider__thumb', 'aria-hidden': 'true' });

  const sliderTrack = el(
    'div',
    {
      class: 'ptslider__track',
      style: { '--pct': `${sliderPct.toFixed(2)}%` },
      dataset: { fk: 'ptstrack' },
    },
    el('span', { class: 'ptslider__rail', 'aria-hidden': 'true' }, el('span', { class: 'ptslider__fill' })),
    sideTarget !== null
      ? el('span', {
          class: 'ptslider__mark',
          style: { left: `${((100 * sideTarget) / M.TOTAL_CARD_POINTS).toFixed(2)}%` },
          'aria-hidden': 'true',
        })
      : null,
    sliderThumb,
    sliderBubble,
    slider
  );

  /* ---- Custom Pointer-Events Precision Scrubber (zero liftoff jitter + 4× vertical fine gear) ---- */
  let scrub = null;

  const valueFromClientX = (clientX, rect) => {
    const ratio = rect.width > 0 ? M.clamp((clientX - rect.left) / rect.width, 0, 1) : 0.5;
    return M.roundHalf(ratio * M.TOTAL_CARD_POINTS);
  };

  const commitScrubVal = (nextVal) => {
    if (nextVal === null) return;
    if (scrub && sideTarget !== null && scrub.lastVal !== null) {
      const crossed = (scrub.lastVal < sideTarget && nextVal >= sideTarget) || (scrub.lastVal >= sideTarget && nextVal < sideTarget);
      if (crossed && navigator.vibrate) {
        try {
          navigator.vibrate(4);
        } catch {
          // Haptics optional
        }
      }
    }
    if (scrub) scrub.lastVal = nextVal;
    freshFocusValue = null;
    clearTapHistoryUI();
    applySilentSideValue(nextVal, { syncInput: true });
  };

  sliderTrack.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;
    const rect = sliderTrack.getBoundingClientRect();
    const curVal = currentShownVal() !== null ? currentShownVal() : sliderVal;
    const thumbX = rect.left + (curVal / M.TOTAL_CARD_POINTS) * rect.width;
    const nearThumb = Math.abs(event.clientX - thumbX) <= 32;
    const isTouch = event.pointerType === 'touch';

    scrub = {
      pointerId: event.pointerId,
      rect,
      startX: event.clientX,
      startY: event.clientY,
      anchorX: event.clientX,
      anchorVal: nearThumb ? curVal : valueFromClientX(event.clientX, rect),
      lastVal: curVal,
      fine: false,
      mode: !isTouch || nearThumb ? 'drag' : 'pending',
    };

    if (scrub.mode === 'drag') {
      try {
        sliderTrack.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
      sliderTrack.classList.add('is-dragging');
      if (!nearThumb) {
        commitScrubVal(scrub.anchorVal);
      } else {
        syncSliderVisual(curVal);
      }
    }
  });

  sliderTrack.addEventListener('pointermove', (event) => {
    if (!scrub || event.pointerId !== scrub.pointerId) return;
    const dx = Math.abs(event.clientX - scrub.startX);
    const dy = Math.abs(event.clientY - scrub.startY);

    if (scrub.mode === 'pending') {
      if (dy > 8 && dy > dx) {
        scrub = null; // Yield cleanly to vertical page scrolling
        return;
      }
      if (dx > 8 && dx >= dy) {
        scrub.mode = 'drag';
        scrub.anchorX = event.clientX;
        scrub.anchorVal = valueFromClientX(event.clientX, scrub.rect);
        try {
          sliderTrack.setPointerCapture(event.pointerId);
        } catch {
          // Ignore
        }
        sliderTrack.classList.add('is-dragging');
        commitScrubVal(scrub.anchorVal);
      }
      return;
    }

    const wantFine = dy > 26;
    if (wantFine !== scrub.fine) {
      // Seamless gear switch: re-anchor at current value so there is ZERO jump!
      scrub.fine = wantFine;
      scrub.anchorX = event.clientX;
      scrub.anchorVal = scrub.lastVal !== null ? scrub.lastVal : currentShownVal() ?? sliderVal;
      sliderTrack.classList.toggle('is-fine', wantFine);
    }

    const gear = scrub.fine ? 0.25 : 1;
    const deltaPts = scrub.rect.width > 0 ? ((event.clientX - scrub.anchorX) / scrub.rect.width) * M.TOTAL_CARD_POINTS * gear : 0;
    const nextVal = M.roundHalf(scrub.anchorVal + deltaPts);
    if (nextVal !== scrub.lastVal) {
      commitScrubVal(nextVal);
    }
  });

  const endScrub = (event, cancelled = false) => {
    if (!scrub || event.pointerId !== scrub.pointerId) return;
    const finished = scrub;
    scrub = null;
    sliderTrack.classList.remove('is-dragging', 'is-fine');
    try {
      if (sliderTrack.hasPointerCapture(event.pointerId)) {
        sliderTrack.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore
    }
    // Clean stationary tap on the track (no scroll, no drag) sets that point directly
    if (!cancelled && finished.mode === 'pending') {
      commitScrubVal(finished.anchorVal);
    }
  };

  sliderTrack.addEventListener('pointerup', (e) => endScrub(e, false));
  sliderTrack.addEventListener('pointercancel', (e) => endScrub(e, true));

  const selectInputAll = (input) => {
    if (document.activeElement !== input || !input.value) return;
    try {
      input.setSelectionRange(0, input.value.length);
    } catch {
      input.select();
    }
  };

  const numInput = el('input', {
    class: 'input ptsinput__field',
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
    value: shownVal === null ? '' : formatNumber(shownVal),
    placeholder: sideTarget !== null ? formatNumber(sideTarget) : '0–91',
    'aria-label': t(`play.result.side.${side}`),
    dataset: { fk: 'ptsinput' },
    onPointerDown: (event) => {
      // A second tap while already focused lets the user position the caret freely.
      if (document.activeElement === event.target) {
        selectOnNextClick = false;
        freshFocusValue = null;
      }
    },
    onFocus: (event) => {
      const targetEl = event.target;
      const valueAtFocus = targetEl.value;
      freshFocusValue = valueAtFocus || null;
      selectOnNextClick = Boolean(valueAtFocus);
      if (!selectOnNextClick) return;
      selectInputAll(targetEl);
      requestAnimationFrame(() => {
        if (selectOnNextClick && targetEl.value === valueAtFocus) selectInputAll(targetEl);
      });
    },
    onMouseUp: (event) => {
      if (!selectOnNextClick) return;
      event.preventDefault();
      selectInputAll(event.target);
    },
    onClick: (event) => {
      if (!selectOnNextClick) return;
      selectOnNextClick = false;
      selectInputAll(event.target);
    },
    onBeforeInput: () => {
      selectOnNextClick = false;
    },
    onCompositionStart: () => {
      selectOnNextClick = false;
    },
    onKeyDown: (event) => {
      selectOnNextClick = false;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
        freshFocusValue = null;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.target.blur();
      }
    },
    onInput: (event) => {
      selectOnNextClick = false;
      // Guard against mobile virtual keyboards (e.g. Android Gboard) collapsing
      // our focus select-all to a caret when the keyboard animates open: if the
      // very first insertion after focus was spliced into the previous value
      // instead of replacing it, replace cleanly with the newly typed digits.
      if (freshFocusValue !== null) {
        const prev = freshFocusValue;
        freshFocusValue = null;
        const curVal = event.target.value;
        const isInsert = !event.inputType || event.inputType.startsWith('insert');
        const rawData = typeof event.data === 'string' ? event.data : '';
        const inserted =
          rawData || (isInsert && curVal.startsWith(prev) && curVal.length > prev.length ? curVal.slice(prev.length) : '');
        if (isInsert && inserted.length > 0 && curVal.length === prev.length + inserted.length) {
          const pos = event.target.selectionStart;
          const spliced =
            curVal === prev + inserted ||
            curVal === inserted + prev ||
            (Number.isInteger(pos) &&
              pos >= inserted.length &&
              curVal.slice(pos - inserted.length, pos) === inserted &&
              curVal.slice(0, pos - inserted.length) + curVal.slice(pos) === prev);
          if (spliced) {
            event.target.value = inserted;
            try {
              event.target.setSelectionRange(inserted.length, inserted.length);
            } catch {
              // Selection API unavailable
            }
          }
        }
      }

      clearTapHistoryUI();
      const parsed = parsePointsInput(event.target.value);
      if (parsed.empty) {
        event.target.removeAttribute('aria-invalid');
        applySilentSideValue(null);
        return;
      }
      if (!parsed.valid) {
        // Never silently clamp > 91 to 91 or revert to an older number: show
        // invalid feedback and disable recording until a valid 0–91 value is entered.
        event.target.setAttribute('aria-invalid', 'true');
        applySilentSideValue(null);
        return;
      }
      event.target.removeAttribute('aria-invalid');
      applySilentSideValue(parsed.value);
    },
    onBlur: (event) => {
      selectOnNextClick = false;
      freshFocusValue = null;
      const parsed = parsePointsInput(event.target.value);
      if (!parsed.valid) {
        // Keep the user's out-of-range/malformed entry visible with invalid
        // styling instead of unexpectedly substituting a different number.
        event.target.setAttribute('aria-invalid', 'true');
        return;
      }
      event.target.removeAttribute('aria-invalid');
      const cur = currentShownVal();
      event.target.value = cur !== null ? formatNumber(cur) : '';
    },
  });

  const sliderWrap = el(
    'div',
    { class: 'ptslider' },
    sliderTrack,
    el(
      'div',
      { class: 'ptslider__scale', 'aria-hidden': 'true' },
      el('span', { text: '0' }),
      sideTarget !== null
        ? el('span', { class: 'ptslider__targetlbl', text: `${t('play.result.need')} ${formatNumber(sideTarget)}` })
        : el('span', { text: formatNumber(45.5) }),
      el('span', { text: formatNumber(M.TOTAL_CARD_POINTS) })
    ),
    el('p', { class: 'hint ptslider__hint', text: t('play.result.sliderHint') })
  );

  const nudgeBtn = (delta, label) =>
    el('button', {
      type: 'button',
      class: 'ptsnudge',
      dataset: { fk: `nudge:${delta}` },
      'aria-label': `${t(`play.result.side.${side}`)} ${label}`,
      text: label,
      onClick: () => nudgeSide(delta),
    });

  const ptsBar = el(
    'div',
    { class: 'ptsbar' },
    nudgeBtn(-1, `−${formatNumber(1)}`),
    nudgeBtn(-0.5, `−${formatNumber(0.5)}`),
    numInput,
    nudgeBtn(0.5, `+${formatNumber(0.5)}`),
    nudgeBtn(1, `+${formatNumber(1)}`)
  );

  /* ---- Ultra-simple pair-counting tap pad (+0.5, +1, +2, +3, +4, +5) + Undo / Reset ---- */
  tapUndoBtn = el('button', {
    type: 'button',
    class: 'chip chip--sm',
    disabled: tapStack.steps.length === 0,
    dataset: { fk: 'tapundo' },
    'aria-label': t('play.tap.undo'),
    title: t('play.tap.undo'),
    text: `↩ ${t('play.tap.undo')}`,
    onClick: undoTap,
  });

  tapClearBtn = el('button', {
    type: 'button',
    class: 'chip chip--sm',
    disabled: shownVal === null,
    dataset: { fk: 'tapclear' },
    'aria-label': t('play.tap.clear'),
    title: t('play.tap.clear'),
    text: '0',
    onClick: clearPoints,
  });

  const tapHeader = el(
    'div',
    { class: 'tappad__head' },
    el('span', { class: 'picker__label tappad__label', text: t('play.tap.title') }),
    el(
      'div',
      { class: 'tappad__tools' },
      target !== null
        ? el('button', {
            type: 'button',
            class: 'chip chip--sm',
            dataset: { fk: 'ptstarget' },
            text: t('play.result.setTarget', { n: formatNumber(sideTarget) }),
            onClick: () => {
              tapStack = { dealId: deal.id, side, steps: [] };
              setFromSide(sideTarget);
            },
          })
        : null,
      tapUndoBtn,
      tapClearBtn
    )
  );

  const tapGrid = el(
    'div',
    { class: 'tappad', role: 'group', 'aria-label': t('play.tap.title') },
    ...TAP_STEPS.map((step) =>
      el(
        'button',
        {
          type: 'button',
          class: 'tapbtn',
          dataset: { fk: `tap:${step.value}` },
          onClick: () => addTap(step.value),
        },
        el('strong', { text: `+${formatNumber(step.value)}` }),
        el('small', { text: t(`play.tap.${step.key}`) })
      )
    )
  );

  const trailText =
    tapStack.steps.length > 0
      ? (tapStack.steps.length > 10 ? '… · ' : '') +
        tapStack.steps
          .slice(-10)
          .map((v) => `+${formatNumber(v)}`)
          .join(' · ')
      : null;
  trailEl = trailText ? el('p', { class: 'hint taptrail', text: `${t('play.tap.trail')}: ${trailText}` }) : null;

  return panel(
    el(
      'div',
      { class: 'panel__pad' },
      el('div', { class: 'picker__label', text: t('play.result.oudlers') }),
      oudlerChips
    ),
    el(
      'div',
      { class: 'panel__pad panel__pad--border' },
      el('div', { class: 'picker__label', text: t('play.result.cardPoints') }),
      splitBar,
      ptsBar,
      sliderWrap,
      tapHeader,
      tapGrid,
      trailEl
    )
  );
}

function bonusesCard(game, deal, dealIndex) {
  const active = M.activePlayerIds(game, deal);
  const [sT, dT, tT] = M.poigneeThresholds(active.length);
  const petitPts = formatNumber(game.cfg.petitBonus);
  const children = [];

  children.push(
    el(
      'div',
      { class: 'panel__pad' },
      el('div', { class: 'picker__label', text: `${t('play.bonus.petit')} (+${petitPts})` }),
      el(
        'div',
        { class: 'seg seg--block', role: 'group', 'aria-label': t('play.bonus.petit') },
        ...M.PETIT_SIDES.map((side) =>
          el('button', {
            type: 'button',
            text: side === 'none' ? t('play.bonus.petit.none') : `${t(`play.bonus.petit.${side}`)} +${petitPts}`,
            'aria-pressed': String(deal.petit === side),
            dataset: { fk: `petit:${side}` },
            onClick: () => store.setPetit(side),
          })
        )
      ),
      el('p', { class: 'hint spaced--sm', text: t('play.bonus.petit.hint') })
    )
  );

  if (game.cfg.showPoignee !== false) {
    children.push(
      el(
        'div',
        { class: 'panel__pad panel__pad--border' },
        el('div', { class: 'picker__label', text: t('play.bonus.poignee') }),
        el(
          'div',
          { class: 'seg seg--block', role: 'group', 'aria-label': t('play.bonus.poignee') },
          ...[
            { v: 'none', l: t('play.bonus.none') },
            { v: 'simple', l: `${t('play.bonus.poignee.simple')} (${sT})` },
            { v: 'double', l: `${t('play.bonus.poignee.double')} (${dT})` },
            { v: 'triple', l: `${t('play.bonus.poignee.triple')} (${tT})` },
          ].map((opt) =>
            el('button', {
              type: 'button',
              text: opt.l,
              'aria-pressed': String(deal.poignee === opt.v),
              dataset: { fk: `poignee:${opt.v}` },
              onClick: () => store.setPoignee(opt.v),
            })
          )
        )
      )
    );
  }

  const chelemOpts = M.availableChelems(deal, game.cfg);
  if (chelemOpts.length > 0) {
    const hasGrandOpt = chelemOpts.some((c) => c !== 'none' && !c.startsWith('petit_'));
    const hasPetitOpt = chelemOpts.some((c) => c.startsWith('petit_'));
    const chelemTitle =
      hasGrandOpt && hasPetitOpt
        ? `${t('play.bonus.chelem')} / ${t('play.bonus.petitChelem')}`
        : hasPetitOpt
          ? t('play.bonus.petitChelem')
          : t('play.bonus.chelem');
    const selectedChelem = chelemOpts.includes(deal.chelem) ? deal.chelem : 'none';
    children.push(
      el(
        'div',
        { class: 'panel__pad panel__pad--border' },
        el('div', { class: 'picker__label', text: chelemTitle }),
        el(
          'div',
          {
            class: chelemOpts.length <= 3 ? 'seg seg--block' : 'picker',
            role: 'group',
            'aria-label': chelemTitle,
          },
          ...chelemOpts.map((c) =>
            el('button', {
              type: 'button',
              text: t(`play.bonus.chelem.${c}`),
              'aria-pressed': String(selectedChelem === c),
              dataset: { fk: `chelem:${c}` },
              onClick: () => store.setChelem(c),
            })
          )
        )
      )
    );
  }

  if (game.cfg.showMisere) {
    const tagKey = game.cfg.misereMode === 'flat' ? 'play.bonus.misere.tagFlat' : 'play.bonus.misere.tagPerOpp';
    if (game.cfg.misereBonus > 0) {
      const tag = t(tagKey, { n: formatNumber(game.cfg.misereBonus) });
      children.push(
        el(
          'div',
          { class: 'panel__pad panel__pad--border' },
          el('div', { class: 'picker__label', text: `${t('play.bonus.misere')} (${tag})` }),
          el(
            'div',
            { class: 'picker', role: 'group', 'aria-label': t('play.bonus.misere') },
            ...active.map((pid) => {
              const p = M.playerById(game, pid);
              const on = !!(deal.entries[pid] && deal.entries[pid].misere);
              return el(
                'button',
                {
                  type: 'button',
                  'aria-pressed': String(on),
                  dataset: { fk: `misere:${pid}` },
                  onClick: () => store.setMisere(dealIndex, pid, !on),
                },
                el('span', { class: 'dot', style: { background: p.color } }),
                el('span', { text: p.name })
              );
            })
          )
        )
      );
    }
    if (game.cfg.misereTetesBonus > 0) {
      const tag = t(tagKey, { n: formatNumber(game.cfg.misereTetesBonus) });
      children.push(
        el(
          'div',
          { class: 'panel__pad panel__pad--border' },
          el('div', { class: 'picker__label', text: `${t('play.bonus.misereTetes')} (${tag})` }),
          el(
            'div',
            { class: 'picker', role: 'group', 'aria-label': t('play.bonus.misereTetes') },
            ...active.map((pid) => {
              const p = M.playerById(game, pid);
              const on = !!(deal.entries[pid] && deal.entries[pid].misereTetes);
              return el(
                'button',
                {
                  type: 'button',
                  'aria-pressed': String(on),
                  dataset: { fk: `miseretetes:${pid}` },
                  onClick: () => store.setMisereTetes(dealIndex, pid, !on),
                },
                el('span', { class: 'dot', style: { background: p.color } }),
                el('span', { text: p.name })
              );
            })
          )
        )
      );
    }
  }

  return panel(...children);
}

function buildPreviewLedger(game, deal, dealIndex, running, needsPartner) {
  const { scores, detail } = M.calcDealScores(game, deal, game.cfg);
  const previewList = el('section', { class: 'panel ledger' });
  previewList.appendChild(
    el(
      'div',
      { class: 'colhead colhead--tarot' },
      el('span', { text: '#' }),
      el('span', { text: t('play.result.preview') }),
      el('span', { text: t('common.total') }),
      el('span')
    )
  );

  for (const playerId of M.bidOrder(game, deal)) {
    const player = M.playerById(game, playerId);
    const entry = deal.entries[playerId];
    const seat = M.seatIndex(game, playerId) + 1;
    const isTaker = deal.takerId === playerId;
    const isPartner = needsPartner && !deal.alone && deal.partnerId === playerId;

    const marks = el('span', { class: 'entry__marks' });
    if (entry.adj) marks.appendChild(badge('lead', null, formatSigned(entry.adj), t('play.adjust')));
    if (entry.misere && game.cfg.showMisere && game.cfg.misereBonus > 0 && game.cfg.mode !== 'simple') {
      marks.appendChild(badge('bid', null, t('play.bonus.misereShort')));
    }
    if (entry.misereTetes && game.cfg.showMisere && game.cfg.misereTetesBonus > 0 && game.cfg.mode !== 'simple') {
      marks.appendChild(badge('bid', null, t('play.bonus.misereTetesShort')));
    }
    if (entry.out) {
      marks.appendChild(badge('out', null, t('board.absent')));
    } else if (isTaker) {
      marks.appendChild(badge('taker', 'star', t('role.taker')));
    } else if (isPartner) {
      marks.appendChild(badge('partner', null, t('role.partner')));
    } else {
      marks.appendChild(badge('def', null, t('role.defense')));
    }

    const delta = detail ? scores[playerId] || 0 : null;
    const scoreBox = el('span', { class: 'entry__score' }, el('b', { text: formatNumber(running[playerId] || 0) }));
    if (delta !== null && (!entry.out || delta !== 0)) {
      const kind = delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'zero';
      scoreBox.appendChild(el('i', { class: `entry__delta--${kind}`, text: formatSigned(delta) }));
    }

    previewList.appendChild(
      el(
        'div',
        { class: ['previewrow', entry.out ? 'is-out' : null, isTaker ? 'is-taker' : null] },
        pip(player.color, seat),
        el('span', { class: 'takerrow__who' }, el('span', { class: 'entry__name', text: player.name }), marks),
        scoreBox,
        el(
          'button',
          {
            type: 'button',
            class: 'iconbtn',
            'aria-label': `${player.name}${t('common.joiner')}${t('common.edit')}`,
            dataset: { fk: `entrymenu:${playerId}` },
            onClick: () => openPlayerDealSheet(dealIndex, playerId),
          },
          icon('dots')
        )
      )
    );
  }
  return previewList;
}

function renderResultPhase(game, deal, dealIndex, running) {
  const fragNodes = [];
  const active = M.activePlayerIds(game, deal);
  const needsPartner = M.dealHasPartnerRole(game, deal);
  const isSimple = game.cfg.mode === 'simple';

  let statusNode = resultStatus(game, deal);
  fragNodes.push(statusNode);

  let winChip = null;
  let loseChip = null;
  let bonusesNode = isSimple ? null : bonusesCard(game, deal, dealIndex);
  let previewNode = buildPreviewLedger(game, deal, dealIndex, running, needsPartner);
  const st = M.resultState(game, deal);
  const recordBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn--primary btn--block',
      disabled: !st.ok,
      dataset: { fk: 'recorddeal' },
      onClick: () => {
        const idx = store.recordDeal();
        if (idx !== null) toast(t('play.recorded', { n: idx + 1 }));
      },
    },
    icon('check'),
    el('span', { text: store.isCorrecting() ? t('play.editing.save') : t('play.record') })
  );

  // Refresh dependent sections in-place so typing in the numeric input or dragging
  // the slider never destroys the focused element or drops touch pointer capture.
  const onLiveUpdate = () => {
    const nextStatus = resultStatus(game, deal);
    statusNode.replaceWith(nextStatus);
    statusNode = nextStatus;

    if (bonusesNode) {
      const nextBonuses = bonusesCard(game, deal, dealIndex);
      bonusesNode.replaceWith(nextBonuses);
      bonusesNode = nextBonuses;
    }

    const nextPreview = buildPreviewLedger(game, deal, dealIndex, running, needsPartner);
    previewNode.replaceWith(nextPreview);
    previewNode = nextPreview;

    recordBtn.disabled = !M.resultState(game, deal).ok;

    if (winChip && loseChip) {
      const w = M.dealAttackWon(deal);
      winChip.classList.toggle('is-selected', w === true);
      winChip.setAttribute('aria-pressed', String(w === true));
      loseChip.classList.toggle('is-selected', w === false);
      loseChip.setAttribute('aria-pressed', String(w === false));
    }
  };

  /* ---- Partner selection (5+ active players) ---- */
  if (needsPartner) {
    const taker = M.playerById(game, deal.takerId);
    const kingNote =
      game.cfg.showCalledKing && deal.calledKing && deal.calledKing !== 'self'
        ? ` · ${SUIT_GLYPH[deal.calledKing]} ${t(`suit.${deal.calledKing}`)}`
        : '';

    const partnerPicker = el('div', {
      class: 'picker',
      role: 'group',
      'aria-label': t('play.result.partnerTitle', { name: taker ? taker.name : '' }),
    });
    for (const pid of active) {
      if (pid === deal.takerId) continue;
      const p = M.playerById(game, pid);
      partnerPicker.appendChild(
        el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(!deal.alone && deal.partnerId === pid),
            dataset: { fk: `partner:${pid}` },
            onClick: () => store.setPartner(pid),
          },
          el('span', { class: 'dot', style: { background: p.color } }),
          el('span', { text: p.name })
        )
      );
    }
    partnerPicker.appendChild(
      el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(deal.alone === true),
          dataset: { fk: 'partner:alone' },
          onClick: () => store.setAlone(!deal.alone),
        },
        el('span', { text: t('play.alone') })
      )
    );

    fragNodes.push(
      panel(
        el(
          'div',
          { class: 'panel__pad' },
          el('div', {
            class: 'picker__label',
            text: `${t('play.result.partnerTitle', { name: taker ? taker.name : '' })}${kingNote}`,
          }),
          partnerPicker
        )
      )
    );
  }

  /* ---- Outcome / Card Points ---- */
  if (isSimple) {
    const won = M.dealAttackWon(deal);
    winChip = el(
      'button',
      {
        type: 'button',
        class: ['bidchip bidchip--win', won === true ? 'is-selected' : null],
        'aria-pressed': String(won === true),
        dataset: { fk: 'outcome:win' },
        onClick: () => store.setAttackWon(true),
      },
      icon('check'),
      el('strong', { text: t('play.result.attackWon') })
    );
    loseChip = el(
      'button',
      {
        type: 'button',
        class: ['bidchip bidchip--lose', won === false ? 'is-selected' : null],
        'aria-pressed': String(won === false),
        dataset: { fk: 'outcome:lose' },
        onClick: () => store.setAttackWon(false),
      },
      icon('shield'),
      el('strong', { text: t('play.result.defenseWon') })
    );
    const outcomeRow = el(
      'div',
      { class: 'bidgrid', role: 'group', 'aria-label': t('play.result.outcomeTitle') },
      winChip,
      loseChip
    );

    fragNodes.push(
      panel(
        el(
          'div',
          { class: 'panel__pad' },
          el('div', { class: 'picker__label', text: t('play.result.outcomeTitle') }),
          outcomeRow,
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn--quiet btn--inrow spaced--sm',
              dataset: { fk: 'toggleexact' },
              text: showExactInSimple ? t('play.result.hideExact') : t('play.result.showExact'),
              onClick: () => {
                showExactInSimple = !showExactInSimple;
                store.render();
              },
            }
          )
        )
      )
    );

    if (showExactInSimple) {
      fragNodes.push(pointsEntryCard(game, deal, onLiveUpdate));
    }
  } else {
    fragNodes.push(pointsEntryCard(game, deal, onLiveUpdate));
    fragNodes.push(bonusesNode);
  }

  /* ---- Live Score Preview Ledger ---- */
  fragNodes.push(previewNode);

  /* ---- Dock ---- */
  fragNodes.push(el('div', { class: 'dock' }, recordBtn));

  return fragNodes;
}

/* ----------------------------------------------------------- completion */

function completionPanel(game) {
  const board = M.standings(game);
  const top = board.length ? board[0] : null;
  const tied = board.filter((r) => top && r.score === top.score).length > 1;

  return el(
    'div',
    { class: 'stagger' },
    panel(
      el(
        'div',
        { class: 'panel__pad center' },
        icon('crown', { class: 'board__crown', weight: 1.6 }),
        heading(t('play.complete.title'), true),
        hint(
          top
            ? tied
              ? t('play.complete.tie', { score: formatNumber(top.score) })
              : t('play.complete.body', { name: top.name, score: formatNumber(top.score) })
            : '',
          true
        )
      )
    ),
    el(
      'div',
      { class: 'dock dock--static' },
      el('button', {
        type: 'button',
        class: 'btn btn--primary btn--block',
        text: t('play.complete.board'),
        onClick: () => store.setView('board'),
      }),
      el('button', {
        type: 'button',
        class: 'btn btn--ghost btn--block',
        text: t('play.complete.addDeal'),
        onClick: () => {
          store.appendDeal();
          toast(t('deals.added'));
        },
      })
    )
  );
}

export function renderPlay() {
  const game = store.state.game;
  if (!game) {
    return el(
      'div',
      null,
      heading(t('play.noGame.title'), true),
      hint(t('play.noGame.body')),
      el('button', {
        type: 'button',
        class: 'btn btn--primary btn--block',
        text: t('games.new'),
        onClick: () => store.setView('setup'),
      })
    );
  }

  const dealIndex = M.currentDealIndex(game);
  if (dealIndex < 0) return completionPanel(game);

  const deal = game.deals[dealIndex];
  const phase = deal.phase === M.PHASE.RESULT ? M.PHASE.RESULT : M.PHASE.CONTRACT;
  const running = M.scoresAfter(game, dealIndex);

  const root = el('div', null);

  if (store.isCorrecting()) {
    root.appendChild(status('warn', 'pencil', t('play.editing', { n: dealIndex + 1 })));
  }

  root.appendChild(dealHeader(game, deal, dealIndex, phase));

  const bodyNodes =
    phase === M.PHASE.CONTRACT
      ? renderContractPhase(game, deal, dealIndex, running)
      : renderResultPhase(game, deal, dealIndex, running);

  for (const node of bodyNodes) root.appendChild(node);

  return root;
}
