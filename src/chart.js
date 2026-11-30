/**
 * The progression chart.
 *
 * Plain inline SVG, no library. Gridlines and labels use CSS custom properties
 * so the chart re-themes with the rest of the app for free; series keep their
 * player colour.
 */

import { svg } from './dom.js';
import { PHASE, calcDealScores } from './model.js';
import { formatNumber, t } from './i18n.js';

const W = 340;
const H = 210;
const PAD = { top: 12, right: 14, bottom: 24, left: 38 };

/**
 * Build the plotted series. Only recorded deals appear so lines never twitch
 * mid-entry.
 */
export function buildSeries(game, mode) {
  const deals = game.deals.filter((d) => d.phase === PHASE.DONE);
  const dealScores = deals.map((d) => calcDealScores(game, d, game.cfg).scores);

  return {
    deals,
    series: game.players.map((player) => {
      const opening = Number.isFinite(player.carryIn) ? player.carryIn : 0;
      const values = [];
      let running = opening;
      for (const scores of dealScores) {
        const points = scores[player.id] || 0;
        running += points;
        values.push(mode === 'cumulative' ? running : points);
      }
      return { id: player.id, name: player.name, color: player.color, opening, values };
    }),
  };
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) [x, y] = [y, x % y];
  return x;
}

/**
 * The smallest score quantum present in this game (so ticks stay clean integers
 * matching both ±300 Official FFT scores and ±5 Ultra-Simplified scores).
 */
export function scoreUnit(game) {
  let unit = 0;
  for (const deal of game.deals) {
    if (deal.phase !== PHASE.DONE) continue;
    const { scores } = calcDealScores(game, deal, game.cfg);
    for (const v of Object.values(scores)) {
      if (Number.isFinite(v) && v !== 0) unit = gcd(unit, v);
    }
  }
  for (const player of game.players) {
    if (Number.isFinite(player.carryIn) && player.carryIn !== 0) unit = gcd(unit, player.carryIn);
  }
  return unit || 1;
}

function candidateSteps(unit) {
  const steps = new Set();
  for (let power = 0; power < 10; power += 1) {
    for (const m of [1, 2, 5]) {
      const nice = m * 10 ** power;
      if (nice % unit === 0) steps.add(nice);
      steps.add(unit * nice);
    }
  }
  return [...steps].sort((a, b) => a - b);
}

export function axisTicks(lo, hi, unit, maxLines = 6) {
  const snap = (step) => ({ step, lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step });
  const widen = (bounds) =>
    bounds.hi > bounds.lo ? bounds : { step: bounds.step, lo: bounds.lo - bounds.step, hi: bounds.hi + bounds.step };

  for (const step of candidateSteps(unit)) {
    const bounds = widen(snap(step));
    if ((bounds.hi - bounds.lo) / step + 1 <= maxLines) return bounds;
  }
  return widen(snap(unit * 10 ** 10));
}

function axisFor(values, mode, unit) {
  const all = values.slice();
  if (mode === 'cumulative') all.push(0);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = unit;
  }
  if (lo === hi) {
    lo -= unit;
    hi += unit;
  }
  return axisTicks(lo, hi, unit);
}

export function renderChart(game, mode) {
  const { deals, series } = buildSeries(game, mode);
  const n = deals.length;
  if (n === 0) return null;

  const flat = series.flatMap((s) => (mode === 'cumulative' ? [s.opening, ...s.values] : s.values));
  const { lo, hi, step } = axisFor(flat, mode, scoreUnit(game));

  const slots = mode === 'cumulative' ? n : Math.max(1, n - 1);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (i * plotW) / slots;
  const y = (v) => PAD.top + ((hi - v) / (hi - lo)) * plotH;

  const summary = series
    .map((s) => t('a11y.scoreOf', { name: s.name, score: formatNumber(s.values[s.values.length - 1] ?? 0) }))
    .join('. ');

  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `${t('chart.title')}. ${summary}`,
    preserveAspectRatio: 'xMidYMid meet',
  });

  for (let value = lo; value <= hi + step / 2; value += step) {
    const gy = y(value);
    root.appendChild(
      svg('line', {
        x1: PAD.left,
        y1: gy.toFixed(1),
        x2: W - PAD.right,
        y2: gy.toFixed(1),
        stroke: 'var(--line-2)',
        'stroke-width': 1,
      })
    );
    root.appendChild(
      svg(
        'text',
        {
          x: PAD.left - 6,
          y: (gy + 3.4).toFixed(1),
          'text-anchor': 'end',
          'font-size': 9,
          fill: 'var(--ink-4)',
          'font-family': 'var(--font-ui)',
        },
        formatNumber(value || 0)
      )
    );
  }

  if (lo < 0 && hi > 0) {
    root.appendChild(
      svg('line', {
        x1: PAD.left,
        y1: y(0).toFixed(1),
        x2: W - PAD.right,
        y2: y(0).toFixed(1),
        stroke: 'var(--line)',
        'stroke-width': 1.6,
      })
    );
  }

  const everyNth = Math.max(1, Math.ceil(n / 7));
  for (let r = 1; r <= n; r += everyNth) {
    const px = mode === 'cumulative' ? x(r) : x(r - 1);
    root.appendChild(
      svg(
        'text',
        {
          x: px.toFixed(1),
          y: H - 7,
          'text-anchor': 'middle',
          'font-size': 9,
          fill: 'var(--ink-4)',
          'font-family': 'var(--font-ui)',
        },
        formatNumber(r)
      )
    );
  }

  for (const s of series) {
    const points = [];
    if (mode === 'cumulative') {
      points.push([x(0), y(s.opening)]);
      s.values.forEach((v, i) => points.push([x(i + 1), y(v)]));
    } else {
      s.values.forEach((v, i) => points.push([x(i), y(v)]));
    }

    const d = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    root.appendChild(
      svg('path', {
        d,
        fill: 'none',
        stroke: s.color,
        'stroke-width': 2.2,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
        opacity: 0.94,
      })
    );

    points.forEach(([px, py], i) => {
      if (mode === 'cumulative' && i === 0) return;
      root.appendChild(svg('circle', { cx: px.toFixed(1), cy: py.toFixed(1), r: 2.4, fill: s.color }));
    });

    const last = points[points.length - 1];
    root.appendChild(
      svg('circle', {
        cx: last[0].toFixed(1),
        cy: last[1].toFixed(1),
        r: 4,
        fill: s.color,
        stroke: 'var(--panel)',
        'stroke-width': 1.8,
      })
    );
  }

  return root;
}
