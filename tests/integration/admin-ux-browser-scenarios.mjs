// Optional browser coverage for the disposable V2 CI fixture.
// Install Playwright Core outside the repository, then set these environment
// variables before running .github/scripts/v2-ci-fixture.sh on its Linux runner:
// COLLEGEPAPERS_ADMIN_BROWSER_SCENARIOS=1
// COLLEGEPAPERS_PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs
// COLLEGEPAPERS_CHROME_EXECUTABLE=/absolute/path/to/chrome
// COLLEGEPAPERS_SCREENSHOT_DIR=/existing/absolute/path (optional)
// The CI script creates an isolated archive, replaces the environment guard
// with an exact-loopback guard, starts local Supabase, and runs the parent
// paper-upload-and-management-console suite. Its archive uses committed HEAD.
// Never point this suite at a shared or hosted Supabase project.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// This helper only runs inside the parent integration suite's synthetic fixture.
export async function runAdminBrowserScenarios({
  BASE_URL, serviceClient, nonce, superUser, adminA, editorA, instA, instB,
  prog1, sch1, offA, subjDS, semCat, intCat, makeValidPdf,
  createdInstitutionIds, createdProgramIds, createdSchemeIds, createdPaperIds, createdStoragePaths,
}) {
  assert.equal(BASE_URL, 'http://127.0.0.1:3026');
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.NEXT_PUBLIC_V2_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.COLLEGEPAPERS_DEV_SUPABASE_REF, 'fixture');
  assert.equal(process.env.AI_PROCESSING_ENABLED, 'false');
  const browserModule = process.env.COLLEGEPAPERS_PLAYWRIGHT_MODULE;
  const browserExecutable = process.env.COLLEGEPAPERS_CHROME_EXECUTABLE;
  const screenshotDir = process.env.COLLEGEPAPERS_SCREENSHOT_DIR;
  assert.ok(browserModule && browserExecutable, 'Set COLLEGEPAPERS_PLAYWRIGHT_MODULE and COLLEGEPAPERS_CHROME_EXECUTABLE');

    {
      const { chromium }=await import(pathToFileURL(browserModule).href);
      const reviewSchemeResult=await serviceClient.from('academic_schemes').insert({code:'test-review-scheme-'+nonce,name:'TEST Review Scheme '+nonce,authority_institution_id:instA.id,academic_program_id:prog1.id,effective_batch_start:2018,is_active:true}).select('*').single();
      assert.ifError(reviewSchemeResult.error);
      const reviewScheme=reviewSchemeResult.data; createdSchemeIds.push(reviewScheme.id);
      const reviewSemesterResult=await serviceClient.from('semesters').insert({academic_scheme_id:reviewScheme.id,semester_number:1,name:'TEST Review Semester',display_order:1}).select('*').single(); assert.ifError(reviewSemesterResult.error);
      const reviewSubjectResult=await serviceClient.from('scheme_subjects').insert({academic_scheme_id:reviewScheme.id,semester_id:reviewSemesterResult.data.id,subject_code:subjDS.subject_code,subject_name:'TEST Review Subject '+nonce,is_active:true}).select('*').single(); assert.ifError(reviewSubjectResult.error);
      const adoptionResult=await serviceClient.from('offering_scheme_adoptions').insert({institution_course_offering_id:offA.id,academic_scheme_id:reviewScheme.id,batch_start:2018,batch_end:2021,is_current:false}); assert.ifError(adoptionResult.error);
      const day=new Date().toISOString().slice(0,10);
      const term='test_review_'+nonce.toLowerCase();
      const targetA='TEST Review Target A '+nonce;
      const targetB='TEST Review Target B '+nonce;
      const rollups=await serviceClient.from('daily_interaction_rollups').insert([{rollup_date:day,event_type:'page_view',target_type:'institution',target_ref_id:instA.id,target_label:targetA,institution_id:instA.id,hit_count:11,distinct_visitor_count:5},{rollup_date:day,event_type:'click',target_type:'institution',target_ref_id:instB.id,target_label:targetB,institution_id:instB.id,hit_count:29,distinct_visitor_count:9}]); assert.ifError(rollups.error);
      const searches=await serviceClient.from('daily_search_term_rollups').insert({rollup_date:day,normalized_term:term,hit_count:12,distinct_visitor_count:4,is_suppressed_bucket:false}); assert.ifError(searches.error);
      const browser=await chromium.launch({executablePath:browserExecutable,headless:true});
      try {
        for(const [role,user] of [['super',superUser],['institution',adminA],['editor',editorA]]) {
          const context=await browser.newContext({viewport:{width:1440,height:900}});
          await context.addCookies(user.cookie.split('; ').map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:BASE_URL};}));
          const page=await context.newPage();
          await page.goto(BASE_URL+'/admin/analytics?view=usage',{waitUntil:'domcontentloaded'});
          const usage=await page.locator('main').innerText();
          console.log('REVIEW_USAGE',role,JSON.stringify({targetA:usage.includes(targetA),targetB:usage.includes(targetB),term:usage.includes(term),aiLink:await page.getByRole('link',{name:'AI comparisons'}).count()}));
          assert.ok(usage.includes(targetA)); assert.equal(usage.includes(targetB),role==='super'); assert.equal(usage.includes(term),role==='super');
          assert.equal(await page.getByRole('link',{name:'AI comparisons'}).count(),1);
          if(role==='super') {
            await page.goto(BASE_URL+'/admin/papers',{waitUntil:'domcontentloaded'});
            await page.getByRole('searchbox',{name:'Search papers'}).fill('TEST_NOT_FOUND_'+nonce);
            await page.getByRole('button',{name:'Search',exact:true}).click();
            await page.getByText('No papers matched the current filters.',{exact:false}).waitFor();
            await page.evaluate(()=>{window.__reviewMarker='kept';});
            await page.getByText('No papers matched the current filters.',{exact:false}).getByRole('button',{name:'Upload Paper'}).click();
            console.log('REVIEW_EMPTY_UPLOAD',JSON.stringify({form:await page.locator('#paper-early-pdf').count(),marker:await page.evaluate(()=>window.__reviewMarker)}));
            assert.equal(await page.locator('#paper-early-pdf').count(),1); assert.equal(await page.evaluate(()=>window.__reviewMarker),'kept');
            const base=BASE_URL+'/admin/edit/'+instA.code+'/'+offA.code+'/1/'+encodeURIComponent(subjDS.subject_code);
            const wrong=await page.goto(base+'?scheme='+sch1.id+'&subject='+reviewSubjectResult.data.id,{waitUntil:'domcontentloaded'});
            console.log('REVIEW_WRONG_SCHEME',wrong.status()); assert.equal(wrong.status(),404);
            await page.goto(base,{waitUntil:'domcontentloaded'});
            const choice=page.getByRole('link',{name:new RegExp('TEST Review Subject')});
            const href=await choice.getAttribute('href');
            console.log('REVIEW_CHOOSER_LINK',href); assert.ok(href.includes('scheme='+reviewScheme.id)); assert.ok(href.includes('subject='+reviewSubjectResult.data.id));
            await choice.click(); await page.getByRole('button',{name:/Upload Single Paper/}).click();
            const chosen=await page.locator('select').evaluateAll(es=>es.slice(0,5).map(e=>e.value));
            console.log('REVIEW_CHOSEN',JSON.stringify(chosen)); assert.equal(chosen[2],reviewScheme.id); assert.equal(chosen[4],'scheme:'+reviewSubjectResult.data.id);
          }
          await context.close();
        }
      } finally {
        await browser.close();
        const a=await serviceClient.from('daily_interaction_rollups').delete().eq('target_ref_id',instA.id).eq('rollup_date',day);assert.ifError(a.error);
        const b=await serviceClient.from('daily_interaction_rollups').delete().eq('target_ref_id',instB.id).eq('rollup_date',day);assert.ifError(b.error);
        const c=await serviceClient.from('daily_search_term_rollups').delete().eq('normalized_term',term).eq('rollup_date',day);assert.ifError(c.error);
      }
    }

    {
      const { chromium } = await import(pathToFileURL(browserModule).href);
      const browser = await chromium.launch({executablePath:browserExecutable,headless:true});
      try {
        for (const viewport of [{name:'desktop',width:1440,height:900},{name:'mobile',width:390,height:844},{name:'small',width:360,height:800}]) {
          const context = await browser.newContext({viewport:{width:viewport.width,height:viewport.height}});
          await context.addCookies(superUser.cookie.split('; ').map(pair => {const i=pair.indexOf('='); return {name:pair.slice(0,i),value:pair.slice(i+1),url:BASE_URL};}));
          const page=await context.newPage();
          for (const [name,routePath] of [['overview','/admin'],['papers','/admin/papers'],['upload','/admin/papers?upload=1']]) {
            await page.goto(BASE_URL+routePath,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(350);
            const width=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
            console.log('WIDTH',viewport.name,name,JSON.stringify(width));
            assert.ok(width.scroll <= width.viewport, `Horizontal overflow on ${name} at ${viewport.width}px`);
            if(screenshotDir && viewport.name!=='small') await page.screenshot({path:path.join(screenshotDir, name+'-'+viewport.name+'.png'),fullPage:true});
          }
          if(viewport.name==='desktop') {
            const firstBrowserPdf=await makeValidPdf('browser-new-'+nonce);
            await page.locator('input[type=file]').first().setInputFiles({name:'TEST_browser.pdf',mimeType:'application/pdf',buffer:firstBrowserPdf});
            const selects=page.locator('select');
            for(let i=0;i<5;i++){await selects.nth(i).selectOption({index:1}); await page.waitForTimeout(100);}
            await page.getByRole('button',{name:/Continue to Exam Details/}).click();
            console.log('EXAM_OPTIONS',JSON.stringify(await page.locator('#single-category option').allTextContents()));
            await page.locator('#single-category').selectOption(semCat.id);
            await page.locator('#single-year').fill('2024');
            await page.locator('#single-session').fill('May 2024');
            await page.getByLabel('Main',{exact:true}).check();
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            assert.equal(await page.locator('#admin-sidebar a').first().isVisible(),true);
            console.log('REVIEW',JSON.stringify((await page.locator('main').innerText()).slice(-1600)));
            let intentCount=0;
            page.on('request', request=>{if(request.url().endsWith('/api/upload/intent')) intentCount++;});
            page.on('response',async response=>{
              if(response.url().endsWith('/api/upload/intent') && response.ok()) {
                const payload=await response.json(); createdPaperIds.push(payload.paper_id); if(payload.storage_path)createdStoragePaths.push(payload.storage_path);
              }
            });
            await page.getByRole('button',{name:/Upload & Save as Draft/}).evaluate(button=>{button.click();button.click();});
            await page.waitForTimeout(2500);
            console.log('RAPID_SUBMIT_INTENTS',intentCount);
            assert.equal(intentCount,1,'Rapid submit must create only one upload intent');
            console.log('UPLOAD_RESULT',JSON.stringify((await page.locator('main').innerText()).slice(-1800)));
            await page.getByRole('button',{name:'Upload Another Paper'}).click();
            console.log('REPEAT_STATE',JSON.stringify({file:await page.locator('input[type=file]').first().evaluate(e=>e.files[0]?.name||''),selected:await page.locator('select').evaluateAll(es=>es.map(e=>e.value))}));
            await page.locator('input[type=file]').first().setInputFiles({name:'TEST_browser_second.pdf',mimeType:'application/pdf',buffer:await makeValidPdf('browser-second-'+nonce)});
            await page.locator('select').nth(4).selectOption({index:1});
            await page.getByRole('button',{name:/Continue to Exam Details/}).click();
            console.log('REPEAT_EXAM',JSON.stringify({year:await page.locator('#single-year').inputValue(),session:await page.locator('#single-session').inputValue(),category:await page.locator('#single-category').inputValue()}));
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            const beforeDuplicate = await serviceClient.from('papers').select('id', { count: 'exact', head: true }).eq('conducting_institution_id',instA.id);
            const duplicateResponse = page.waitForResponse(response => response.url().endsWith('/api/upload/intent'));
            await page.getByRole('button',{name:/Upload & Publish Now/}).click();
            const duplicate = await duplicateResponse;
            const duplicateBody = await duplicate.json();
            await page.waitForTimeout(400);
            const afterDuplicate = await serviceClient.from('papers').select('id', { count: 'exact', head: true }).eq('conducting_institution_id',instA.id);
            console.log('DUPLICATE_RETEST',JSON.stringify({status:duplicate.status(),code:duplicateBody.code,before:beforeDuplicate.count,after:afterDuplicate.count,text:(await page.locator('main').innerText()).slice(0,900)}));
            assert.equal(duplicate.status(),409);
            assert.equal(duplicateBody.code,'PAPER_INTENT_DUPLICATE_NO_WRITE');
            assert.equal(afterDuplicate.count,beforeDuplicate.count);
            assert.equal(await page.getByText('The upload needs review. Check this paper before trying another upload.').count(),0);
            await page.getByRole('button',{name:'← Back'}).click();
            await page.locator('#single-year').fill('2023');
            await page.locator('#single-session').fill('May 2023');
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            let publishAborted=false;
            await page.route('**/api/papers/publish',async route=>{
              if(!publishAborted) { publishAborted=true; await route.fetch(); await route.abort('failed'); }
              else await route.continue();
            });
            await page.getByRole('button',{name:/Upload & Publish Now/}).click();
            await page.waitForTimeout(700);
            console.log('LOST_PUBLISH_STATE',JSON.stringify((await page.locator('main').innerText()).slice(0,600)));
            await page.getByRole('button',{name:'Check and continue'}).click({timeout:5000});

            await page.waitForTimeout(2200);
            console.log('PUBLISH_RESULT',JSON.stringify((await page.locator('main').innerText()).slice(0,900)));
            await page.getByRole('button',{name:'Upload Another Paper'}).click();
            await page.locator('input[type=file]').first().setInputFiles({name:'TEST_recover.pdf',mimeType:'application/pdf',buffer:await makeValidPdf('browser-recover-'+nonce)});
            await page.locator('select').nth(4).selectOption({index:1});
            await page.getByRole('button',{name:/Continue to Exam Details/}).click();
            await page.locator('#single-year').fill('2022');
            await page.locator('#single-session').fill('May 2022');
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            let aborted = false;
            await page.route('**/api/upload/finalize',async route => {
              if(!aborted) {aborted=true; await route.fetch(); await route.abort('failed');}
              else await route.continue();
            });
            await page.getByRole('button',{name:/Upload & Save as Draft/}).click();
            await page.waitForTimeout(1200);
            console.log('RECOVERY_FAILURE',JSON.stringify((await page.locator('main').innerText()).slice(0,900)));
            await page.getByRole('button',{name:'Check and continue'}).click({timeout:5000});
            await page.waitForTimeout(1200);
            console.log('RECOVERY_RESULT',JSON.stringify((await page.locator('main').innerText()).slice(0,1000)));
            await page.getByRole('button',{name:'Upload Another Paper'}).click();
            await page.locator('input[type=file]').first().setInputFiles({name:'TEST_internal.pdf',mimeType:'application/pdf',buffer:await makeValidPdf('browser-internal-'+nonce)});
            await page.locator('select').nth(4).selectOption({index:1});
            await page.getByRole('button',{name:/Continue to Exam Details/}).click();
            await page.locator('#single-category').selectOption(intCat.id);
            assert.equal(await page.getByLabel('Main',{exact:true}).isChecked(),false);
            assert.equal(await page.getByLabel('ATKT',{exact:true}).isDisabled(),false);
            console.log('INTERNAL_VARIANT', 'Explicit Main or ATKT selection required');
            console.log('ASSESSMENT_OPTIONS',JSON.stringify(await page.locator('#single-assessment-type option').allTextContents()));

            await page.getByRole('button',{name:/Add assessment type/}).click();
            await page.locator('dialog input').nth(0).fill('TEST_CIA_' + nonce);
            await page.locator('dialog input').nth(1).fill('TEST CIA ' + nonce);
            await page.locator('dialog').getByRole('button',{name:'Save'}).click();
            await page.waitForTimeout(500);
            console.log('ASSESSMENT_CREATED',JSON.stringify({selected:await page.locator('#single-assessment-type').inputValue(),options:await page.locator('#single-assessment-type option').allTextContents()}));

            await page.locator('#single-year').fill('2021'); await page.locator('#single-session').fill('May 2021');
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            await page.getByRole('button',{name:/Upload & Save as Draft/}).click();
            await page.waitForTimeout(1200);
            console.log('INTERNAL_RESULT',JSON.stringify((await page.locator('main').innerText()).slice(0,700)));
            await page.getByRole('button',{name:'Upload Another Paper'}).click();
            await page.locator('input[type=file]').first().setInputFiles({name:'TEST_internal_second.pdf',mimeType:'application/pdf',buffer:await makeValidPdf('internal-second-'+nonce)});
            await page.locator('select').nth(4).selectOption({index:1});
            await page.getByRole('button',{name:/Continue to Exam Details/}).click();
            console.log('INTERNAL_REPEAT',JSON.stringify({category:await page.locator('#single-category').inputValue(),assessment:await page.locator('#single-assessment-type').inputValue(),year:await page.locator('#single-year').inputValue()}));
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            const internalResponse=page.waitForResponse(response=>response.url().endsWith('/api/upload/intent'));
            await page.getByRole('button',{name:/Upload & Save as Draft/}).click();
            const internal=await internalResponse;
            console.log('INTERNAL_DUPLICATE',JSON.stringify({status:internal.status(),body:await internal.json()}));
            assert.equal(internal.status(),409);
            await page.getByRole('button',{name:'← Back'}).click();
            await page.locator('#single-year').fill('2020'); await page.locator('#single-session').fill('May 2020');
            await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
            await page.locator('input[type=file]').last().setInputFiles({name:'TEST_same_bytes.pdf',mimeType:'application/pdf',buffer:firstBrowserPdf});
            const checksumResponse=page.waitForResponse(response=>response.url().endsWith('/api/upload/finalize'));
            await page.getByRole('button',{name:/Upload & Save as Draft/}).click();
            const checksum=await checksumResponse;
            console.log('LATE_CHECKSUM',JSON.stringify({status:checksum.status(),body:await checksum.json(),text:(await page.locator('main').innerText()).slice(-1000)}));





          }
          await context.close();
        }


        {
          const context=await browser.newContext({viewport:{width:1440,height:900}});
          await context.addCookies(superUser.cookie.split('; ').map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:BASE_URL};}));
          const page=await context.newPage(); await page.goto(BASE_URL+'/admin/papers?upload=1',{waitUntil:'domcontentloaded'});
          await page.getByRole('button',{name:'Add institution',exact:false}).click();
          const dialog=page.locator('dialog');
          await dialog.getByLabel('Code').fill('test-ui-inst-'+nonce);
          await dialog.getByLabel('Name').fill('TEST UI Institution '+nonce);
          await dialog.getByLabel('Institution type').selectOption('university');
          const instResponse=page.waitForResponse(r=>r.url().endsWith('/api/admin/institutions') && r.request().method()==='POST');
          await dialog.getByRole('button',{name:'Save'}).click();
          const instJson=await (await instResponse).json();
          if(instJson.data?.id) createdInstitutionIds.push(instJson.data.id);
          console.log('INLINE_INSTITUTION',JSON.stringify({ok:!!instJson.data?.id,error:instJson.error}));
          await page.getByRole('button',{name:'Add course to catalogue',exact:false}).click();
          await dialog.getByLabel('Code').fill('test-ui-prog-'+nonce);
          await dialog.getByLabel('Name').fill('TEST UI Course '+nonce);
          const progResponse=page.waitForResponse(r=>r.url().endsWith('/api/admin/programs') && r.request().method()==='POST');
          await dialog.getByRole('button',{name:'Save'}).click();
          const progJson=await (await progResponse).json();
          if(progJson.data?.id) createdProgramIds.push(progJson.data.id);
          console.log('INLINE_PROGRAM',JSON.stringify({ok:!!progJson.data?.id,error:progJson.error}));
          await page.getByRole('button',{name:'Add course to institution',exact:false}).click();
          await dialog.getByLabel('Code').fill('test-ui-off-'+nonce);
          await dialog.getByLabel('Name').fill('TEST UI Offering '+nonce);
          await dialog.locator('select').nth(0).selectOption(prog1.id);
          await dialog.locator('select').nth(1).selectOption(instA.id);
          await dialog.locator('select').nth(2).selectOption(instA.id);
          const offResponse=page.waitForResponse(r=>r.url().endsWith('/api/admin/offerings') && r.request().method()==='POST');
          await dialog.getByRole('button',{name:'Save'}).click();
          const offJson=await (await offResponse).json();
          console.log('INLINE_OFFERING',JSON.stringify({ok:!!offJson.data?.id,error:offJson.error}));
          await page.getByRole('button',{name:'Adopt existing scheme',exact:false}).click();
          await dialog.locator('select').nth(0).selectOption(prog1.id);
          await dialog.locator('select').nth(1).selectOption(offJson.data.id);
          await dialog.locator('select').nth(2).selectOption(sch1.id);
          await dialog.getByLabel('First admission year').fill('2020');
          await dialog.getByLabel('Last admission year, if applicable').fill('2024');
          const adoptResponse=page.waitForResponse(r=>r.url().endsWith('/api/admin/scheme-adoptions') && r.request().method()==='POST');
          await dialog.getByRole('button',{name:'Save'}).click();
          const adoptJson=await (await adoptResponse).json();
          console.log('INLINE_ADOPTION',JSON.stringify({ok:!!adoptJson.data?.id,error:adoptJson.error}));

          await page.goto(BASE_URL+'/admin/papers',{waitUntil:'domcontentloaded'});
          await page.route('**/api/papers/admin/list**',async route=>{await new Promise(resolve=>setTimeout(resolve,900));await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'TEST list unavailable'})});});
          await page.getByRole('button',{name:'Refresh'}).click();
          console.log('STATE_LOADING',await page.getByRole('button',{name:'Loading...'}).isDisabled());
          await page.getByRole('alert').filter({hasText:'TEST list unavailable'}).waitFor();
          console.log('STATE_ERROR',await page.getByRole('alert').filter({hasText:'TEST list unavailable'}).innerText());
          await page.unroute('**/api/papers/admin/list**');
          await page.getByRole('searchbox',{name:'Search papers'}).fill('TEST_NOMATCH_'+nonce);
          await page.getByRole('button',{name:'Search',exact:true}).click();
          await page.getByText('No papers matched the current filters.',{exact:false}).waitFor();
          console.log('STATE_EMPTY',await page.getByText('No papers matched the current filters.',{exact:false}).innerText());
          await page.getByRole('button',{name:'Clear filters'}).click();
          await context.close();
        }
        for (const [role,user] of [['super',superUser],['institution',adminA],['editor',editorA]]) {
          const context=await browser.newContext({viewport:{width:390,height:844}});
          await context.addCookies(user.cookie.split('; ').map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:BASE_URL};}));
          const page=await context.newPage();
          for(const path of ['/admin','/admin/papers','/admin/edit','/admin/curriculum','/admin/institutions','/admin/ai','/admin/analytics','/admin/audit','/admin/health','/admin/roles','/admin/account','/admin/feature-flags']) {
            const response=await page.goto(BASE_URL+path,{waitUntil:'domcontentloaded'});
            console.log('ROLE_ROUTE',role,path,response.status(),new URL(page.url()).pathname);
          }
          if(role==='super') {
            const subjectPath='/admin/edit/'+instA.code+'/'+offA.code+'/1/'+encodeURIComponent(subjDS.subject_code)+'?subject='+encodeURIComponent(subjDS.id);
            const response=await page.goto(BASE_URL+subjectPath,{waitUntil:'domcontentloaded'});
            console.log('SUBJECT_PAGE',response.status());
            await page.getByRole('button',{name:/Upload Single Paper/}).click();
            console.log('SUBJECT_PREFILL',JSON.stringify(await page.locator('select').evaluateAll(es=>es.slice(0,5).map(e=>e.value))));
          }
          await page.goto(BASE_URL+'/admin/papers?upload=1',{waitUntil:'domcontentloaded'});
          console.log('ROLE_INSTITUTIONS',role,JSON.stringify(await page.locator('select').first().locator('option').allTextContents()));
          await page.keyboard.press('Tab');
          console.log('KEYBOARD_FOCUS',role,JSON.stringify(await page.evaluate(()=>{const e=document.activeElement; const r=e.getBoundingClientRect();return {tag:e?.tagName,text:e?.textContent?.trim(),label:e?.getAttribute('aria-label'),left:r.left,right:r.right,viewport:innerWidth,menuExpanded:document.querySelector('[aria-label="Toggle admin navigation"]')?.getAttribute('aria-expanded')};})));

          const closedFocus=await page.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth};});
          assert.ok(closedFocus.left>=0 && closedFocus.right<=closedFocus.width, 'Closed sidebar must not receive offscreen focus');
          const menu=page.getByRole('button',{name:'Toggle admin navigation'});
          await menu.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
          assert.equal(await menu.getAttribute('aria-expanded'),'true');
          assert.equal(await page.evaluate(()=>document.activeElement.closest('#admin-sidebar')!==null),true);
          await page.keyboard.press('Escape');
          assert.equal(await menu.getAttribute('aria-expanded'),'false');
          assert.equal(await menu.evaluate(e=>document.activeElement===e),true);
          await menu.click(); await page.waitForTimeout(300);
          await page.mouse.click(380,400); await page.waitForTimeout(300);
          assert.equal(await menu.getAttribute('aria-expanded'),'false');
          assert.equal(await menu.evaluate(e=>document.activeElement===e),true);
          console.log('MOBILE_KEYBOARD_PASS',role);
          if(role==='institution' || role==='editor') {
            const scoped=page.locator('select');
            for(let i=0;i<3;i++){await scoped.nth(i).selectOption({index:1});await page.waitForTimeout(100);}
            const addLocal=page.getByRole('button',{name:/Add local elective/});
            console.log('ROLE_ADD_LOCAL',role,await addLocal.count());
            if(role==='institution') {
              await addLocal.click();
              await page.locator('dialog input').nth(0).fill('TEST_ROLE_'+nonce);
              await page.locator('dialog input').nth(1).fill('TEST Role Elective '+nonce);
              await page.locator('dialog').getByRole('button',{name:'Save'}).click();
              await page.waitForTimeout(800);
              console.log('ROLE_LOCAL_RESULT',JSON.stringify({selected:await scoped.nth(3).inputValue(),options:await scoped.nth(3).locator('option').allTextContents()}));
            }
            const cross=await page.evaluate(async id=>{const r=await fetch('/api/admin/assessment-types',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({institution_id:id,code:'TEST_FORBID',name:'TEST Forbidden'})});return r.status;},instB.id);
            console.log('ROLE_CROSS_WRITE',role,cross);
            if(role==='editor') {
              await page.locator('input[type=file]').first().setInputFiles({name:'TEST_unknown.pdf',mimeType:'application/pdf',buffer:await makeValidPdf('unknown-'+nonce)});
              await scoped.nth(3).selectOption({index:1});
              await page.getByRole('button',{name:/Continue to Exam Details/}).click();
              await page.locator('#single-category').selectOption(semCat.id);
              await page.locator('#single-year').fill('2019'); await page.locator('#single-session').fill('May 2019');
              await page.getByLabel('Main',{exact:true}).check();
              await page.getByRole('button',{name:/Continue to PDF Selection/}).click();
              let attempts=0;
              await page.route('**/api/upload/intent',async route=>{attempts++;await route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:'TEST unknown conflict'})});});
              await page.getByRole('button',{name:/Upload & Save as Draft/}).click();
              await page.waitForTimeout(400);
              console.log('UNKNOWN_INTENT',JSON.stringify({attempts,text:(await page.locator('main').innerText()).slice(-700),disabled:await page.getByRole('button',{name:/Upload & Save as Draft/}).isDisabled()}));
            }

          }

          await context.close();
        }
      } finally {await browser.close();}
    }

}
