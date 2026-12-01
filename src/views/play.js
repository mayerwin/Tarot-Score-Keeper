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
/** Preserves raw typing text (e.g. "47.") while the user is mid-decimal entry. */
let ptsTyping = { dealId: null, side: null, text: null };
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
    M.dealHasPartnerRole(game, deal) && deal.calledKing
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

function renderContractPhase(game, deal, dealIndex, running) {
  const order = M.bidOrder(game, deal);
  const needsPartner = M.dealHasPartnerRole(game, deal);
  const fragNodes = [];

  fragNodes.push(contractStatus(game, deal));

  /* ---- Taker selection (players in bidding order as one ledger) ---- */
  const list = el('section', { class: 'panel ledger' });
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
            onClick: () => store.setTaker(playerId),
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
          onClick: () => store.setBid(bid),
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
  fragNodes.push(panel(el('div', { class: 'panel__pad' }, el('div', { class: 'picker__label', text: t('play.contract.bidTitle') }), bidGrid)));

  /* ---- Optional Called King reminder (5+ active players) ---- */
  if (needsPartner) {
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
            onClick: () => store.setCalledKing(suit),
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
          onClick: () => store.setCalledKing('self'),
        },
        el('span', { text: t('play.alone') })
      )
    );

    fragNodes.push(
      panel(
        el(
          'div',
          { class: 'panel__pad' },
          el('div', { class: 'picker__label', text: t('play.contract.kingTitle') }),
          kingRow,
          el('p', { class: 'hint spaced--sm', text: t('play.contract.kingHint') })
        )
      )
    );
  }

  /* ---- Dock ---- */
  const st = M.contractState(game, deal);
  fragNodes.push(
    el(
      'div',
      { class: 'dock' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary btn--block',
          disabled: !st.ok,
          dataset: { fk: 'lockcontract' },
          onClick: () => store.lockContract(),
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

function pointsEntryCard(game, deal) {
  const side = store.state.settings.pointsSide || 'attack';
  const target = M.targetForOudlers(deal.oudlers);
  const attPts = Number.isFinite(deal.takerPoints) ? deal.takerPoints : null;
  const defPts = attPts !== null ? M.TOTAL_CARD_POINTS - attPts : null;
  const shownVal = side === 'attack' ? attPts : defPts;
  const defTarget = target !== null ? M.TOTAL_CARD_POINTS - target + 0.5 : null;
  const sideTarget = target !== null ? (side === 'attack' ? target : defTarget) : null;

  if (tapStack.dealId !== deal.id || tapStack.side !== side) {
    tapStack = { dealId: deal.id, side, steps: [] };
  }

  const setFromSide = (v) => {
    const clean = M.roundHalf(v);
    if (clean === null) return;
    store.setTakerPoints(side === 'attack' ? clean : M.TOTAL_CARD_POINTS - clean);
  };

  const addTap = (delta) => {
    ptsTyping = { dealId: null, side: null, text: null };
    const base = shownVal !== null ? shownVal : 0;
    const next = M.roundHalf(base + delta);
    const applied = Math.round((next - base) * 2) / 2;
    if (applied > 0) tapStack.steps.push(applied);
    setFromSide(next);
  };

  const undoTap = () => {
    if (!tapStack.steps.length) return;
    ptsTyping = { dealId: null, side: null, text: null };
    const last = tapStack.steps.pop();
    const base = shownVal !== null ? shownVal : 0;
    setFromSide(Math.max(0, base - last));
  };

  const clearPoints = () => {
    ptsTyping = { dealId: null, side: null, text: null };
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

  /* ---- Interactive Attack / Defense live split readout (updates at 60fps during slide!) ---- */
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
    ptsTyping = { dealId: null, side: null, text: null };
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

  /* ---- Numeric Input (left) + Live 60fps Range Slider (right) ---- */
  const typingActive = ptsTyping.dealId === deal.id && ptsTyping.side === side && ptsTyping.text !== null;
  const inputValue = typingActive ? ptsTyping.text : shownVal === null ? '' : String(shownVal);
  const sliderVal = shownVal !== null ? shownVal : sideTarget !== null ? sideTarget : 45.5;
  const sliderPct = (100 * sliderVal) / M.TOTAL_CARD_POINTS;

  const slider = el('input', {
    class: 'ptslider__range',
    type: 'range',
    min: 0,
    max: M.TOTAL_CARD_POINTS,
    step: 0.5,
    value: String(sliderVal),
    style: { '--pct': `${sliderPct.toFixed(2)}%` },
    'aria-label': t('play.result.sliderLabel', { side: t(`play.result.side.${side}`) }),
    dataset: { fk: 'ptsslider' },
    onInput: (event) => {
      // Update DOM in-place during drag so touchscreens never drop pointer capture!
      const v = M.roundHalf(Number(event.target.value));
      if (v === null) return;
      numInput.value = String(v);
      slider.style.setProperty('--pct', `${((100 * v) / M.TOTAL_CARD_POINTS).toFixed(2)}%`);
      syncSplitVisual(side === 'attack' ? v : M.TOTAL_CARD_POINTS - v);
    },
    onChange: (event) => {
      const v = M.roundHalf(Number(event.target.value));
      ptsTyping = { dealId: null, side: null, text: null };
      tapStack = { dealId: deal.id, side, steps: [] };
      if (v !== null) setFromSide(v);
    },
  });

  const numInput = el('input', {
    class: 'input ptsinput__field',
    type: 'number',
    inputmode: 'decimal',
    min: 0,
    max: M.TOTAL_CARD_POINTS,
    step: 0.5,
    value: inputValue,
    placeholder: sideTarget !== null ? String(sideTarget) : '0–91',
    'aria-label': t(`play.result.side.${side}`),
    dataset: { fk: 'ptsinput' },
    onInput: (event) => {
      const raw = event.target.value;
      const trimmed = raw.trim();
      tapStack = { dealId: deal.id, side, steps: [] };
      if (trimmed === '') {
        ptsTyping = { dealId: null, side: null, text: null };
        store.setTakerPoints(null);
        return;
      }
      if (/[.,]$/.test(trimmed)) {
        ptsTyping = { dealId: deal.id, side, text: raw };
        return;
      }
      const parsed = Number(trimmed.replace(',', '.'));
      if (Number.isFinite(parsed)) {
        ptsTyping = { dealId: deal.id, side, text: raw };
        setFromSide(parsed);
      }
    },
    onBlur: () => {
      if (ptsTyping.text !== null) {
        ptsTyping = { dealId: null, side: null, text: null };
        store.render();
      }
    },
    onChange: (event) => {
      const raw = event.target.value.trim();
      ptsTyping = { dealId: null, side: null, text: null };
      if (raw === '') {
        store.setTakerPoints(null);
        return;
      }
      const parsed = Number(raw.replace(',', '.'));
      if (Number.isFinite(parsed)) setFromSide(parsed);
    },
  });

  const sliderWrap = el(
    'div',
    { class: 'ptslider' },
    slider,
    sideTarget !== null
      ? el('span', {
          class: 'ptslider__mark',
          style: { left: `${((100 * sideTarget) / M.TOTAL_CARD_POINTS).toFixed(2)}%` },
          'aria-hidden': 'true',
        })
      : null,
    el(
      'div',
      { class: 'ptslider__scale', 'aria-hidden': 'true' },
      el('span', { text: '0' }),
      sideTarget !== null
        ? el('span', { class: 'ptslider__targetlbl', text: `${t('play.result.need')} ${formatNumber(sideTarget)}` })
        : el('span', { text: formatNumber(45.5) }),
      el('span', { text: formatNumber(M.TOTAL_CARD_POINTS) })
    )
  );

  /* ---- Ultra-simple pair-counting tap pad (+0.5, +1, +2, +3, +4, +5) + Undo / Reset ---- */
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
              ptsTyping = { dealId: null, side: null, text: null };
              tapStack = { dealId: deal.id, side, steps: [] };
              setFromSide(sideTarget);
            },
          })
        : null,
      el('button', {
        type: 'button',
        class: 'chip chip--sm',
        disabled: tapStack.steps.length === 0,
        dataset: { fk: 'tapundo' },
        'aria-label': t('play.tap.undo'),
        title: t('play.tap.undo'),
        text: `↩ ${t('play.tap.undo')}`,
        onClick: undoTap,
      }),
      el('button', {
        type: 'button',
        class: 'chip chip--sm',
        disabled: shownVal === null,
        dataset: { fk: 'tapclear' },
        'aria-label': t('play.tap.clear'),
        title: t('play.tap.clear'),
        text: '0',
        onClick: clearPoints,
      })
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
      el('div', { class: 'ptsbar' }, numInput, sliderWrap),
      tapHeader,
      tapGrid,
      trailText ? el('p', { class: 'hint taptrail', text: `${t('play.tap.trail')}: ${trailText}` }) : null
    )
  );
}

function bonusesCard(game, deal, dealIndex) {
  const active = M.activePlayerIds(game, deal);
  const [sT, dT, tT] = M.poigneeThresholds(active.length);
  const petitPts = formatNumber(game.cfg.petitBonus);

  const petitBlock = el(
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
  );

  const poigneeBlock = el(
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
  );

  const chelemBlock = el(
    'div',
    { class: 'panel__pad panel__pad--border' },
    el('div', { class: 'picker__label', text: t('play.bonus.chelem') }),
    el(
      'div',
      { class: 'picker', role: 'group', 'aria-label': t('play.bonus.chelem') },
      ...M.CHELEMS.map((c) =>
        el('button', {
          type: 'button',
          text: t(`play.bonus.chelem.${c}`),
          'aria-pressed': String(deal.chelem === c),
          dataset: { fk: `chelem:${c}` },
          onClick: () => store.setChelem(c),
        })
      )
    )
  );

  const children = [petitBlock, poigneeBlock, chelemBlock];

  if (game.cfg.misereBonus > 0) {
    children.push(
      el(
        'div',
        { class: 'panel__pad panel__pad--border' },
        el('div', { class: 'picker__label', text: `${t('play.bonus.misere')} (+${formatNumber(game.cfg.misereBonus)})` }),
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

  return panel(...children);
}

function renderResultPhase(game, deal, dealIndex, running) {
  const fragNodes = [];
  const active = M.activePlayerIds(game, deal);
  const needsPartner = M.dealHasPartnerRole(game, deal);
  const isSimple = game.cfg.mode === 'simple';

  fragNodes.push(resultStatus(game, deal));

  /* ---- Partner selection (5+ active players) ---- */
  if (needsPartner) {
    const taker = M.playerById(game, deal.takerId);
    const kingNote =
      deal.calledKing && deal.calledKing !== 'self'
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
    const outcomeRow = el(
      'div',
      { class: 'bidgrid', role: 'group', 'aria-label': t('play.result.outcomeTitle') },
      el(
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
      ),
      el(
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
      )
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
      fragNodes.push(pointsEntryCard(game, deal));
    }
  } else {
    fragNodes.push(pointsEntryCard(game, deal));
    fragNodes.push(bonusesCard(game, deal, dealIndex));
  }

  /* ---- Live Score Preview Ledger ---- */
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
    if (entry.misere && game.cfg.misereBonus > 0 && game.cfg.mode !== 'simple') {
      marks.appendChild(badge('bid', null, t('play.bonus.misereShort')));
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

  fragNodes.push(previewList);

  /* ---- Dock ---- */
  const st = M.resultState(game, deal);
  fragNodes.push(
    el(
      'div',
      { class: 'dock' },
      el(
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
      )
    )
  );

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
