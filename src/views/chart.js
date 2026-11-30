/**
 * The progression view: one curve per player, cumulative or per-deal, with a
 * live scoring-methodology switcher to compare Official, Belote, and Simple.
 */

import { el } from './../dom.js';
import { formatNumber, formatSigned, t } from './../i18n.js';
import { buildSeries, renderChart } from './../chart.js';
import * as store from './../store.js';
import { emptyState, heading, panel, seg } from './../ui.js';
import { methodSwitcherBar } from './board.js';

export function renderChartView() {
  const game = store.state.game;
  if (!game) return emptyState(t('play.noGame.body'));

  const mode = store.state.settings.chartMode;
  const root = el('div', null, heading(t('chart.title'), true));

  root.appendChild(methodSwitcherBar(game));

  root.appendChild(
    seg({
      block: true,
      label: t('chart.title'),
      value: mode,
      onChange: (value) => {
        store.setSetting('chartMode', value);
        store.render();
      },
      options: [
        { value: 'cumulative', label: t('chart.mode.cumulative') },
        { value: 'round', label: t('chart.mode.deal') },
      ],
    })
  );

  const figure = renderChart(game, mode);
  if (!figure) {
    root.appendChild(el('div', { class: 'spaced' }, emptyState(t('chart.empty'))));
    return root;
  }

  const { series } = buildSeries(game, mode);
  const legend = el('div', { class: 'legend' });
  for (const s of series) {
    const last = s.values.length ? s.values[s.values.length - 1] : 0;
    legend.appendChild(
      el(
        'span',
        { class: 'legend__item' },
        el('span', { class: 'legend__swatch', style: { background: s.color } }),
        el('span', { class: 'legend__name', text: s.name }),
        el('span', {
          class: 'legend__value',
          text: mode === 'round' ? formatSigned(last) : formatNumber(last),
        })
      )
    );
  }

  root.appendChild(el('div', { class: 'spaced' }, panel(el('div', { class: 'chartbox' }, figure), legend)));

  return root;
}
