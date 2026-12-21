import assert from 'node:assert/strict';
import test from 'node:test';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { resolveSupabaseAuthUser } from './authService';
import type { Shop } from '../types';

function makeUser(overrides: Partial<SupabaseUser> = {}): SupabaseUser {
  return {
    id: 'uid-123',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00.000Z',
    email: 'owner@example.com',
    ...overrides,
  } as SupabaseUser;
}

const mockShops: Shop[] = [
  {
    id: 'shop-1',
    ownerId: 'uid-owner-1',
    slug: 'sharma-kirana',
    name: 'Sharma Kirana',
    tagline: '',
    businessType: 'retail',
    themeColor: '#0C831F',
    phoneWhatsApp: '9876500001',
    upiId: '',
    address: '',
    isOpen: true,
    status: 'active',
    plan: 'yearly',
    tableCount: 0,
    deliverySettings: {
      minOrderAmount: 0,
      freeDeliveryAbove: 500,
      deliveryFeeBelowThreshold: 30,
      homeDeliveryEnabled: true,
      selfPickupEnabled: true,
      dineInEnabled: false,
      estimatedTimeMinutes: 25,
    },
    loyaltySettings: {
      enabled: true,
      pointsPer100: 5,
      pointValueInr: 1,
      minPointsToRedeem: 20,
      maxRedeemPercent: 25,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

test('grants admin role ONLY when app_metadata.role === admin', () => {
  const adminUser = resolveSupabaseAuthUser(
    makeUser({ email: 'admin@snaporder.app', app_metadata: { role: 'admin' } }),
    mockShops
  );
  assert.equal(adminUser.role, 'admin');
  assert.equal(adminUser.authSource, 'supabase');
  assert.equal(adminUser.shopSlug, undefined);
});

test('never escalates privilege from user_metadata.role', () => {
  const spoofAttempt = resolveSupabaseAuthUser(
    makeUser({
      id: 'uid-spoof',
      email: 'attacker@example.com',
      app_metadata: {},
      user_metadata: { role: 'admin', name: 'Mallory' },
    }),
    mockShops
  );
  assert.equal(spoofAttempt.role, 'owner');
  assert.equal(spoofAttempt.name, 'Mallory');
});

test('resolves owner shopSlug from Shop.ownerId link', () => {
  const owner = resolveSupabaseAuthUser(
    makeUser({ id: 'uid-owner-1', email: 'sharma@example.com' }),
    mockShops
  );
  assert.equal(owner.role, 'owner');
  assert.equal(owner.shopSlug, 'sharma-kirana');
});
