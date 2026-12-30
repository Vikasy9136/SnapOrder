import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUpiAcceptanceStripSvg, UPI_BADGE_BRANDS } from './upiBadgeSvg';

test('buildUpiAcceptanceStripSvg returns self-contained inline SVG with all 5 authentic UPI badges', () => {
  const svg = buildUpiAcceptanceStripSvg();
  assert.match(svg, /^<svg\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /PAY AT CHECKOUT VIA/);
  assert.doesNotMatch(svg, /ACCEPTED HERE/);
  for (const brand of UPI_BADGE_BRANDS) {
    assert.ok(svg.includes(brand === 'GPay' ? 'Pay' : brand), `Expected ${brand} badge in SVG`);
  }
  // Exact authentic brand colors
  assert.ok(svg.includes('#4285F4')); // Google Pay blue
  assert.ok(svg.includes('#5F259F')); // PhonePe purple
  assert.ok(svg.includes('#002970')); // Paytm navy
  assert.ok(svg.includes('#00BAF2')); // Paytm cyan
  assert.ok(svg.includes('#F47721')); // BHIM / UPI orange
  assert.ok(svg.includes('#097939')); // BHIM / UPI green
  // Zero external image links — works offline
  assert.doesNotMatch(svg, /<image|href="http|src="http/i);
});
