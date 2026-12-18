import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.resolve('.github/scripts/deploy-environment.mjs');
const sha = 'b'.repeat(40);
const gate = 'fixture-development-gate-' + 'x'.repeat(32);
const secrets = ['fixture-provider-token', 'fixture-share-token', 'fixture-access-cookie', gate];

function runDevelopment(config = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-dev-alias-'));
  try {
    const eventsPath = path.join(root, 'events.json');
    const configPath = path.join(root, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify(config));
    const preload = path.join(root, 'mock-fetch.mjs');
    fs.writeFileSync(preload, `
import assert from 'node:assert/strict';
import fs from 'node:fs';
const config=JSON.parse(fs.readFileSync(process.env.FIXTURE_CONFIG,'utf8'));
const events=[];
let assigned=false, aliasReads=0, customBootstraps=0;
process.on('exit',()=>fs.writeFileSync(process.env.FIXTURE_EVENTS,JSON.stringify(events)));
const json=value=>new Response(JSON.stringify(value),{status:200});
globalThis.setTimeout=callback=>{queueMicrotask(callback);return 0;};
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input),method=options.method||'GET',headers=new Headers(options.headers);
 if(url.origin==='https://api.vercel.com'){
  assert.equal(headers.get('authorization'),'Bearer fixture-provider-token');
  assert.equal(url.searchParams.get('teamId'),'team_fixture');
  if(url.pathname==='/v9/projects/prj_fixture')return json({name:'collegepapers',link:{productionBranch:'main',repoId:1},autoAssignCustomDomains:false});
  if(url.pathname==='/v13/deployments'&&method==='POST'){
   assert.equal(JSON.parse(options.body).gitSource.ref,'${sha}');return json({id:'dpl_candidate'});
  }
  if(url.pathname==='/v13/deployments/dpl_candidate')return json({id:'dpl_candidate',readyState:'READY',url:'candidate.vercel.app',meta:{githubCommitSha:'${sha}'},gitSource:{ref:'${sha}'}});
  if(url.pathname==='/aliases/dpl_candidate/protection-bypass'&&method==='PATCH'){
   const body=JSON.parse(options.body);
   if(body.ttl){events.push('share-create');return json({protectionBypass:{'fixture-share-token':{scope:'shareable-link'}}});}
   assert.deepEqual(body,{revoke:{secret:'fixture-share-token',regenerate:false}});
   events.push('share-revoke');return new Response(null,{status:204});
  }
  if(url.pathname==='/v2/deployments/dpl_candidate/aliases'&&method==='POST'){
   assert.deepEqual(JSON.parse(options.body),{alias:'dev.collegepapers.site'});
   assigned=true;events.push('alias-assign');return json({});
  }
  if(url.pathname==='/v4/aliases/dev.collegepapers.site'){
   assert.equal(assigned,true);aliasReads++;
   const id=config.neverAssign||aliasReads===1?'dpl_old':'dpl_candidate';
   events.push('alias:'+id);
   return json(config.aliasOverride?{deploymentId:id,protectionBypass:{'*':{scope:'alias-protection-override'}}}:{deploymentId:id});
  }
  throw new Error('Unexpected provider fixture request');
 }
 if(url.origin==='https://candidate.vercel.app'||url.origin==='https://dev.collegepapers.site'){
  assert.equal(options.redirect,'manual');
  const custom=url.hostname==='dev.collegepapers.site';
  if(url.searchParams.has('_vercel_share')){
   assert.equal(url.searchParams.get('_vercel_share'),'fixture-share-token');
   assert.equal(headers.get('x-collegepapers-development-access'),process.env.DEV_ACCESS_PASSWORD);
   assert.equal(headers.get('cookie'),null);
   if(custom){
    customBootstraps++;events.push('custom-bootstrap');
    assert.ok(aliasReads>=2,'No credentials may be sent before the exact alias mapping');
    if(config.neverBootstrap||customBootstraps===1)return new Response(null,{status:302,headers:{location:'https://vercel.com/sso-api?cap=fixture-share-token'}});
   }
   return new Response(null,{status:302,headers:{location:'/', 'set-cookie':'_vercel_jwt=fixture-access-cookie; Path=/; Secure; HttpOnly'}});
  }
  if(!config.aliasOverride||!custom){assert.equal(headers.get('cookie'),'_vercel_jwt=fixture-access-cookie');}
  events.push((custom?'custom:':'candidate:')+url.pathname);
  const denied=headers.get('x-collegepapers-development-access')==='';
  const responseHeaders={'x-robots-tag':'noindex','cache-control':'private, no-store'};
  if(denied)return new Response(null,{status:config.publicCustom&&custom?200:401,headers:responseHeaders});
  assert.equal(headers.get('x-collegepapers-development-access'),process.env.DEV_ACCESS_PASSWORD);
  if(url.pathname==='/robots.txt')return new Response('User-agent: *\\nDisallow: /',{headers:responseHeaders});
  const status=url.pathname==='/'?200:url.pathname==='/api/admin/dashboard'?401:url.pathname==='/api/internal/ai/process-jobs'?503:url.pathname==='/sitemap.xml'?404:0;
  assert.ok(status,'Unexpected app fixture request');return new Response(null,{status,headers:responseHeaders});
 }
 events.push('unexpected-origin');throw new Error('Cross-origin request reached fixture');
};
`);
    const result = spawnSync(process.execPath, ['--import', preload, script], {
      cwd: root, encoding: 'utf8', timeout: 10000,
      env: {
        PATH: process.env.PATH, HOME: root, DEPLOY_ENVIRONMENT: 'development', RELEASE_SHA: sha,
        VERCEL_PROJECT_ID: 'prj_fixture', VERCEL_ORG_ID: 'team_fixture',
        VERCEL_TOKEN: secrets[0], DEV_ACCESS_PASSWORD: gate,
        DEVELOPMENT_CANDIDATE_ONLY: config.candidateOnly ? 'true' : 'false',
        FIXTURE_CONFIG: configPath, FIXTURE_EVENTS: eventsPath,
      },
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    for (const secret of secrets) assert.equal(output.includes(secret), false, 'Fixture credentials must not reach logs');
    const events = JSON.parse(fs.readFileSync(eventsPath, 'utf8'));
    assert.equal(events.includes('unexpected-origin'), false, 'No external redirect may be followed');
    assert.equal(events.at(-1), 'share-revoke', 'Own temporary access must be revoked on every path');
    return { status: result.status, output, events };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('development waits for exact alias and retries stale SSO bootstrap without forwarding credentials', () => {
  const result = runDevelopment();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Protected development build verified/);
  assert.equal(result.events.filter(e => e === 'custom-bootstrap').length, 2);
  assert.ok(result.events.indexOf('custom-bootstrap') > result.events.indexOf('alias:dpl_candidate'));
  assert.equal(result.events.filter(e => e === 'custom:/').length, 2, 'Authorized and denied custom-host checks still run');
});

test('development alias that never reaches candidate fails boundedly without sending credentials', () => {
  const result = runDevelopment({ neverAssign: true });
  assert.equal(result.status, 1);
  assert.match(result.output, /Development alias access did not reach the tested deployment/);
  assert.equal(result.events.filter(e => e === 'alias:dpl_old').length, 10);
  assert.equal(result.events.includes('custom-bootstrap'), false);
});

test('persistent external SSO redirect fails boundedly and revokes temporary access', () => {
  const result = runDevelopment({ neverBootstrap: true });
  assert.equal(result.status, 1);
  assert.match(result.output, /Development alias access did not reach the tested deployment/);
  assert.equal(result.events.filter(e => e === 'custom-bootstrap').length, 9);
  assert.equal(result.events.includes('custom:/'), false);
});

test('custom-host application security failures are not hidden by propagation retries', () => {
  const result = runDevelopment({ publicCustom: true });
  assert.equal(result.status, 1);
  assert.match(result.output, /Custom development hostname was public/);
  assert.equal(result.events.filter(e => e === 'custom-bootstrap').length, 2);
});

test('development alias with alias-protection-override verifies /dev-access gate directly without _vercel_jwt', () => {
  const result = runDevelopment({ aliasOverride: true });
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Protected development build verified/);
  assert.equal(result.events.includes('custom-bootstrap'), false);
  assert.equal(result.events.filter(e => e === 'custom:/').length, 3, 'Probe + authorized + denied custom-host checks run');
});

test('candidate-only development verifies indexing isolation without changing the ongoing development alias', () => {
  const result = runDevelopment({ candidateOnly: true });
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Protected development release candidate verified/);
  assert.ok(result.events.includes('candidate:/sitemap.xml'));
  assert.equal(result.events.includes('alias-assign'), false);
  assert.equal(result.events.some(event => event.startsWith('custom:') || event.startsWith('alias:')), false);
});
