import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENGLISH_TRANSLATIONS,
  filterIndianLanguages,
  getLanguageMeta,
  INDIAN_LANGUAGES,
  normalizeAppLanguage,
  translate,
} from './i18n.ts';

test('INDIAN_LANGUAGES includes English plus all 22 Eighth Schedule Indian languages (23 total)', () => {
  assert.equal(INDIAN_LANGUAGES.length, 23);
  const codes = new Set(INDIAN_LANGUAGES.map((l) => l.code));
  const required = [
    'en', 'hi', 'bn', 'te', 'mr', 'ta', 'ur', 'gu', 'kn', 'ml', 'or', 'pa',
    'as', 'mai', 'sat', 'ks', 'ne', 'kok', 'sd', 'doi', 'mni', 'brx', 'sa',
  ];
  for (const code of required) {
    assert.ok(codes.has(code as typeof INDIAN_LANGUAGES[number]['code']), `Missing language ${code}`);
  }
});

test('RTL scripts are correctly flagged', () => {
  assert.equal(getLanguageMeta('ur').dir, 'rtl');
  assert.equal(getLanguageMeta('ks').dir, 'rtl');
  assert.equal(getLanguageMeta('sd').dir, 'rtl');
  assert.equal(getLanguageMeta('hi').dir, 'ltr');
  assert.equal(getLanguageMeta('ta').dir, 'ltr');
});

test('normalizeAppLanguage strips region tags and falls back safely', () => {
  assert.equal(normalizeAppLanguage('hi-IN'), 'hi');
  assert.equal(normalizeAppLanguage('ta_IN'), 'ta');
  assert.equal(normalizeAppLanguage('TA'), 'ta');
  assert.equal(normalizeAppLanguage('bn'), 'bn');
  assert.equal(normalizeAppLanguage('xx-INVALID'), 'en');
  assert.equal(normalizeAppLanguage(undefined), 'en');
});

test('filterIndianLanguages searches by English name, native script, code, and region', () => {
  assert.equal(filterIndianLanguages('').length, 23);
  assert.ok(filterIndianLanguages('tamil').some((l) => l.code === 'ta'));
  assert.ok(filterIndianLanguages('বাংলা').some((l) => l.code === 'bn'));
  assert.ok(filterIndianLanguages('maharashtra').some((l) => l.code === 'mr'));
  assert.ok(filterIndianLanguages('kerala').some((l) => l.code === 'ml'));
  assert.equal(filterIndianLanguages('zzzz_nonexistent').length, 0);
});

test('translate returns native text for every supported language and falls back cleanly to English', () => {
  assert.equal(translate('nav.signIn', 'en'), ENGLISH_TRANSLATIONS['nav.signIn']);
  for (const lang of INDIAN_LANGUAGES) {
    const val = translate('hero.titleLine1', lang.code);
    assert.ok(val && val.length > 0, `Empty translation for ${lang.code}`);
    if (lang.code !== 'en') {
      assert.notEqual(val, ENGLISH_TRANSLATIONS['hero.titleLine1'], `Expected localized hero text for ${lang.code}`);
    }
  }
  // Key missing in partial language falls back to English
  assert.equal(translate('admin.setupGuide', 'sa'), ENGLISH_TRANSLATIONS['admin.setupGuide']);
});
