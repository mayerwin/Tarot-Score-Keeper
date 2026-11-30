/**
 * Single source of truth for the app version.
 *
 * `sw.js` carries the same string in its cache name so a release always
 * invalidates the offline cache; `tests/build.test.js` keeps the two in step.
 */
export const VERSION = '1.0.0';
export const REPO_URL = 'https://github.com/mayerwin/Tarot-Score-Keeper';
