import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

let state;
globalThis.featureFlagTest = { get state() { return state; } };

const stubs = {
  'server-only': '',
  'next/server': `export class NextResponse extends Response { static json(data, options = {}) { return new Response(JSON.stringify(data), { ...options, headers: { 'content-type': 'application/json', ...options.headers } }); } }`,
  'lib/supabase.js': `export const supabase = { from(name) { return globalThis.featureFlagTest.state.from(name); }, rpc(...args) { return globalThis.featureFlagTest.state.rpc(...args); } };`,
  'lib/admin/session.js': `export async function requireApiAdminSession(request, options) { const s = globalThis.featureFlagTest.state; s.sessionOptions = options; return s.session; }`,
  'lib/data/papers.js': `export async function listVisiblePapersForStudent() { globalThis.featureFlagTest.state.paperCalls++; return { papers: [] }; }`,
  'lib/ai/assistant.js': `export const VISITOR_COOKIE_NAME = 'test'; export async function answerAssistantQuestion() { globalThis.featureFlagTest.state.assistantCalls++; return { status: 200, body: { ok: true } }; }`,
  'lib/ai/pause-state.js': `export function isAiPaused() { return globalThis.featureFlagTest.state.paused; }`,
  'lib/validation.js': `export function getClientIp() { return '127.0.0.1'; }`,
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabase.js' && context.parentURL.endsWith('/lib/feature-flags.js')) {
      return { url: 'data:text/javascript,' + encodeURIComponent(stubs['lib/supabase.js']), shortCircuit: true };
    }
    const key = Object.keys(stubs).find((name) => specifier === name || specifier.endsWith('/' + name) || (name === 'lib/supabase.js' && specifier.endsWith('/lib/supabase')));
    if (key) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[key]), shortCircuit: true };
    if (specifier.startsWith('@/')) return nextResolve(new URL('../../' + specifier.slice(2), import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});

const { readFeatureFlags, featureGate } = await import('../../lib/feature-flags.js');
const { requireFeatures } = await import('../../lib/feature-gate-response.js');
const admin = await import('../../app/api/admin/feature-flags/route.js');
const routes = [
  { name: 'list', module: await import('../../app/api/papers/list/route.js'), method: 'GET', flags: ['previous_year_papers'] },
  { name: 'saved paper', module: await import('../../app/api/papers/by-id/route.js'), method: 'GET', flags: ['previous_year_papers'] },
  { name: 'download', module: await import('../../app/api/download/route.js'), method: 'GET', flags: ['previous_year_papers'] },
  { name: 'analysis', module: await import('../../app/api/ai/paper-analysis/route.js'), method: 'GET', flags: ['previous_year_papers', 'ai_paper_intelligence'] },
  { name: 'strategy', module: await import('../../app/api/ai/pass-strategy/route.js'), method: 'POST', flags: ['previous_year_papers', 'pass_strategy'] },
  { name: 'assistant', module: await import('../../app/api/ai/assistant/route.js'), method: 'POST', flags: ['previous_year_papers', 'ai_student_assistant'] },
];

function setup(overrides = {}) {
  state = {
    flags: { previous_year_papers: 'true', ai_paper_intelligence: 'true', pass_strategy: 'true', ai_student_assistant: 'false', experimental_features: 'false' },
    queries: [], rpcCalls: [], paperCalls: 0, assistantCalls: 0, paused: false,
    session: { userId: 'TEST_admin' }, ...overrides,
    from(name) {
      this.queries.push(name);
      if (name === 'papers' && this.paperLookup) {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => this.paperLookup }) }) };
      }
      if (name !== 'app_settings') throw new Error('Unexpected data access: ' + name);
      return { select: () => ({ in: async (_, keys) => ({ data: keys.filter((key) => Object.hasOwn(this.flags, key.slice(13))).map((key) => ({ key, value: this.flags[key.slice(13)] })), error: this.readError || null }) }) };
    },
    async rpc(name, payload) { this.rpcCalls.push({ name, payload }); return this.rpcResult || { data: payload.p_enabled, error: null }; },
  };
}

function request(body = {}) {
  return { url: 'https://example.test/api?category=regular', json: async () => body, cookies: { get: () => null } };
}

test('flags use exact persisted booleans and fail closed on missing, malformed and read errors', async () => {
  setup();
  assert.deepEqual(await readFeatureFlags(), { previous_year_papers: true, ai_paper_intelligence: true, pass_strategy: true, ai_student_assistant: false, experimental_features: false });
  assert.equal(await featureGate(['previous_year_papers', 'ai_student_assistant']), 'disabled');
  assert.equal(await featureGate(['unknown']), 'unavailable');
  state.flags.previous_year_papers = 'TRUE';
  assert.equal(await featureGate(['previous_year_papers']), 'unavailable');
  delete state.flags.previous_year_papers;
  assert.equal(await featureGate(['previous_year_papers']), 'unavailable');
  state.readError = { message: 'TEST failure' };
  assert.equal(await featureGate(['ai_paper_intelligence']), 'unavailable');
});

test('feature gate responses are private and distinguish disabled from unavailable', async () => {
  setup();
  let response = await requireFeatures(['ai_student_assistant']);
  assert.equal(response.status, 404);
  assert.match(response.headers.get('cache-control'), /no-store/);
  state.readError = { message: 'TEST failure' };
  response = await requireFeatures(['ai_student_assistant']);
  assert.equal(response.status, 503);
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('optional intelligence failure hides AI while required papers setting stays strict', async () => {
  setup();
  for (const invalid of ['TRUE', undefined]) {
    if (invalid === undefined) delete state.flags.ai_paper_intelligence;
    else state.flags.ai_paper_intelligence = invalid;
    assert.deepEqual(await readFeatureFlags(['previous_year_papers', 'ai_paper_intelligence'], { optionalKeys: ['ai_paper_intelligence'] }), {
      previous_year_papers: true, ai_paper_intelligence: false,
    });
  }
  state.flags.previous_year_papers = 'invalid';
  await assert.rejects(readFeatureFlags(['previous_year_papers', 'ai_paper_intelligence'], { optionalKeys: ['ai_paper_intelligence'] }), /unavailable/);
  delete state.flags.previous_year_papers;
  await assert.rejects(readFeatureFlags(['previous_year_papers', 'ai_paper_intelligence'], { optionalKeys: ['ai_paper_intelligence'] }), /unavailable/);
});

for (const route of routes) {
  test(`${route.name} denies each disabled prerequisite before data access`, async () => {
    for (const key of route.flags) {
      setup();
      for (const flag of route.flags) state.flags[flag] = 'true';
      state.flags[key] = 'false';
      const response = await route.module[route.method](request());
      assert.equal(response.status, 404, key);
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.deepEqual(state.queries, ['app_settings']);
      assert.equal(state.rpcCalls.length, 0);
      assert.equal(state.paperCalls, 0);
      assert.equal(state.assistantCalls, 0);
    }
    setup({ readError: { message: 'TEST unavailable' } });
    const response = await route.module[route.method](request());
    assert.equal(response.status, 503);
    assert.equal(state.rpcCalls.length, 0);
    assert.equal(state.paperCalls, 0);
    assert.equal(state.assistantCalls, 0);
  });
}

test('enabled paper listing reaches the existing data path', async () => {
  setup();
  const response = await routes[0].module.GET(request());
  assert.equal(response.status, 200);
  assert.equal(state.paperCalls, 1);
});

test('enabled paper, download and AI routes reach their existing request validation', async () => {
  for (const route of routes.slice(1, 5)) {
    setup();
    const response = await route.module[route.method](request());
    assert.equal(response.status, 400, route.name);
  }
});

test('saved-paper resolver distinguishes a missing paper from backend errors', async () => {
  const validRequest = { url: 'https://example.test/api/papers/by-id?id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
  setup({ paperLookup: { data: null, error: null } });
  let result = await routes[1].module.GET(validRequest);
  assert.equal(result.status, 404);
  assert.equal((await result.json()).code, 'PAPER_UNAVAILABLE');
  setup({ paperLookup: { data: null, error: { message: 'TEST failure' } } });
  result = await routes[1].module.GET(validRequest);
  assert.equal(result.status, 503);
  assert.equal((await result.json()).code, undefined);
});

test('saved-paper resolver retains uppercase UUID spelling in the response', async () => {
  const upperId = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
  setup({ paperLookup: { data: {
    is_published: true,
    conducting_institution_id: 'TEST_institution',
    conducting_institution: { is_active: true, code: 'TEST_I' },
  }, error: null } });
  state.rpcResult = { data: true, error: null };
  const result = await routes[1].module.GET({ url: `https://example.test/api/papers/by-id?id=${upperId}` });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).paper.id, upperId);
});

test('assistant flag respects the independent AI pause', async () => {
  setup({ paused: true });
  state.flags.ai_student_assistant = 'true';
  const response = await routes[5].module.POST(request());
  assert.equal(response.status, 503);
  assert.equal(state.assistantCalls, 0);
});

test('admin flag API requires fresh super-admin auth and validates a strict payload', async () => {
  setup();
  const badBodies = [null, [], {}, { key: 'retention_days', enabled: true }, { key: 'previous_year_papers', enabled: 'false' }, { key: 'previous_year_papers', enabled: true, actor: 'TEST_attacker' }];
  for (const body of badBodies) assert.equal((await admin.PATCH(request(body))).status, 400);
  assert.deepEqual(state.sessionOptions, { allowedRoles: ['super_admin'], fresh: true });
  assert.equal(state.rpcCalls.length, 0);
  let response = await admin.PATCH(request({ key: 'previous_year_papers', enabled: false }));
  assert.equal(response.status, 200);
  assert.deepEqual(state.rpcCalls, [{ name: 'set_feature_flag', payload: { p_actor_id: 'TEST_admin', p_key: 'previous_year_papers', p_enabled: false } }]);
  assert.match(response.headers.get('cache-control'), /no-store/);
  state.rpcResult = { error: { code: 'P0403' } };
  response = await admin.PATCH(request({ key: 'previous_year_papers', enabled: true }));
  assert.equal(response.status, 403);
  state.rpcResult = { error: { code: '42501' } };
  assert.equal((await admin.PATCH(request({ key: 'previous_year_papers', enabled: true }))).status, 503);
  state.rpcResult = { error: { code: 'TEST_failure' } };
  assert.equal((await admin.PATCH(request({ key: 'previous_year_papers', enabled: true }))).status, 503);
  state.session = { error: new Response(null, { status: 403 }) };
  assert.equal((await admin.GET(request())).status, 403);
});
