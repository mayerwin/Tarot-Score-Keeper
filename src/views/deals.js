/**
 * The deals list — visual timeline and editable deal-by-deal ledger.
 *
 * Displays every deal as a visual contract/outcome timeline at the top, an
 * editable ledger of deals underneath (one tap to change dealer, insert, skip,
 * reopen, or delete), and session-length controls (open-ended vs fixed deals).
 */

import { el, icon } from './../dom.js';
import { formatNumber, formatSigned, t } from './../i18n.js';
import { toast } from './../sheet.js';
import * as M from './../model.js';
import * as store from './../store.js';
import { dealTimeline, emptyState, heading, hint, panel, row, seg, stepper } from './../ui.js';
import { openDealSheet } from './dealsheet.js';

function dealRow(game, deal, index, currentIndex) {
  const dealer = M.playerById(game, deal.dealerId);
  const taker = M.playerById(game, deal.takerId);
  const partner = !deal.alone ? M.playerById(game, deal.partnerId) : null;
  const isCurrent = index === currentIndex;
  const isSkipped = deal.phase === M.PHASE.SKIPPED;
  const isDone = deal.phase === M.PHASE.DONE;
  const won = isDone && !deal.passed ? M.dealAttackWon(deal) : null;
  const margin = isDone && !deal.passed ? M.dealMargin(deal) : null;
  const scored = isDone && !deal.passed && taker ? M.calcDealScores(game, deal, game.cfg) : null;
  const takerPts = scored && scored.detail ? scored.scores[taker.id] : null;

  const badgeText = isSkipped
    ? '—'
    : deal.passed
      ? '—'
      : deal.bid
        ? t(`bid.short.${deal.bid}`)
        : '·';

  const meta = el('span', { class: ['plan__meta', isDone && !deal.passed && taker ? 'plan__meta--stack' : null] });
  if (isDone && deal.passed) {
    meta.appendChild(el('span', { class: 'plan__who muted', text: t('deals.status.passed') }));
  } else if (isDone && taker) {
    const label = partner ? `${taker.name} + ${partner.name}` : taker.name;
    meta.appendChild(el('span', { class: 'plan__who' }, el('b', { class: 'plan__dealer', text: label })));

    const subParts = [];
    if (margin && Number.isFinite(deal.takerPoints)) {
      const mSign = margin.won ? `+${formatNumber(margin.diff)}` : `−${formatNumber(margin.diff)}`;
      subParts.push(`${formatNumber(deal.takerPoints)}/${formatNumber(margin.target)} (${mSign})`);
    } else if (won !== null) {
      subParts.push(won ? '✓' : '✗');
    }
    if (game.cfg.mode !== 'simple') {
      if (deal.petit && deal.petit !== 'none') {
        subParts.push(`Petit (${t(`play.bonus.petit.${deal.petit}`)})`);
      }
      if (game.cfg.showPoignee !== false && deal.poignee && deal.poignee !== 'none') {
        subParts.push(`Poignée ${t(`play.bonus.poignee.${deal.poignee}`)}`);
      }
      if (deal.chelem && deal.chelem !== 'none' && M.chelemValue(deal.chelem, game.cfg) !== 0) {
        subParts.push(t(`play.bonus.chelem.${deal.chelem}`));
      }
    }
    if (subParts.length > 0) {
      meta.appendChild(el('span', { class: 'plan__sub', text: subParts.join(' · ') }));
    }
  } else if (!isSkipped && dealer) {
    meta.appendChild(
      el('span', { class: 'plan__who', title: t('common.dealer') }, icon('deal'), el('b', { class: 'plan__dealer', text: dealer.name }))
    );
    const lead = M.playerById(game, M.leadOf(game, deal));
    if (lead && lead.id !== deal.dealerId) {
      meta.appendChild(
        el('span', { class: 'plan__who', title: t('common.opens') }, icon('arrowRight'), el('b', { text: lead.name }))
      );
    }
  }

  const statusKey = isSkipped ? 'deals.status.skipped' : isCurrent ? 'deals.status.current' : null;
  let rightCell;
  if (statusKey) {
    rightCell = el('span', { class: 'plan__status', text: t(statusKey) });
  } else if (takerPts !== null) {
    const cls = takerPts > 0 ? 'pts--pos' : takerPts < 0 ? 'pts--neg' : null;
    rightCell = el('span', { class: ['plan__outcome', cls], text: formatSigned(takerPts) });
  } else {
    rightCell = el('span');
  }

  return el(
    'button',
    {
      type: 'button',
      class: [
        'plan',
        isCurrent ? 'is-current' : null,
        isDone ? 'is-done' : null,
        isSkipped ? 'is-skipped' : null,
        won === true ? 'is-won' : won === false ? 'is-lost' : null,
      ],
      'aria-label': `${t('a11y.openDeal', { n: index + 1 })}${t('common.joiner')}${t(
        isDone
          ? deal.passed
            ? 'deals.status.passed'
            : 'deals.status.done'
          : isSkipped
            ? 'deals.status.skipped'
            : isCurrent
              ? 'deals.status.current'
              : 'deals.status.pending'
      )}`,
      dataset: { fk: `deal:${index}` },
      onClick: () => openDealSheet(index),
    },
    el('span', { class: 'plan__idx', text: t('deals.step', { n: index + 1 }) }),
    el('span', {
      class: [
        'plan__cards plan__bid',
        deal.passed ? 'is-passed' : won === true ? 'is-won' : won === false ? 'is-lost' : null,
      ],
      text: badgeText,
    }),
    meta,
    rightCell,
    icon('chevronRight', { class: 'plan__go' })
  );
}

function sessionPanel(game) {
  const isFixed = game.targetDeals > 0;
  const doneCount = game.deals.filter((d) => d.phase === M.PHASE.DONE).length;

  return panel(
    row(
      t('deals.session.mode'),
      t(isFixed ? 'deals.session.fixedHint' : 'deals.session.openHint'),
      seg({
        block: true,
        label: t('deals.session.mode'),
        value: isFixed ? 'fixed' : 'open',
        onChange: (v) => {
          if (v === 'open') {
            store.setTargetDeals(0);
          } else {
            store.setTargetDeals(Math.max(doneCount + 1, 15));
          }
        },
        options: [
          { value: 'open', label: t('deals.session.open') },
          { value: 'fixed', label: t('deals.session.fixed') },
        ],
      }),
      { stack: true }
    ),
    isFixed
      ? row(
          t('deals.session.target'),
          null,
          stepper({
            value: game.targetDeals,
            min: Math.max(1, doneCount),
            max: 100,
            label: t('deals.session.target'),
            onChange: (v) => store.setTargetDeals(v),
          })
        )
      : null,
    el(
      'div',
      { class: 'panel__pad' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--dashed',
          onClick: () => {
            store.appendDeal();
            toast(t('deals.added'));
          },
        },
        icon('plus'),
        el('span', { text: t('deals.append') })
      )
    )
  );
}

export function renderDeals() {
  const game = store.state.game;
  if (!game) return emptyState(t('play.noGame.body'));

  const currentIndex = M.currentDealIndex(game);
  const doneDeals = game.deals.filter((d) => d.phase === M.PHASE.DONE && !d.passed);
  const wonDeals = doneDeals.filter((d) => M.dealAttackWon(d) === true).length;
  const winPct = doneDeals.length ? Math.round((100 * wonDeals) / doneDeals.length) : null;

  const root = el('div', null, heading(t('deals.title'), true), hint(t('deals.hint')));

  if (game.deals.length === 0) {
    root.appendChild(emptyState(t('board.history.empty')));
  } else {
    const footText =
      winPct !== null
        ? t('deals.summary', { n: doneDeals.length, pct: formatNumber(winPct) })
        : t('deals.playedCount', { n: game.deals.filter((d) => d.phase === M.PHASE.DONE).length });

    root.appendChild(
      panel(
        dealTimeline(game, currentIndex),
        el(
          'div',
          { class: 'panel__foot' },
          el('span', { text: footText }),
          el(
            'span',
            { class: 'legendline' },
            el('span', { title: t('common.dealer') }, icon('deal'), el('span', { text: t('common.dealer') })),
            el('span', { title: t('common.opens') }, icon('arrowRight'), el('span', { text: t('common.opens') }))
          )
        )
      )
    );

    const list = el('section', { class: 'panel ledger' });
    game.deals.forEach((deal, index) => list.appendChild(dealRow(game, deal, index, currentIndex)));
    root.appendChild(list);
  }

  root.appendChild(heading(t('deals.session.title')));
  root.appendChild(sessionPanel(game));

  return root;
}
