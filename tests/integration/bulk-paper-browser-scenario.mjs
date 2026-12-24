import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { extractText } from 'unpdf';

const stamp = 'TEST_ CollegePapers stamped header';
const brandLink = 'https://collegepapers.site/';

async function paperPdf(label) {
  const pdf = await PDFDocument.create();
  pdf.setCreator('TEST_ Private PDF creator');
  const page = pdf.addPage();
  page.drawText(stamp, { x: 50, y: 750 });
  page.drawText(label, { x: 50, y: 720 });
  const link = pdf.context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [50, 750, 220, 770], Border: [0, 0, 0],
    A: { S: 'URI', URI: PDFString.of(brandLink) },
  });
  page.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(link)]));
  return Buffer.from(await pdf.save());
}

export async function runBulkPaperBrowserScenario({
  BASE_URL, serviceClient, nonce, superUser, editorA, instA, instB, prog1, prog2, sch1, sem1Sch1,
  subjDS, subjPHY, semCat, atB, createdPaperIds, createdStoragePaths,
}) {
  assert.equal(BASE_URL, 'http://127.0.0.1:3026');
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.NEXT_PUBLIC_V2_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.COLLEGEPAPERS_DEV_SUPABASE_REF, 'fixture');
  assert.equal(process.env.AI_PROCESSING_ENABLED, 'false');

  const intentBody = {
    conducting_institution_id: instA.id, academic_program_id: prog1.id, academic_scheme_id: sch1.id,
    semester_id: sem1Sch1.id, scheme_subject_id: subjDS.id, examination_category_id: semCat.id,
    examination_year: 2018, examination_session: 'Winter 2018', paper_variant: 'main',
    original_filename: 'TEST_ Bulk concurrent.pdf',
  };
  const requestIntent = (user, body) => fetch(BASE_URL + '/api/upload/intent', {
    method: 'POST', headers: { Origin: BASE_URL, Cookie: user.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const previous = await requestIntent(editorA, { ...intentBody, check_only: true });
  assert.equal(previous.status, 200);
  const attemptId = randomUUID();
  const parallel = await Promise.all([
    requestIntent(editorA, { ...intentBody, client_upload_id: attemptId }),
    requestIntent(editorA, { ...intentBody, examination_session: 'Winter_2018', client_upload_id: attemptId }),
  ]);
  const replies = await Promise.all(parallel.map(async (response) => {
    const json = await response.json();
    if (response.status === 201) {
      createdPaperIds.push(json.paper_id);
      createdStoragePaths.push(json.storage_path);
    }
    return { status: response.status, json };
  }));
  assert.deepEqual(replies.map((item) => item.status).sort(), [201, 409]);
  const reserved = replies.find((item) => item.status === 201).json.paper_id;
  assert.equal(replies.find((item) => item.status === 409).json.existing_paper_id, reserved);
  const checkAttempt = (user) => fetch(`${BASE_URL}/api/admin/papers/${attemptId}/upload-status?by=upload`, {
    headers: { Cookie: user.cookie },
  });
  assert.equal((await (await checkAttempt(editorA)).json()).id, reserved);
  assert.equal((await checkAttempt(superUser)).status, 404);
  assert.equal((await requestIntent(editorA, { ...intentBody, conducting_institution_id: instB.id, check_only: true })).status, 403);

  const executablePath = process.env.COLLEGEPAPERS_CHROME_EXECUTABLE;
  const { chromium } = await import(pathToFileURL(process.env.COLLEGEPAPERS_PLAYWRIGHT_MODULE).href);
  const browser = await chromium.launch({ executablePath, headless: true });
  const filenames = [
    `TEST_${instA.short_name}_B.C.A_${sch1.code}_sem-I_${subjDS.subject_code}_ESE_Winter_2017.pdf`,
    `TEST_${instB.short_name}_B.Com_1st Sem_${subjPHY.subject_code}_${atB.code}_Internal_May-June_2019.pdf`,
    `TEST_${instA.short_name}_BCA_${sch1.code}_Semi-unknown_ESE_Winter_2016.pdf`,
  ];
  const payloads = await Promise.all(filenames.map(async (name, index) => ({
    name, mimeType: 'application/pdf', buffer: await paperPdf(`TEST_ Bulk page ${index} ${nonce}`),
  })));
  try {
    const open = async (user) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.addCookies(user.cookie.split('; ').map((pair) => {
        const separator = pair.indexOf('=');
        return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: BASE_URL };
      }));
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      await page.goto(BASE_URL + '/admin/papers');
      await page.getByRole('tab', { name: 'Bulk Upload' }).click();
      return page;
    };

    const editor = await open(editorA);
    await editor.locator('input[type=file]').setInputFiles(payloads[0]);
    await editor.getByRole('button', { name: 'Edit details' }).click();
    assert.equal(await editor.getByRole('button', { name: /Add (shared subject|course offering|academic period)/ }).count(), 0);
    assert.equal(await editor.getByLabel('Institution', { exact: true }).locator('option').count(), 2);
    await editor.context().close();

    const page = await open(superUser);
    const row = (index) => page.getByRole('row').filter({ hasText: filenames[index] });
    const chooseFiles = () => page.locator('input[type=file]');
    await chooseFiles().setInputFiles(payloads);
    await row(2).getByRole('button', { name: 'Edit details' }).click();
    await page.getByLabel('Academic period', { exact: true }).selectOption(sem1Sch1.id);
    await page.getByRole('button', { name: 'Add shared subject' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Code', { exact: true }).fill('TEST_BULK_' + nonce);
    await dialog.getByLabel('Name', { exact: true }).fill('TEST_ Bulk missing subject');
    await dialog.getByRole('button', { name: /Add|Save/ }).click();
    await row(2).getByText(/Bulk missing subject/).waitFor();
    await row(2).getByRole('checkbox').check();
    await row(0).getByRole('button', { name: 'Edit details' }).click();
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await row(2).getByText(/Winter 2017/).waitFor();
    await row(2).getByRole('button', { name: 'Skip' }).click();
    await page.getByLabel('Main', { exact: true }).check();
    await page.getByRole('button', { name: 'Done editing' }).click();
    await row(1).getByRole('button', { name: 'Edit details' }).click();
    await page.getByLabel('ATKT', { exact: true }).check();
    await page.getByRole('button', { name: 'Done editing' }).click();
    await page.getByRole('tab', { name: 'Manage Papers' }).click();
    await page.getByRole('tab', { name: 'Bulk Upload' }).click();
    await row(1).getByText(/May-June 2019/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.equal(await row(0).getByRole('link', { name: 'Preview PDF' }).count(), 1);

    const papers = new Map();
    let intentCount = 0;
    await page.route('**/api/upload/intent', async (route) => {
      const request = route.request().postDataJSON();
      const response = await route.fetch();
      if (!request.check_only) intentCount++;
      if (response.status() === 201) {
        const json = await response.json();
        createdPaperIds.push(json.paper_id);
        createdStoragePaths.push(json.storage_path);
        papers.set(request.original_filename, json.paper_id);
      }
      await route.fulfill({ response });
    });
    await page.route('**/api/upload/finalize', async (route) => {
      const paperId = route.request().postDataJSON().paper_id;
      const response = await route.fetch();
      if (paperId === papers.get(filenames[1])) {
        assert.equal(response.status(), 200);
        await route.abort();
      } else {
        await route.fulfill({ response });
      }
    });
    await page.getByRole('button', { name: 'Select all', exact: true }).click();
    await page.getByRole('button', { name: 'Upload 2 as drafts' }).evaluate((button) => {
      button.click();
      button.click();
    });
    await row(0).getByText('Verified draft', { exact: true }).waitFor();
    await row(1).getByRole('button', { name: 'Check and continue' }).waitFor();
    assert.equal(intentCount, 2);
    await page.reload();
    await page.getByRole('tab', { name: 'Bulk Upload' }).click();
    await row(0).getByRole('button', { name: 'Check and continue' }).click();
    await row(0).getByText('Verified draft', { exact: true }).waitFor();
    await row(1).getByRole('button', { name: 'Check and continue' }).click();
    await row(1).getByText('Verified draft', { exact: true }).waitFor();
    assert.equal(intentCount, 2);

    await page.getByRole('button', { name: 'Select all', exact: true }).click();
    await page.getByRole('button', { name: 'Publish 2 selected drafts' }).click();
    await row(0).getByText('Published', { exact: true }).waitFor();
    await row(1).getByText('Published', { exact: true }).waitFor();

    const { data: stored, error } = await serviceClient.from('papers').select('storage_path, is_published')
      .eq('id', papers.get(filenames[0])).single();
    assert.ifError(error);
    assert.equal(stored.is_published, true);
    const { data: blob, error: downloadError } = await serviceClient.storage.from('papers').download(stored.storage_path);
    assert.ifError(downloadError);
    const clean = new Uint8Array(await blob.arrayBuffer());
    const { text } = await extractText(clean.slice());
    assert.ok(text.join(' ').includes(stamp));
    const pdf = await PDFDocument.load(clean, { updateMetadata: false });
    const annotations = pdf.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    const annotation = annotations.lookup(0, PDFDict);
    assert.equal(annotation.lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI'), PDFString).decodeText(), brandLink);
    assert.equal(pdf.getCreator(), undefined);

    await chooseFiles().setInputFiles(payloads[1]);
    const duplicate = row(1).filter({ hasText: 'Ready for review' });
    await duplicate.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Check selected' }).click();
    await row(1).getByText('Possible replacement', { exact: true }).waitFor();
    assert.equal(intentCount, 2);
    await page.context().close();
    console.log('  ✓ Bulk mixed programmes, RBAC, missing subject, duplicate reservation, interrupted response recovery, publication, stamp and links verified.');
  } finally {
    await browser.close();
  }
}
