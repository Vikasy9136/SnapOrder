import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkStringsForBatch,
  getTranslatorApiCode,
  maskProtectedBrandTerms,
  shouldSkipTranslationText,
  splitLeadingTrailingWhitespace,
  unmaskProtectedBrandTerms,
} from './pageTranslator.ts';

test('getTranslatorApiCode maps Konkani, Manipuri, Santali and fallback scripts accurately', () => {
  assert.equal(getTranslatorApiCode('hi'), 'hi');
  assert.equal(getTranslatorApiCode('ta'), 'ta');
  assert.equal(getTranslatorApiCode('kok'), 'gom');
  assert.equal(getTranslatorApiCode('mni'), 'mni-Mtei');
  assert.equal(getTranslatorApiCode('sat'), 'sat');
  assert.equal(getTranslatorApiCode('ks'), 'ur');
  assert.equal(getTranslatorApiCode('brx'), 'hi');
});

test('maskProtectedBrandTerms and unmaskProtectedBrandTerms preserve Duklo and payment brands verbatim', () => {
  const input = 'Powered by Duklo · Pay via GPay, PhonePe, Paytm or BHIM UPI';
  const masked = maskProtectedBrandTerms(input);
  assert.ok(!masked.includes('Duklo'));
  assert.ok(!masked.includes('UPI'));
  const restored = unmaskProtectedBrandTerms(masked);
  assert.equal(restored, input);
});

test('shouldSkipTranslationText filters numbers, prices, emails, URLs, codes, and Indic scripts', () => {
  assert.equal(shouldSkipTranslationText(''), true);
  assert.equal(shouldSkipTranslationText('₹470'), true);
  assert.equal(shouldSkipTranslationText('94%'), true);
  assert.equal(shouldSkipTranslationText('#SO-1082'), true);
  assert.equal(shouldSkipTranslationText('owner@duklo.in'), true);
  assert.equal(shouldSkipTranslationText('https://duklo.in/sharma'), true);
  assert.equal(shouldSkipTranslationText('duklo.in/sharma-kirana'), true);
  assert.equal(shouldSkipTranslationText('Duklo'), true);
  assert.equal(shouldSkipTranslationText('किराना'), true);
  assert.equal(shouldSkipTranslationText('தமிழ்'), true);
  assert.equal(shouldSkipTranslationText('Explore Live Stores'), false);
  assert.equal(shouldSkipTranslationText('Promote your shop on the homepage'), false);
});

test('splitLeadingTrailingWhitespace preserves surrounding spaces', () => {
  assert.deepEqual(splitLeadingTrailingWhitespace('  Hello World \n'), {
    lead: '  ',
    core: 'Hello World',
    trail: ' \n',
  });
});

test('chunkStringsForBatch respects item count and character budgets', () => {
  const items = Array.from({ length: 50 }, (_, i) => `Sample text label ${i}`);
  const chunks = chunkStringsForBatch(items, 10, 120);
  assert.ok(chunks.length >= 5);
  assert.equal(chunks.flat().length, 50);
  for (const ch of chunks) {
    assert.ok(ch.length <= 10);
  }
});
