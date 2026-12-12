import assert from 'node:assert/strict';
import fs from 'node:fs';

const mode = process.env.DEPLOY_ENVIRONMENT;
const phase = process.env.DEPLOY_PHASE || 'stage';
assert.ok(['production', 'development'].includes(mode));
assert.ok(['stage', 'promote'].includes(phase));
const sha = process.env.RELEASE_SHA;
assert.match(sha || '', /^[a-f0-9]{40}$/);
const project = process.env.VERCEL_PROJECT_ID;
const team = process.env.VERCEL_ORG_ID;
const token = process.env.VERCEL_TOKEN;
const devPassword = process.env.DEV_ACCESS_PASSWORD;
if (mode === 'development') assert.ok(devPassword?.length >= 32, 'Development access secret is required');
assert.ok(project && team && token, 'Deployment credentials are required');
const base = 'https://api.vercel.com';
async function api(path, method = 'GET', body) {
  const response = await fetch(base + path + (path.includes('?') ? '&' : '?') + 'teamId=' + encodeURIComponent(team), {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  assert.ok(response.ok, 'Vercel API request failed with HTTP ' + response.status);
  return response.status === 204 ? null : response.json();
}
async function verifyCurrentMain() {
  const response = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/git/ref/heads/main', {
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN }, signal: AbortSignal.timeout(15000),
  });
  assert.ok(response.ok, 'Unable to verify current main');
  assert.equal((await response.json()).object.sha, sha, 'Approved main revision is stale');
}
const config = await api('/v9/projects/' + project);
assert.equal(config.link?.productionBranch, 'main', 'Unexpected Vercel production branch');
assert.equal(config.autoAssignCustomDomains, false, 'Public assignment must stay held during staging');
if (mode === 'production') {
  await verifyCurrentMain();
  const rollback = config.targets?.production;
  assert.ok(rollback?.id, 'A production recovery target is required');
  assert.equal((await api('/v13/deployments/' + rollback.id)).readyState, 'READY', 'Recovery deployment is not ready');
}
let deployment;
const recordPath = process.env.RELEASE_RECORD || '.collegepapers-release.json';
if (phase === 'promote') {
  assert.equal(mode, 'production');
  const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
  assert.equal(record.sha, sha, 'Staged revision changed');
  assert.equal(record.project, project, 'Staged project changed');
  deployment = { id: record.deployment };
} else {
  // Use the immutable commit as the Git source. Do not populate our own SHA
  // metadata and then mistake it for Vercel-resolved source verification.
  deployment = await api('/v13/deployments', 'POST', {
    name: config.name, project, target: mode === 'production' ? 'production' : undefined,
    gitSource: { type: 'github', repoId: config.link.repoId, ref: sha },
  });
}
let ready;
for (let attempt = 0; attempt < 100; attempt++) {
  ready = await api('/v13/deployments/' + deployment.id);
  if (ready.readyState === 'READY') break;
  assert.ok(!['ERROR', 'CANCELED', 'BLOCKED'].includes(ready.readyState), 'Deployment build failed');
  await new Promise(resolve => setTimeout(resolve, 10000));
}
assert.equal(ready.readyState, 'READY', 'Deployment readiness timed out');
assert.equal(ready.meta?.githubCommitSha, sha, 'Provider-resolved deployment source differs');
assert.equal(ready.gitSource?.ref, sha, 'Deployment must use an immutable Git source');
const origin = 'https://' + ready.url;

// A deployment-scoped link expires in ten minutes and is revoked immediately
// after the checks. No permanent project bypass or secret is provisioned.
let shareSecret;
try {
  const access = await api('/aliases/' + ready.id + '/protection-bypass', 'PATCH', { ttl: 600 });
  const scoped = Object.entries(access.protectionBypass || {}).filter(([, value]) => value.scope === 'shareable-link');
  assert.equal(scoped.length, 1, 'Expected exactly the newly created deployment-specific link');
  shareSecret = scoped[0][0];
  assert.ok(shareSecret, 'Temporary deployment verification access was unavailable');
  async function smoke(path, options = {}) {
    return fetch(origin + path, {
      ...options, redirect: 'manual',
      headers: { 'x-vercel-protection-bypass': shareSecret,
        ...(mode === 'development' ? { 'x-collegepapers-development-access': devPassword } : {}),
        ...options.headers }, signal: AbortSignal.timeout(20000),
    });
  }
  assert.equal((await smoke('/')).status, 200, 'Candidate homepage failed');
  assert.equal((await smoke('/api/admin/dashboard')).status, 401, 'Anonymous admin access was allowed');
  assert.equal((await smoke('/api/internal/ai/process-jobs', { method: 'POST' })).status, 503, 'Paused worker was enabled');
  if (mode === 'development') {
    const denied = await smoke('/', { headers: { 'x-collegepapers-development-access': '' } });
    assert.equal(denied.status, 401, 'Development access was public');
    assert.match(denied.headers.get('x-robots-tag') || '', /noindex/);
    const robots = await smoke('/robots.txt');
    assert.match(await robots.text(), /Disallow: \//);
    await api('/v2/deployments/' + ready.id + '/aliases', 'POST', { alias: 'dev.collegepapers.site' });
    console.log('Protected development build verified and assigned to the development hostname.');
  } else if (phase === 'stage') {
    fs.writeFileSync(recordPath, JSON.stringify({ project, sha, deployment: ready.id, rollback: config.targets.production.id }) + '\n');
    console.log('Production candidate built and verified. Public assignment remains held.');
  } else {
    await verifyCurrentMain();
    await api('/v10/projects/' + project + '/promote/' + ready.id, 'POST', {});
    const live = await fetch('https://www.collegepapers.site/', { signal: AbortSignal.timeout(20000) });
    assert.equal(live.status, 200, 'Live verification failed. Use the recorded recovery deployment immediately.');
    console.log('Approved production build promoted and homepage verified.');
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + mode + ' ' + phase + ' verified deployment `' + ready.id + '` at `' + sha + '`.\n');
  }
} finally {
  if (shareSecret) await api('/aliases/' + ready.id + '/protection-bypass', 'PATCH', { revoke: { secret: shareSecret, regenerate: false } });
}
