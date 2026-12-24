import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNormalizedProductKey,
  isAllowedOpenFoodFactsImageUrl,
  pickBestOpenFoodFactsCandidate,
  slugifyProductKey,
} from './productImageMatcher';

test('normalizes brand, variant, and pack sizes without collisions or duplication', () => {
  assert.equal(
    buildNormalizedProductKey('Taaza Milk 500 ml', 'Amul'),
    'amul taaza milk 500ml'
  );
  assert.equal(
    buildNormalizedProductKey('Amul Taaza Milk 500ml', 'Amul'),
    'amul taaza milk 500ml'
  );
  assert.equal(
    buildNormalizedProductKey('Milk 500 gms', 'Nestle'),
    'nestle milk 500g'
  );
  assert.notEqual(
    buildNormalizedProductKey('Taaza Milk 500ml', 'Amul'),
    buildNormalizedProductKey('Milk 500ml', 'Nestle')
  );
  assert.equal(
    buildNormalizedProductKey('  Fortune  Sunlite   Oil  1 ltr ', 'Fortune'),
    'fortune sunlite oil 1l'
  );
});

test('slugifies normalized keys safely for Supabase Storage paths', () => {
  assert.equal(
    slugifyProductKey('amul taaza milk 500ml'),
    'amul-taaza-milk-500ml'
  );
  assert.equal(
    slugifyProductKey('../evil/path/../../amul butter'),
    'evil-path-amul-butter'
  );
});

test('allows only official HTTPS Open Food Facts image URLs', () => {
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('https://images.openfoodfacts.org/images/products/123/front.jpg'),
    true
  );
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('https://static.openfoodfacts.net/images/foo.webp'),
    true
  );
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('http://images.openfoodfacts.org/images/products/123/front.jpg'),
    false
  );
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('https://evil.example.com/openfoodfacts.org.jpg'),
    false
  );
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('https://127.0.0.1/image.jpg'),
    false
  );
  assert.equal(
    isAllowedOpenFoodFactsImageUrl('http://169.254.169.254/latest/meta-data/'),
    false
  );
});

test('strictly enforces brand matching when selecting Open Food Facts candidate', () => {
  const wrongBrandOnly = [
    {
      product_name: 'Nestle Toned Milk 500ml',
      brands: 'Nestle',
      image_front_url: 'https://images.openfoodfacts.org/images/products/nestle/front.jpg',
    },
    {
      product_name: 'Mother Dairy Milk 500ml',
      brands: 'Mother Dairy',
      image_front_url: 'https://images.openfoodfacts.org/images/products/motherdairy/front.jpg',
    },
  ];
  assert.equal(
    pickBestOpenFoodFactsCandidate(wrongBrandOnly, { productName: 'Milk 500ml', brand: 'Amul' }),
    null
  );
  assert.equal(
    pickBestOpenFoodFactsCandidate(wrongBrandOnly, { productName: 'Amul Milk 500ml' }),
    null
  );

  const mixedCandidates = [
    ...wrongBrandOnly,
    {
      product_name: 'Amul Taaza Toned Milk',
      brands: 'Amul',
      image_url: 'https://images.openfoodfacts.org/images/products/amul/generic.jpg',
    },
    {
      product_name: 'Amul Taaza Milk 500ml',
      brands: 'Amul',
      image_front_url: 'https://images.openfoodfacts.org/images/products/amul/front500.jpg',
    },
  ];
  const winner = pickBestOpenFoodFactsCandidate(mixedCandidates, {
    productName: 'Taaza Milk 500ml',
    brand: 'Amul',
  });
  assert.ok(winner);
  assert.equal(
    winner.imageUrl,
    'https://images.openfoodfacts.org/images/products/amul/front500.jpg'
  );
  assert.equal(winner.brandMatched, true);
});
