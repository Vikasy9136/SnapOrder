import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticateAdminUser,
  authenticateUser,
  deleteAdminUser,
  DEMO_USERS,
  hashPassword,
  isValidEmail,
  upsertAdminUser,
  upsertShopOwnerUser,
} from './auth';

test('email validation and password hashing', () => {
  assert.equal(isValidEmail('owner@snaporder.app'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(hashPassword('secret123'), hashPassword('secret123'));
  assert.notEqual(hashPassword('secret123'), hashPassword('different'));
});

test('authenticate demo admin and reject bad password', () => {
  const ok = authenticateUser(DEMO_USERS, 'admin@snaporder.app', 'admin123');
  assert.equal(ok.user?.role, 'admin');
  assert.equal(ok.error, undefined);

  const bad = authenticateUser(DEMO_USERS, 'admin@snaporder.app', 'wrongpass');
  assert.equal(bad.user, undefined);
  assert.ok(bad.error);
});

test('upsertShopOwnerUser provisions new owner, validates collisions, and updates existing owner', () => {
  const dup = upsertShopOwnerUser(DEMO_USERS, {
    name: 'Duplicate',
    email: 'admin@snaporder.app',
    password: 'password123',
    shopSlug: 'new-store',
  });
  assert.ok(dup.error);

  const weak = upsertShopOwnerUser(DEMO_USERS, {
    name: 'New Owner',
    email: 'new@shop.in',
    password: '123',
    shopSlug: 'new-store',
  });
  assert.ok(weak.error);

  const created = upsertShopOwnerUser(DEMO_USERS, {
    name: 'New Owner',
    email: 'new@shop.in',
    password: 'password123',
    shopSlug: 'new-store',
  });
  assert.equal(created.error, undefined);
  assert.equal(created.user?.email, 'new@shop.in');
  assert.equal(created.user?.role, 'owner');
  assert.equal(created.users?.length, DEMO_USERS.length + 1);

  const updated = upsertShopOwnerUser(created.users!, {
    name: 'Updated Owner',
    email: 'new@shop.in',
    shopSlug: 'renamed-store',
    previousShopSlug: 'new-store',
  });
  assert.equal(updated.error, undefined);
  assert.equal(updated.user?.name, 'Updated Owner');
  assert.equal(updated.user?.shopSlug, 'renamed-store');
  assert.equal(updated.users?.length, DEMO_USERS.length + 1);
});

test('authenticateAdminUser allows admins and rejects shop owners', () => {
  const adminOk = authenticateAdminUser(DEMO_USERS, 'admin@snaporder.app', 'admin123');
  assert.equal(adminOk.error, undefined);
  assert.equal(adminOk.user?.role, 'admin');

  const ownerBlocked = authenticateAdminUser(DEMO_USERS, 'sharma@snaporder.app', 'sharma123');
  assert.equal(ownerBlocked.user, undefined);
  assert.ok(ownerBlocked.error);
});

test('upsertAdminUser and deleteAdminUser manage admins safely', () => {
  const created = upsertAdminUser(DEMO_USERS, {
    name: 'Ops Admin',
    email: 'ops@snaporder.app',
    password: 'strongpassword',
  });
  assert.equal(created.error, undefined);
  assert.equal(created.user?.role, 'admin');

  const dup = upsertAdminUser(created.users!, {
    name: 'Dup Admin',
    email: 'ops@snaporder.app',
    password: 'strongpassword',
  });
  assert.ok(dup.error);

  const edited = upsertAdminUser(created.users!, {
    id: created.user!.id,
    name: 'Operations Lead',
    email: 'opslead@snaporder.app',
  });
  assert.equal(edited.error, undefined);
  assert.equal(edited.user?.email, 'opslead@snaporder.app');

  const selfDel = deleteAdminUser(edited.users!, created.user!.id, created.user!.id);
  assert.ok(selfDel.error);

  const delOther = deleteAdminUser(edited.users!, created.user!.id, 'user-admin');
  assert.equal(delOther.error, undefined);
  assert.equal(delOther.users?.length, DEMO_USERS.length);

  const delLast = deleteAdminUser(DEMO_USERS, 'user-admin', 'someone-else');
  assert.ok(delLast.error);
});
