import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFoodImageSearchQuery,
  getWebImageProviderLabel,
  isLikelyBadStockImage,
  normalizeWebImageResults,
  sanitizeWebImageUrl,
} from './webImageFinder';

test('sanitizeWebImageUrl allows https images and blocks http, javascript, data, and svg', () => {
  assert.equal(
    sanitizeWebImageUrl('https://images.pexels.com/photos/123/paneer.jpeg?auto=compress'),
    'https://images.pexels.com/photos/123/paneer.jpeg?auto=compress'
  );
  assert.equal(sanitizeWebImageUrl('http://example.com/photo.jpg'), null);
  assert.equal(sanitizeWebImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeWebImageUrl('data:image/png;base64,abc'), null);
  assert.equal(sanitizeWebImageUrl('https://upload.wikimedia.org/logo.svg'), null);
  assert.equal(sanitizeWebImageUrl('not-a-url'), null);
});

test('isLikelyBadStockImage flags logos, maps, flags, icons, and diagrams', () => {
  assert.equal(isLikelyBadStockImage('Amul Logo', 'https://example.com/a.png'), true);
  assert.equal(isLikelyBadStockImage('India Flag', 'https://example.com/b.jpg'), true);
  assert.equal(isLikelyBadStockImage('Paneer Butter Masala', 'https://images.pexels.com/p.jpg'), false);
});

test('buildFoodImageSearchQuery adds food_type context only when not implied', () => {
  assert.equal(buildFoodImageSearchQuery('Paneer Butter Masala', 'veg'), 'Paneer Butter Masala');
  assert.equal(buildFoodImageSearchQuery('Masala Dosa', 'veg'), 'Masala Dosa');
  assert.equal(buildFoodImageSearchQuery('Thali', 'veg'), 'Thali veg');
  assert.equal(buildFoodImageSearchQuery('Bhurji', 'egg'), 'Bhurji');
  assert.equal(buildFoodImageSearchQuery('Masala Curry', 'egg'), 'Masala Curry egg');
  assert.equal(buildFoodImageSearchQuery('Egg Curry', 'egg'), 'Egg Curry');
  assert.equal(buildFoodImageSearchQuery('Chicken Biryani', 'non_veg'), 'Chicken Biryani');
  assert.equal(buildFoodImageSearchQuery('Special Curry', 'non_veg'), 'Special Curry non veg');
  assert.equal(buildFoodImageSearchQuery('Amul Milk', 'none'), 'Amul Milk');
});

test('normalizeWebImageResults deduplicates, filters unsafe entries, and caps at 6 items', () => {
  const raw = [
    { id: '1', thumb_url: 'https://images.pexels.com/1-s.jpg', full_url: 'https://images.pexels.com/1.jpg', alt: 'Masala Dosa', photographer: 'Aarav' },
    { id: 'dup', thumb_url: 'https://images.pexels.com/1-s.jpg', full_url: 'https://images.pexels.com/1.jpg', alt: 'Duplicate', photographer: 'Aarav' },
    { id: 'bad-proto', thumb_url: 'http://insecure.com/2.jpg', full_url: 'http://insecure.com/2.jpg', alt: 'Bad', photographer: 'X' },
    { id: 'bad-logo', thumb_url: 'https://example.com/logo.png', full_url: 'https://example.com/logo.png', alt: 'Brand Logo', photographer: 'X' },
    { id: '2', thumb_url: 'https://images.pexels.com/2-s.jpg', full_url: 'https://images.pexels.com/2.jpg', alt: 'Dosa 2', photographer: 'Priya' },
    { id: '3', thumb_url: 'https://images.pexels.com/3-s.jpg', full_url: 'https://images.pexels.com/3.jpg', alt: 'Dosa 3', photographer: 'Kabir' },
    { id: '4', thumb_url: 'https://images.pexels.com/4-s.jpg', full_url: 'https://images.pexels.com/4.jpg', alt: 'Dosa 4', photographer: 'Meera' },
    { id: '5', thumb_url: 'https://images.pexels.com/5-s.jpg', full_url: 'https://images.pexels.com/5.jpg', alt: 'Dosa 5', photographer: 'Dev' },
    { id: '6', thumb_url: 'https://images.pexels.com/6-s.jpg', full_url: 'https://images.pexels.com/6.jpg', alt: 'Dosa 6', photographer: 'Riya' },
    { id: '7', thumb_url: 'https://images.pexels.com/7-s.jpg', full_url: 'https://images.pexels.com/7.jpg', alt: 'Dosa 7', photographer: 'Extra' },
  ];

  const results = normalizeWebImageResults(raw, 'Masala Dosa');
  assert.equal(results.length, 6);
  assert.equal(results[0].photographer, 'Aarav');
  assert.equal(results[5].id, '6');
  assert.equal(getWebImageProviderLabel('pexels'), 'Pexels');
  assert.equal(getWebImageProviderLabel('pixabay'), 'Pixabay');
  assert.equal(getWebImageProviderLabel('unsplash'), 'Unsplash');
  assert.equal(getWebImageProviderLabel('wikimedia'), 'Wikimedia Commons');
});
