import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.resolve('.github/scripts/deploy-environment.mjs');
const sha = 'a'.repeat(40);
const fixtureSecrets = ['fixture-vercel-token', 'fixture-github-token', 'fixture-share-token', 'fixture-vercel-cookie'];

function runPromotion(overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-release-promotion-'));
  try {
    const record = path.join(root, 'release.json');
    const eventsPath = path.join(root, 'events.json');
    const configPath = path.join(root, 'fixture.json');
    fs.writeFileSync(record, JSON.stringify({ project: 'prj_fixture', sha, deployment: 'dpl_candidate', rollback: 'dpl_recovery' }));
    fs.writeFileSync(configPath, JSON.stringify({ promotionStatus: 201, ...overrides }));
    const preload = path.join(root, 'mock-fetch.mjs');
    fs.writeFileSync(preload, `
import assert from 'node:assert/strict';
import fs from 'node:fs';
const config=JSON.parse(fs.readFileSync(process.env.FIXTURE_CONFIG,'utf8'));
const events=[];
let promoted=false, held=true, aliases=0;
process.on('exit',()=>fs.writeFileSync(process.env.FIXTURE_EVENTS,JSON.stringify(events)));
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
globalThis.setTimeout=(callback)=>{queueMicrotask(callback);return 0;};
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 const method=options.method||'GET';
 if(url.origin==='https://api.vercel.com'){
  assert.equal(url.searchParams.get('teamId'),'team_fixture');
  assert.equal(new Headers(options.headers).get('authorization'),'Bearer fixture-vercel-token');
  if(url.pathname==='/v9/projects/prj_fixture'&&method==='GET'){
   events.push('project-get');
   if(config.malformedProject)return new Response('fixture-vercel-token invalid JSON',{status:200});
   return json({name:'collegepapers',link:{productionBranch:'main',repoId:1},autoAssignCustomDomains:!held,targets:{production:{id:'dpl_old'}}});
  }
  if(url.pathname==='/v9/projects/prj_fixture'&&method==='PATCH'){
   assert.deepEqual(JSON.parse(options.body),{autoAssignCustomDomains:false});
   held=true;events.push('hold-patch');return new Response(null,{status:204});
  }
  if(url.pathname==='/v13/deployments/dpl_recovery'&&method==='GET'){
   events.push('recovery-get');return json({readyState:'READY',projectId:'prj_fixture'});
  }
  if(url.pathname==='/v13/deployments/dpl_candidate'&&method==='GET'){
   events.push('candidate-get');return json({id:'dpl_candidate',projectId:'prj_fixture',readyState:'READY',url:'candidate.vercel.app',meta:{githubCommitSha:'${sha}'},gitSource:{ref:'${sha}'}});
  }
  if(url.pathname==='/aliases/dpl_candidate/protection-bypass'&&method==='PATCH'){
   const body=JSON.parse(options.body);
   if(body.ttl){assert.equal(body.ttl,600);events.push('share-create');return json({protectionBypass:{'fixture-share-token':{scope:'shareable-link'}}});}
   assert.deepEqual(body,{revoke:{secret:'fixture-share-token',regenerate:false}});
   events.push('share-revoke');return new Response(null,{status:204});
  }
  if(url.pathname==='/v10/projects/prj_fixture/promote/dpl_candidate'&&method==='POST'){
   events.push('promote');promoted=true;held=false;return new Response(null,{status:config.promotionStatus});
  }
  if(url.pathname==='/v4/aliases/www.collegepapers.site'&&method==='GET'){
   assert.equal(promoted,true);aliases++;
   const deploymentId=config.neverAssign||aliases===1?'dpl_old':'dpl_candidate';
   events.push('alias:'+deploymentId);return json({deploymentId});
  }
  throw new Error('Unexpected Vercel fixture request');
 }
 if(url.origin==='https://api.github.com'){
  assert.equal(url.pathname,'/repos/fixture/collegepapers/git/ref/heads/main');
  assert.equal(new Headers(options.headers).get('authorization'),'Bearer fixture-github-token');
  events.push('main-get');return json({object:{sha:'${sha}'}});
 }
 if(url.origin==='https://candidate.vercel.app'){
  assert.equal(options.redirect,'manual');
  if(url.searchParams.has('_vercel_share')){
   assert.equal(url.searchParams.get('_vercel_share'),'fixture-share-token');events.push('bootstrap');
   return new Response(null,{status:302,headers:{location:'/', 'set-cookie':'_vercel_jwt=fixture-vercel-cookie; Secure; HttpOnly; Path=/'}});
  }
  assert.equal(new Headers(options.headers).get('cookie'),'_vercel_jwt=fixture-vercel-cookie');
  events.push('smoke:'+url.pathname);
  const status=url.pathname==='/'?200:url.pathname==='/api/admin/dashboard'?401:url.pathname==='/api/internal/ai/process-jobs'?503:0;
  assert.ok(status,'Unexpected candidate fixture request');return new Response(null,{status});
 }
 if(url.origin==='https://www.collegepapers.site'){
  assert.equal(url.pathname,'/');assert.equal(options.redirect,'manual');
  events.push('live-home');
  return new Response(null,{status:config.liveStatus||200,headers:config.noindex?{'x-robots-tag':'noindex'}:{}});
 }
 throw new Error('Unexpected fixture network request');
};
`);
    const result = spawnSync(process.execPath, ['--import', preload, script], {
      cwd: root, encoding: 'utf8', timeout: 10000,
      env: {
        PATH: process.env.PATH, HOME: root,
        DEPLOY_ENVIRONMENT: 'production', DEPLOY_PHASE: 'promote', RELEASE_SHA: sha,
        RELEASE_RECORD: record, PRODUCTION_ROLLBACK_DEPLOYMENT_ID: 'dpl_recovery',
        VERCEL_PROJECT_ID: 'prj_fixture', VERCEL_ORG_ID: 'team_fixture',
        VERCEL_TOKEN: fixtureSecrets[0], GH_TOKEN: fixtureSecrets[1], GITHUB_REPOSITORY: 'fixture/collegepapers',
        FIXTURE_CONFIG: configPath, FIXTURE_EVENTS: eventsPath,
      },
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    for (const secret of fixtureSecrets) assert.equal(output.includes(secret), false, 'Secret-bearing fixture values must not reach logs');
    return { status: result.status, output, events: JSON.parse(fs.readFileSync(eventsPath, 'utf8')) };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

for (const status of [201, 202]) {
  test('empty HTTP ' + status + ' promotion waits for the tested alias and holds future assignment', () => {
    const result = runPromotion({ promotionStatus: status });
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /assigned, publicly verified and future assignment held/);
    const { events } = result;
    assert.ok(events.indexOf('recovery-get') < events.indexOf('promote'));
    assert.ok(events.indexOf('alias:dpl_old') > events.indexOf('promote'));
    assert.ok(events.indexOf('alias:dpl_candidate') > events.indexOf('alias:dpl_old'));
    assert.ok(events.indexOf('live-home') > events.indexOf('alias:dpl_candidate'));
    assert.ok(events.indexOf('hold-patch') > events.indexOf('live-home'));
    assert.equal(events.at(-1), 'share-revoke');
  });
}

test('bounded alias propagation failure never claims live success and still restores the hold', () => {
  const result = runPromotion({ neverAssign: true });
  assert.equal(result.status, 1);
  assert.match(result.output, /Live alias did not reach the tested deployment/);
  assert.equal(result.events.filter(item => item === 'alias:dpl_old').length, 30);
  assert.equal(result.events.includes('live-home'), false);
  assert.ok(result.events.includes('hold-patch'));
  assert.equal(result.events.at(-1), 'share-revoke');
});

test('public redirects and noindex fail verification and keep future assignment held', () => {
  for (const config of [{ liveStatus: 302 }, { noindex: true }]) {
    const result = runPromotion(config);
    assert.equal(result.status, 1);
    assert.match(result.output, /Live verification failed|Production must remain publicly indexable/);
    assert.ok(result.events.includes('hold-patch'));
    assert.equal(result.events.at(-1), 'share-revoke');
  }
});

test('malformed successful API bodies are redacted before any promotion', () => {
  const result = runPromotion({ malformedProject: true });
  assert.equal(result.status, 1);
  assert.match(result.output, /Vercel API returned malformed JSON/);
  assert.equal(result.events.includes('promote'), false);
});
