#!/usr/bin/env bash
set -euo pipefail

# Every modification and test runs in an ephemeral archive checkout. The only
# database and Storage URLs permitted by the guard are local CLI defaults.
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_OS:-}" = Linux
fixture_root="$(mktemp -d "${RUNNER_TEMP:?}/collegepapers-v2-fixture.XXXXXX")"
git archive HEAD | tar -x -C "$fixture_root"
cd "$fixture_root"

# Install a clean V2 schema, excluding the historical prototype migrations and
# their destructive reset, which are irrelevant to an empty local database.
mkdir -p /tmp/cp-v2-fixture-migrations
for migration in supabase/migrations/*.sql; do
  version="${migration##*/}"
  if [[ "$version" > "20261127062607" ]]; then
    cp "$migration" /tmp/cp-v2-fixture-migrations/
  fi
done
rm -rf supabase/migrations
supabase init --force
mkdir -p supabase/migrations
cp /tmp/cp-v2-fixture-migrations/*.sql supabase/migrations/
if ! supabase start --exclude studio,imgproxy,mailpit,edge-runtime,logflare,vector,supavisor >"$fixture_root/fixture-bootstrap.log" 2>&1; then
  grep -E 'Applying migration|ERROR|failed|permission denied' "$fixture_root/fixture-bootstrap.log" | tail -30
  exit 1
fi
grep 'Applying migration' "$fixture_root/fixture-bootstrap.log"

# The CLI reports only disposable local keys in this environment. Never echo.
eval "$(supabase status -o env)"
test "$API_URL" = "http://127.0.0.1:54321"
test -n "$ANON_KEY"
test -n "$SERVICE_ROLE_KEY"
export NEXT_PUBLIC_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY"
export SUPABASE_SECRET_KEY="$SERVICE_ROLE_KEY"
export NEXT_PUBLIC_COLLEGEPAPERS_ENV=production
export NEXT_PUBLIC_V2_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY"
export V2_SUPABASE_SECRET_KEY="$SERVICE_ROLE_KEY"
export AI_PROCESSING_ENABLED=false
export NEXT_TELEMETRY_DISABLED=1

# Pin the database URL independently before any SQL, and create only the
# private test bucket. No Vault worker URL or credentials are seeded.
test "$DB_URL" = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('papers','papers',false,52428800,ARRAY['application/pdf']) on conflict (id) do nothing;"

# Existing scripts only allow the hosted staging ref. In this temporary copy
# replace that resolver with one that accepts the exact local fixture only and
# rejects every other destination. Adapt assertions to the requested AI pause.
python3 - <<'PY'
from pathlib import Path
guard = Path('scripts/assert-dev-env.mjs')
source = guard.read_text()
start = source.index('export function deriveSupabaseRef(url) {')
end = source.index('\nexport function readEnvUrlFromFile', start)
source = source[:start] + """export function deriveSupabaseRef(url) {
  return url === 'http://127.0.0.1:54321' ? DEV_REF : null;
}
""" + source[end:]
guard.write_text(source)
test = Path('scripts/test-task-8-4.mjs')
source = test.read_text()
old = "assert.equal(singleSchemeRes.aiJob?.enqueued, true, 'Published paper should enqueue AI job');"
new = "assert.equal(singleSchemeRes.aiJob?.enqueued, false); assert.equal(singleSchemeRes.aiJob?.paused, true);"
assert old in source
source = source.replace(old, new)
anchor = "assert.equal(singleSchemeRes.aiJob?.enqueued, false); assert.equal(singleSchemeRes.aiJob?.paused, true);"
student_checks = """
    const paperId = singleSchemeRes.paper.id;
    const downloadQuery = new URLSearchParams({id: paperId, institution: instA.id, category: 'regular'});
    const download = await fetch(`${BASE_URL}/api/download?${downloadQuery}`, {redirect: 'manual'});
    assert.equal(download.status, 302, 'Eligible student receives signed download');
    const signed = new URL(download.headers.get('location'));
    assert.equal(signed.hostname, '127.0.0.1', 'Fixture downloads stay on localhost');
    const pdf = await fetch(signed);
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    downloadQuery.set('category', 'private');
    assert.equal((await fetch(`${BASE_URL}/api/download?${downloadQuery}`, {redirect: 'manual'})).status, 404);
    const resolved = await fetch(`${BASE_URL}/api/papers/by-id?id=${paperId}&student_category=regular`);
    assert.equal(resolved.status, 200, 'Saved-paper resolver finds the eligible paper');
    assert.equal((await resolved.json()).paper.id, paperId);
    assert.equal((await fetch(`${BASE_URL}/api/papers/by-id?id=${paperId}&student_category=private`)).status, 404);
    console.log('  ✓ Student download, PDF bytes, eligibility denial and bookmark resolver verified.');
"""
assert anchor in source
source = source.replace(anchor, anchor + '\n' + student_checks)
old = "assert.equal(unpubJson.ai_job_cancellation?.cancelled_count, 1);"
assert old in source
source = source.replace(old, "assert.equal(unpubJson.ai_job_cancellation?.cancelled_count, 0);")
old = "spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {"
new = "spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {"
assert old in source
source = source.replace(old, new)
old = "run().catch((err) => {"
assert old in source
source = source.replace(old, "run().then(() => process.exit(0)).catch((err) => {")
test.write_text(source)
PY

npm ci --no-audit --no-fund
npm run build
node --conditions=react-server scripts/test-task-8-4.mjs
