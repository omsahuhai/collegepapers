import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const live = 'inwwoxirmmmhtjpdeflm';
const legacy = 'osdqszlyyhetdnlargrn';
const development = 'abcdefghijklmnopqrst';
const script = path.resolve('.github/scripts/migrate-environment.py');
const first = '20261127062608';
const second = '20261127062619';
const fixturePassword = 'fixture-only-password-sentinel';
const digest = value => createHash('sha256').update(value.replace(/\s+/g, ' ').trim()).digest('hex');
const row = (version, sql = 'SELECT 1;') => ({ version, name: 'fixture', statements: [sql] });

function runFixture({ files = { [first]: 'SELECT 1;' }, ledger = [row(first)], mode = 'development', ref = development, approved = false, checkOnly = false, tables = 0, failure = false, baseline = {}, schema = {}, schemaBaseline } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-migration-offline-'));
  try {
    const bin = path.join(root, 'bin');
    fs.mkdirSync(bin);
    fs.mkdirSync(path.join(root, 'supabase', 'migrations'), { recursive: true });
    fs.mkdirSync(path.join(root, '.github', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, '.github', 'migration-baseline.json'), JSON.stringify({ migrations: baseline }));
    const head = ledger.length ? ledger.map(item => item.version).sort().at(-1) : '';
    fs.writeFileSync(path.join(root, '.github', 'schema-baseline.json'), JSON.stringify(schemaBaseline ?? {
      environments: { [mode]: { project_ref: ref, migration_head: head, sha256: digest('{}') } },
    }));
    fs.writeFileSync(path.join(root, '.github', 'scripts', 'schema-fingerprint.sql'), "SELECT jsonb_object_agg('fixture', 'fixture');");
    fs.writeFileSync(path.join(root, 'ledger.json'), JSON.stringify(ledger));
    for (const [version, sql] of Object.entries(files)) fs.writeFileSync(path.join(root, 'supabase', 'migrations', `${version}_fixture.sql`), sql);
    fs.writeFileSync(path.join(bin, 'psql'), `#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
sql=sys.stdin.read()
with open(os.environ['FIXTURE_QUERY_LOG'],'a') as log: log.write(sql+'\\n')
if os.environ.get('FIXTURE_FAIL') == 'true':
 print('fixture database error '+os.environ['PGPASSWORD'],file=sys.stderr)
 sys.exit(1)
if sql == 'SELECT 1;': print('1')
elif 'to_regclass' in sql: print('t')
elif 'json_agg' in sql: print(Path(os.environ['FIXTURE_LEDGER']).read_text())
elif 'jsonb_object_agg' in sql: print(os.environ['FIXTURE_SCHEMA'])
elif 'pg_tables' in sql: print(os.environ['FIXTURE_TABLES'])
else: raise Exception('Unexpected fake query')
`, { mode: 0o700 });
    fs.writeFileSync(path.join(bin, 'supabase'), `#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
folder=Path('supabase/migrations')
Path(os.environ['FIXTURE_CLI_LOG']).write_text(json.dumps({'args':sys.argv[1:],'password_in_environment':os.environ.get('SUPABASE_DB_PASSWORD'),'files':sorted(p.name for p in folder.glob('*.sql')),'contents':{p.name:p.read_text() for p in folder.glob('*.sql')}}))
`, { mode: 0o700 });
    const result = spawnSync('python3', [script], {
      cwd: root, encoding: 'utf8', timeout: 10000,
      env: {
        PATH: `${bin}:${process.env.PATH}`, HOME: root,
        DEPLOY_ENVIRONMENT: mode, SUPABASE_PROJECT_REF: ref,
        DATABASE_URL: `postgresql://postgres.${ref}:${fixturePassword}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`,
        APPROVE_MIGRATIONS: String(approved), MIGRATION_CHECK_ONLY: String(checkOnly),
        FIXTURE_LEDGER: path.join(root, 'ledger.json'), FIXTURE_QUERY_LOG: path.join(root, 'queries.log'),
        FIXTURE_CLI_LOG: path.join(root, 'cli.json'), FIXTURE_TABLES: String(tables), FIXTURE_FAIL: String(failure),
        FIXTURE_SCHEMA: JSON.stringify(schema),
      },
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    assert.equal(output.includes(fixturePassword), false, 'Connection secrets must never reach output');
    return {
      status: result.status, output,
      cli: fs.existsSync(path.join(root, 'cli.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'cli.json'), 'utf8')) : null,
      queried: fs.existsSync(path.join(root, 'queries.log')),
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('migration-free revisions perform read-only checks and skip CLI', () => {
  const result = runFixture();
  assert.equal(result.status, 0);
  assert.match(result.output, /Pending migrations: none/);
  assert.equal(result.cli, null);
});

test('production and legacy cannot be used as development targets', () => {
  for (const ref of [live, legacy]) {
    const result = runFixture({ ref });
    assert.equal(result.status, 1);
    assert.match(result.output, /Development project reference is unsafe/);
    assert.equal(result.queried, false);
    assert.equal(result.cli, null);
  }
});

test('production target mismatch fails before connecting', () => {
  const result = runFixture({ mode: 'production', ref: development });
  assert.equal(result.status, 1);
  assert.match(result.output, /Production project reference mismatch/);
  assert.equal(result.queried, false);
});

test('known hosted alias recognizes an applied migration without replay', () => {
  const result = runFixture({ files: { '20261209124504': 'SELECT 1;' }, ledger: [row('20261210120318')] });
  assert.equal(result.status, 0);
  assert.match(result.output, /Pending migrations: none/);
  assert.equal(result.cli, null);
});

test('editing applied SQL and unknown hosted versions block CLI', () => {
  for (const ledger of [[row(first, 'SELECT 2;')], [row('20261127062609')]]) {
    const result = runFixture({ ledger });
    assert.equal(result.status, 1);
    assert.match(result.output, /Applied migration content drift|Hosted migration is absent/);
    assert.equal(result.cli, null);
  }
});

test('historical migration gaps block automatic reconciliation', () => {
  const result = runFixture({ files: { [first]: 'SELECT 1;', [second]: 'SELECT 1;' }, ledger: [row(second)] });
  assert.equal(result.status, 1);
  assert.match(result.output, /Historical migration gap/);
  assert.equal(result.cli, null);
});

test('pending production migrations require explicit approval before CLI', () => {
  const result = runFixture({ mode: 'production', ref: live, files: { [first]: 'SELECT 1;', [second]: 'SELECT 2;' } });
  assert.equal(result.status, 1);
  assert.match(result.output, /require explicit workflow approval/);
  assert.equal(result.cli, null);
});

test('approved pending SQL uses passwordless CLI arguments and preserves applied history', () => {
  const result = runFixture({ mode: 'production', ref: live, approved: true, files: { [first]: 'SELECT 1;', [second]: 'SELECT 2;' } });
  assert.equal(result.status, 0);
  assert.equal(result.cli.password_in_environment, fixturePassword);
  assert.equal(result.cli.args.some(value => value.includes(fixturePassword)), false);
  assert.deepEqual(result.cli.files, [`${first}_fixture.sql`, `${second}_fixture.sql`]);
  assert.deepEqual(result.cli.args.slice(0, 2), ['db', 'push']);
});

test('read-only preflight lists pending SQL without applying it', () => {
  const result = runFixture({ checkOnly: true, files: { [first]: 'SELECT 1;', [second]: 'SELECT 2;' } });
  assert.equal(result.status, 0);
  assert.match(result.output, /20261127062619_fixture.sql/);
  assert.equal(result.cli, null);
});

test('populated targets without a ledger and database failures fail safely', () => {
  const populated = runFixture({ ledger: [], tables: 2 });
  assert.equal(populated.status, 1);
  assert.match(populated.output, /Refusing to bootstrap a populated database/);
  assert.equal(populated.cli, null);
  const failed = runFixture({ failure: true });
  assert.equal(failed.status, 1);
  assert.match(failed.output, /Database preflight failed/);
  assert.equal(failed.cli, null);
});


test('only exact reviewed historical checksum pairs can reconcile equivalent SQL', () => {
  const source = 'BEGIN; SELECT 1; COMMIT;';
  const hosted = 'SELECT 1;';
  const baseline = { [first]: { source_sha256: digest(source), production_sha256: digest(hosted) } };
  const accepted = runFixture({ files: { [first]: source }, ledger: [row(first, hosted)], baseline });
  assert.equal(accepted.status, 0);
  assert.equal(accepted.cli, null);
  const changedSource = runFixture({ files: { [first]: source + ' SELECT 2;' }, ledger: [row(first, hosted)], baseline });
  assert.equal(changedSource.status, 1);
  assert.match(changedSource.output, /Applied migration content drift/);
  assert.equal(changedSource.cli, null);
  const changedHosted = runFixture({ files: { [first]: source }, ledger: [row(first, hosted + ' SELECT 2;')], baseline });
  assert.equal(changedHosted.status, 1);
  assert.match(changedHosted.output, /Applied migration content drift/);
  assert.equal(changedHosted.cli, null);
});


test('out-of-band application schema drift blocks before the migration CLI', () => {
  const result = runFixture({ files: { [first]: 'SELECT 1;', [second]: 'SELECT 2;' }, schema: { unexpected_table: true } });
  assert.equal(result.status, 1);
  assert.match(result.output, /schema.*(drift|fingerprint|baseline)|(?:drift|fingerprint|baseline).*schema/i);
  assert.equal(result.cli, null);
});

test('schema baselines must match the approved project and current migration head', () => {
  for (const overrides of [{ project_ref: live }, { migration_head: second }]) {
    const baseline = { environments: { development: { project_ref: development, migration_head: first, sha256: digest('{}'), ...overrides } } };
    const result = runFixture({ schemaBaseline: baseline });
    assert.equal(result.status, 1);
    assert.match(result.output, /schema.*(baseline|project|head)|(?:baseline|project|head).*schema/i);
    assert.equal(result.cli, null);
  }
});

test('CLI serialization without a terminal semicolon recognizes applied SQL', () => {
  const result = runFixture({ files: { [first]: 'SELECT 1;\n' }, ledger: [row(first, 'SELECT 1')] });
  assert.equal(result.status, 0);
  assert.match(result.output, /Pending migrations: none/);
  assert.equal(result.cli, null);
});

test('CLI multi-statement arrays retain statement boundaries without replay or hidden edits', () => {
  const files = { [first]: 'SELECT 1;\nSELECT 2;\n' };
  const ledger = [{ version: first, name: 'fixture', statements: ['SELECT 1', 'SELECT 2'] }];
  const applied = runFixture({ files, ledger });
  assert.equal(applied.status, 0);
  assert.match(applied.output, /Pending migrations: none/);
  assert.equal(applied.cli, null);
  const drift = runFixture({ files, ledger: [{ ...ledger[0], statements: ['SELECT 1', 'SELECT 3'] }] });
  assert.equal(drift.status, 1);
  assert.match(drift.output, /Applied migration content drift/);
  assert.equal(drift.cli, null);
});

test('pending apply reconstructs hosted statement boundaries as actual SQL newlines', () => {
  const result = runFixture({
    mode: 'production', ref: live, approved: true,
    files: { [first]: 'SELECT 1;\nSELECT 2;\n', [second]: 'SELECT 3;\n' },
    ledger: [{ version: first, name: 'fixture', statements: ['SELECT 1', 'SELECT 2'] }],
  });
  assert.equal(result.status, 0);
  assert.equal(result.cli.contents[`${first}_fixture.sql`], 'SELECT 1;\nSELECT 2;\n');
  assert.equal(result.cli.contents[`${second}_fixture.sql`], 'SELECT 3;\n');
});
