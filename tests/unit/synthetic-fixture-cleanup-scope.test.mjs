import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeDeleteManifest, cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';

const developmentRef = 'abcdefghijklmnopqrst';
const developmentUrl = `https://${developmentRef}.supabase.co`;
const protectedRefs = ['inwwoxirmmmhtjpdeflm', 'osdqszlyyhetdnlargrn'];

function developmentEnvironment(t, overrides = {}) {
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: developmentUrl,
    COLLEGEPAPERS_DEV_SUPABASE_REF: developmentRef,
    NEXT_PUBLIC_V2_SUPABASE_URL: undefined,
    ...overrides,
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function splitClauses(value) {
  let depth = 0;
  let start = 0;
  const clauses = [];
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '(') depth += 1;
    if (value[index] === ')') depth -= 1;
    if (value[index] === ',' && depth === 0) {
      clauses.push(value.slice(start, index));
      start = index + 1;
    }
  }
  return [...clauses, value.slice(start)];
}

function matches(row, clause) {
  const membership = /^(\w+)\.in\.\((.*)\)$/.exec(clause);
  if (membership) return membership[2].split(',').includes(String(row[membership[1]]));
  const pattern = /^(\w+)\.ilike\.(.*)$/.exec(clause);
  assert.ok(pattern, `Unsupported mock filter: ${clause}`);
  const expression = pattern[2]
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.');
  return new RegExp(`^${expression}$`, 'i').test(String(row[pattern[1]] || ''));
}

function fixtures(supabaseUrl = developmentUrl) {
  const tables = {
    institutions: [], academic_programs: [], academic_schemes: [], papers: [],
    admin_roles: [], institution_course_offerings: [], profiles: [],
  };
  const users = [];
  for (const prefix of ['run', 'demo']) {
    tables.institutions.push({ id: `${prefix}-institution`, name: `TEST_${prefix}`, code: `test-${prefix}` });
    tables.academic_programs.push({ id: `${prefix}-program`, name: `TEST_${prefix}`, code: `test-${prefix}` });
    tables.academic_schemes.push({ id: `${prefix}-scheme`, name: `TEST_${prefix}`, code: `test-${prefix}`, authority_institution_id: `${prefix}-institution`, academic_program_id: `${prefix}-program` });
    tables.papers.push({ id: `${prefix}-paper`, original_filename: `TEST_${prefix}.pdf`, storage_path: `test-papers/${prefix}.pdf`, conducting_institution_id: `${prefix}-institution` });
    tables.institution_course_offerings.push({ id: `${prefix}-offering`, institution_id: `${prefix}-institution`, academic_program_id: `${prefix}-program` });
    tables.admin_roles.push({ id: `${prefix}-role`, user_id: `${prefix}-user`, institution_id: `${prefix}-institution`, role: 'institution_admin' });
    tables.profiles.push({ id: `${prefix}-user` });
    users.push({ id: `${prefix}-user`, email: `test_admin_${prefix}@example.test` });
  }
  const removedStorage = [];
  const deletions = [];
  const remoteCalls = [];
  class Query {
    constructor(table) { this.table = table; this.predicates = []; this.removing = false; }
    select() { return this; }
    delete() { this.removing = true; return this; }
    or(value) {
      const clauses = splitClauses(value);
      this.predicates.push(row => clauses.some(clause => matches(row, clause)));
      return this;
    }
    in(column, values) { this.predicates.push(row => values.includes(row[column])); return this; }
    eq(column, value) { this.predicates.push(row => row[column] === value); return this; }
    then(resolve, reject) {
      try {
        assert.ok(this.predicates.length, 'Cleanup queries must always be scoped');
        const rows = (tables[this.table] || []).filter(row => this.predicates.every(predicate => predicate(row)));
        if (this.removing) {
          deletions.push({ table: this.table, ids: rows.map(row => row.id) });
          tables[this.table] = (tables[this.table] || []).filter(row => !rows.includes(row));
        }
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      } catch (error) { return Promise.reject(error).then(resolve, reject); }
    }
  }
  const client = {
    supabaseUrl,
    from: table => { remoteCalls.push(`query:${table}`); return new Query(table); },
    storage: { from: bucket => ({ remove: async paths => { removedStorage.push({ bucket, paths }); return { error: null }; } }) },
    auth: { admin: {
      listUsers: async () => { remoteCalls.push('auth:listUsers'); return { data: { users: [...users] } }; },
      getUserById: async id => { remoteCalls.push(`auth:getUserById:${id}`); return { data: { user: users.find(user => user.id === id) || null }, error: null }; },
      deleteUser: async id => { const index = users.findIndex(user => user.id === id); if (index >= 0) users.splice(index, 1); return { error: null }; },
    } },
  };
  return { client, tables, users, removedStorage, deletions, remoteCalls };
}

test('exact-root cleanup preserves unrelated persistent TEST_ demo schemes, papers and users', async t => {
  developmentEnvironment(t);
  const fixture = fixtures();
  await cleanupVerifiedTestFixtures(fixture.client, {
    discoverByTestPrefixes: false,
    institutionIds: ['run-institution'], programIds: ['run-program'], userIds: ['run-user'],
  });
  for (const [table, name] of [['institutions', 'institution'], ['academic_programs', 'program'], ['academic_schemes', 'scheme'], ['papers', 'paper'], ['institution_course_offerings', 'offering'], ['admin_roles', 'role']]) {
    assert.deepEqual(fixture.tables[table].map(row => row.id), [`demo-${name}`], table);
  }
  assert.deepEqual(fixture.users.map(user => user.id), ['demo-user']);
  assert.equal(fixture.remoteCalls.includes('auth:listUsers'), false);
  assert.ok(fixture.remoteCalls.includes('auth:getUserById:run-user'));
  assert.deepEqual(fixture.removedStorage, [{ bucket: 'papers', paths: ['test-papers/run.pdf'] }]);
});

test('exact scheme, paper and user IDs work without discovering same-prefix fixtures', async t => {
  developmentEnvironment(t);
  const fixture = fixtures();
  await cleanupVerifiedTestFixtures(fixture.client, {
    discoverByTestPrefixes: false,
    schemeIds: ['run-scheme'], paperIds: ['run-paper'], userIds: ['run-user'],
  });
  assert.deepEqual(fixture.tables.academic_schemes.map(row => row.id), ['demo-scheme']);
  assert.deepEqual(fixture.tables.papers.map(row => row.id), ['demo-paper']);
  assert.deepEqual(fixture.users.map(user => user.id), ['demo-user']);
  assert.equal(fixture.tables.institutions.length, 2);
  assert.equal(fixture.tables.academic_programs.length, 2);
  assert.deepEqual(fixture.removedStorage, [{ bucket: 'papers', paths: ['test-papers/run.pdf'] }]);
});

test('exact cleanup with empty scope preserves every fixture and storage object', async t => {
  developmentEnvironment(t);
  const fixture = fixtures();
  await cleanupVerifiedTestFixtures(fixture.client, { discoverByTestPrefixes: false });
  assert.equal(fixture.tables.academic_schemes.length, 2);
  assert.equal(fixture.tables.papers.length, 2);
  assert.equal(fixture.users.length, 2);
  assert.deepEqual(fixture.removedStorage, []);
  assert.deepEqual(fixture.deletions, []);
});

test('default and explicit legacy discovery retain prefix-based cleanup behavior', async t => {
  developmentEnvironment(t);
  for (const options of [{}, { discoverByTestPrefixes: true }]) {
    const fixture = fixtures();
    await cleanupVerifiedTestFixtures(fixture.client, options);
    assert.deepEqual(fixture.tables.institutions, []);
    assert.deepEqual(fixture.tables.academic_schemes, []);
    assert.deepEqual(fixture.tables.papers, []);
    assert.deepEqual(fixture.users, []);
    assert.deepEqual(fixture.removedStorage, [{ bucket: 'papers', paths: ['test-papers/run.pdf', 'test-papers/demo.pdf'] }]);
  }
});

test('proven TEST_ rows cannot authorize a manifest against either real-data project', () => {
  for (const ref of protectedRefs) {
    assert.throws(() => assertSafeDeleteManifest({
      supabaseUrl: `https://${ref}.supabase.co`,
      institutions: [{ id: 'run-institution', name: 'TEST_run' }],
    }), /SAFE CLEANUP ABORTED/);
  }
  assert.equal(assertSafeDeleteManifest({ institutions: [{ id: 'run-institution', name: 'TEST_run' }] }), true);
});

test('real-data clients are rejected before any query even when environment names isolated dev', async t => {
  developmentEnvironment(t);
  for (const ref of protectedRefs) {
    const fixture = fixtures(`https://${ref}.supabase.co`);
    await assert.rejects(cleanupVerifiedTestFixtures(fixture.client), /SAFE CLEANUP ABORTED/);
    assert.deepEqual(fixture.remoteCalls, []);
    assert.deepEqual(fixture.deletions, []);
  }
});

test('isolated dev client cannot hide a protected configured project', async t => {
  for (const ref of protectedRefs) {
    await t.test(ref, async subtest => {
      developmentEnvironment(subtest, { NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co` });
      const fixture = fixtures();
      await assert.rejects(cleanupVerifiedTestFixtures(fixture.client), /SAFE CLEANUP ABORTED/);
      assert.deepEqual(fixture.remoteCalls, []);
    });
  }
});

test('missing or mismatched client and expected development configuration fail before queries', async t => {
  const cases = [
    { COLLEGEPAPERS_DEV_SUPABASE_REF: undefined },
    { COLLEGEPAPERS_DEV_SUPABASE_REF: 'differentdevelopment' },
    { NEXT_PUBLIC_SUPABASE_URL: undefined },
    { NEXT_PUBLIC_SUPABASE_URL: 'https://differentdevelopment.supabase.co' },
    { NEXT_PUBLIC_V2_SUPABASE_URL: `https://${protectedRefs[0]}.supabase.co` },
  ];
  for (let index = 0; index < cases.length; index += 1) {
    await t.test(`configuration ${index + 1}`, async subtest => {
      developmentEnvironment(subtest, cases[index]);
      const fixture = fixtures();
      await assert.rejects(cleanupVerifiedTestFixtures(fixture.client), /SAFE CLEANUP ABORTED/);
      assert.deepEqual(fixture.remoteCalls, []);
    });
  }
  await t.test('missing actual client URL', async subtest => {
    developmentEnvironment(subtest);
    const fixture = fixtures();
    delete fixture.client.supabaseUrl;
    await assert.rejects(cleanupVerifiedTestFixtures(fixture.client), /SAFE CLEANUP ABORTED/);
    assert.deepEqual(fixture.remoteCalls, []);
  });
});
