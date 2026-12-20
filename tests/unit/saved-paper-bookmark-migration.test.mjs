import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../hooks/useBookmarks.js', import.meta.url), 'utf8')
  .replace("import { useState, useEffect, useCallback } from 'react';", '')
  .replace('export function useBookmarks()', 'function useBookmarks()');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const legacy = { id, subject_name: 'TEST subject', file_path: 'TEST_legacy.pdf' };
const resolved = { id, paper_variant: 'main', institution_id: 'TEST_inst', institution_code: 'TEST_I', offering_id: 'TEST_offer', offering_code: 'TEST_O', semester_number: 1, subject_code: 'TEST_S', subject_name: 'TEST resolved', download_url: '/api/download?TEST=1' };

function harness(initial, fetch) {
  let raw = JSON.stringify(initial);
  let displayed = [];
  const listeners = new Map();
  const context = vm.createContext({
    fetch,
    URLSearchParams,
    console,
    Event: class { constructor(type) { this.type = type; } },
    localStorage: {
      getItem: () => raw,
      setItem: (_, value) => { raw = value; },
      removeItem: () => { raw = null; },
    },
    window: {
      addEventListener: (name, callback) => listeners.set(name, callback),
      removeEventListener: () => {},
      dispatchEvent: (event) => listeners.get(event.type)?.(),
    },
    useState: () => [[], (next) => { displayed = next; }],
    useCallback: (fn) => fn,
    useEffect: (fn) => fn(),
  });
  const hook = vm.runInContext(source + '\nuseBookmarks', context);
  const actions = hook();
  return {
    get entries() { return raw ? JSON.parse(raw) : []; },
    get displayed() { return JSON.parse(JSON.stringify(displayed)); },
    set entries(value) { raw = JSON.stringify(value); },
    reload: () => listeners.get('bookmarkUpdated')(),
    remove: actions.removeBookmark,
  };
}

const response = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const settle = () => new Promise((resolve) => setImmediate(resolve));

for (const [label, first] of [
  ['feature OFF', () => response(404, { error: 'Feature unavailable.' })],
  ['transport failure', () => { throw new Error('TEST_network'); }],
  ['server error', () => response(503, { error: 'Unavailable' })],
  ['untyped 404', () => response(404, { found: false })],
  ['typed but contradictory 404', () => response(404, { found: true, code: 'PAPER_UNAVAILABLE' })],
]) {
  test(`legacy bookmark survives ${label} and migrates after recovery`, async () => {
    let calls = 0;
    const app = harness([legacy], async () => ++calls === 1 ? first() : response(200, { found: true, paper: resolved }));
    await settle();
    assert.deepEqual(app.entries, [legacy]);
    assert.equal(app.displayed[0]._unavailable, true);
    await app.reload();
    assert.equal(app.entries[0]._v, 3);
    assert.equal(app.entries[0]._unavailable, false);
    assert.equal(app.entries[0].download_url, resolved.download_url);
  });
}

test('only typed definitive missing response marks a valid legacy bookmark unavailable', async () => {
  const app = harness([legacy], async () => response(404, { found: false, code: 'PAPER_UNAVAILABLE' }));
  await settle();
  assert.equal(app.entries[0]._v, 3);
  assert.equal(app.entries[0]._unavailable, true);
});

test('uppercase legacy UUID migrates when the resolver returns the requested spelling', async () => {
  const uppercase = id.toUpperCase();
  const app = harness([{ ...legacy, id: uppercase }], async () => response(200, { found: true, paper: { ...resolved, id: uppercase } }));
  await settle();
  assert.equal(app.entries[0].id, uppercase);
  assert.equal(app.entries[0]._v, 3);
  assert.equal(app.entries[0]._unavailable, false);
});

test('in-flight migration retains concurrent localStorage edits', async () => {
  let resolveFirst;
  let calls = 0;
  const wait = new Promise((resolve) => { resolveFirst = resolve; });
  const app = harness([legacy], async () => {
    calls++;
    if (calls === 1) return wait;
    return response(200, { found: true, paper: resolved });
  });
  const added = { _v: 3, id: 'TEST_new', subject_name: 'TEST concurrent' };
  app.entries = [legacy, added];
  resolveFirst(response(200, { found: true, paper: resolved }));
  await settle();
  await settle();
  assert.equal(calls, 2);
  assert.equal(app.entries.length, 2);
  assert.deepEqual(app.entries[1], added);
  assert.equal(app.entries[0]._v, 3);
});

test('removing a bookmark reads current storage while migration is pending', async () => {
  let resolveFetch;
  const wait = new Promise((resolve) => { resolveFetch = resolve; });
  const app = harness([legacy], () => wait);
  app.entries = [legacy, { _v: 3, id: 'TEST_new' }];
  app.remove(id);
  resolveFetch(response(200, { found: true, paper: resolved }));
  await settle();
  await settle();
  assert.deepEqual(app.entries, [{ _v: 3, id: 'TEST_new' }]);
});


test('v2 Private bookmark hydrates the real variant, ignoring the obsolete category', async () => {
  const entry = { ...legacy, _v: 2, _category: 'private', institution_code: 'TEST_I', offering_code: 'TEST_O' };
  const app = harness([entry], async url => {
    assert.match(url, /i=TEST_I&o=TEST_O/);
    assert.doesNotMatch(url, /category/);
    return response(200, { found: true, paper: { ...resolved, paper_variant: 'atkt' } });
  });
  await settle();
  assert.equal(app.entries[0]._v, 3);
  assert.equal(app.entries[0].paper_variant, 'atkt');
  assert.equal(app.entries[0].id, id);
  assert.equal(app.entries[0]._category, undefined);
});
