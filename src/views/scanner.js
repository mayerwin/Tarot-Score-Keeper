/**
 * Interactive French Tarot Card Counter modal sheet — tap oudlers, honors, and
 * low cards for an instant, exact 91-point breakdown with optional two-pile
 * 78-card / 91-point / 3-oudler cross-verification.
 *
 * 100% pure DOM/JS: zero camera/WebGPU/network overhead, instant and safe on
 * every mobile and desktop device.
 */

import { clear, el, icon } from './../dom.js';
import { formatNumber, t } from './../i18n.js';
import { openSheet, sheetHeader, toast } from './../sheet.js';
import * as M from './../model.js';
import * as S from './../scanner.js';
import * as store from './../store.js';
import { check, panel, row, seg, status, stepper } from './../ui.js';

/**
 * Open the Tarot Card Counter bottom sheet for the active deal.
 * On confirm, applies the counted oudlers & taker card points straight to the deal.
 */
export function openCardScannerSheet(game, deal) {
  const initialSide = store.state.settings.pointsSide || 'attack';
  const activeCount = M.activePlayerIds(game, deal).length;

  const ui = {
    activeSide: initialSide, // 'attack' | 'defense'
    dualMode: false, // optional high-confidence 2-pile verification mode
    piles: {
      attack: { counted: false, data: S.emptyPile() },
      defense: { counted: false, data: S.emptyPile() },
    },
  };

  openSheet(({ close }) => {
    const container = el('div', { class: 'scanner' });

    const otherSideOf = (side) => (side === 'attack' ? 'defense' : 'attack');

    const expectedCardsFor = (side) => {
      const other = ui.piles[otherSideOf(side)];
      if (!other.counted) return null;
      const otherSum = S.pileSummary(other.data);
      return Math.max(0, S.TOTAL_DECK_CARDS - otherSum.totalCards);
    };

    const renderRecapCard = (side) => {
      const slot = ui.piles[side];
      const d = slot.data;
      const sum = S.pileSummary(d);
      const expected = expectedCardsFor(side);
      const singleCheck = S.checkSinglePile(d, { activePlayers: activeCount, expectedCards: expected });
      const target =
        side === 'attack'
          ? M.targetForOudlers(sum.oudlerCount)
          : M.targetForOudlers(S.TOTAL_OUDLERS - sum.oudlerCount);
      const attackPts = side === 'attack' ? sum.points : sum.complementPoints;
      const won = target !== null ? attackPts >= target : null;

      const card = panel();

      // Header strip: big calculated points hero + complement out of 91
      const hero = el(
        'div',
        { class: 'scanrecap__hero' },
        el(
          'div',
          { class: 'scanrecap__stats' },
          el('div', { class: 'scanrecap__eyebrow', text: t(`play.result.side.${side}`) }),
          el(
            'div',
            { class: 'scanrecap__pts' },
            el('strong', { text: formatNumber(sum.points) }),
            el('span', { text: ` ${t('common.points')}` })
          ),
          el(
            'p',
            { class: 'scanrecap__sub' },
            t('scanner.recap.meta', {
              cards: formatNumber(sum.totalCards),
              oudlers: formatNumber(sum.oudlerCount),
              otherPts: formatNumber(sum.complementPoints),
            })
          ),
          won !== null && sum.totalCards > 0
            ? el('span', {
                class: ['pill', won ? 'pill--live' : 'pill--warn'],
                text: won
                  ? t('scanner.recap.attackMakes', { pts: formatNumber(attackPts), target: formatNumber(target) })
                  : t('scanner.recap.attackFails', { pts: formatNumber(attackPts), target: formatNumber(target) }),
              })
            : null
        )
      );
      card.appendChild(hero);

      // Single-pile sanity check (trick multiples or complement mismatch)
      if (slot.counted && !singleCheck.ok) {
        const warnMsg = singleCheck.warnings
          .map((w) =>
            t(`scanner.warn.${w.code}`, {
              actual: formatNumber(w.actual || 0),
              expected: formatNumber(w.expected || 0),
              n: formatNumber(w.activePlayers || activeCount),
            })
          )
          .join(' · ');
        card.appendChild(el('div', { class: 'panel__pad panel__pad--top0' }, status('warn', 'alert', warnMsg)));
      }

      // Interactive Oudlers toggle strip (21 / 1 Petit / Excuse)
      const oudlerRow = el(
        'div',
        { class: 'panel__pad panel__pad--border' },
        el('div', { class: 'picker__label', text: t('scanner.recap.oudlers') }),
        el(
          'div',
          { class: 'picker', role: 'group', 'aria-label': t('scanner.recap.oudlers') },
          ...S.OUDLER_IDS.map((id) => {
            const on = d.oudlers.includes(id);
            return el('button', {
              type: 'button',
              'aria-pressed': String(on),
              text: `${t(`scanner.oudler.${id}`)} (4.5)`,
              onClick: () => {
                const next = on ? d.oudlers.filter((x) => x !== id) : [...d.oudlers, id];
                slot.data = S.normalizePile({ ...d, oudlers: next });
                slot.counted = true;
                redraw();
              },
            });
          })
        )
      );
      card.appendChild(oudlerRow);

      // Interactive Honors + Low Cards steppers
      const updateField = (key, value) => {
        slot.data = S.normalizePile({ ...d, [key]: value });
        slot.counted = true;
        redraw();
      };

      card.appendChild(
        row(
          t('scanner.rank.kings'),
          `${formatNumber(d.kings * 4.5)} ${t('common.points')} (×4.5)`,
          stepper({ value: d.kings, min: 0, max: 4, label: t('scanner.rank.kings'), onChange: (v) => updateField('kings', v) })
        )
      );
      card.appendChild(
        row(
          t('scanner.rank.queens'),
          `${formatNumber(d.queens * 3.5)} ${t('common.points')} (×3.5)`,
          stepper({ value: d.queens, min: 0, max: 4, label: t('scanner.rank.queens'), onChange: (v) => updateField('queens', v) })
        )
      );
      card.appendChild(
        row(
          t('scanner.rank.knights'),
          `${formatNumber(d.knights * 2.5)} ${t('common.points')} (×2.5)`,
          stepper({ value: d.knights, min: 0, max: 4, label: t('scanner.rank.knights'), onChange: (v) => updateField('knights', v) })
        )
      );
      card.appendChild(
        row(
          t('scanner.rank.jacks'),
          `${formatNumber(d.jacks * 1.5)} ${t('common.points')} (×1.5)`,
          stepper({ value: d.jacks, min: 0, max: 4, label: t('scanner.rank.jacks'), onChange: (v) => updateField('jacks', v) })
        )
      );
      card.appendChild(
        row(
          t('scanner.rank.low'),
          `${formatNumber(d.lowCards * 0.5)} ${t('common.points')} (×0.5)`,
          stepper({ value: d.lowCards, min: 0, max: S.TOTAL_LOW_CARDS, label: t('scanner.rank.low'), onChange: (v) => updateField('lowCards', v) })
        )
      );
      card.appendChild(
        el(
          'div',
          { class: 'panel__pad panel__pad--top0 quicknudge' },
          ...[-5, -1, 1, 5, 10].map((delta) =>
            el('button', {
              type: 'button',
              class: 'chip chip--sm',
              text: delta > 0 ? `+${formatNumber(delta)}` : formatNumber(delta),
              onClick: () => updateField('lowCards', d.lowCards + delta),
            })
          )
        )
      );

      return card;
    };

    const renderCrossCheckPanel = () => {
      const checkRes = S.crossCheckPiles(ui.piles.attack.data, ui.piles.defense.data);
      const box = panel();

      const kind = checkRes.verified ? 'ok' : checkRes.confidence === 'medium' ? 'warn' : 'bad';
      const bannerText = checkRes.verified
        ? t('scanner.verify.exact')
        : t('scanner.verify.mismatch', {
            cards: formatNumber(checkRes.totalCards),
            pts: formatNumber(checkRes.totalPoints),
          });

      box.appendChild(el('div', { class: 'panel__pad' }, status(kind, checkRes.verified ? 'check' : 'alert', bannerText)));

      box.appendChild(
        el(
          'div',
          { class: 'verifygrid' },
          el(
            'div',
            { class: 'verifygrid__col' },
            el('small', { text: t('role.attack') }),
            el('strong', { text: `${formatNumber(checkRes.attackSummary.points)} ${t('common.points')}` }),
            el('span', {
              text: t('scanner.verify.colMeta', {
                cards: formatNumber(checkRes.attackSummary.totalCards),
                oudlers: formatNumber(checkRes.attackSummary.oudlerCount),
              }),
            })
          ),
          el(
            'div',
            { class: 'verifygrid__col' },
            el('small', { text: t('role.defense') }),
            el('strong', { text: `${formatNumber(checkRes.defenseSummary.points)} ${t('common.points')}` }),
            el('span', {
              text: t('scanner.verify.colMeta', {
                cards: formatNumber(checkRes.defenseSummary.totalCards),
                oudlers: formatNumber(checkRes.defenseSummary.oudlerCount),
              }),
            })
          )
        )
      );

      if (!checkRes.verified) {
        const list = el('ul', { class: 'verifyissues' });
        for (const disc of checkRes.discrepancies) {
          let line;
          if (disc.code === 'dup_oudler' || disc.code === 'missing_oudler') {
            const names = disc.items.map((id) => t(`scanner.oudler.${id}`)).join(', ');
            line = t(`scanner.diff.${disc.code}`, { items: names });
          } else {
            line = t(`scanner.diff.${disc.code}`, {
              actual: formatNumber(disc.actual),
              expected: formatNumber(disc.expected),
            });
          }
          list.appendChild(el('li', { text: line }));
        }
        box.appendChild(el('div', { class: 'panel__pad panel__pad--top0' }, list));
      }

      return { box, checkRes };
    };

    const redraw = () => {
      clear(container);
      const slot = ui.piles[ui.activeSide];
      const bothCounted = ui.piles.attack.counted && ui.piles.defense.counted;

      container.appendChild(sheetHeader(t('scanner.title'), t('scanner.subtitle')));

      const controls = panel(
        el(
          'div',
          { class: 'panel__pad stack' },
          seg({
            block: true,
            label: t('scanner.side'),
            value: ui.activeSide,
            onChange: (v) => {
              ui.activeSide = v;
              redraw();
            },
            options: [
              {
                value: 'attack',
                label: ui.piles.attack.counted ? `${t('role.attack')} ✓` : t('role.attack'),
              },
              {
                value: 'defense',
                label: ui.piles.defense.counted ? `${t('role.defense')} ✓` : t('role.defense'),
              },
            ],
          }),
          check({
            label: t('scanner.dualMode'),
            checked: ui.dualMode,
            onChange: (v) => {
              ui.dualMode = v;
              redraw();
            },
          }),
          el('p', { class: 'hint', text: t('scanner.dualMode.hint') })
        )
      );
      container.appendChild(controls);

      container.appendChild(el('div', { class: 'spaced--sm' }, renderRecapCard(ui.activeSide)));

      const other = otherSideOf(ui.activeSide);
      if (slot.counted && !ui.piles[other].counted) {
        container.appendChild(
          el(
            'div',
            { class: 'spaced--sm' },
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--dashed',
                onClick: () => {
                  ui.activeSide = other;
                  redraw();
                },
              },
              icon('shield'),
              el('span', { text: t('scanner.verifyOther', { side: t(`role.${other}`) }) })
            )
          )
        );
      }

      let crossCheck = null;
      if (bothCounted) {
        const rendered = renderCrossCheckPanel();
        crossCheck = rendered.checkRes;
        container.appendChild(el('div', { class: 'spaced--sm' }, rendered.box));
      }

      const canApply = ui.dualMode ? bothCounted : ui.piles.attack.counted || ui.piles.defense.counted;
      let applyOudlers = null;
      let applyAttackPts = null;
      if (ui.piles.attack.counted) {
        const s = S.pileSummary(ui.piles.attack.data);
        applyOudlers = s.oudlerCount;
        applyAttackPts = s.points;
      } else if (ui.piles.defense.counted) {
        const s = S.pileSummary(ui.piles.defense.data);
        applyOudlers = s.complementOudlers;
        applyAttackPts = s.complementPoints;
      }

      const needSecond = ui.dualMode && !bothCounted;
      container.appendChild(
        el(
          'div',
          { class: 'btnrow btnrow--spaced' },
          el('button', {
            type: 'button',
            class: 'btn btn--ghost btn--hug',
            text: t('common.cancel'),
            onClick: () => close(),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn--primary',
            disabled: !canApply,
            text: needSecond
              ? t('scanner.needBoth')
              : canApply
                ? t('scanner.apply', {
                    oudlers: formatNumber(applyOudlers),
                    pts: formatNumber(applyAttackPts),
                  })
                : t('scanner.applyEmpty'),
            onClick: () => {
              if (!canApply) return;
              store.setOudlers(applyOudlers);
              store.setTakerPoints(applyAttackPts);
              close();
              toast(
                crossCheck && crossCheck.verified
                  ? t('scanner.appliedVerified', { pts: formatNumber(applyAttackPts) })
                  : t('scanner.applied', { pts: formatNumber(applyAttackPts) })
              );
            },
          })
        )
      );
    };

    redraw();
    return container;
  });
}
