import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestingCookie, verifyTestingCookie, TESTING_TTL } from '../../lib/analytics/testing-mode.js';

test('testing mode cookie requires correct signature, host and lifetime', () => {
  const now = 1700000000000;
  const value = createTestingCookie('isolated-secret', 'www.example.test', now);
  assert.equal(verifyTestingCookie(value, 'isolated-secret', 'www.example.test', now), true);
  assert.equal(verifyTestingCookie(value, 'different', 'www.example.test', now), false);
  assert.equal(verifyTestingCookie(value, 'isolated-secret', 'dev.example.test', now), false);
  assert.equal(verifyTestingCookie(value + 'x', 'isolated-secret', 'www.example.test', now), false);
  assert.equal(verifyTestingCookie(value, 'isolated-secret', 'www.example.test', now + TESTING_TTL * 1000), false);
  assert.equal(verifyTestingCookie('', 'isolated-secret', 'www.example.test', now), false);
});
