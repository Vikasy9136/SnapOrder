import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_SEARCHABLE_THRESHOLD,
  filterSelectOptions,
  getNextHighlightedIndex,
  shouldShowSelectSearch,
  type SearchableSelectOption,
} from './searchableSelect';

const SAMPLE_OPTIONS: SearchableSelectOption[] = [
  { value: 's-1', label: 'Sharma Kirana', subtitle: '/sharma-kirana · Patna', keywords: ['9876543210', 'sharma@example.com'] },
  { value: 's-2', label: 'Spice Hub Cafe', subtitle: '/spice-hub · Pune', keywords: ['9123456789'] },
  { value: 's-3', label: 'Gupta Dairy', subtitle: '/gupta-dairy · Delhi', keywords: ['8888777766'], disabled: true },
  { value: 's-4', label: 'Fresh Bake House', subtitle: '/fresh-bake · Mumbai', keywords: ['bake@example.com'] },
];

test('shouldShowSelectSearch enables search strictly when list has more than 5 items', () => {
  assert.equal(DEFAULT_SEARCHABLE_THRESHOLD, 5);
  assert.equal(shouldShowSelectSearch(0), false);
  assert.equal(shouldShowSelectSearch(1), false);
  assert.equal(shouldShowSelectSearch(5), false);
  assert.equal(shouldShowSelectSearch(6), true);
  assert.equal(shouldShowSelectSearch(25), true);
  assert.equal(shouldShowSelectSearch(3, 2), true);
});

test('filterSelectOptions searches by name, ID, subtitle, phone, and keywords', () => {
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, '').length, 4);
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, 'spice')[0].value, 's-2');
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, '9876543210')[0].value, 's-1');
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, 's-4')[0].value, 's-4');
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, 'delhi')[0].value, 's-3');
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, 'bake@')[0].value, 's-4');
  assert.equal(filterSelectOptions(SAMPLE_OPTIONS, 'no-such-store').length, 0);
});

test('getNextHighlightedIndex navigates enabled items with wrap-around', () => {
  assert.equal(getNextHighlightedIndex(-1, 'next', SAMPLE_OPTIONS), 0);
  assert.equal(getNextHighlightedIndex(0, 'next', SAMPLE_OPTIONS), 1);
  // Skips disabled index 2
  assert.equal(getNextHighlightedIndex(1, 'next', SAMPLE_OPTIONS), 3);
  assert.equal(getNextHighlightedIndex(3, 'next', SAMPLE_OPTIONS), 0);
  assert.equal(getNextHighlightedIndex(0, 'prev', SAMPLE_OPTIONS), 3);
  assert.equal(getNextHighlightedIndex(3, 'prev', SAMPLE_OPTIONS), 1);
  assert.equal(getNextHighlightedIndex(1, 'first', SAMPLE_OPTIONS), 0);
  assert.equal(getNextHighlightedIndex(1, 'last', SAMPLE_OPTIONS), 3);
  assert.equal(getNextHighlightedIndex(0, 'next', [{ disabled: true }]), -1);
});
