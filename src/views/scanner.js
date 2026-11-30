/**
 * Card Scanner modal sheet — lay Tarot cards flat, snap a photo, get an
 * instant quality check, client-side Vision AI recognition, gorgeous point &
 * card recap, and optional two-pile 78-card / 91-point cross-verification.
 */

import { clear, el, icon } from './../dom.js';
import { formatNumber, t } from './../i18n.js';
import { openSheet, sheetHeader, toast } from './../sheet.js';
import * as M from './../model.js';
import * as S from './../scanner.js';
import * as store from './../store.js';
import { check, panel, row, seg, status, stepper } from './../ui.js';

let worker = null;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('../scanner-worker.js', import.meta.url), { type: 'module' });
  return worker;
}

/** Decode an image File/Blob onto an offscreen canvas and run Stage-1 quality checks. */
async function inspectPhoto(blob, expectedCards) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = reject;
      node.src = url;
    });
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(16, Math.round(img.naturalWidth * scale));
    const h = Math.max(16, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const quality = S.analyzeImageQuality({
      rgba: data,
      width: w,
      height: h,
      origWidth: img.naturalWidth,
      origHeight: img.naturalHeight,
      expectedCards,
    });
    // Also make a crisp thumbnail data URL for the recap card
    const thumbCanvas = document.createElement('canvas');
    const tScale = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    thumbCanvas.width = Math.max(1, Math.round(img.naturalWidth * tScale));
    thumbCanvas.height = Math.max(1, Math.round(img.naturalHeight * tScale));
    thumbCanvas.getContext('2d').drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
    return { quality, thumbUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Run the local client-side Vision AI worker on a Blob. */
function runVisionScan({ modelId, imageBlob, expectedCards, onProgress }) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const cleanup = () => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
    };
    const onMsg = (event) => {
      const msg = event.data || {};
      if (msg.type === 'status' || msg.type === 'progress') {
        if (onProgress) onProgress(msg);
      } else if (msg.type === 'result') {
        cleanup();
        resolve(msg);
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.message || 'Vision scan failed'));
      }
    };
    const onErr = (err) => {
      cleanup();
      reject(new Error(err.message || 'Worker error'));
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ type: 'scan', modelId, imageBlob, expectedCards });
  });
}

function formatQualityIssues(quality) {
  if (!quality || !quality.issues.length) return t('scanner.quality.good');
  return quality.issues
    .map((iss) => {
      if (iss.code === 'card_count_suspect') {
        return t('scanner.issue.card_count_suspect', {
          estimated: formatNumber(iss.estimated),
          expected: formatNumber(iss.expected),
        });
      }
      return t(`scanner.issue.${iss.code}`);
    })
    .join(' · ');
}

/**
 * Open the Tarot Card Scanner bottom sheet for the active deal.
 * On confirm, applies the recognized oudlers & taker card points straight to the deal!
 */
export function openCardScannerSheet(game, deal) {
  const initialSide = store.state.settings.pointsSide || 'attack';
  const activeCount = M.activePlayerIds(game, deal).length;

  const ui = {
    activeSide: initialSide, // 'attack' | 'defense'
    dualMode: false, // optional testing / high-confidence 2-pile mode
    aiOpen: false, // experimental client-side Vision AI panel (collapsed by default)
    modelId: S.VISION_MODELS[0].id,
    busy: false,
    progressText: '',
    errorText: '',
    piles: {
      attack: { scanned: false, thumbUrl: null, blob: null, data: S.emptyPile(), modelQuality: null },
      defense: { scanned: false, thumbUrl: null, blob: null, data: S.emptyPile(), modelQuality: null },
    },
  };

  openSheet(({ close }) => {
    const container = el('div', { class: 'scanner' });

    const otherSideOf = (side) => (side === 'attack' ? 'defense' : 'attack');

    const expectedCardsFor = (side) => {
      const other = ui.piles[otherSideOf(side)];
      if (!other.scanned) return null;
      const otherSum = S.pileSummary(other.data);
      return Math.max(0, S.TOTAL_DECK_CARDS - otherSum.totalCards);
    };

    const runAIOnBlob = async (side, blob, force = false) => {
      const slot = ui.piles[side];
      const expected = expectedCardsFor(side);
      ui.busy = true;
      ui.errorText = '';
      ui.progressText = t('scanner.status.checking');
      redraw();

      try {
        const { quality, thumbUrl } = await inspectPhoto(blob, expected);
        slot.thumbUrl = thumbUrl;
        slot.blob = blob;
        slot.data = { ...slot.data, quality, estimatedCards: quality.estimatedCards };

        // Instant quality gate: stop right away if the photo is too poor unless user overrides
        if (quality.level === 'poor' && !force) {
          ui.busy = false;
          ui.progressText = '';
          slot.scanned = false;
          redraw();
          return;
        }

        ui.progressText = t('scanner.status.loadingModel');
        redraw();

        const res = await runVisionScan({
          modelId: ui.modelId,
          imageBlob: blob,
          expectedCards: expected,
          onProgress: (msg) => {
            if (msg.type === 'progress' && msg.progress > 0) {
              ui.progressText = t('scanner.status.downloading', { pct: formatNumber(msg.progress) });
            } else if (msg.type === 'status') {
              if (msg.phase === 'inferring') ui.progressText = t('scanner.status.analyzing');
              else if (msg.phase === 'fallback_wasm') ui.progressText = t('scanner.status.wasmFallback');
            }
            redraw();
          },
        });

        slot.modelQuality = res.parsed.modelQuality;
        if (res.parsed.ok) {
          slot.data = {
            ...res.parsed.pile,
            quality,
            estimatedCards: quality.estimatedCards,
          };
          slot.scanned = true;
        } else {
          ui.errorText = t('scanner.error.parse');
          slot.scanned = true; // still show recap so user can tap/adjust or retake
        }
      } catch (err) {
        ui.errorText = t('scanner.error.failed', { msg: err.message || '' });
        slot.scanned = true; // fallback cleanly into the editable recap!
      } finally {
        ui.busy = false;
        ui.progressText = '';
        redraw();
      }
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

      // Header strip: thumbnail + big calculated points hero!
      const hero = el(
        'div',
        { class: 'scanrecap__hero' },
        slot.thumbUrl ? el('img', { class: 'scanrecap__thumb', src: slot.thumbUrl, alt: t(`play.result.side.${side}`) }) : null,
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

      // Quality & single-pile warnings
      if (d.quality && d.quality.level !== 'good') {
        card.appendChild(
          el(
            'div',
            { class: 'panel__pad panel__pad--top0' },
            status(d.quality.level === 'poor' ? 'bad' : 'warn', 'alert', formatQualityIssues(d.quality))
          )
        );
      }
      if (d.modelNotes) {
        card.appendChild(el('div', { class: 'panel__pad panel__pad--top0' }, status('info', 'info', d.modelNotes)));
      }
      if (slot.scanned && !singleCheck.ok) {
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
                slot.scanned = true;
                redraw();
              },
            });
          })
        )
      );
      card.appendChild(oudlerRow);

      // Interactive Honors + Low Cards steppers (so any single misread is fixed in 1 tap!)
      const updateField = (key, value) => {
        slot.data = S.normalizePile({ ...d, [key]: value });
        slot.scanned = true;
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

      // Side-by-side summary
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
      const bothScanned = ui.piles.attack.scanned && ui.piles.defense.scanned;

      container.appendChild(sheetHeader(t('scanner.title'), t('scanner.subtitle')));

      // Top controls panel: Pile side + Dual-pile 78/91 verification toggle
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
                label: ui.piles.attack.scanned ? `${t('role.attack')} ✓` : t('role.attack'),
              },
              {
                value: 'defense',
                label: ui.piles.defense.scanned ? `${t('role.defense')} ✓` : t('role.defense'),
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

      // Instant, 100%-reliable interactive card counter (always ready immediately!)
      container.appendChild(el('div', { class: 'spaced--sm' }, renderRecapCard(ui.activeSide)));

      // Optional one-tap button to also count/scan the other pile for 78-card / 91-point cross-verification!
      const other = otherSideOf(ui.activeSide);
      if (slot.scanned && !ui.piles[other].scanned) {
        container.appendChild(
          el(
            'div',
            { class: 'spaced--sm' },
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--dashed',
                disabled: ui.busy,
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

      // Dual-pile cross-check panel whenever BOTH piles have been counted/scanned
      let crossCheck = null;
      if (bothScanned) {
        const rendered = renderCrossCheckPanel();
        crossCheck = rendered.checkRes;
        container.appendChild(el('div', { class: 'spaced--sm' }, rendered.box));
      }

      // Experimental client-side Vision AI section (honest beta disclosure)
      const fileInput = el('input', {
        type: 'file',
        accept: 'image/*',
        capture: 'environment',
        class: 'sr-only',
        onChange: (event) => {
          const file = event.target.files && event.target.files[0];
          if (file) {
            ui.aiOpen = true;
            runAIOnBlob(ui.activeSide, file, false);
          }
          event.target.value = '';
        },
      });

      const aiBody = el(
        'div',
        { class: 'panel__pad panel__pad--border stack' },
        status('warn', 'alert', t('scanner.aiBeta.warn')),
        seg({
          block: true,
          label: t('scanner.model'),
          value: ui.modelId,
          onChange: (v) => {
            ui.modelId = v;
            redraw();
          },
          options: S.VISION_MODELS.map((m) => ({
            value: m.id,
            label: `${t(`scanner.model.${m.key}`)} (${m.sizeLabel})`,
          })),
        }),
        fileInput,
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn--ghost btn--block',
            disabled: ui.busy,
            onClick: () => fileInput.click(),
          },
          icon('camera'),
          el('span', {
            text: slot.thumbUrl
              ? t('scanner.retake', { side: t(`role.${ui.activeSide}`) })
              : t('scanner.snap', { side: t(`role.${ui.activeSide}`) }),
          })
        )
      );

      if (ui.busy) {
        aiBody.appendChild(status('info', 'clock', ui.progressText || t('scanner.status.analyzing')));
      }

      if (!ui.busy && slot.data.quality && slot.data.quality.level === 'poor' && !slot.scanned) {
        aiBody.appendChild(status('bad', 'alert', `${t('scanner.quality.poor')} ${formatQualityIssues(slot.data.quality)}`));
        aiBody.appendChild(
          el(
            'div',
            { class: 'btnrow' },
            el('button', {
              type: 'button',
              class: 'btn btn--primary btn--inrow',
              text: t('scanner.retakeBtn'),
              onClick: () => fileInput.click(),
            }),
            el('button', {
              type: 'button',
              class: 'btn btn--ghost btn--inrow',
              text: t('scanner.scanAnyway'),
              onClick: () => {
                if (slot.blob) runAIOnBlob(ui.activeSide, slot.blob, true);
              },
            })
          )
        );
      }

      if (ui.errorText) {
        aiBody.appendChild(status('warn', 'alert', ui.errorText));
      }

      const aiDetails = el(
        'details',
        {
          class: 'panel scanaibox spaced--sm',
          open: ui.aiOpen || ui.busy || !!ui.errorText ? '' : null,
          onToggle: (event) => {
            ui.aiOpen = event.target.open;
          },
        },
        el(
          'summary',
          { class: 'scanaibox__head' },
          icon('camera'),
          el('span', { class: 'scanaibox__title', text: t('scanner.aiBeta.title') }),
          el('span', { class: 'pill pill--warn', text: t('scanner.aiBeta.badge') }),
          icon('chevronRight', { class: 'scanaibox__chev' })
        ),
        aiBody
      );
      container.appendChild(aiDetails);

      // Determine final Attack oudlers & Attack points to apply
      const canApply = ui.dualMode ? bothScanned : ui.piles.attack.scanned || ui.piles.defense.scanned;
      let applyOudlers = null;
      let applyAttackPts = null;
      if (ui.piles.attack.scanned) {
        const s = S.pileSummary(ui.piles.attack.data);
        applyOudlers = s.oudlerCount;
        applyAttackPts = s.points;
      } else if (ui.piles.defense.scanned) {
        const s = S.pileSummary(ui.piles.defense.data);
        applyOudlers = s.complementOudlers;
        applyAttackPts = s.complementPoints;
      }

      // Footer Apply / Cancel actions
      const needSecond = ui.dualMode && !bothScanned;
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
            disabled: ui.busy || !canApply,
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
