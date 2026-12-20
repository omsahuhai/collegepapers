import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDeploymentAccess } from './deployment-access.mjs';

const mode = process.env.DEPLOY_ENVIRONMENT;
const phase = process.env.DEPLOY_PHASE || 'stage';
const developmentCandidateOnly = process.env.DEVELOPMENT_CANDIDATE_ONLY === 'true';
assert.ok(['production', 'development'].includes(mode));
assert.ok(['stage', 'promote'].includes(phase));
assert.ok(!developmentCandidateOnly || (mode === 'development' && phase === 'stage'));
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
  const content = await response.text();
  if (!content.trim()) return null;
  try {
    return JSON.parse(content);
  } catch {
    throw new Error('Vercel API returned malformed JSON');
  }
}
async function verifyCurrentMain() {
  const response = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/git/ref/heads/main', {
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN }, signal: AbortSignal.timeout(15000),
  });
  assert.ok(response.ok, 'Unable to verify current main');
  assert.equal((await response.json()).object.sha, sha, 'Approved main revision is stale');
}
async function createDirectAliasClient(origin, devPassword) {
  const probe = await fetch(origin + '/', {
    redirect: 'manual',
    headers: { 'x-collegepapers-development-access': devPassword },
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(probe.status, 200, 'Direct development alias did not return 200');
  return async function request(path, options = {}) {
    const url = new URL(path, origin);
    assert.ok(url.origin === origin && !url.username && !url.password,
      'Deployment verification cannot send credentials to another origin');
    const headers = new Headers({ 'x-collegepapers-development-access': devPassword });
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    return fetch(url, {
      ...options, redirect: 'manual', headers, signal: AbortSignal.timeout(20000),
    });
  };
}

async function developmentAliasAccess(deploymentId, shareSecret) {
  // Alias API updates can precede edge propagation. Wait for the exact mapping,
  // then retry only the private bootstrap; the access helper still refuses every
  // cross-origin redirect and never forwards its capability or gate headers.
  for (let attempt = 0; attempt < 10; attempt++) {
    const assigned = await api('/v4/aliases/dev.collegepapers.site');
    if (assigned.deploymentId === deploymentId) {
      try {
        if (assigned.protectionBypass?.['*']?.scope === 'alias-protection-override') {
          return await createDirectAliasClient('https://dev.collegepapers.site', devPassword);
        }
        return await createDeploymentAccess('https://dev.collegepapers.site', shareSecret, {
          headers: { 'x-collegepapers-development-access': devPassword },
        });
      } catch {
        // A stale edge may still redirect to platform sign-in. No redirect was
        // followed; keep credentials on the fixed development origin only.
      }
    }
    if (attempt < 9) await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Development alias access did not reach the tested deployment');
}
const config = await api('/v9/projects/' + project);
assert.equal(config.link?.productionBranch, 'main', 'Unexpected Vercel production branch');
assert.equal(config.autoAssignCustomDomains, false, 'Public assignment must stay held during staging');
let rollbackId;
if (mode === 'production') {
  await verifyCurrentMain();
  rollbackId = process.env.PRODUCTION_ROLLBACK_DEPLOYMENT_ID || config.targets?.production?.id;
  assert.ok(rollbackId, 'A production recovery target is required');
  const recovery = await api('/v13/deployments/' + rollbackId);
  assert.equal(recovery.readyState, 'READY', 'Recovery deployment is not ready');
  assert.equal(recovery.projectId, project, 'Recovery deployment belongs to another project');
}
let deployment;
const recordPath = process.env.RELEASE_RECORD || '.collegepapers-release.json';
if (phase === 'promote') {
  assert.equal(mode, 'production');
  const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
  assert.equal(record.sha, sha, 'Staged revision changed');
  assert.equal(record.project, project, 'Staged project changed');
  assert.equal(record.rollback, rollbackId, 'Approved recovery deployment changed');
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
  const smoke = await createDeploymentAccess(origin, shareSecret, {
    headers: mode === 'development' ? { 'x-collegepapers-development-access': devPassword } : {},
  });
  const candidateHome = await smoke('/');
  assert.equal(candidateHome.status, 200, 'Candidate homepage failed');
  assert.equal((await smoke('/api/admin/dashboard')).status, 401, 'Anonymous admin access was allowed');
  assert.equal((await smoke('/api/internal/ai/process-jobs', { method: 'POST' })).status, 503, 'Paused worker was enabled');
  if (mode === 'production' && process.env.PREPARE_MAIN_ATKT === 'true') {
    const subjectPath = '/institutions/sagemmc/bca/3/CASE-01';
    const archive = await smoke(subjectPath);
    assert.equal(archive.status, 200, 'Production candidate subject archive failed');
    const html = await archive.text();
    assert.match(html, /Cyber Security/i, 'Expected production subject missing');
    assert.match(html, /CIA - 1 2026/, 'First CIA paper missing from the unfiltered archive');
    assert.match(html, /CIA - 2 2026/, 'Second CIA paper missing from the unfiltered archive');
    const legacy = await smoke(subjectPath + '?category=private');
    assert.equal(legacy.status, 200, 'Legacy subject URL failed');
    assert.match(await legacy.text(), /CIA - 1 2026/, 'Legacy subject URL omitted the papers');
  }
  if (mode === 'development') {
    assert.match(candidateHome.headers.get('x-robots-tag') || '', /noindex/);
    const denied = await smoke('/', { headers: { 'x-collegepapers-development-access': '' } });
    assert.equal(denied.status, 401, 'Development access was public');
    assert.match(denied.headers.get('x-robots-tag') || '', /noindex/);
    const robots = await smoke('/robots.txt');
    assert.match(await robots.text(), /Disallow: \//);
    if (developmentCandidateOnly) {
      const sitemap = await smoke('/sitemap.xml');
      assert.equal(sitemap.status, 404, 'Development candidate unexpectedly exposes a sitemap');
      assert.match(sitemap.headers.get('x-robots-tag') || '', /noindex/);
      console.log('Protected development release candidate verified without assigning a domain.');
    } else {
      await api('/v2/deployments/' + ready.id + '/aliases', 'POST', { alias: 'dev.collegepapers.site' });
      const custom = await developmentAliasAccess(ready.id, shareSecret);
      const customHome = await custom('/');
      assert.equal(customHome.status, 200, 'Custom development hostname failed');
      assert.match(customHome.headers.get('x-robots-tag') || '', /noindex/);
      const customDenied = await custom('/', { headers: { 'x-collegepapers-development-access': '' } });
      assert.equal(customDenied.status, 401, 'Custom development hostname was public');
      assert.match(customDenied.headers.get('cache-control') || '', /no-store/);
      console.log('Protected development build verified and assigned to the development hostname.');
    }
  } else if (phase === 'stage') {
    fs.writeFileSync(recordPath, JSON.stringify({ project, sha, deployment: ready.id, rollback: rollbackId }) + '\n');
    console.log('Production candidate built and verified. Public assignment remains held.');
  } else {
    await verifyCurrentMain();
    try {
      await api('/v10/projects/' + project + '/promote/' + ready.id, 'POST', {});
      let assigned;
      for (let attempt = 0; attempt < 30; attempt++) {
        assigned = await api('/v4/aliases/www.collegepapers.site');
        if (assigned.deploymentId === ready.id) break;
        if (attempt < 29) await new Promise(resolve => setTimeout(resolve, 2000));
      }
      assert.equal(assigned?.deploymentId, ready.id,
        'Live alias did not reach the tested deployment. Use the recorded recovery deployment.');
      const live = await fetch('https://www.collegepapers.site/', {
        redirect: 'manual', signal: AbortSignal.timeout(20000),
      });
      assert.equal(live.status, 200, 'Live verification failed. Use the recorded recovery deployment immediately.');
      assert.doesNotMatch(live.headers.get('x-robots-tag') || '', /\bnoindex\b/i,
        'Production must remain publicly indexable');
    } finally {
      // Promotion can re-enable automatic assignment. Restore the release hold
      // even when propagation or the final public check fails.
      await api('/v9/projects/' + project, 'PATCH', { autoAssignCustomDomains: false });
      assert.equal((await api('/v9/projects/' + project)).autoAssignCustomDomains, false,
        'Future production assignment was not held');
    }
    console.log('Approved production build assigned, publicly verified and future assignment held.');
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + mode + ' ' + phase + ' verified deployment `' + ready.id + '` at `' + sha + '`.' + (mode === 'production' ? ' Recovery: `' + rollbackId + '`.' : '') + '\n');
  }
} finally {
  if (shareSecret) await api('/aliases/' + ready.id + '/protection-bypass', 'PATCH', { revoke: { secret: shareSecret, regenerate: false } });
}
