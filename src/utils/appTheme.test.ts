import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_THEME_MODE,
  getNextToggleTheme,
  normalizeAppThemeMode,
  resolveAppTheme,
} from './appTheme.ts';

test('normalizeAppThemeMode handles valid, uppercase, and invalid values', () => {
  assert.equal(normalizeAppThemeMode('dark'), 'dark');
  assert.equal(normalizeAppThemeMode('LIGHT'), 'light');
  assert.equal(normalizeAppThemeMode(' system '), 'system');
  assert.equal(normalizeAppThemeMode('unknown'), DEFAULT_APP_THEME_MODE);
  assert.equal(normalizeAppThemeMode(null), DEFAULT_APP_THEME_MODE);
});

test('resolveAppTheme respects explicit mode and system preference', () => {
  assert.equal(resolveAppTheme('dark', false), 'dark');
  assert.equal(resolveAppTheme('light', true), 'light');
  assert.equal(resolveAppTheme('system', true), 'dark');
  assert.equal(resolveAppTheme('system', false), 'light');
});

test('getNextToggleTheme alternates cleanly between light and dark', () => {
  assert.equal(getNextToggleTheme('light'), 'dark');
  assert.equal(getNextToggleTheme('dark'), 'light');
});
