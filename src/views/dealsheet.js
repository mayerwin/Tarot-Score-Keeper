/**
 * Deal & per-player editor sheets.
 *
 * Reachable in one tap from both the Deals list and the active deal header:
 * move the deal/opener, insert/skip/delete deals, reopen a recorded deal, or
 * sit a player out / apply a one-off adjustment / declare Misère.
 */

import { el } from './../dom.js';
import { formatNumber, formatSigned, t } from './../i18n.js';
import { confirmSheet, openSheet, sheetAction, sheetHeader, toast } from './../sheet.js';
import * as M from './../model.js';
import * as store from './../store.js';
import { checkRow, hint, playerPicker, row, stepper } from './../ui.js';

/** Open the editor sheet for the deal at `index`. */
export function openDealSheet(index) {
  const game = store.state.game;
  if (!game || !game.deals[index]) return;

  openSheet(({ close }) => {
    const deal = game.deals[index];
    const isDone = deal.phase === M.PHASE.DONE;
    const isSkipped = deal.phase === M.PHASE.SKIPPED;

    const body = el('div', null, sheetHeader(t('deals.detail.title', { n: index + 1 })));

    const reopenSheet = () => {
      close();
      openDealSheet(index);
    };

    const dealBlock = el('div', { class: 'panel__pad' });
    dealBlock.appendChild(el('div', { class: 'picker__label', text: t('deals.detail.dealer') }));
    dealBlock.appendChild(
      playerPicker({
        players: game.players,
        selectedId: deal.dealerId,
        labelFor: (p) => t('a11y.setDealer', { name: p.name }),
        onPick: (playerId) => {
          store.setDealer(index, playerId);
          reopenSheet();
        },
      })
    );

    dealBlock.appendChild(el('div', { class: 'picker__label', text: t('deals.detail.lead') }));
    dealBlock.appendChild(
      playerPicker({
        players: game.players,
        selectedId: M.leadOf(game, deal),
        labelFor: (p) => t('a11y.setLead', { name: p.name }),
        onPick: (playerId) => {
          store.setOpener(index, playerId);
          reopenSheet();
        },
      })
    );
    dealBlock.appendChild(hint(t('deals.detail.leadAuto')));
    body.appendChild(el('section', { class: 'panel' }, dealBlock));

    const actions = el('div', { class: 'sheet__actions' });

    actions.appendChild(
      sheetAction({
        label: t('deals.insertBefore'),
        iconName: 'plus',
        onClick: () => {
          store.insertDeal(index);
          close();
          toast(t('deals.added'));
        },
      })
    );
    actions.appendChild(
      sheetAction({
        label: t('deals.insertAfter'),
        iconName: 'plus',
        onClick: () => {
          store.insertDeal(index + 1);
          close();
          toast(t('deals.added'));
        },
      })
    );

    if (!isDone) {
      actions.appendChild(
        sheetAction({
          label: isSkipped ? t('deals.unskip') : t('deals.skip'),
          iconName: 'skip',
          onClick: () => {
            store.toggleSkip(index);
            close();
          },
        })
      );
    }

    if (isDone) {
      actions.appendChild(
        sheetAction({
          label: t('deals.reopen'),
          iconName: 'pencil',
          onClick: async () => {
            const ok = await confirmSheet({
              title: t('deals.reopen.confirm', { n: index + 1 }),
              confirmLabel: t('common.edit'),
              danger: false,
            });
            if (!ok) return;
            store.reopenDeal(index);
            close();
          },
        })
      );
    } else if (M.currentDealIndex(game) !== index) {
      actions.appendChild(
        sheetAction({
          label: t('deals.jump'),
          iconName: 'arrowRight',
          onClick: () => {
            store.playNext(index);
            close();
            store.setView('play');
          },
        })
      );
    }

    actions.appendChild(
      sheetAction({
        label: t('deals.delete'),
        iconName: 'trash',
        danger: true,
        disabled: game.deals.length <= 1,
        onClick: async () => {
          const ok = await confirmSheet({
            title: isDone ? t('deals.delete.confirmPlayed', { n: index + 1 }) : t('deals.delete.confirm', { n: index + 1 }),
            confirmLabel: t('common.delete'),
          });
          if (!ok) return;
          store.removeDeal(index);
          close();
          toast(t('deals.removed'));
        },
      })
    );

    body.appendChild(actions);
    return body;
  });
}

/**
 * Per-player sheet for the deal in play: sit a player out (mort), deal them
 * back in, toggle Misère, or apply a one-off adjustment.
 */
export function openPlayerDealSheet(index, playerId) {
  const game = store.state.game;
  if (!game) return;
  const player = M.playerById(game, playerId);
  if (!player) return;

  openSheet(({ close }) => {
    const deal = game.deals[index];
    const entry = deal ? deal.entries[playerId] : null;
    if (!entry) return el('div', null, sheetHeader(player.name));

    const reopen = () => {
      close();
      openPlayerDealSheet(index, playerId);
    };

    const body = el('div', null, sheetHeader(player.name, t('deals.detail.title', { n: index + 1 })));

    const adjPanel = el(
      'section',
      { class: 'panel' },
      row(
        t('play.adjust'),
        t('play.adjust.hint'),
        stepper({
          value: entry.adj || 0,
          min: -999,
          max: 999,
          label: t('play.adjust'),
          format: (v) => formatSigned(v),
          onChange: (value) => {
            store.setAdjustment(index, playerId, value);
            reopen();
          },
        })
      )
    );

    // Quick +/-10 adjustment chips for fast Tarot penalties/bonuses
    adjPanel.appendChild(
      el(
        'div',
        { class: 'panel__pad panel__pad--top0 quicknudge' },
        ...[-50, -10, 0, 10, 50].map((delta) =>
          el('button', {
            type: 'button',
            class: 'chip chip--sm',
            text: delta === 0 ? '0' : formatSigned(delta),
            onClick: () => {
              store.setAdjustment(index, playerId, delta === 0 ? 0 : (entry.adj || 0) + delta);
              reopen();
            },
          })
        )
      )
    );

    if (!entry.out && game.cfg.mode !== 'simple' && game.cfg.showMisere) {
      const hintKey = game.cfg.misereMode === 'flat' ? 'play.bonus.misere.hintFlat' : 'play.bonus.misere.hint';
      if (game.cfg.misereBonus > 0) {
        adjPanel.appendChild(
          checkRow({
            label: t('play.bonus.misere'),
            subtitle: t(hintKey, { n: formatNumber(game.cfg.misereBonus) }),
            checked: !!entry.misere,
            onChange: (checked) => {
              store.setMisere(index, playerId, checked);
              reopen();
            },
          })
        );
      }
      if (game.cfg.misereTetesBonus > 0) {
        adjPanel.appendChild(
          checkRow({
            label: t('play.bonus.misereTetes'),
            subtitle: t(hintKey, { n: formatNumber(game.cfg.misereTetesBonus) }),
            checked: !!entry.misereTetes,
            onChange: (checked) => {
              store.setMisereTetes(index, playerId, checked);
              reopen();
            },
          })
        );
      }
    }

    body.appendChild(adjPanel);

    body.appendChild(
      el(
        'div',
        { class: 'sheet__actions' },
        sheetAction({
          label: entry.out ? t('play.dealIn') : t('play.sitOut'),
          iconName: entry.out ? 'userPlus' : 'skip',
          onClick: () => {
            store.setOut(index, playerId, !entry.out);
            close();
          },
        })
      )
    );

    return body;
  });
}
