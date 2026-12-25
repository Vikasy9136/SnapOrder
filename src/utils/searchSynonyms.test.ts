import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuerySynonymGroups,
  expandSearchTerm,
  matchesProductSearch,
} from './searchSynonyms';

test('matches Hinglish queries to English product names bidirectionally', () => {
  const milk = {
    name: 'Amul Taaza Milk 500ml',
    category: 'Dairy',
    description: 'Fresh toned milk pouch',
  };
  const potato = {
    name: 'Fresh Farm Potato 1kg',
    category: 'Vegetables',
    description: 'Cleaned daily mandi produce',
  };
  const onion = {
    name: 'Red Onion 1kg',
    category: 'Vegetables',
    description: 'Nashik red onions',
  };
  const curd = {
    name: 'Mother Dairy Classic Curd 400g',
    category: 'Dairy',
    description: 'Thick creamy yogurt cup',
  };

  assert.equal(matchesProductSearch(milk, 'doodh'), true);
  assert.equal(matchesProductSearch(milk, 'DUDH'), true);
  assert.equal(matchesProductSearch(milk, 'दूध'), true);
  assert.equal(matchesProductSearch(milk, '  milk  '), true);

  assert.equal(matchesProductSearch(potato, 'aloo'), true);
  assert.equal(matchesProductSearch(potato, 'batata'), true);
  assert.equal(matchesProductSearch(onion, 'pyaaz'), true);
  assert.equal(matchesProductSearch(onion, 'kanda'), true);
  assert.equal(matchesProductSearch(curd, 'dahi'), true);
  assert.equal(matchesProductSearch(curd, 'yogurt'), true);

  assert.equal(matchesProductSearch(milk, 'pyaaz'), false);
  assert.equal(matchesProductSearch(potato, 'dahi'), false);
});

test('matches English queries to Hinglish product names and tags', () => {
  const atta = {
    name: 'Chakki Fresh Atta 5kg',
    category: 'Staples',
    description: 'Whole wheat stone ground',
  };
  const paneer = {
    name: 'Malai Paneer 200g',
    category: 'Dairy',
    description: 'Soft fresh blocks',
  };
  const customTagged = {
    name: 'Regional Spice Pack',
    category: 'Masala',
    description: 'Kitchen blend',
    searchTags: ['garam', 'tikka'],
    localNames: ['desi masala'],
  };

  assert.equal(matchesProductSearch(atta, 'wheat flour'), true);
  assert.equal(matchesProductSearch(atta, 'gehu'), true);
  assert.equal(matchesProductSearch(paneer, 'cottage cheese'), true);
  assert.equal(matchesProductSearch(customTagged, 'tikka'), true);
  assert.equal(matchesProductSearch(customTagged, 'spices'), true);
});

test('supports multi-token queries with AND semantics across synonym groups', () => {
  const amulMilk = { name: 'Amul Taaza Milk 1L', category: 'Dairy', description: '' };
  const motherCurd = { name: 'Mother Dairy Curd 1kg', category: 'Dairy', description: '' };

  assert.equal(matchesProductSearch(amulMilk, 'amul doodh'), true);
  assert.equal(matchesProductSearch(amulMilk, 'amul dahi'), false);
  assert.equal(matchesProductSearch(motherCurd, 'dairy dahi'), true);
  assert.equal(matchesProductSearch(amulMilk, '   '), true);

  const groups = buildQuerySynonymGroups('wheat flour');
  assert.equal(groups.length, 1);
  assert.ok(groups[0].includes('atta'));
  assert.ok(expandSearchTerm('bhindi').includes('okra'));
  assert.ok(expandSearchTerm('cheeni').includes('sugar'));
  assert.ok(expandSearchTerm('anda').includes('egg'));
  assert.ok(expandSearchTerm('sabun').includes('soap'));
});
