import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAuthCallbackState,
  resolvePasswordResetRedirectUrl,
  sanitizeInternalAuthPath,
} from './authRedirect';

test('resolvePasswordResetRedirectUrl prefers configured live VITE_SITE_URL over runtime origin', () => {
  const url = resolvePasswordResetRedirectUrl({
    redirectPath: '/auth?mode=reset&redirect=admin',
    configuredSiteUrl: 'https://snaporder.in/',
    windowOrigin: 'http://localhost:3000',
  });
  assert.equal(url, 'https://snaporder.in/auth?mode=reset&redirect=admin');
});

test('resolvePasswordResetRedirectUrl falls back to runtime live origin if VITE_SITE_URL is unset or localhost', () => {
  const unset = resolvePasswordResetRedirectUrl({
    redirectPath: '/auth?mode=reset',
    configuredSiteUrl: '',
    windowOrigin: 'https://app.snaporder.in',
  });
  assert.equal(unset, 'https://app.snaporder.in/auth?mode=reset');

  const localhostEnvOnLive = resolvePasswordResetRedirectUrl({
    redirectPath: '/auth?mode=reset',
    configuredSiteUrl: 'http://localhost:3000',
    windowOrigin: 'https://app.snaporder.in',
  });
  assert.equal(localhostEnvOnLive, 'https://app.snaporder.in/auth?mode=reset');
});

test('sanitizeInternalAuthPath blocks open redirects and preserves valid relative paths', () => {
  assert.equal(sanitizeInternalAuthPath('//evil.com/phish'), '/auth?mode=reset');
  assert.equal(sanitizeInternalAuthPath('https://evil.com'), '/auth?mode=reset');
  assert.equal(sanitizeInternalAuthPath('/auth?mode=reset&redirect=dashboard'), '/auth?mode=reset&redirect=dashboard');
});

test('parseAuthCallbackState detects recovery hash and expired link errors', () => {
  const recovery = parseAuthCallbackState(
    '?mode=reset',
    '#access_token=abc&refresh_token=xyz&type=recovery'
  );
  assert.equal(recovery.isRecovery, true);
  assert.equal(recovery.errorMessage, undefined);

  const expired = parseAuthCallbackState(
    '',
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(expired.isRecovery, false);
  assert.match(expired.errorMessage || '', /expired/i);

  const hashRoute = parseAuthCallbackState('', '#/sharma-kirana');
  assert.equal(hashRoute.isRecovery, false);
  assert.equal(hashRoute.errorMessage, undefined);
});
