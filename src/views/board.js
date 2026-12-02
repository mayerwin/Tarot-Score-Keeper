/**
 * Standings, deal-by-deal score pad, live scoring-methodology switcher, and
 * mid-game player management (reorder, rename, withdraw, remove, add latecomer).
 */

import { el, icon } from './../dom.js';
import { formatNumber, formatSigned, t } from './../i18n.js';
import { confirmSheet, openSheet, promptSheet, sheetAction, sheetHeader, toast } from './../sheet.js';
import * as M from './../model.js';
import * as store from './../store.js';
import { sortable } from './../sortable.js';
import { emptyState, heading, hint, panel, pip, row, seg, stepper } from './../ui.js';

let addForm = { gameId: null, name: '', carry: 0 };

function resetAddForm(gameId) {
  addForm = { gameId, name: '', carry: 0 };
}

function openPlayerSheet(game, playerId) {
  const player = M.playerById(game, playerId);
  if (!player) return;

  openSheet(({ close }) => {
    const actions = el('div', { class: 'sheet__actions' });

    actions.appendChild(
      sheetAction({
        label: t('board.player.rename'),
        iconName: 'pencil',
        onClick: async () => {
          close();
          const name = await promptSheet({
            title: t('board.player.rename'),
            value: player.name,
            maxLength: 24,
          });
          if (name) store.renamePlayer(playerId, name);
        },
      })
    );

    actions.appendChild(
      sheetAction({
        label: player.withdrawn ? t('board.player.rejoin') : t('board.player.withdraw'),
        iconName: player.withdrawn ? 'userPlus' : 'skip',
        onClick: async () => {
          if (!player.withdrawn) {
            const ok = await confirmSheet({
              title: t('board.player.withdraw.confirm', { name: player.name }),
              confirmLabel: t('board.player.withdraw'),
              danger: false,
            });
            if (!ok) return;
          }
          const wasWithdrawn = player.withdrawn;
          store.setWithdrawn(playerId, !wasWithdrawn);
          close();
          toast(
            wasWithdrawn
              ? t('board.player.rejoined', { name: player.name })
              : t('board.player.withdrawn', { name: player.name })
          );
        },
      })
    );

    actions.appendChild(
      sheetAction({
        label: t('board.player.remove'),
        iconName: 'trash',
        danger: true,
        disabled: game.players.length <= M.MIN_PLAYERS,
        onClick: async () => {
          const ok = await confirmSheet({
            title: t('board.player.remove.confirm', { name: player.name }),
            body: t('board.player.remove.body'),
            confirmLabel: t('common.remove'),
          });
          if (!ok) return;
          if (store.removePlayer(playerId)) {
            close();
            toast(t('board.player.removed', { name: player.name }));
          } else {
            toast(t('board.player.min'));
          }
        },
      })
    );

    return el('div', null, sheetHeader(player.name, t('board.player.sheetHint')), actions);
  });
}

function standingsPanel(game) {
  const rows = M.standings(game);
  const played = game.deals.some((d) => M.dealCounts(d));
  const best = rows.length ? rows[0].score : 0;
  const manage = store.state.manageSeats;

  const box = el('section', { class: 'panel ledger' });

  if (!manage) {
    box.appendChild(
      el(
        'div',
        { class: 'colhead colhead--board' },
        el('span', { text: '#' }),
        el('span', { text: t('common.player') }),
        el('span', { text: t('board.taken') }),
        el('span', { text: t('common.total') })
      )
    );
  }

  const listed = manage ? [...rows].sort((a, b) => M.seatIndex(game, a.id) - M.seatIndex(game, b.id)) : rows;

  listed.forEach((entry) => {
    const isLeader = played && !manage && entry.score === best;
    const seat = M.seatIndex(game, entry.id);
    const player = M.playerById(game, entry.id);
    const stats = M.takerStats(game, entry.id);

    const who = el('span', { class: 'board__who' }, el('span', { class: 'board__name', text: entry.name }));
    if (isLeader) who.appendChild(icon('crown', { class: 'board__crown' }));
    if (player && player.withdrawn) {
      who.appendChild(el('span', { class: 'badge badge--out' }, el('span', { text: t('board.withdrawn') })));
    }

    box.appendChild(
      el(
        'div',
        {
          class: ['board__row', isLeader ? 'is-leader' : null, manage ? 'is-manage' : null],
          dataset: manage ? { sortIndex: seat } : null,
        },
        manage
          ? el(
              'button',
              {
                type: 'button',
                class: 'seat__grip',
                'data-sort-handle': '',
                dataset: { fk: `seatgrip:${entry.id}` },
                'aria-label': t('a11y.reorder', { name: entry.name }),
                title: t('a11y.reorder', { name: entry.name }),
              },
              icon('grip')
            )
          : null,
        pip(entry.color, manage ? seat + 1 : entry.rank),
        who,
        manage
          ? null
          : el('span', {
              class: 'board__made',
              text: stats.taken ? `${formatNumber(stats.won)}/${formatNumber(stats.taken)}` : '—',
            }),
        manage
          ? el('button', {
              type: 'button',
              class: 'btn btn--ghost btn--inrow',
              text: t('common.edit'),
              'aria-label': `${entry.name}${t('common.joiner')}${t('common.edit')}`,
              onClick: () => openPlayerSheet(game, entry.id),
            })
          : el('span', { class: 'board__score', text: formatNumber(entry.score) })
      )
    );
  });

  if (manage) {
    sortable(box, {
      describe: (from, to) =>
        t('a11y.moved', { name: listed[from] ? listed[from].name : '', n: to + 1, total: listed.length }),
      onMove: (from, to) => store.movePlayer(from, to),
    });
  }

  return box;
}

/** Deal-by-deal score pad: tap any deal to reopen and edit it. */
function historyPanel(game) {
  const done = [];
  game.deals.forEach((deal, index) => {
    if (M.dealCounts(deal)) done.push({ deal, index });
  });

  if (done.length === 0) return emptyState(t('board.history.empty'));

  const players = game.players;
  const compact = players.length <= 5;
  const grid = el('div', {
    class: ['sheetgrid__inner', compact ? 'is-fit' : null],
    style: { '--sheet-cols': `3.25rem repeat(${players.length}, minmax(${compact ? '0' : '3.35rem'}, 1fr))` },
  });

  const head = el('div', { class: 'sheetgrid__head' }, el('span', { class: 'sheetgrid__corner', text: t('common.deal') }));
  for (const player of players) {
    head.appendChild(
      el(
        'span',
        { class: 'sheetgrid__player', title: player.name },
        el('span', { class: 'dot', style: { background: player.color } }),
        el('span', { text: player.name })
      )
    );
  }
  grid.appendChild(head);

  for (const { deal, index } of done) {
    const { scores } = M.calcDealScores(game, deal, game.cfg);
    const won = !deal.passed ? M.dealAttackWon(deal) : null;
    const bidCode = deal.passed ? t('bid.short.pass') : deal.bid ? t(`bid.short.${deal.bid}`) : '·';

    const line = el(
      'div',
      { class: 'sheetgrid__row' },
      el(
        'button',
        {
          type: 'button',
          class: 'hist',
          'aria-label': `${t('board.correct')}${t('common.joiner')}${t('deals.detail.title', { n: index + 1 })}`,
          dataset: { fk: `hist:${index}` },
          onClick: async () => {
            const laterPlayed = game.deals.slice(index + 1).some((d) => d.phase === M.PHASE.DONE);
            if (laterPlayed) {
              const ok = await confirmSheet({
                title: t('deals.reopen.confirm', { n: index + 1 }),
                confirmLabel: t('common.edit'),
                danger: false,
              });
              if (!ok) return;
            }
            store.reopenDeal(index);
          },
        },
        el('span', { class: 'hist__n', text: deal.phase === M.PHASE.DONE ? t('deals.step', { n: index + 1 }) : `${t('deals.step', { n: index + 1 })}✎` }),
        el('span', {
          class: ['hist__cards', won === true ? 'pts--pos' : won === false ? 'pts--neg' : null],
          text: bidCode,
        })
      )
    );

    for (const player of players) {
      const entry = M.entryOf(deal, player.id);
      if (!entry || entry.out) {
        line.appendChild(
          el('span', { class: 'sheetgrid__cell is-out' }, el('span', { class: 'sheetgrid__call', text: t('board.absent') }))
        );
        continue;
      }
      if (deal.passed) {
        line.appendChild(
          el(
            'span',
            { class: 'sheetgrid__cell' },
            el('span', { class: 'sheetgrid__call', text: '—' }),
            el('span', { class: 'sheetgrid__pts sheetgrid__pts--zero', text: formatNumber(scores[player.id] || 0) })
          )
        );
        continue;
      }

      const pts = scores[player.id] || 0;
      const isTaker = deal.takerId === player.id;
      const isPartner = !deal.alone && deal.partnerId === player.id;
      const roleGlyph = isTaker ? '★' : isPartner ? '♦' : '·';
      const highlight = (isTaker || isPartner) && won === true;

      line.appendChild(
        el(
          'span',
          { class: ['sheetgrid__cell', highlight ? 'is-made' : null] },
          el('span', { class: 'sheetgrid__call', text: roleGlyph }),
          el('span', {
            class: ['sheetgrid__pts', pts > 0 ? 'sheetgrid__pts--pos' : pts < 0 ? 'sheetgrid__pts--neg' : 'sheetgrid__pts--zero'],
            text: formatSigned(pts),
          })
        )
      );
    }
    grid.appendChild(line);
  }

  return panel(el('div', { class: 'sheetgrid' }, grid));
}

function addPlayerPanel(game) {
  const nameInput = el('input', {
    class: 'input',
    type: 'text',
    maxlength: 24,
    value: addForm.name,
    placeholder: t('setup.players.placeholder', { n: game.players.length + 1 }),
    onInput: (event) => {
      addForm.name = event.target.value;
    },
  });

  return panel(
    el('div', { class: 'panel__pad' }, hint(t('board.addPlayer.hint'))),
    row(t('board.addPlayer.name'), null, el('span', { class: 'field' }, nameInput)),
    row(
      t('board.addPlayer.carry'),
      null,
      stepper({
        value: addForm.carry,
        min: -999,
        max: 999,
        label: t('board.addPlayer.carry'),
        onChange: (v) => {
          addForm.carry = v;
          store.render();
        },
      })
    ),
    el(
      'div',
      { class: 'panel__pad' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--dashed',
          disabled: game.players.length >= M.MAX_PLAYERS,
          onClick: () => {
            const name = addForm.name.trim() || t('setup.players.placeholder', { n: game.players.length + 1 });
            const added = store.addPlayer(name, addForm.carry);
            if (!added) {
              toast(t('setup.players.max'));
              return;
            }
            resetAddForm(game.id);
            store.render();
            toast(t('board.addPlayer.added', { name }));
          },
        },
        icon('userPlus'),
        el('span', { text: t('board.addPlayer') })
      )
    )
  );
}

/** Live in-game scoring methodology switcher — recomputes from atomic data immediately. */
export function methodSwitcherBar(game) {
  return el(
    'div',
    { class: 'methodswitch' },
    seg({
      block: true,
      label: t('scoring.title'),
      value: game.cfg.mode,
      onChange: (mode) => {
        if (mode === game.cfg.mode) return;
        store.setConfig('mode', mode);
        toast(t('scoring.switched', { mode: t(`scoring.mode.${mode}.name`) }));
      },
      options: [
        { value: 'official', label: t('scoring.mode.official.pill') },
        { value: 'belote', label: t('scoring.mode.belote.pill') },
        { value: 'simple', label: t('scoring.mode.simple.pill') },
      ],
    })
  );
}

export function renderBoard() {
  const game = store.state.game;
  if (!game) return emptyState(t('play.noGame.body'));

  if (addForm.gameId !== game.id) resetAddForm(game.id);

  const progress = M.progress(game);
  const root = el('div', null, heading(t('board.title'), true));

  if (game.players.length === 0) {
    root.appendChild(emptyState(t('board.empty')));
    return root;
  }

  // Instant methodology switcher right at the top of Standings!
  root.appendChild(methodSwitcherBar(game));

  root.appendChild(standingsPanel(game));

  const progressText = progress.openEnded
    ? t('deals.playedCount', { n: progress.done })
    : progress.done >= progress.total && progress.total > 0
      ? t('board.complete', { n: progress.total })
      : t('board.progress', { done: progress.done, total: progress.total });

  root.appendChild(
    el(
      'div',
      { class: 'subrow' },
      hint(progressText),
      el('button', {
        type: 'button',
        class: 'btn btn--ghost btn--inrow',
        text: store.state.manageSeats ? t('board.manage.done') : t('board.manage'),
        'aria-pressed': String(store.state.manageSeats),
        dataset: { fk: 'manageseats' },
        onClick: () => {
          store.state.manageSeats = !store.state.manageSeats;
          store.render();
        },
      })
    )
  );

  root.appendChild(heading(t('board.history')));
  root.appendChild(historyPanel(game));

  root.appendChild(heading(t('board.addPlayer')));
  root.appendChild(addPlayerPanel(game));

  root.appendChild(
    el(
      'button',
      {
        type: 'button',
        class: ['btn', 'btn--ghost', 'btn--block', 'footaction', game.finished ? null : 'btn--danger'],
        text: game.finished ? t('board.reopen') : t('board.finish'),
        onClick: () => {
          const next = !game.finished;
          store.setFinished(next);
          toast(next ? t('board.finished') : t('board.reopened'));
        },
      })
  );

  return root;
}
