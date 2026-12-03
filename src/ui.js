/**
 * Reusable pieces of chrome shared by the views: panels, settings rows,
 * steppers, segmented controls, status banners, player pickers, the deal
 * timeline strip, and the Tarot scoring method configurator.
 */

import { el, icon } from './dom.js';
import { formatNumber, formatSigned, t } from './i18n.js';
import * as M from './model.js';

export function panel(...children) {
  return el('section', { class: 'panel' }, ...children);
}

export function pad(...children) {
  return el('div', { class: 'panel__pad' }, ...children);
}

export function heading(text, large = false) {
  if (large) return el('h1', { class: 'h h--lg', tabindex: '-1', text });
  return el('h2', { class: 'h h--ruled' }, el('span', { text }));
}

export function hint(text, center = false) {
  return el('p', { class: ['hint', center ? 'hint--center' : null], text });
}

export function emptyState(text) {
  return el('div', { class: 'empty' }, el('div', { class: 'empty__pip', text: '♠ ♥ ♦ ♣ ★' }), el('p', { text }));
}

export function dot(color) {
  return el('span', { class: 'dot', style: { background: color } });
}

export function pip(color, label) {
  return el('span', {
    class: 'pip',
    style: color ? { '--pip-color': color } : null,
    text: typeof label === 'number' ? formatNumber(label) : String(label ?? ''),
  });
}

export function row(label, subtitle, control, { stack = false } = {}) {
  return el(
    'div',
    { class: ['row', stack ? 'row--stack' : null] },
    el('div', { class: 'row__label' }, el('span', { text: label }), subtitle ? el('small', { text: subtitle }) : null),
    control ? el('div', { class: 'row__control' }, control) : null
  );
}

export function stepper({ value, min, max, step = 1, onChange, format, label, fk }) {
  const display = format ? format(value) : formatNumber(value);
  const key = fk || label;
  return el(
    'div',
    { class: 'stepper', role: 'group', 'aria-label': label || undefined },
    el('button', {
      type: 'button',
      'aria-label': label ? `${label} −` : '−',
      dataset: { fk: `step:${key}:-` },
      disabled: value <= min,
      onClick: () => onChange(Math.max(min, value - step)),
      text: '−',
    }),
    el('span', { class: 'stepper__value', 'aria-live': 'polite', text: display }),
    el('button', {
      type: 'button',
      'aria-label': label ? `${label} +` : '+',
      dataset: { fk: `step:${key}:+` },
      disabled: value >= max,
      onClick: () => onChange(Math.min(max, value + step)),
      text: '+',
    })
  );
}

export function stepperRow({ label, subtitle, value, min, max, step = 1, onChange, format, fk }) {
  return row(label, subtitle, stepper({ value, min, max, step, onChange, format, label, fk }));
}

export function seg({ options, value, onChange, block = false, label, disabled = false }) {
  return el(
    'div',
    { class: ['seg', block ? 'seg--block' : null], role: 'group', 'aria-label': label || undefined },
    ...options.map((option) =>
      el('button', {
        type: 'button',
        text: option.label,
        disabled: disabled || !!option.disabled,
        'aria-pressed': String(option.value === value),
        dataset: { fk: `seg:${label}:${option.value}` },
        onClick: () => onChange(option.value),
      })
    )
  );
}

export function segRow({ label, subtitle, options, value, onChange, stack = false, disabled = false }) {
  return row(label, subtitle, seg({ options, value, onChange, label, block: stack, disabled }), { stack });
}

export function check({ label, checked, onChange, id, disabled = false, fk = null }) {
  const input = el('input', {
    type: 'checkbox',
    checked,
    id,
    disabled,
    dataset: fk ? { fk } : null,
    onChange: (event) => onChange(event.target.checked),
  });
  return el(
    'label',
    { class: ['check', disabled ? 'is-disabled' : null] },
    input,
    el('span', { class: 'check__box' }, icon('check', { weight: 3 })),
    el('span', { class: 'check__label', text: label })
  );
}

export function checkRow({ label, subtitle, checked, onChange, disabled = false, fk = null }) {
  return el(
    'div',
    { class: 'row' },
    el(
      'div',
      { class: 'row__label' },
      check({ label, checked, onChange, disabled, fk }),
      subtitle ? el('small', { class: 'is-indented', text: subtitle }) : null
    )
  );
}

export function status(kind, iconName, ...children) {
  return el(
    'div',
    { class: `status status--${kind}`, role: kind === 'bad' ? 'alert' : 'status' },
    icon(iconName, { class: 'status__icon' }),
    el('span', null, ...children)
  );
}

export function num(value) {
  return el('b', { text: typeof value === 'number' ? formatNumber(value) : String(value) });
}

export function playerPicker({ players, selectedId, onPick, labelFor, disabledIds = null }) {
  return el(
    'div',
    { class: 'picker' },
    ...players.map((player) =>
      el(
        'button',
        {
          type: 'button',
          disabled: disabledIds ? disabledIds.has(player.id) : false,
          'aria-pressed': String(player.id === selectedId),
          'aria-label': labelFor ? labelFor(player) : undefined,
          onClick: () => onPick(player.id),
        },
        dot(player.color),
        el('span', { text: player.name })
      )
    )
  );
}

export function points(value) {
  const kind = value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero';
  const text = value > 0 ? `+${formatNumber(value)}` : formatNumber(value);
  return el('span', { class: `pts pts--${kind}`, text });
}

export function badge(kind, iconName, text, title) {
  return el(
    'span',
    { class: `badge badge--${kind}`, title: title || text },
    iconName ? icon(iconName) : null,
    el('span', { text })
  );
}

/* ----------------------------------------------------------- deal timeline */

function dealBarHeight(deal) {
  if (deal.phase === M.PHASE.SKIPPED) return 22;
  if (deal.passed) return 22;
  switch (deal.bid) {
    case 'prise':
      return 40;
    case 'garde':
      return 62;
    case 'garde_sans':
      return 84;
    case 'garde_contre':
      return 100;
    default:
      return 34;
  }
}

function dealStepClass(deal, isCurrent) {
  if (deal.phase === M.PHASE.SKIPPED) return 'is-skipped';
  if (deal.phase === M.PHASE.DONE) {
    if (deal.passed) return 'is-passed';
    const won = M.dealAttackWon(deal);
    return won ? 'is-won' : 'is-lost';
  }
  return isCurrent ? 'is-current' : 'is-pending';
}

/**
 * Compact visual strip of all deals in the game: bar height reflects contract
 * stakes (Prise → Garde Contre), colour reflects outcome (Attack won / Defense
 * won / Passed / Current / Upcoming).
 */
export function dealTimeline(game, currentIndex, { mini = false } = {}) {
  const deals = game.deals;
  const doneCount = deals.filter((d) => d.phase === M.PHASE.DONE && !d.passed).length;
  const wonCount = deals.filter((d) => d.phase === M.PHASE.DONE && !d.passed && M.dealAttackWon(d) === true).length;

  const strip = el('div', {
    class: ['stairs', 'timeline', mini ? 'stairs--mini' : null, deals.length > 20 ? 'stairs--dense' : null],
    style: { '--n': String(Math.max(1, deals.length)) },
    role: 'img',
    'aria-label': `${t('deals.title')}${t('common.joiner')}${t('deals.summary', {
      n: doneCount,
      pct: doneCount ? Math.round((100 * wonCount) / doneCount) : 0,
    })}`,
  });

  deals.forEach((deal, index) => {
    const code = deal.passed
      ? '—'
      : deal.bid
        ? t(`bid.short.${deal.bid}`)
        : formatNumber(index + 1);

    strip.appendChild(
      el(
        'div',
        {
          class: ['stairs__step', dealStepClass(deal, index === currentIndex)],
          style: { '--h': `${dealBarHeight(deal)}%` },
        },
        el('span', { class: 'stairs__bar' }),
        el('span', { class: 'stairs__n', text: code })
      )
    );
  });

  return strip;
}

/* ----------------------------------------------------- scoring configurator */

function matchesPreset(cfg, preset) {
  return Object.entries(preset).every(([k, v]) => cfg[k] === v);
}

function exampleLine(label, res) {
  const pills = [
    el('span', { class: 'ex__role' }, el('span', { text: `${t('role.short.taker')} ` }), points(res.taker)),
  ];
  if (res.partner !== null) {
    pills.push(
      el('span', { class: 'ex__role' }, el('span', { text: `${t('role.short.partner')} ` }), points(res.partner))
    );
  }
  pills.push(
    el('span', { class: 'ex__role' }, el('span', { text: `${t('role.short.defense')} ` }), points(res.defender))
  );
  return el('div', { class: 'preview preview--tarot' }, el('span', { class: 'preview__label', text: label }), el('span', { class: 'preview__roles' }, ...pills));
}

/**
 * Shared Tarot scoring method selector & parameter configurator used by both
 * Setup and Settings. Selecting a method expands its plain-language formula
 * explanation, live worked examples for the table's player count, and its
 * editable parameter fields.
 */
export function scoringPanel({ cfg, playerCount = 5, locked = false, onChange, onApplyPreset }) {
  const n = M.clamp(playerCount, M.MIN_PLAYERS, 6);
  const mode = cfg.mode;
  const wrap = el('div', { class: 'stack' });

  const numberControl = (key, label, min, max, format, fk, step = 1) =>
    locked
      ? el('span', { class: 'row__value', text: format ? format(cfg[key]) : formatNumber(cfg[key]) })
      : stepper({
          value: cfg[key],
          min,
          max,
          step,
          label,
          format,
          fk: fk || key,
          onChange: (v) => onChange(key, v),
        });

  const numberRow = (key, label, subtitle, min, max, format, step = 1) =>
    row(label, subtitle, numberControl(key, label, min, max, format, `cfg:${key}`, step));

  const contractMultipliersBlock = () =>
    el(
      'div',
      { class: 'cfgsub' },
      numberRow('multPrise', t('bid.prise'), null, 1, 20, (v) => `×${formatNumber(v)}`),
      numberRow('multGarde', t('bid.garde'), null, 1, 20, (v) => `×${formatNumber(v)}`),
      numberRow('multGardeSans', t('bid.garde_sans'), null, 1, 20, (v) => `×${formatNumber(v)}`),
      numberRow('multGardeContre', t('bid.garde_contre'), null, 1, 20, (v) => `×${formatNumber(v)}`)
    );

  /* ---- 1. Method selector cards (always switchable live, even mid-game!) ---- */
  const methodsBox = panel();
  for (const m of M.SCORING_MODES) {
    const selected = mode === m;
    const card = el(
      'div',
      { class: ['methodcard', selected ? 'is-selected' : null] },
      el(
        'button',
        {
          type: 'button',
          class: 'methodcard__head',
          'aria-pressed': String(selected),
          dataset: { fk: `mode:${m}` },
          onClick: () => {
            if (!selected) onChange('mode', m);
          },
        },
        el('span', { class: 'methodcard__radio' }, selected ? icon('check', { weight: 3 }) : null),
        el(
          'span',
          { class: 'methodcard__titles' },
          el('strong', { text: t(`scoring.mode.${m}.name`) }),
          el('small', { text: t(`scoring.mode.${m}.short`) })
        )
      )
    );

    if (selected) {
      const explain = el(
        'div',
        { class: 'methodcard__body' },
        el('p', { class: 'methodcard__explain', text: t(`scoring.mode.${m}.explain`) }),
        el('p', { class: 'methodcard__formula', text: t(`scoring.mode.${m}.formula`) })
      );

      // Live worked examples (Garde with 2 oudlers -> target 41: made with 47 pts vs failed with 36 pts)
      const exWin = M.exampleDealScores(cfg, { playerCount: n, bid: 'garde', oudlers: 2, takerPoints: 47 });
      const exLose = M.exampleDealScores(cfg, { playerCount: n, bid: 'garde', oudlers: 2, takerPoints: 36 });

      const exBox = el(
        'div',
        { class: 'methodcard__examples' },
        el('div', { class: 'methodcard__exhead', text: t('scoring.example.head', { n: formatNumber(n) }) }),
        exampleLine(
          m === 'simple'
            ? t('scoring.example.simpleWin', { mult: formatNumber(cfg.simpleScaleByContract ? cfg.multGarde : 1) })
            : t('scoring.example.made', { mult: formatNumber(cfg.multGarde) }),
          exWin
        ),
        exampleLine(
          m === 'simple'
            ? t('scoring.example.simpleLose', { mult: formatNumber(cfg.simpleScaleByContract ? cfg.multGarde : 1) })
            : t('scoring.example.failed', { mult: formatNumber(cfg.multGarde) }),
          exLose
        )
      );
      explain.appendChild(exBox);
      card.appendChild(explain);
    }

    methodsBox.appendChild(card);
  }
  wrap.appendChild(methodsBox);

  const misereConfigRows = () => [
    row(
      t('scoring.param.misereMode'),
      t(`scoring.param.misereMode.${cfg.misereMode || 'per_opponent'}.hint`),
      seg({
        block: true,
        label: t('scoring.param.misereMode'),
        disabled: locked,
        value: cfg.misereMode || 'per_opponent',
        onChange: (v) => onChange('misereMode', v),
        options: [
          { value: 'per_opponent', label: t('scoring.param.misereMode.per_opponent') },
          { value: 'flat', label: t('scoring.param.misereMode.flat') },
        ],
      }),
      { stack: true }
    ),
    numberRow(
      'misereBonus',
      t('scoring.param.misere'),
      t('scoring.param.misere.hint'),
      0,
      100,
      (v) => (v === 0 ? t('scoring.param.off') : formatNumber(v)),
      5
    ),
    numberRow(
      'misereTetesBonus',
      t('scoring.param.misereTetes'),
      t('scoring.param.misereTetes.hint'),
      0,
      100,
      (v) => (v === 0 ? t('scoring.param.off') : formatNumber(v)),
      5
    ),
  ];

  /* ---- 2. Method-specific editable parameters ---- */
  if (mode === 'official') {
    const officialRows = [
      numberRow('baseContract', t('scoring.param.base'), t('scoring.param.base.hint'), 0, 200, null, 5),
      contractMultipliersBlock(),
      numberRow('petitBonus', t('scoring.param.petit'), t('scoring.param.petit.hint'), 0, 100, null, 5),
    ];
    if (cfg.showPoignee !== false) {
      officialRows.push(
        numberRow('poigneeSimple', t('scoring.param.poigneeSimple'), null, 0, 200, null, 5),
        numberRow('poigneeDouble', t('scoring.param.poigneeDouble'), null, 0, 200, null, 5),
        numberRow('poigneeTriple', t('scoring.param.poigneeTriple'), null, 0, 200, null, 5)
      );
    }
    if (cfg.showChelem !== false) {
      officialRows.push(
        numberRow('chelemAnnounced', t('scoring.param.chelemAnnounced'), null, 0, 1000, null, 50),
        numberRow('chelemUnannounced', t('scoring.param.chelemUnannounced'), null, 0, 1000, null, 50),
        numberRow('chelemFailed', t('scoring.param.chelemFailed'), null, 0, 1000, (v) => (v === 0 ? '0' : `−${formatNumber(v)}`), 50)
      );
    }
    if (cfg.showPetitChelem) {
      officialRows.push(
        numberRow('petitChelemAnnounced', t('scoring.param.petitChelemAnnounced'), null, 0, 1000, null, 50),
        numberRow('petitChelemUnannounced', t('scoring.param.petitChelemUnannounced'), null, 0, 1000, null, 50),
        numberRow(
          'petitChelemFailed',
          t('scoring.param.petitChelemFailed'),
          null,
          0,
          1000,
          (v) => (v === 0 ? '0' : `−${formatNumber(v)}`),
          50
        )
      );
    }
    if (cfg.showMisere) {
      officialRows.push(...misereConfigRows());
    }
    wrap.appendChild(panel(...officialRows));
  } else if (mode === 'belote') {
    const beloteRows = [
      row(
        t('scoring.belote.split'),
        t(`scoring.belote.split.${cfg.beloteSplit}.hint`),
        seg({
          block: true,
          label: t('scoring.belote.split'),
          disabled: locked,
          value: cfg.beloteSplit,
          onChange: (v) => onChange('beloteSplit', v),
          options: [
            { value: 'role', label: t('scoring.belote.split.role') },
            { value: 'pool', label: t('scoring.belote.split.pool') },
            { value: 'flat', label: t('scoring.belote.split.flat') },
          ],
        }),
        { stack: true }
      ),
      checkRow({
        label: t('scoring.belote.failMult'),
        subtitle: t('scoring.belote.failMult.hint'),
        checked: cfg.beloteFailMult,
        disabled: locked,
        onChange: (v) => onChange('beloteFailMult', v),
      }),
      contractMultipliersBlock(),
      numberRow('petitBonus', t('scoring.param.petit'), t('scoring.param.petit.hint'), 0, 100, null, 5),
    ];
    if (cfg.showPoignee !== false) {
      beloteRows.push(
        numberRow('poigneeSimple', t('scoring.param.poigneeSimple'), null, 0, 200, null, 5),
        numberRow('poigneeDouble', t('scoring.param.poigneeDouble'), null, 0, 200, null, 5),
        numberRow('poigneeTriple', t('scoring.param.poigneeTriple'), null, 0, 200, null, 5)
      );
    }
    if (cfg.showChelem !== false) {
      beloteRows.push(
        numberRow('chelemAnnounced', t('scoring.param.chelemAnnounced'), null, 0, 1000, null, 50),
        numberRow('chelemUnannounced', t('scoring.param.chelemUnannounced'), null, 0, 1000, null, 50),
        numberRow('chelemFailed', t('scoring.param.chelemFailed'), null, 0, 1000, (v) => (v === 0 ? '0' : `−${formatNumber(v)}`), 50)
      );
    }
    if (cfg.showPetitChelem) {
      beloteRows.push(
        numberRow('petitChelemAnnounced', t('scoring.param.petitChelemAnnounced'), null, 0, 1000, null, 50),
        numberRow('petitChelemUnannounced', t('scoring.param.petitChelemUnannounced'), null, 0, 1000, null, 50),
        numberRow(
          'petitChelemFailed',
          t('scoring.param.petitChelemFailed'),
          null,
          0,
          1000,
          (v) => (v === 0 ? '0' : `−${formatNumber(v)}`),
          50
        )
      );
    }
    if (cfg.showMisere) {
      beloteRows.push(...misereConfigRows());
    }
    wrap.appendChild(panel(...beloteRows));
  } else {
    // Ultra-Simplified: quick presets + editable per-role weights + optional contract scaling
    const presetRow = el(
      'div',
      { class: 'row row--stack' },
      el(
        'div',
        { class: 'row__label' },
        el('span', { text: t('scoring.simple.presets') }),
        el('small', { text: t('scoring.simple.presets.hint') })
      ),
      el(
        'div',
        { class: 'picker' },
        ...Object.keys(M.SIMPLE_PRESETS).map((key) => {
          const active = matchesPreset(cfg, M.SIMPLE_PRESETS[key]);
          return el('button', {
            type: 'button',
            disabled: locked,
            'aria-pressed': String(active),
            dataset: { fk: `preset:${key}` },
            text: t(`scoring.simple.preset.${key}`),
            onClick: () => onApplyPreset(key),
          });
        })
      )
    );

    const simpleBox = panel(
      presetRow,
      checkRow({
        label: t('scoring.simple.scaleContract'),
        subtitle: t('scoring.simple.scaleContract.hint'),
        checked: cfg.simpleScaleByContract,
        disabled: locked,
        onChange: (v) => onChange('simpleScaleByContract', v),
      }),
      checkRow({
        label: t('scoring.simple.scaleSolo'),
        subtitle: t('scoring.simple.scaleSolo.hint'),
        checked: cfg.simpleScaleSolo,
        disabled: locked,
        onChange: (v) => onChange('simpleScaleSolo', v),
      }),
      numberRow('simpleTakerWin', t('scoring.simple.takerWin'), null, -20, 20, (v) => formatSigned(v)),
      numberRow('simpleTakerLose', t('scoring.simple.takerLose'), null, -20, 20, (v) => formatSigned(v)),
      numberRow('simplePartnerWin', t('scoring.simple.partnerWin'), t('scoring.simple.partnerHint'), -20, 20, (v) => formatSigned(v)),
      numberRow('simplePartnerLose', t('scoring.simple.partnerLose'), null, -20, 20, (v) => formatSigned(v)),
      numberRow('simpleDefWin', t('scoring.simple.defWin'), t('scoring.simple.defWin.hint'), -20, 20, (v) => formatSigned(v)),
      numberRow('simpleDefLose', t('scoring.simple.defLose'), t('scoring.simple.defLose.hint'), -20, 20, (v) => formatSigned(v))
    );

    if (cfg.simpleScaleByContract) {
      simpleBox.appendChild(contractMultipliersBlock());
    }
    wrap.appendChild(simpleBox);
  }

  return wrap;
}

/**
 * Shared table & optional-rule visibility panel used in both Setup (new game)
 * and Settings (current game). All choices persist across New Game and are
 * preserved in share links.
 */
export function tableOptionsPanel({ cfg, onChange, leadingRows = [], disabled = false }) {
  const rows = [
    ...leadingRows,
    checkRow({
      label: t('setup.table.showCalledKing'),
      subtitle: t('setup.table.showCalledKing.hint'),
      checked: !!cfg.showCalledKing,
      disabled,
      fk: 'opt:showCalledKing',
      onChange: (v) => onChange('showCalledKing', v),
    }),
    checkRow({
      label: t('setup.table.showPoignee'),
      subtitle: t('setup.table.showPoignee.hint'),
      checked: cfg.showPoignee !== false,
      disabled,
      fk: 'opt:showPoignee',
      onChange: (v) => onChange('showPoignee', v),
    }),
    checkRow({
      label: t('setup.table.showChelem'),
      subtitle: t('setup.table.showChelem.hint'),
      checked: cfg.showChelem !== false,
      disabled,
      fk: 'opt:showChelem',
      onChange: (v) => onChange('showChelem', v),
    }),
    checkRow({
      label: t('setup.table.showPetitChelem'),
      subtitle: t('setup.table.showPetitChelem.hint'),
      checked: !!cfg.showPetitChelem,
      disabled,
      fk: 'opt:showPetitChelem',
      onChange: (v) => onChange('showPetitChelem', v),
    }),
    checkRow({
      label: t('setup.table.showMisere'),
      subtitle: t('setup.table.showMisere.hint'),
      checked: !!cfg.showMisere,
      disabled,
      fk: 'opt:showMisere',
      onChange: (v) => onChange('showMisere', v),
    }),
    checkRow({
      label: t('setup.table.autoMort'),
      subtitle: t('setup.table.autoMort.hint'),
      checked: !!cfg.autoMort,
      disabled,
      fk: 'opt:autoMort',
      onChange: (v) => onChange('autoMort', v),
    }),
  ];
  return panel(...rows);
}

