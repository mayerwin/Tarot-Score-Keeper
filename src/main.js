/**
 * App shell: chrome, routing between views, overflow menu, share-link import,
 * and service-worker lifecycle.
 */

import { clear, el, icon } from './dom.js';
import { onLanguageChange, t } from './i18n.js';
import { openSheet, promptSheet, sheetAction, sheetHeader, toast } from './sheet.js';
import * as storage from './storage.js';
import * as store from './store.js';
import { readSharePayload } from './share.js';
import { renderBoard } from './views/board.js';
import { renderChartView } from './views/chart.js';
import { renderDeals } from './views/deals.js';
import { renderGames } from './views/games.js';
import { renderPlay } from './views/play.js';
import { renderSettings } from './views/settings.js';
import { renderSetup } from './views/setup.js';
import { importFromPayload, openExportSheet, openImportSheet, openShareSheet } from './views/share.js';

const TAB_ICONS = { play: 'cards', deals: 'deals', board: 'podium', chart: 'curve' };

const VIEWS = {
  play: renderPlay,
  deals: renderDeals,
  board: renderBoard,
  chart: renderChartView,
  games: renderGames,
  settings: renderSettings,
  setup: renderSetup,
};

let mainEl;
let topbarEl;
let tabbarEl;

/* ------------------------------------------------------------------ menu */

function openMenu() {
  const game = store.state.game;
  openSheet(({ close }) => {
    const actions = el('div', { class: 'sheet__actions' });

    actions.appendChild(
      sheetAction({
        label: t('menu.games'),
        iconName: 'home',
        onClick: () => {
          close();
          store.setView('games');
        },
      })
    );

    if (game) {
      actions.appendChild(
        sheetAction({
          label: t('menu.rename'),
          iconName: 'pencil',
          onClick: async () => {
            close();
            const name = await promptSheet({
              title: t('menu.rename.prompt'),
              value: game.name,
              placeholder: t('setup.name.label'),
            });
            if (name !== null && name !== '') store.renameGame(name);
          },
        })
      );
      actions.appendChild(
        sheetAction({
          label: t('menu.share'),
          iconName: 'share',
          onClick: () => {
            close();
            openShareSheet(game);
          },
        })
      );
      actions.appendChild(
        sheetAction({
          label: t('menu.export'),
          iconName: 'download',
          onClick: () => {
            close();
            openExportSheet(game);
          },
        })
      );
    }

    actions.appendChild(
      sheetAction({
        label: t('menu.settings'),
        iconName: 'tune',
        onClick: () => {
          close();
          store.setView('settings');
        },
      })
    );

    return el('div', null, sheetHeader(game ? game.name || 'Le Tarot' : 'Le Tarot', t('app.tagline')), actions);
  });
}

/* --------------------------------------------------------------- chrome */

const VIEW_TITLES = {
  settings: 'settings.title',
  games: 'games.title',
  setup: 'setup.title',
};

function renderTopbar() {
  clear(topbarEl);

  const game = store.state.game;
  const view = store.state.view;
  const stacked = store.isStackedView(view);
  const showBack = store.canGoBack();

  const leading = showBack
    ? el(
        'button',
        {
          type: 'button',
          class: 'iconbtn',
          'aria-label': t('common.back'),
          title: t('common.back'),
          onClick: () => store.goBack(),
        },
        icon('arrowLeft')
      )
    : el(
        'button',
        {
          type: 'button',
          class: 'mark',
          'aria-label': t('menu.games'),
          title: t('menu.games'),
          disabled: view === 'games',
          onClick: () => {
            if (view !== 'games') store.setView('games');
          },
        },
        icon('tarot', { weight: 2.1 })
      );

  const title = el(
    'div',
    { class: 'topbar__title' },
    el('p', { class: 'wordmark' }, el('span', { text: 'Le ' }), el('em', { text: 'Tarot' }))
  );

  if (stacked && VIEW_TITLES[view]) {
    title.appendChild(el('p', { class: 'topbar__game', text: t(VIEW_TITLES[view]) }));
  } else if (game) {
    title.appendChild(el('p', { class: 'topbar__game', text: game.name || 'Le Tarot' }));
  } else {
    title.appendChild(el('p', { class: 'topbar__game', text: t('app.tagline') }));
  }

  topbarEl.appendChild(
    el(
      'div',
      { class: 'topbar__inner' },
      leading,
      title,
      el(
        'button',
        { type: 'button', class: 'iconbtn', 'aria-label': t('nav.menu'), title: t('nav.menu'), onClick: openMenu },
        icon('dots')
      )
    )
  );
  topbarEl.appendChild(el('hr', { class: 'rule' }));
}

function renderTabs() {
  clear(tabbarEl);
  const hasGame = !!store.state.game;

  tabbarEl.setAttribute('aria-label', t('a11y.tabs'));
  const inner = el('div', { class: 'tabbar__inner' });
  for (const tab of store.TABS) {
    const selected = store.state.view === tab;
    inner.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: 'tab',
          'aria-current': selected ? 'page' : null,
          'data-selected': String(selected),
          'data-fk': `tab:${tab}`,
          disabled: !hasGame,
          title: hasGame ? undefined : t('play.noGame.title'),
          onClick: () => store.setView(tab),
        },
        icon(TAB_ICONS[tab]),
        el('span', { text: t(`nav.${tab}`) })
      )
    );
  }
  tabbarEl.appendChild(inner);
}

let lastRenderedView = null;

function markScrollableGrids() {
  if (!mainEl) return;
  for (const grid of mainEl.querySelectorAll('.sheetgrid')) {
    grid.classList.toggle('is-scrollable', grid.scrollWidth > grid.clientWidth + 1);
  }
}

function render() {
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.fk : null;
  const viewChanged = store.state.view !== lastRenderedView;
  lastRenderedView = store.state.view;

  renderTopbar();
  renderTabs();

  const view = VIEWS[store.state.view] || renderGames;
  clear(mainEl);

  const body = el('div', { class: 'view is-active shell' });

  if (store.state.offline.updateReady && typeof store.state.offline.applyUpdate === 'function') {
    body.appendChild(
      el(
        'div',
        { class: 'updatebar', role: 'status' },
        icon('refresh'),
        el('span', { text: t('settings.update.available') }),
        el('button', {
          type: 'button',
          text: t('settings.update.reload'),
          onClick: () => store.state.offline.applyUpdate(),
        })
      )
    );
  }

  if (store.state.saveError) {
    body.appendChild(
      el(
        'div',
        { class: 'status status--bad', role: 'alert' },
        icon('alert', { class: 'status__icon' }),
        el('span', { text: t(store.state.saveError === 'quota' ? 'save.quota' : 'save.failed') })
      )
    );
  }
  body.appendChild(view());
  mainEl.appendChild(body);

  markScrollableGrids();

  if (viewChanged) {
    const title = mainEl.querySelector('h1');
    if (title) title.focus({ preventScroll: true });
    return;
  }

  if (!focusKey) return;
  for (const candidate of document.querySelectorAll('[data-fk]')) {
    if (candidate.dataset.fk !== focusKey) continue;
    if (!candidate.disabled) {
      candidate.focus({ preventScroll: true });
      return;
    }
    const sibling = candidate.parentElement && candidate.parentElement.querySelector('button:not([disabled])');
    if (sibling) sibling.focus({ preventScroll: true });
    return;
  }
}

/* ------------------------------------------------------- service worker */

let reloading = false;
let updateRequested = false;

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updateRequested || reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        const markOfflineReady = () => {
          store.state.offline.ready = true;
          const note = document.querySelector('[data-offline-msg]');
          if (note) note.textContent = t('settings.offline.ready');
        };

        if (registration.active) {
          markOfflineReady();
        }

        const offerUpdate = (worker) => {
          store.state.offline.updateReady = true;
          store.state.offline.applyUpdate = () => {
            updateRequested = true;
            if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
            setTimeout(() => {
              if (reloading) return;
              reloading = true;
              window.location.reload();
            }, 600);
          };
          // Never tear down #main while the user is actively typing in an input!
          const activeTag = document.activeElement && document.activeElement.tagName;
          if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
            const viewEl = mainEl && mainEl.querySelector('.view');
            if (viewEl && !viewEl.querySelector('.updatebar')) {
              viewEl.prepend(
                el(
                  'div',
                  { class: 'updatebar', role: 'status' },
                  icon('refresh'),
                  el('span', { text: t('settings.update.available') }),
                  el('button', {
                    type: 'button',
                    text: t('settings.update.reload'),
                    onClick: () => store.state.offline.applyUpdate(),
                  })
                )
              );
            }
            return;
          }
          render();
        };

        if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);

        const track = (worker) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state !== 'installed') return;
            if (navigator.serviceWorker.controller) offerUpdate(worker);
            else markOfflineReady();
          });
        };
        registration.addEventListener('updatefound', () => track(registration.installing));

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return;
          registration.update().catch(() => {});
          if (registration.waiting && navigator.serviceWorker.controller && !store.state.offline.updateReady) {
            offerUpdate(registration.waiting);
          }
        });
      })
      .catch(() => {});
  });
}

/* ------------------------------------------------------------- share-in */

let importing = false;

async function consumeShareLink() {
  const payload = readSharePayload(window.location.hash);
  if (!payload || importing) return;
  importing = true;

  history.replaceState(null, '', window.location.pathname + window.location.search);

  try {
    const game = await importFromPayload(payload);
    if (game) await openImportSheet(game);
  } catch {
    toast(t('share.import.failed'));
  } finally {
    importing = false;
  }
}

/* ------------------------------------------------------------------ init */

function init() {
  const app = document.getElementById('app');
  topbarEl = el('header', { class: 'topbar' });
  mainEl = el('main', { id: 'main' });
  tabbarEl = el('nav', { class: 'tabbar' });

  app.appendChild(topbarEl);
  app.appendChild(mainEl);
  app.appendChild(tabbarEl);

  store.onRender(render);
  store.boot();
  onLanguageChange(() => {
    render();
  });

  render();
  storage.requestPersistence();
  consumeShareLink();
  registerServiceWorker();

  window.addEventListener('hashchange', () => {
    consumeShareLink();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('dialog[open]')) return;
    if (!store.isStackedView(store.state.view)) return;
    event.preventDefault();
    store.goBack();
  });

  window.addEventListener('resize', markScrollableGrids);

  window.addEventListener('storage', (event) => {
    if (event.key && !event.key.startsWith('tarot:')) return;
    storage.invalidateCache();
    const changed = store.refreshFromStorage();
    if (changed || store.state.view === 'games') render();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
