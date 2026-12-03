/**
 * New-game setup for Le Tarot.
 *
 * Seating (with roster regulars + autocomplete + drag/keyboard reorder),
 * opening dealer/opener selection, scoring method chooser with full plain-
 * language explanations, configurable parameters and live worked examples,
 * plus table options (open-ended vs fixed deal count, auto-mort at 6+ players).
 */

import { el, icon } from './../dom.js';
import { formatNumber, suggestGameName, t } from './../i18n.js';
import { toast } from './../sheet.js';
import * as M from './../model.js';
import * as R from './../roster.js';
import * as store from './../store.js';
import { sortable } from './../sortable.js';
import { autocomplete } from './../suggest.js';
import { check, heading, hint, panel, pip, row, scoringPanel, stepper, tableOptionsPanel } from './../ui.js';

const DEFAULT_SEATS = 4;

let draft = null;

export function resetDraft() {
  draft = null;
}

function newDraft() {
  const regulars = R.regulars(store.state.settings.roster);
  const seats = regulars.length
    ? Math.min(Math.max(regulars.length, M.MIN_PLAYERS), M.MAX_PLAYERS)
    : DEFAULT_SEATS;

  const players = Array.from({ length: seats }, (_, i) => ({
    name: regulars[i] ? regulars[i].name : '',
    color: M.PALETTE[i],
  }));

  const savedPrefs = store.state.settings.tablePrefs || {};
  const cfg = { ...M.defaultConfig(), ...savedPrefs };
  if (typeof savedPrefs.autoMort !== 'boolean' && players.length >= 6) cfg.autoMort = true;

  return {
    name: '',
    players,
    cfg,
    targetDeals: 0, // 0 = open-ended
    dealer: null,
    pickOpener: false,
  };
}

function ensureDraft() {
  if (!draft) {
    draft = newDraft();
  } else if (store.state.settings.tablePrefs) {
    Object.assign(draft.cfg, store.state.settings.tablePrefs);
  }
  return draft;
}

function dealerIndex(d) {
  const i = d.players.indexOf(d.dealer);
  return i < 0 ? 0 : i;
}

function openerSeat(d) {
  return (dealerIndex(d) + 1) % d.players.length;
}

function seatLabel(d, index) {
  return d.players[index].name.trim() || t('setup.players.placeholder', { n: index + 1 });
}

function seatInput(d, index) {
  const label = t('setup.players.placeholder', { n: index + 1 });
  const input = el('input', {
    class: 'seat__input',
    type: 'text',
    maxlength: R.MAX_NAME,
    value: d.players[index].name,
    placeholder: label,
    'aria-label': label,
    dataset: { fk: `seat:${index}` },
    onInput: (event) => {
      d.players[index].name = event.target.value;
    },
  });

  autocomplete(input, {
    label: t('settings.roster.suggestions'),
    source: () =>
      R.suggest(
        store.state.settings.roster,
        input.value,
        d.players.filter((_, i) => i !== index).map((p) => p.name)
      ).map((entry) => entry.name),
    onPick: (name) => {
      d.players[index].name = name;
      store.render();
    },
  });

  return input;
}

function playersPanel(d) {
  const box = panel();

  box.appendChild(
    el(
      'div',
      { class: 'panel__pad' },
      check({
        label: t('setup.deal.leadFollows'),
        checked: d.pickOpener,
        onChange: (value) => {
          d.pickOpener = value;
          store.render();
        },
      }),
      hint(d.pickOpener ? t('setup.deal.leadPick') : t('setup.deal.hint'))
    )
  );

  box.appendChild(
    el(
      'div',
      { class: 'seathead', 'aria-hidden': 'true' },
      el('span'),
      el('span'),
      el('span'),
      el('span', {
        class: 'seat__collabel',
        text: d.pickOpener ? t('setup.deal.columnLead') : t('setup.deal.column'),
      }),
      el('span')
    )
  );

  d.players.forEach((player, index) => {
    const designated = d.pickOpener ? openerSeat(d) === index : dealerIndex(d) === index;

    box.appendChild(
      el(
        'div',
        { class: 'seat', dataset: { sortIndex: index } },
        el(
          'button',
          {
            type: 'button',
            class: 'seat__grip',
            'data-sort-handle': '',
            'aria-label': t('a11y.reorder', { name: seatLabel(d, index) }),
            title: t('a11y.reorder', { name: seatLabel(d, index) }),
          },
          icon('grip')
        ),
        pip(player.color, index + 1),
        seatInput(d, index),
        el(
          'button',
          {
            type: 'button',
            class: 'dealerpick',
            'aria-pressed': String(designated),
            'aria-label': d.pickOpener
              ? t('a11y.setLead', { name: seatLabel(d, index) })
              : t('a11y.setDealer', { name: seatLabel(d, index) }),
            onClick: () => {
              const seat = d.pickOpener ? (index - 1 + d.players.length) % d.players.length : index;
              d.dealer = d.players[seat];
              store.render();
            },
          },
          icon(d.pickOpener ? 'arrowRight' : 'deal')
        ),
        d.players.length > M.MIN_PLAYERS
          ? el(
              'button',
              {
                type: 'button',
                class: 'seat__remove',
                'aria-label': `${t('common.remove')}${t('common.joiner')}${seatLabel(d, index)}`,
                onClick: () => {
                  d.players.splice(index, 1);
                  if (!d.players.includes(d.dealer)) d.dealer = d.players[0];
                  store.render();
                },
              },
              icon('trash')
            )
          : null
      )
    );
  });

  sortable(box, {
    describe: (from, to) => t('a11y.moved', { name: seatLabel(d, from), n: to + 1, total: d.players.length }),
    onMove: (from, to) => {
      const [moved] = d.players.splice(from, 1);
      d.players.splice(to, 0, moved);
      store.render();
    },
  });

  box.appendChild(
    el(
      'div',
      { class: 'panel__pad' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--dashed',
          disabled: d.players.length >= M.MAX_PLAYERS,
          onClick: () => {
            const used = new Set(d.players.map((p) => p.color));
            const color = M.PALETTE.find((c) => !used.has(c)) || M.PALETTE[d.players.length % M.PALETTE.length];
            d.players.push({ name: '', color });
            if (d.players.length >= 6) d.cfg.autoMort = true;
            store.render();
          },
        },
        icon('userPlus'),
        el('span', { text: t('setup.players.add') })
      )
    )
  );

  const activeForDeck = d.cfg.autoMort && d.players.length > 5 ? 5 : d.players.length;
  const dist = M.deckDistribution(activeForDeck);
  const deckNote =
    activeForDeck >= 5
      ? t('setup.deck.partner', { n: activeForDeck, hand: dist.hand, dog: dist.dog })
      : t('setup.deck.solo', { n: activeForDeck, hand: dist.hand, dog: dist.dog, def: activeForDeck - 1 });

  box.appendChild(
    el(
      'div',
      { class: 'panel__pad panel__pad--top0' },
      el(
        'p',
        { class: 'hint dealsummary' },
        el('b', { text: seatLabel(d, dealerIndex(d)) }),
        el('span', { text: ` ${t('play.dealsBadge')} · ` }),
        el('b', { text: seatLabel(d, openerSeat(d)) }),
        el('span', { text: ` ${t('play.opensBadge')}` })
      ),
      el('p', { class: 'hint', text: deckNote })
    )
  );

  return box;
}

function tablePanel(d) {
  return tableOptionsPanel({
    cfg: d.cfg,
    leadingRows: [
      row(
        t('setup.table.targetDeals'),
        t('setup.table.targetDeals.hint'),
        stepper({
          value: d.targetDeals,
          min: 0,
          max: 100,
          label: t('setup.table.targetDeals'),
          format: (v) => (v === 0 ? t('deals.session.open') : formatNumber(v)),
          onChange: (v) => {
            d.targetDeals = v;
            store.render();
          },
        })
      ),
    ],
    onChange: (key, v) => {
      d.cfg[key] = v;
      store.saveTablePrefs({ [key]: v });
      store.render();
    },
  });
}

export function renderSetup() {
  const d = ensureDraft();
  const suggestedName = suggestGameName();

  const nameInput = el('input', {
    class: 'input',
    type: 'text',
    maxlength: 40,
    value: d.name,
    placeholder: suggestedName,
    'aria-label': t('setup.name.label'),
    onInput: (event) => {
      d.name = event.target.value;
    },
  });

  const activeForExample = d.cfg.autoMort && d.players.length > 5 ? 5 : d.players.length;

  const root = el(
    'div',
    null,
    heading(t('setup.title'), true),
    panel(row(t('setup.name.label'), null, nameInput, { stack: true })),

    heading(t('setup.players.title')),
    hint(t('setup.players.hint')),
    playersPanel(d),

    heading(t('scoring.title')),
    hint(t('scoring.hint')),
    scoringPanel({
      cfg: d.cfg,
      playerCount: activeForExample,
      locked: false,
      onChange: (key, value) => {
        d.cfg[key] = value;
        if (store.TABLE_PREF_KEYS.includes(key)) store.saveTablePrefs({ [key]: value });
        store.render();
      },
      onApplyPreset: (presetName) => {
        Object.assign(d.cfg, M.SIMPLE_PRESETS[presetName]);
        store.render();
      },
    }),

    heading(t('setup.table.title')),
    tablePanel(d)
  );

  root.appendChild(
    el(
      'div',
      { class: 'dock dock--static' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary btn--block',
          disabled: d.players.length < M.MIN_PLAYERS,
          onClick: () => {
            const players = d.players.map((p, i) => ({
              name: p.name.trim() || t('setup.players.placeholder', { n: i + 1 }),
              color: p.color,
            }));
            const game = M.createGame({
              name: d.name.trim() || suggestedName,
              players,
              cfg: { ...d.cfg },
              targetDeals: d.targetDeals,
            });
            const seat = Math.min(dealerIndex(d), game.players.length - 1);
            game.firstDealerId = game.players[seat].id;
            M.normalizeDealers(game);
            M.applyAutoMort(game);

            store.saveTablePrefs(d.cfg);
            store.saveTablePrefs(d.cfg);
            store.learnPlayers(d.players.map((p) => p.name.trim()).filter(Boolean));
            store.adoptGame(game);
            resetDraft();
            store.setView('play');
            toast(t('setup.start'));
          },
        },
        el('span', { text: t('setup.start') }),
        icon('arrowRight')
      ),
      el('button', {
        type: 'button',
        class: 'btn btn--quiet btn--block',
        text: t('common.cancel'),
        onClick: () => {
          resetDraft();
          store.goBack();
        },
      })
    )
  );

  return root;
}
