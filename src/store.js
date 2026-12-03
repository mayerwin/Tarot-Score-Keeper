/**
 * Runtime state and every action that changes it.
 *
 * One mutable `state` object, one `render()` callback, and a single rule:
 * anything that touches the game goes through `commit()`, which saves to
 * storage and re-renders. Views never write to storage or to `state.game`
 * directly.
 */

import * as M from './model.js';
import * as R from './roster.js';
import * as storage from './storage.js';
import { detectLanguage, getLanguage, setLanguage, t } from './i18n.js';
import { toast } from './sheet.js';

export const TABS = ['play', 'deals', 'board', 'chart'];

export const state = {
  settings: { ...storage.DEFAULT_SETTINGS },
  game: null,
  view: 'games',
  /**
   * Gates retroactive scoring changes on the settings screen — changing the
   * scoring method or parameters rescores every recorded deal.
   */
  unlocked: false,
  manageSeats: false,
  /** null | 'quota' | 'failed' — surfaced as a persistent banner. */
  saveError: null,
  offline: {
    supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    ready: false,
    updateReady: false,
    applyUpdate: null,
  },
};

let renderFn = () => {};

export function onRender(fn) {
  renderFn = fn;
}

export function render() {
  renderFn();
}

/* ---------------------------------------------------------------- settings */

export function applyTheme() {
  const root = document.documentElement;
  const dark =
    state.settings.theme === 'dark' ||
    (state.settings.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', dark ? '#0f150f' : '#f3ecdd');
}

function persistSettings() {
  storage.saveSettings(state.settings);
}

export const TABLE_PREF_KEYS = Object.freeze([
  'showCalledKing',
  'showPoignee',
  'showChelem',
  'showPetitChelem',
  'showMisere',
  'autoMort',
  'misereMode',
  'misereBonus',
  'misereTetesBonus',
]);

export function saveTablePrefs(partial) {
  if (!partial || typeof partial !== 'object') return;
  const next = { ...(state.settings.tablePrefs || {}) };
  let changed = false;
  for (const k of TABLE_PREF_KEYS) {
    const val = partial[k];
    if (k === 'misereMode') {
      if ((val === 'per_opponent' || val === 'flat') && next[k] !== val) {
        next[k] = val;
        changed = true;
      }
    } else if (k === 'misereBonus' || k === 'misereTetesBonus') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const clean = M.clamp(Math.round(val), 0, 100);
        if (next[k] !== clean) {
          next[k] = clean;
          changed = true;
        }
      }
    } else if (typeof val === 'boolean' && next[k] !== val) {
      next[k] = val;
      changed = true;
    }
  }
  if (!changed) return;
  state.settings.tablePrefs = next;
  persistSettings();
}

export function setSetting(key, value) {
  state.settings[key] = value;
  persistSettings();
}

export function setThemeSetting(theme) {
  setSetting('theme', theme);
  applyTheme();
  render();
}

export function setLanguageSetting(code) {
  setSetting('lang', code);
  const before = getLanguage();
  setLanguage(code || detectLanguage());
  if (getLanguage() === before) render();
}

export function effectiveLanguage() {
  return state.settings.lang || detectLanguage();
}

/* ----------------------------------------------------------------- roster */

function editRoster(fn) {
  state.settings.roster = fn(state.settings.roster);
  persistSettings();
  render();
}

export const addToRoster = (name) => editRoster((list) => R.add(list, name, false));

export function renameInRoster(index, name) {
  let ok = false;
  editRoster((list) => {
    const result = R.rename(list, index, name);
    ok = result.ok;
    return result.list;
  });
  return ok;
}

export const setRosterAlways = (index, always) => editRoster((list) => R.setAlways(list, index, always));
export const removeFromRoster = (index) => editRoster((list) => R.remove(list, index));
export const moveInRoster = (from, to) => editRoster((list) => R.move(list, from, to));

export function learnPlayers(names) {
  state.settings.roster = R.learn(state.settings.roster, names);
  persistSettings();
}

/* ------------------------------------------------------------ persistence */

let knownRev;

function persistGame() {
  if (!state.game) return;
  const result = storage.saveGame(state.game, knownRev);

  if (result.ok) {
    knownRev = result.rev;
    state.saveError = null;
    return;
  }

  if (result.missing) {
    state.game = null;
    knownRev = undefined;
    setSetting('lastGameId', null);
    viewStack.length = 0;
    state.view = 'games';
    state.saveError = null;
    toast(t('sync.removed'));
    return;
  }

  if (result.conflict) {
    const fresh = storage.loadGame(state.game.id);
    if (fresh) {
      state.game = fresh;
      knownRev = storage.readRev(fresh.id);
      state.saveError = null;
      toast(t('sync.reloaded'));
    }
    return;
  }

  state.saveError = result.quota ? 'quota' : 'failed';
}

export function commit(mutator, { silent = false } = {}) {
  if (!state.game) return;
  mutator(state.game);
  M.syncEntries(state.game);
  persistGame();
  if (!silent) render();
}

/* ----------------------------------------------------------------- views */

const viewStack = [];

export function isStackedView(view) {
  return !TABS.includes(view);
}

export function setView(view) {
  if (view === state.view) return;
  if (TABS.includes(view)) viewStack.length = 0;
  else viewStack.push(state.view);

  state.view = view;
  state.manageSeats = false;
  render();
  window.scrollTo(0, 0);
}

export function canGoBack() {
  return viewStack.length > 0;
}

export function refreshFromStorage() {
  if (!state.game) return false;
  const rev = storage.readRev(state.game.id);
  if (rev === null) {
    closeGame();
    toast(t('sync.removed'));
    return true;
  }
  if (rev === knownRev) return false;
  const fresh = storage.loadGame(state.game.id);
  if (!fresh) return false;
  state.game = fresh;
  knownRev = rev;
  toast(t('sync.reloaded'));
  return true;
}

export function backTarget() {
  if (viewStack.length) return viewStack[viewStack.length - 1];
  return state.game ? 'play' : 'games';
}

export function goBack() {
  const target = backTarget();
  viewStack.pop();
  state.view = target;
  state.manageSeats = false;
  render();
  window.scrollTo(0, 0);
}

export function toggleUnlocked(force) {
  state.unlocked = typeof force === 'boolean' ? force : !state.unlocked;
  render();
}

/* ----------------------------------------------------------------- games */

export function openGame(id) {
  const game = storage.loadGame(id);
  if (!game) {
    toast(t('share.import.failed'));
    return false;
  }
  state.game = game;
  state.unlocked = false;
  state.saveError = null;
  knownRev = storage.readRev(game.id);
  setSetting('lastGameId', game.id);
  setView('play');
  return true;
}

export function closeGame() {
  state.game = null;
  knownRev = undefined;
  state.saveError = null;
  setSetting('lastGameId', null);
  viewStack.length = 0;
  state.view = 'games';
}

export function adoptGame(game) {
  state.game = game;
  state.unlocked = false;
  state.saveError = null;
  knownRev = undefined;
  persistGame();
  setSetting('lastGameId', game.id);
}

export function resetEverything() {
  storage.clearAllGames();
  state.game = null;
  knownRev = undefined;
  state.saveError = null;
  state.unlocked = false;
  state.manageSeats = false;
  viewStack.length = 0;
  state.view = 'games';
  state.settings = { ...storage.DEFAULT_SETTINGS };
  storage.clearSettings();
  setLanguage(effectiveLanguage());
  applyTheme();
  render();
}

export function deleteGame(id) {
  storage.deleteGame(id);
  if (state.game && state.game.id === id) {
    state.game = null;
    setSetting('lastGameId', null);
    viewStack.length = 0;
    state.view = 'games';
  }
  render();
}

export function renameGame(name) {
  commit((game) => {
    game.name = name.slice(0, 40);
  });
}

export function setFinished(finished) {
  commit((game) => {
    game.finished = finished;
  });
}

/* ------------------------------------------------------------- deal play */

export function currentDeal() {
  return state.game ? M.currentDeal(state.game) : null;
}

/** True when the deal in play was already recorded (correction mode). */
export function isCorrecting() {
  if (!state.game) return false;
  const index = M.currentDealIndex(state.game);
  if (index < 0) return false;
  const deal = state.game.deals[index];
  return !!deal.recorded || state.game.deals.slice(index + 1).some((d) => M.dealCounts(d));
}

export function setTaker(playerId) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.passed = false;
    deal.takerId = deal.takerId === playerId ? null : playerId;
    if (deal.partnerId === deal.takerId) deal.partnerId = null;
    if (deal.phase === M.PHASE.PENDING) deal.phase = M.PHASE.CONTRACT;
  });
}

export function setBid(bid) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.passed = false;
    deal.bid = deal.bid === bid ? null : bid;
    if (deal.phase === M.PHASE.PENDING) deal.phase = M.PHASE.CONTRACT;
  });
}

export function setCalledKing(suit) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    const next = deal.calledKing === suit ? null : suit;
    deal.calledKing = next;
    if (next === 'self') {
      deal.alone = true;
      deal.partnerId = null;
    } else if (deal.alone && next !== null) {
      deal.alone = false;
    }
    if (deal.phase === M.PHASE.PENDING) deal.phase = M.PHASE.CONTRACT;
  });
}

export function setPartner(playerId) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    if (deal.partnerId === playerId) {
      deal.partnerId = null;
    } else {
      deal.partnerId = playerId;
      deal.alone = false;
      if (deal.calledKing === 'self') deal.calledKing = null;
    }
  });
}

export function setAlone(alone) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.alone = !!alone;
    if (deal.alone) {
      deal.partnerId = null;
    } else if (deal.calledKing === 'self') {
      deal.calledKing = null;
    }
  });
}

function pruneDealChelem(game, deal) {
  if (!deal || deal.chelem === 'none') return;
  if (!M.availableChelems(deal, game.cfg).includes(deal.chelem)) {
    deal.chelem = 'none';
  }
}

export function setOudlers(oudlers) {
  const deal = currentDeal();
  if (!deal) return;
  commit((game) => {
    deal.oudlers = deal.oudlers === oudlers ? null : oudlers;
    const target = M.targetForOudlers(deal.oudlers);
    if (target !== null && Number.isFinite(deal.takerPoints)) {
      deal.attackWon = deal.takerPoints >= target;
    } else {
      deal.attackWon = null;
    }
    pruneDealChelem(game, deal);
  });
}

export function setTakerPoints(points, options) {
  const deal = currentDeal();
  if (!deal) return;
  commit((game) => {
    const clean = points === null ? null : M.roundHalf(points);
    deal.takerPoints = clean;
    const target = M.targetForOudlers(deal.oudlers);
    if (target !== null && clean !== null) {
      deal.attackWon = clean >= target;
    } else {
      deal.attackWon = null;
    }
    pruneDealChelem(game, deal);
  }, options);
}

export function setAttackWon(won) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    // Clearing exact points when explicitly toggling binary outcome in simple mode
    // keeps the displayed toggle and computed score in sync.
    deal.attackWon = deal.attackWon === won ? null : won;
    deal.oudlers = null;
    deal.takerPoints = null;
  });
}

export function setPetit(side) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.petit = deal.petit === side ? 'none' : side;
  });
}

export function setPoignee(level) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.poignee = deal.poignee === level ? 'none' : level;
  });
}

export function setChelem(value) {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.chelem = deal.chelem === value ? 'none' : value;
  });
}

export function setMisere(dealIndex, playerId, value) {
  commit((game) => {
    const deal = game.deals[dealIndex];
    const entry = deal && deal.entries[playerId];
    if (!entry) return;
    entry.misere = !!value;
  });
}

export function setMisereTetes(dealIndex, playerId, value) {
  commit((game) => {
    const deal = game.deals[dealIndex];
    const entry = deal && deal.entries[playerId];
    if (!entry) return;
    entry.misereTetes = !!value;
  });
}

export function setOut(dealIndex, playerId, out) {
  commit((game) => {
    const deal = game.deals[dealIndex];
    const entry = deal && deal.entries[playerId];
    if (!entry) return;
    entry.out = !!out;
    if (out) {
      entry.misere = false;
      entry.misereTetes = false;
      if (deal.takerId === playerId) deal.takerId = null;
      if (deal.partnerId === playerId) deal.partnerId = null;
    }
  });
}

export function setAdjustment(dealIndex, playerId, value) {
  commit((game) => {
    const deal = game.deals[dealIndex];
    if (!deal || !deal.entries[playerId]) return;
    deal.entries[playerId].adj = Math.round(value) || 0;
  });
}

export function lockContract() {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.passed = false;
    deal.phase = M.PHASE.RESULT;
  });
}

export function backToContract() {
  const deal = currentDeal();
  if (!deal) return;
  commit(() => {
    deal.phase = M.PHASE.CONTRACT;
  });
}

/**
 * Record the current deal as done. In open-ended games (`targetDeals === 0`),
 * automatically append the next deal if none remains pending.
 */
export function recordDeal() {
  const deal = currentDeal();
  if (!deal) return null;
  const index = M.currentDealIndex(state.game);
  const order = M.bidOrder(state.game, deal);
  commit((game) => {
    deal.order = order;
    deal.passed = false;
    deal.recorded = true;
    deal.phase = M.PHASE.DONE;
    if (game.targetDeals === 0 && M.currentDealIndex(game) < 0 && !game.finished) {
      game.deals.push(M.makeDeal());
    }
    M.syncEntries(game);
    M.normalizeDealers(game);
    M.applyAutoMort(game);
  });
  return index;
}

/** Record an "All pass" (Passe générale): 0 points, advances dealer. */
export function passDeal() {
  const deal = currentDeal();
  if (!deal) return null;
  const index = M.currentDealIndex(state.game);
  const order = M.bidOrder(state.game, deal);
  commit((game) => {
    deal.order = order;
    deal.passed = true;
    deal.takerId = null;
    deal.partnerId = null;
    deal.bid = null;
    deal.calledKing = null;
    deal.oudlers = null;
    deal.takerPoints = null;
    deal.attackWon = null;
    deal.petit = 'none';
    deal.poignee = 'none';
    deal.chelem = 'none';
    deal.recorded = true;
    deal.phase = M.PHASE.DONE;
    if (game.targetDeals === 0 && M.currentDealIndex(game) < 0 && !game.finished) {
      game.deals.push(M.makeDeal());
    }
    M.syncEntries(game);
    M.normalizeDealers(game);
    M.applyAutoMort(game);
  });
  return index;
}

/** Reopen a recorded deal for correction and jump to it. */
export function reopenDeal(index) {
  commit((game) => {
    const deal = game.deals[index];
    if (!deal) return;
    if (M.playerById(game, deal.dealerId)) deal.dealerLocked = true;
    if (deal.passed) {
      deal.passed = false;
      deal.phase = M.PHASE.CONTRACT;
    } else {
      const contractOk = M.contractState(game, deal).ok;
      deal.phase = contractOk ? M.PHASE.RESULT : M.PHASE.CONTRACT;
    }
    M.normalizeDealers(game);
  });
  setView('play');
}

/* --------------------------------------------------------- deal list edits */

export function insertDeal(at) {
  commit((game) => {
    M.insertDeal(game, at);
  });
}

export function appendDeal() {
  commit((game) => {
    M.appendDeal(game);
  });
}

export function duplicateDeal(index) {
  commit((game) => {
    M.duplicateDeal(game, index);
  });
}

export function removeDeal(index) {
  commit((game) => {
    M.removeDeal(game, index);
  });
}

export function toggleSkip(index) {
  commit((game) => {
    M.toggleSkip(game, index);
  });
}

export function playNext(index) {
  commit((game) => {
    for (let i = 0; i < index && i < game.deals.length; i += 1) {
      const deal = game.deals[i];
      if (deal.phase !== M.PHASE.DONE) deal.phase = M.PHASE.SKIPPED;
    }
    const target = game.deals[index];
    if (target && target.phase === M.PHASE.SKIPPED) target.phase = M.PHASE.PENDING;
    M.normalizeDealers(game);
    M.applyAutoMort(game);
  });
}

export function setDealer(index, playerId) {
  commit((game) => {
    M.setDealer(game, index, playerId);
  });
}

export function setOpener(index, playerId) {
  commit((game) => {
    M.setOpener(game, index, playerId);
  });
}

export function setTargetDeals(target) {
  commit((game) => {
    M.setTargetDeals(game, target);
  });
}

/* ----------------------------------------------------------- player edits */

export function addPlayer(name, carryIn) {
  let added = null;
  commit((game) => {
    added = M.addPlayer(game, name, { carryIn });
  });
  return added;
}

export function removePlayer(playerId) {
  let ok = false;
  commit((game) => {
    ok = M.removePlayer(game, playerId);
  });
  return ok;
}

export function setWithdrawn(playerId, withdrawn) {
  commit((game) => {
    M.setWithdrawn(game, playerId, withdrawn);
  });
}

export function movePlayer(from, to) {
  commit((game) => {
    M.movePlayer(game, from, to);
  });
}

export function renamePlayer(playerId, name) {
  commit((game) => {
    M.renamePlayer(game, playerId, name.slice(0, 24));
  });
}

/* --------------------------------------------------------------- scoring */

export function setConfig(key, value) {
  if (TABLE_PREF_KEYS.includes(key)) {
    saveTablePrefs({ [key]: value });
  }
  commit((game) => {
    game.cfg[key] = value;
    if (key === 'autoMort') M.applyAutoMort(game);
    if (key === 'showChelem' || key === 'showPetitChelem') {
      const cur = M.currentDeal(game);
      if (cur && cur.phase !== M.PHASE.DONE) pruneDealChelem(game, cur);
    }
  });
}

export function applySimplePreset(presetName) {
  const preset = M.SIMPLE_PRESETS[presetName];
  if (!preset) return;
  commit((game) => {
    Object.assign(game.cfg, preset);
  });
}

/* ------------------------------------------------------------------ boot */

export function boot() {
  state.settings = storage.loadSettings();
  setLanguage(effectiveLanguage());
  applyTheme();

  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onSchemeChange = () => {
    if (state.settings.theme === 'auto') {
      applyTheme();
      render();
    }
  };
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onSchemeChange);
  else if (typeof mq.addListener === 'function') mq.addListener(onSchemeChange);

  const lastId = state.settings.lastGameId;
  if (lastId) {
    const game = storage.loadGame(lastId);
    if (game) {
      state.game = game;
      knownRev = storage.readRev(game.id);
      state.view = 'play';
      return;
    }
    setSetting('lastGameId', null);
  }
  state.view = 'games';
}
