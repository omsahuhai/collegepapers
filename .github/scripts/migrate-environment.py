#!/usr/bin/env python3
"""Validate the approved project and ledger, then apply only pending SQL with the CLI."""
import json
import hashlib
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import unquote, urlsplit, urlunsplit

LIVE = 'inwwoxirmmmhtjpdeflm'
LEGACY = 'osdqszlyyhetdnlargrn'
ALIASES = dict(zip(
    ['20261105000100', '20261105000200', '20261105000300', '20261105000400', '20261105000500', '20261209124504', '20261209180000'],
    ['20261104210730', '20261104210749', '20261104210821', '20261105133300', '20261105133730', '20261210120318', '20261210120339']))


def normalize(sql):
    return re.sub(r'\s+', ' ', sql).strip()


def main():
    mode = os.environ['DEPLOY_ENVIRONMENT']
    ref = os.environ['SUPABASE_PROJECT_REF']
    prepare_main_atkt = os.environ.get('PREPARE_MAIN_ATKT') == 'true'
    if prepare_main_atkt and (mode != 'production' or os.environ.get('APPROVE_MIGRATIONS') != 'true' or os.environ.get('MIGRATION_CHECK_ONLY') == 'true'):
        raise ValueError('Main/ATKT preparation requires explicit production migration approval')
    if mode not in ('development', 'production'):
        raise ValueError('Unknown deployment environment')
    if mode == 'production' and ref != LIVE:
        raise ValueError('Production project reference mismatch')
    if mode == 'development' and (ref in (LIVE, LEGACY) or not re.fullmatch(r'[a-z]{20}', ref)):
        raise ValueError('Development project reference is unsafe')
    url = urlsplit(os.environ['DATABASE_URL'])
    expected_user = 'postgres.' + ref
    direct = url.hostname == 'db.' + ref + '.supabase.co' and url.username == 'postgres'
    pooled = bool(url.hostname and url.hostname.endswith('.pooler.supabase.com') and unquote(url.username or '') == expected_user and url.port == 5432)
    if not (direct or pooled) or url.path != '/postgres' or not url.password or url.fragment:
        raise ValueError('Use the approved project direct or session-pooler PostgreSQL URL')
    password = unquote(url.password)
    env = {**os.environ, 'PGPASSWORD': password, 'PGSSLMODE': 'require', 'PGCONNECT_TIMEOUT': '15', 'SUPABASE_DB_PASSWORD': password}
    args = ['psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-h', url.hostname, '-p', str(url.port or 5432), '-U', unquote(url.username), '-d', 'postgres']

    def query(sql):
        result = subprocess.run(args, input=sql, text=True, capture_output=True, env=env)
        if result.returncode:
            raise RuntimeError('Database preflight failed; inspect project connectivity and privileges')
        return result.stdout.strip()

    query('SELECT 1;')
    exists = query("SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL;") == 't'
    ledger = json.loads(query("SELECT coalesce(json_agg(row_to_json(m)), '[]') FROM (SELECT version,name,statements FROM supabase_migrations.schema_migrations ORDER BY version) m;")) if exists else []
    files = sorted(Path('supabase/migrations').glob('*.sql'))
    mapped = {f.name.split('_')[0]: f for f in files}
    for canonical, hosted in ALIASES.items():
        if canonical in mapped:
            mapped[hosted] = mapped[canonical]
    known = {row['version'] for row in ledger}
    baseline = json.loads(Path('.github/migration-baseline.json').read_text())['migrations']
    digest = lambda value: hashlib.sha256(normalize(value).encode()).hexdigest()
    for row in ledger:
        source = mapped.get(row['version'])
        if source is None:
            raise ValueError('Hosted migration is absent from the reviewed repository: ' + row['version'])
        # Pre-reset prototypes are historical evidence. Preserve their exact hosted
        # statements in the temporary CLI history; never execute them on a target.
        if source.name.split('_')[0] > '20261127062558':
            hosted = ';\n'.join(row.get('statements') or [])
            reviewed = source.read_text()
            if normalize(hosted).rstrip(';').strip() != normalize(reviewed).rstrip(';').strip():
                historical = baseline.get(source.name.split('_')[0], {})
                if (digest(reviewed) != historical.get('source_sha256') or
                        digest(hosted) != historical.get('production_sha256')):
                    raise ValueError('Applied migration content drift: ' + row['version'])
    if ledger:
        schema_baseline = json.loads(Path('.github/schema-baseline.json').read_text())['environments'][mode]
        if mode == 'production' and max(known) == schema_baseline.get('prepared_main_atkt', {}).get('migration_head'):
            schema_baseline = {**schema_baseline, **schema_baseline['prepared_main_atkt']}
        if schema_baseline['project_ref'] != ref or schema_baseline['migration_head'] != max(known):
            raise ValueError('Application schema baseline requires review for this project and migration head')
        schema_sql = Path('.github/scripts/schema-fingerprint.sql').read_text()
        definition = json.loads(query(schema_sql))
        schema_digest = hashlib.sha256(json.dumps(definition, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        if schema_digest != schema_baseline['sha256']:
            raise ValueError('Out-of-band application schema drift requires review before deployment')
        print('Application schema fingerprint matches the reviewed baseline.')
    pending = [f for f in files if f.name.split('_')[0] > '20261127062558'
               and f.name.split('_')[0] not in known
               and ALIASES.get(f.name.split('_')[0], f.name.split('_')[0]) not in known]
    pending.sort()
    if not ledger:
        tables = query("SELECT count(*) FROM pg_tables WHERE schemaname='public';")
        if tables != '0':
            raise ValueError('Refusing to bootstrap a populated database without a reconciled ledger')
        if mode == 'production':
            raise ValueError('Production requires its existing, verified migration ledger')
    elif any(f.name.split('_')[0] < max(known) for f in pending):
        raise ValueError('Historical migration gap requires explicit reconciliation')
    print('Pending migrations: ' + (', '.join(f.name for f in pending) or 'none'))
    with open(os.environ.get('GITHUB_STEP_SUMMARY', os.devnull), 'a') as summary:
        summary.write('\nPending ' + mode + ' migrations\n\n' + ('\n'.join('- ' + f.name for f in pending) or 'None. Database apply skipped.') + '\n')
    variant_versions = {'20261220072908', '20261220075330'}
    pending_versions = {f.name.split('_')[0] for f in pending}
    if mode == 'production' and pending_versions & variant_versions and not prepare_main_atkt and os.environ.get('MIGRATION_CHECK_ONLY') != 'true':
        raise ValueError('Main/ATKT migrations require the explicit preparation release path')
    if prepare_main_atkt and pending_versions - variant_versions:
        raise ValueError('Unexpected SQL in Main/ATKT preparation')

    def verify_and_backfill():
        expected = json.loads(Path('.github/schema-baseline.json').read_text())['environments']['production']['prepared_main_atkt']
        definition = json.loads(query(Path('.github/scripts/schema-fingerprint.sql').read_text()))
        actual = hashlib.sha256(json.dumps(definition, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        if actual != expected['sha256']:
            raise ValueError('Prepared production schema differs from reviewed Development schema')
        query(Path('.github/scripts/production-main-atkt-backfill.sql').read_text())
        print('Production Main/ATKT paper inventory verified and classified.')
    if not pending or os.environ.get('MIGRATION_CHECK_ONLY') == 'true':
        if prepare_main_atkt:
            verify_and_backfill()
        return
    if mode == 'production' and os.environ.get('APPROVE_MIGRATIONS') != 'true':
        raise ValueError('Pending production migrations require explicit workflow approval input')
    with tempfile.TemporaryDirectory(prefix='collegepapers-migration-') as temp:
        folder = Path(temp) / 'supabase' / 'migrations'
        folder.mkdir(parents=True)
        for row in ledger:
            (folder / (row['version'] + '_' + row['name'] + '.sql')).write_text(';\n'.join(row.get('statements') or []) + ';\n')
        for f in pending:
            (folder / f.name).write_text(f.read_text())
        # Password is inherited through SUPABASE_DB_PASSWORD, never a process arg.
        passwordless = urlunsplit((url.scheme, unquote(url.username) + '@' + url.hostname + ':' + str(url.port or 5432), '/postgres', 'sslmode=require', ''))
        result = subprocess.run(['supabase', 'db', 'push', '--db-url', passwordless, '--yes'], cwd=temp, env=env, capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError('Supabase CLI migration failed. Review the listed SQL and database ledger before retrying.')
        print('Approved migrations applied with Supabase CLI.')
        definition = json.loads(query(Path('.github/scripts/schema-fingerprint.sql').read_text()))
        schema_digest = hashlib.sha256(json.dumps(definition, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        print('Applied application schema SHA256: ' + schema_digest)
        print('Review and update this environment schema baseline before the next deployment.')
    if prepare_main_atkt:
        verify_and_backfill()


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Exceptions above contain identifiers only, never connection strings.
        print(str(error))
        raise SystemExit(1)
