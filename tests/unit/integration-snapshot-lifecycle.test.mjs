import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const scripts = [
  '../integration/paper-upload-security-and-audit.mjs',
  '../integration/paper-publication-and-visibility.mjs',
  '../integration/paper-audit-and-admin-list-scope.mjs',
  '../integration/admin-catalogue-crud-and-scope.mjs',
  '../integration/admin-role-scoping-denials.mjs',
  '../integration/catalogue-ui-navigation-and-screenshots.mjs',
  '../integration/university-college-selection.mjs',
];

async function exercise(name, failure = 'body') {
  const source = readFileSync(new URL(name, import.meta.url), 'utf8');
  const waitStart = source.indexOf('async function waitForServer(');
  const waitEnd = source.indexOf('\n}\n', waitStart) + 2;
  const runStart = source.indexOf('async function run()');
  const runEnd = source.lastIndexOf('\nrun().catch(');
  assert.ok(waitStart >= 0 && waitEnd > waitStart && runStart > waitEnd && runEnd > runStart);
  const events = [];
  const snapshot = {};
  const error = new Error(failure);
  const bodyError = failure === 'body' ? error : new Error('body');
  let fetchCount = 0;
  let now = 0;
  class FakeDate extends Date {
    static now() { return now; }
  }
  const client = {
    from() { events.push('body'); throw bodyError; },
    auth: { admin: { createUser() { events.push('body'); throw bodyError; } } },
  };
  const context = {
    console: { log() {}, error() {}, warn() {} },
    process: { env: {} },
    Date: FakeDate,
    PORT: 3000,
    BASE_URL: 'http://localhost:3000',
    supabase: client,
    serviceClient: client,
    sleep: async () => { now += 10000; },
    fetch: async () => {
      events.push('readiness');
      fetchCount += 1;
      return { status: failure === 'timeout' || fetchCount === 1 ? 503 : 200 };
    },
    assertSafeToRunTests: async (received) => {
      assert.equal(received, client);
      events.push('guard');
      if (failure === 'guard') throw error;
    },
    captureRealDataSnapshot: async (received) => {
      assert.equal(received, client);
      events.push('snapshot');
      if (failure === 'snapshot') throw error;
      return snapshot;
    },
    spawn: () => {
      events.push('server');
      return {
        stdout: { on() {} }, stderr: { on() {} },
        kill(signal) { assert.equal(signal, 'SIGTERM'); events.push('stop'); },
      };
    },
    cleanupVerifiedTestFixtures: async (received) => {
      assert.equal(received, client);
      events.push('cleanup');
      if (failure === 'cleanup') throw error;
    },
    assertRealDataUnchanged: async (received, before, label) => {
      assert.equal(received, client);
      assert.equal(before, snapshot);
      assert.equal(label, basename(name));
      events.push('compare');
      if (failure === 'compare') throw error;
    },
  };
  vm.createContext(context);
  vm.runInContext(`${source.slice(waitStart, waitEnd)}\n${source.slice(runStart, runEnd)}`, context);
  await assert.rejects(context.run(), (actual) => failure === 'timeout'
    ? actual.message.includes('Server failed to start')
    : actual === error);
  return events;
}

for (const name of scripts) {
  test(`${name} preserves snapshot preflight and teardown`, async () => {
    const successPath = ['guard', 'snapshot', 'server', 'readiness', 'readiness', 'body', 'cleanup', 'stop', 'compare'];
    assert.deepEqual(await exercise(name), successPath);
    assert.deepEqual(await exercise(name, 'guard'), ['guard']);
    assert.deepEqual(await exercise(name, 'snapshot'), ['guard', 'snapshot']);
    assert.deepEqual(await exercise(name, 'compare'), successPath);
    assert.deepEqual(await exercise(name, 'timeout'),
      ['guard', 'snapshot', 'server', 'readiness', 'readiness', 'readiness', 'cleanup', 'stop', 'compare']);
    if (name === '../integration/paper-upload-security-and-audit.mjs') {
      assert.deepEqual(await exercise(name, 'cleanup'), successPath);
    }
  });
}
