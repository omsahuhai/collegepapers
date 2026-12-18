import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const testState = {
  fromHandler: null,
  rpcHandler: null,
  flagsHandler: null,
};

globalThis.__pro10UnitTest = {
  get state() {
    return testState;
  },
};

function createStubExports() {
  const fromImpl = `
    export const supabasePublic = {
      from(table) {
        return globalThis.__pro10UnitTest.state.fromHandler('public', table);
      },
    };
  `;
  const serverImpl = `
    export const supabase = {
      from(table) {
        return globalThis.__pro10UnitTest.state.fromHandler('server', table);
      },
      rpc(name, payload) {
        return globalThis.__pro10UnitTest.state.rpcHandler(name, payload);
      },
    };
  `;
  const flagsImpl = `
    export async function readFeatureFlags(keys, opts) {
      return globalThis.__pro10UnitTest.state.flagsHandler(keys, opts);
    }
  `;
  return { fromImpl, serverImpl, flagsImpl };
}

const { fromImpl, serverImpl, flagsImpl } = createStubExports();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { url: 'data:text/javascript,export default {};', shortCircuit: true };
    }
    if (
      specifier === '../supabase-public.js' ||
      specifier === './supabase-public.js' ||
      specifier.endsWith('/lib/supabase-public.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(fromImpl), shortCircuit: true };
    }
    if (
      specifier === '../supabase.js' ||
      specifier === './supabase.js' ||
      specifier.endsWith('/lib/supabase.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(serverImpl), shortCircuit: true };
    }
    if (
      specifier === '../feature-flags.js' ||
      specifier === './feature-flags.js' ||
      specifier.endsWith('/lib/feature-flags.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(flagsImpl), shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL('../../' + specifier.slice(2), import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  DEFAULT_MAX_PAGES,
  DEFAULT_PAGE_SIZE,
  chunkArray,
  fetchAllPaginated,
  mapWithConcurrency,
} = await import('../../lib/data/pagination.js');

const {
  getInstitutionOfferingSemesters,
  getInstitutionOfferingsOverview,
  getInstitutionWithOfferings,
  listAffiliatedColleges,
  listInstitutions,
  resolveParentUniversityForInstitution,
} = await import('../../lib/data/catalogue.js');

const {
  SITE_ORIGIN,
  buildCollegesMetadata,
  buildHomeMetadata,
  buildInstitutionMetadata,
  buildOfferingMetadata,
  buildSemesterMetadata,
  buildSubjectMetadata,
  formatInstitutionLocation,
  formatYearRange,
  institutionDisplayLabel,
  noIndexMetadata,
  safeSubjectSlug,
} = await import('../../lib/seo/shared.mjs');

const {
  DEFAULT_SITEMAP_PAGE_SIZE,
  MAX_SITEMAP_XML_BYTES,
  MAX_TOTAL_SITEMAP_LOCATIONS,
  buildSitemapIndexXml,
  buildUrlsetXml,
  escapeXml,
  getConfiguredSitemapPageSize,
  partitionSitemapLocations,
  resolveSitemapXmlResponse,
} = await import('../../lib/seo/sitemap-xml.mjs');

const {
  discoverEligibleCatalogue,
  evaluateInstitutionVisibility,
  getInstitutionEligibilitySummary,
  getOfferingEligibilitySummary,
  getSemesterEligibilitySummary,
  getSubjectSiblingEligibility,
  getUniversityDirectoryEligibility,
} = await import('../../lib/seo/discovery.js');

const {
  MAX_SITEMAP_CACHE_HOSTS,
  invalidateSitemapCache,
  normalizeSitemapHostKey,
  sitemapLocations,
} = await import('../../lib/seo/sitemap.js');

const { revalidatePublicCatalogue, runWithPublicDataCache } = await import('../../lib/cache/public-cache.js');
const { GET: sitemapIndexGet } = await import('../../app/sitemap.xml/route.js');
const { GET: sitemapSegmentGet } = await import('../../app/sitemap/[segment]/route.js');

const { listVisiblePapersForStudent } = await import('../../lib/data/papers.js');

function makeQueryBuilder(table, executor) {
  const ctx = {
    table,
    selectArg: null,
    eqs: [],
    ins: [],
    ltes: [],
    ors: [],
    orders: [],
    limitVal: null,
    rangeArgs: null,
    isMaybeSingle: false,
  };
  const builder = {
    select(arg) {
      ctx.selectArg = arg;
      return builder;
    },
    eq(col, val) {
      ctx.eqs.push([col, val]);
      return builder;
    },
    in(col, vals) {
      ctx.ins.push([col, vals]);
      return builder;
    },
    lte(col, val) {
      ctx.ltes.push([col, val]);
      return builder;
    },
    or(expr) {
      ctx.ors.push(expr);
      return builder;
    },
    order(col, opts) {
      ctx.orders.push([col, opts]);
      return builder;
    },
    limit(n) {
      ctx.limitVal = n;
      return builder;
    },
    range(from, to) {
      ctx.rangeArgs = [from, to];
      return builder;
    },
    maybeSingle() {
      ctx.isMaybeSingle = true;
      return Promise.resolve(executor(ctx));
    },
    then(resolve, reject) {
      return Promise.resolve(executor(ctx)).then(resolve, reject);
    },
  };
  return builder;
}

function sliceForRange(rows, rangeArgs) {
  if (!rangeArgs) return rows;
  const [from, to] = rangeArgs;
  return rows.slice(from, to + 1);
}

// ============================================================================
// 1. Pagination, chunking, concurrency
// ============================================================================

test('fetchAllPaginated fetches >1,000 rows across multiple pages without truncation', async () => {
  assert.equal(DEFAULT_PAGE_SIZE, 1000);
  assert.equal(DEFAULT_MAX_PAGES, 100);
  const allRows = Array.from({ length: 2345 }, (_, idx) => ({ id: `row-${idx}` }));
  const ranges = [];

  const result = await fetchAllPaginated(async (from, to) => {
    ranges.push([from, to]);
    return { data: allRows.slice(from, to + 1), error: null };
  });

  assert.equal(result.length, 2345);
  assert.deepEqual(ranges, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
  assert.equal(result[0].id, 'row-0');
  assert.equal(result[2344].id, 'row-2344');
});

test('fetchAllPaginated handles exact pageSize multiples and un-paginated mocks safely', async () => {
  const exactRows = Array.from({ length: 2000 }, (_, idx) => ({ id: idx }));
  const exactRanges = [];
  const exactResult = await fetchAllPaginated(async (from, to) => {
    exactRanges.push([from, to]);
    return { data: exactRows.slice(from, to + 1), error: null };
  });
  assert.equal(exactResult.length, 2000);
  assert.equal(exactRanges.length, 3);

  let unpaginatedCalls = 0;
  const unpaginatedResult = await fetchAllPaginated(async () => {
    unpaginatedCalls += 1;
    return { data: Array.from({ length: 1250 }, (_, idx) => ({ id: idx })), error: null };
  });
  assert.equal(unpaginatedCalls, 1);
  assert.equal(unpaginatedResult.length, 1250);
});

test('fetchAllPaginated throws immediately on query error and on maxPages exhaustion', async () => {
  let calls = 0;
  await assert.rejects(
    fetchAllPaginated(async (from, to) => {
      calls += 1;
      if (calls === 1) {
        return { data: Array.from({ length: 10 }, (_, i) => ({ id: i })), error: null };
      }
      return { data: null, error: { message: 'TEST_page2_failure' } };
    }, { pageSize: 10, label: 'test.query' }),
    /TEST_page2_failure/
  );
  assert.equal(calls, 2);

  await assert.rejects(
    fetchAllPaginated(async () => ({
      data: Array.from({ length: 5 }, (_, i) => ({ id: i })),
      error: null,
    }), { pageSize: 5, maxPages: 3, label: 'test.bounded' }),
    /exceeded maximum pagination bound \(3 pages\)/
  );
});

test('chunkArray and mapWithConcurrency preserve boundaries, order, and concurrency cap', async () => {
  assert.deepEqual(chunkArray([], 500), []);
  assert.deepEqual(chunkArray([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.throws(() => chunkArray([1], 0), /positive integer/);

  let active = 0;
  let maxActive = 0;
  const input = [40, 10, 30, 5, 25, 15, 20];
  const output = await mapWithConcurrency(input, 3, async (ms, idx) => {
    active += 1;
    if (active > maxActive) maxActive = active;
    await new Promise((r) => setTimeout(r, ms));
    active -= 1;
    return `${idx}:${ms}`;
  });
  assert.ok(maxActive <= 3, `expected maxActive <= 3, got ${maxActive}`);
  assert.deepEqual(output, ['0:40', '1:10', '2:30', '3:5', '4:25', '5:15', '6:20']);
});

// ============================================================================
// 2. lib/data/catalogue.js pagination & explicit error propagation
// ============================================================================

test('listInstitutions paginates >1,000 institutions and propagates errors', async () => {
  const institutions = Array.from({ length: 1120 }, (_, i) => ({
    id: `inst-${i}`,
    name: `TEST_Inst_${String(i).padStart(4, '0')}`,
    short_name: `TI${i}`,
    code: `TEST_inst_${i}`,
    logo_url: null,
    district: 'Raipur',
    state: 'Chhattisgarh',
    institution_type: 'autonomous_college',
  }));

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      assert.equal(table, 'institutions');
      return { data: sliceForRange(institutions, ctx.rangeArgs), error: null };
    });

  const okRes = await listInstitutions();
  assert.equal(okRes.error, null);
  assert.equal(okRes.data.length, 1120);

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: null, error: new Error('TEST_inst_db_error') }));

  const errRes = await listInstitutions();
  assert.equal(errRes.data.length, 0);
  assert.match(errRes.error.message, /TEST_inst_db_error/);
});

test('listAffiliatedColleges paginates and propagates relationship or direct-offering errors', async () => {
  const uni = { id: 'uni-1', code: 'TEST_u', name: 'TEST_U', institution_type: 'university' };

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      if (table === 'institutions') return { data: uni, error: null };
      if (table === 'institution_relationships') {
        return { data: null, error: new Error('TEST_rel_error') };
      }
      if (table === 'institution_course_offerings') return { data: [], error: null };
      throw new Error('Unexpected table ' + table);
    });

  let res = await listAffiliatedColleges('TEST_u');
  assert.match(res.error.message, /TEST_rel_error/);
  assert.equal(res.colleges.length, 0);

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      if (table === 'institutions') return { data: uni, error: null };
      if (table === 'institution_relationships') return { data: [], error: null };
      if (table === 'institution_course_offerings') {
        return { data: null, error: new Error('TEST_direct_off_error') };
      }
      throw new Error('Unexpected table ' + table);
    });

  res = await listAffiliatedColleges('TEST_u');
  assert.match(res.error.message, /TEST_direct_off_error/);
});

test('loadInstitutionOfferingsCore propagates errors from semesters, scheme_subjects, and offering_local_subjects', async () => {
  const inst = { id: 'inst-1', code: 'TEST_c', name: 'TEST_College', institution_type: 'autonomous_college' };
  const offering = {
    id: 'off-1',
    code: 'TEST_prog',
    display_name: 'TEST_Prog',
    is_active: true,
    academic_program_id: 'prog-1',
    academic_programs: { name: 'TEST_Prog', code: 'TP', award_name: 'B.Sc.', degree_level: 'UG' },
    adoptions: [{ id: 'ad-1', is_current: true, batch_start: 2022, academic_scheme_id: 'sch-1', academic_schemes: { id: 'sch-1', name: 'S1', code: 'S1' } }],
  };

  for (const failingTable of ['semesters', 'scheme_subjects', 'offering_local_subjects']) {
    testState.fromHandler = (_client, table) =>
      makeQueryBuilder(table, (ctx) => {
        if (table === 'institutions') return { data: inst, error: null };
        if (table === 'institution_course_offerings') return { data: [offering], error: null };
        if (table === failingTable) return { data: null, error: new Error(`TEST_fail_${failingTable}`) };
        if (table === 'semesters') return { data: [{ id: 'sem-1' }], error: null };
        return { data: [], error: null };
      });

    const res =
      failingTable === 'semesters'
        ? await getInstitutionWithOfferings('TEST_c').then(() =>
            // semesters is only queried when targetSemesterNumber is provided
            import('../../lib/data/catalogue.js').then((m) =>
              m.getInstitutionOfferingSemesterSubjects('TEST_c', 'TEST_prog', 1)
            )
          )
        : await getInstitutionOfferingSemesters('TEST_c', 'TEST_prog');

    assert.equal(res.data, null, `expected data=null on ${failingTable} failure`);
    assert.deepEqual(res.offerings, []);
    assert.match(res.error.message, new RegExp(`TEST_fail_${failingTable}`));
  }

  // Overview retains academic_program_id & adoptions without fetching subjects
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => {
      if (table === 'institutions') return { data: inst, error: null };
      if (table === 'institution_course_offerings') return { data: [offering], error: null };
      throw new Error(`Unexpected query to ${table} in overview mode`);
    });
  const overview = await getInstitutionOfferingsOverview('TEST_c');
  assert.equal(overview.error, null);
  assert.equal(overview.offerings[0].academic_program_id, 'prog-1');
  assert.equal(overview.offerings[0].adoptions.length, 1);
});

test('resolveParentUniversityForInstitution returns null when missing and throws on PostgREST error', async () => {
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: null, error: null }));
  assert.equal(await resolveParentUniversityForInstitution('inst-1'), null);

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: null, error: new Error('TEST_parent_db_error') }));
  await assert.rejects(resolveParentUniversityForInstitution('inst-1'), /TEST_parent_db_error/);
});

// ============================================================================
// 3. lib/seo/shared.mjs DB-driven location, aliases, and metadata builders
// ============================================================================

test('location, display label, and year-range helpers never invent Raipur/Chhattisgarh defaults', () => {
  assert.equal(formatInstitutionLocation({ district: 'Raipur', state: 'Chhattisgarh' }), 'Raipur, Chhattisgarh');
  assert.equal(formatInstitutionLocation({ district: 'Bilaspur', state: 'Madhya Pradesh' }), 'Bilaspur, Madhya Pradesh');
  assert.equal(formatInstitutionLocation({ district: 'Raipur', state: 'raipur' }), 'Raipur');
  assert.equal(formatInstitutionLocation({ district: null, state: null }), '');
  assert.equal(formatInstitutionLocation(null), '');

  assert.equal(institutionDisplayLabel({ name: 'TEST_University', short_name: 'TU' }), 'TEST_University (TU)');
  assert.equal(institutionDisplayLabel({ name: 'TEST_University', short_name: 'test_university' }), 'TEST_University');
  assert.equal(institutionDisplayLabel({ name: 'TEST_University', short_name: null }), 'TEST_University');

  assert.equal(formatYearRange([]), null);
  assert.equal(formatYearRange(['invalid']), null);
  assert.equal(formatYearRange([2025]), '2025');
  assert.equal(formatYearRange(['Nov-Dec 2022', 2025, 2024]), '2022–2025');
});

test('noIndexMetadata and home/ancestor builders enforce noindex & verified DB locations', () => {
  const emptyNoIndex = noIndexMetadata();
  assert.deepEqual(emptyNoIndex, { robots: { index: false, follow: false } });
  assert.equal(emptyNoIndex.openGraph, undefined);
  assert.equal(emptyNoIndex.twitter, undefined);
  assert.equal(emptyNoIndex.alternates, undefined);

  const nonRaipurHome = buildHomeMetadata([
    { id: '1', name: 'TEST_Bilaspur Inst', district: 'Bilaspur', state: 'TEST_State' },
  ]);
  assert.match(nonRaipurHome.description, /Bilaspur, TEST_State/);
  assert.equal(nonRaipurHome.description.includes('Raipur'), false);
  assert.equal(nonRaipurHome.description.includes('Chhattisgarh'), false);

  const raipurHome = buildHomeMetadata([
    { id: '1', name: 'TEST_Raipur Inst', district: 'Raipur', state: 'Chhattisgarh' },
  ]);
  assert.match(raipurHome.description, /Raipur, Chhattisgarh/);

  const uni = { id: 'u1', code: 'TEST_u', name: 'TEST_Uni', short_name: 'TU', district: 'Durg', state: 'Chhattisgarh' };
  const off = { id: 'o1', code: 'TEST_bca', display_name: 'TEST_BCA' };

  assert.deepEqual(buildCollegesMetadata(uni, { isEligible: false }), { robots: { index: false, follow: false } });
  assert.deepEqual(buildInstitutionMetadata(uni, null, { isEligible: false }), { robots: { index: false, follow: false } });
  assert.deepEqual(buildOfferingMetadata(uni, off, { isEligible: false }), { robots: { index: false, follow: false } });
  assert.deepEqual(buildSemesterMetadata(uni, off, 1, { isEligible: false }), { robots: { index: false, follow: false } });

  const colMeta = buildCollegesMetadata(uni, { isEligible: true, collegeCount: 3, paperCount: 12, years: [2023, 2025] });
  assert.equal(colMeta.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_u/colleges`);
  assert.match(colMeta.title, /Durg Question Papers/);
  assert.match(colMeta.description, /Durg, Chhattisgarh/);
  assert.equal(colMeta.title.includes('Raipur'), false);

  const instMeta = buildInstitutionMetadata(uni, null, { isEligible: true, offeringCount: 2, paperCount: 10, years: [2024] });
  assert.equal(instMeta.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_u`);
  assert.match(instMeta.description, /2024/);

  const offMeta = buildOfferingMetadata(uni, off, { isEligible: true, semesterCount: 2, paperCount: 8, years: [2022, 2025] });
  assert.equal(offMeta.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_u/TEST_bca`);

  const semMeta = buildSemesterMetadata(uni, off, 1, { isEligible: true, subjectCount: 4, paperCount: 8, years: [2025] });
  assert.equal(semMeta.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_u/TEST_bca/1`);
});

test('buildSubjectMetadata handles private-only clean URL, ?category=private, empty, and identical subject_name', () => {
  const institution = { code: 'TEST_c', name: 'TEST_College', short_name: 'TC', district: 'Bilaspur', state: 'TEST_State' };
  const offering = { code: 'TEST_p', display_name: 'TEST_Prog' };
  const subA = { id: 's1', subject_code: 'CS101', subject_name: 'TEST_Physics' };
  const subB = { id: 's2', subject_code: 'CS102', subject_name: 'TEST_Physics' };

  const privateClean = buildSubjectMetadata({
    institution,
    offering,
    semesterNumber: 1,
    subject: subA,
    safeSlug: 'CS101',
    category: 'regular',
    isEligible: true,
    summary: { regularCount: 0, privateCount: 2, totalCount: 2, years: [2024, 2025], examTypes: ['Annual Exam'] },
  });
  assert.equal(privateClean.robots, undefined);
  assert.equal(privateClean.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_c/TEST_p/1/CS101`);
  assert.ok(privateClean.openGraph);
  assert.ok(privateClean.twitter);
  assert.match(privateClean.description, /Private student category/);

  const privateQuery = buildSubjectMetadata({
    institution,
    offering,
    semesterNumber: 1,
    subject: subA,
    safeSlug: 'CS101',
    category: 'private',
    isEligible: true,
    summary: { regularCount: 0, privateCount: 2, totalCount: 2, years: [2024, 2025], examTypes: ['Annual Exam'] },
  });
  assert.deepEqual(privateQuery.robots, { index: false, follow: false });
  assert.equal(privateQuery.alternates.canonical, `${SITE_ORIGIN}/institutions/TEST_c/TEST_p/1/CS101`);
  assert.equal(privateQuery.openGraph, undefined);
  assert.equal(privateQuery.twitter, undefined);

  const emptySub = buildSubjectMetadata({
    institution,
    offering,
    semesterNumber: 1,
    subject: subA,
    safeSlug: 'CS101',
    category: 'regular',
    isEligible: false,
    summary: { regularCount: 0, privateCount: 0, totalCount: 0, years: [], examTypes: [] },
  });
  assert.deepEqual(emptySub, { robots: { index: false, follow: false } });

  const metaB = buildSubjectMetadata({
    institution,
    offering,
    semesterNumber: 1,
    subject: subB,
    safeSlug: 'CS102',
    category: 'regular',
    isEligible: true,
    summary: { regularCount: 1, privateCount: 0, totalCount: 1, years: [2025], examTypes: ['Semester Exam'] },
  });
  assert.notEqual(privateClean.title, metaB.title);
  assert.notEqual(privateClean.description, metaB.description);
});

// ============================================================================
// 4. lib/seo/sitemap-xml.mjs partitioning (>45,000 URLs & byte limit)
// ============================================================================

test('getConfiguredSitemapPageSize validates SITEMAP_MAX_URLS bounds', () => {
  assert.equal(DEFAULT_SITEMAP_PAGE_SIZE, 45000);
  assert.equal(MAX_SITEMAP_XML_BYTES, 45 * 1024 * 1024);
  assert.equal(getConfiguredSitemapPageSize({}), 45000);
  assert.equal(getConfiguredSitemapPageSize({ SITEMAP_MAX_URLS: '5' }), 5);
  assert.equal(getConfiguredSitemapPageSize({ SITEMAP_MAX_URLS: '45000' }), 45000);
  for (const invalid of ['', '0', '-5', '45001', '1.5', 'abc']) {
    assert.equal(getConfiguredSitemapPageSize({ SITEMAP_MAX_URLS: invalid }), 45000, invalid);
  }
});

test('partitionSitemapLocations and resolveSitemapXmlResponse split >45,000 URLs and enforce byte limits', () => {
  assert.equal(escapeXml('a&b<c>"d\'e'), 'a&amp;b&lt;c&gt;&quot;d&apos;e');

  const urls = Array.from({ length: 45005 }, (_, i) => `${SITE_ORIGIN}/institutions/TEST_i/TEST_o/1/S_${i}`);
  const chunks = partitionSitemapLocations(urls);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 45000);
  assert.equal(chunks[1].length, 5);

  const indexResp = resolveSitemapXmlResponse({ locations: urls, segment: null });
  assert.equal(indexResp.kind, 'sitemapindex');
  assert.match(indexResp.xml, /<sitemapindex/);
  assert.match(indexResp.xml, /\/sitemap\/1\.xml/);
  assert.match(indexResp.xml, /\/sitemap\/2\.xml/);
  assert.equal(indexResp.xml.includes('/sitemap/3.xml'), false);

  const seg1 = resolveSitemapXmlResponse({ locations: urls, segment: '1.xml' });
  assert.equal(seg1.kind, 'urlset');
  assert.match(seg1.xml, /S_0<\/loc>/);
  assert.equal(seg1.xml.includes('S_45000</loc>'), false);

  const seg2 = resolveSitemapXmlResponse({ locations: urls, segment: '2.xml' });
  assert.equal(seg2.kind, 'urlset');
  assert.match(seg2.xml, /S_45000<\/loc>/);
  assert.match(seg2.xml, /S_45004<\/loc>/);

  for (const badSeg of ['0.xml', '3.xml', 'abc.xml', '1', '../1.xml', '']) {
    assert.equal(resolveSitemapXmlResponse({ locations: urls, segment: badSeg }).kind, 'not_found', badSeg);
  }

  // Single-chunk catalogue returns urlset at /sitemap.xml and not_found for /sitemap/1.xml
  const small = [`${SITE_ORIGIN}/`, `${SITE_ORIGIN}/institutions/TEST_i`];
  assert.equal(resolveSitemapXmlResponse({ locations: small, segment: null }).kind, 'urlset');
  assert.equal(resolveSitemapXmlResponse({ locations: small, segment: '1.xml' }).kind, 'not_found');

  // Byte-limit split before pageSize
  const byteChunks = partitionSitemapLocations(
    [
      `${SITE_ORIGIN}/institutions/TEST_a/TEST_long_slug_1`,
      `${SITE_ORIGIN}/institutions/TEST_a/TEST_long_slug_2`,
      `${SITE_ORIGIN}/institutions/TEST_a/TEST_long_slug_3`,
    ],
    100,
    250
  );
  assert.equal(byteChunks.length, 3);
  for (const ch of byteChunks) {
    assert.ok(Buffer.byteLength(buildUrlsetXml(ch), 'utf8') <= 250);
  }
  assert.equal(buildSitemapIndexXml(2, SITE_ORIGIN).includes('<sitemapindex'), true);
});

// ============================================================================
// 5. lib/seo/discovery.js D1/D1a, D4, D5, overrides, dot-codes, pagination
// ============================================================================

test('evaluateInstitutionVisibility enforces D1/D1a, D4, D5 private-only, overrides, and dot exclusions', async () => {
  const instA = { id: 'inst-a', code: 'TEST_A', name: 'TEST_College_A', institution_type: 'autonomous_college' };
  const instB = { id: 'inst-b', code: 'TEST_B', name: 'TEST_College_B', institution_type: 'autonomous_college' };
  const offA = { id: 'off-a', institution_id: 'inst-a', academic_program_id: 'prog-1', code: 'TEST_prog', display_name: 'TEST_Prog', is_active: true };
  const offB = { id: 'off-b', institution_id: 'inst-b', academic_program_id: 'prog-1', code: 'TEST_prog', display_name: 'TEST_Prog', is_active: true };
  const adoptions = [
    // D4 historical adoption (is_current: false)
    { id: 'ad-a', institution_course_offering_id: 'off-a', academic_scheme_id: 'sch-hist', is_current: false },
    { id: 'ad-b', institution_course_offering_id: 'off-b', academic_scheme_id: 'sch-hist', is_current: false },
  ];
  const sem1 = { id: 'sem-1', semester_number: 1 };
  const schemeSubjects = [
    { id: 'sub-internal', academic_scheme_id: 'sch-hist', semester_id: 'sem-1', subject_code: 'TEST_int', subject_name: 'TEST_Internal', semester: sem1, is_active: true },
    { id: 'sub-priv', academic_scheme_id: 'sch-hist', semester_id: 'sem-1', subject_code: 'TEST_priv', subject_name: 'TEST_Priv', semester: sem1, is_active: true },
    { id: 'sub-dot', academic_scheme_id: 'sch-hist', semester_id: 'sem-1', subject_code: '..', subject_name: '..', semester: sem1, is_active: true },
    { id: 'sub-excl', academic_scheme_id: 'sch-hist', semester_id: 'sem-1', subject_code: 'TEST_excl', subject_name: 'TEST_Excl', semester: sem1, is_active: true },
  ];
  const papers = [
    {
      id: 'p-internal',
      academic_program_id: 'prog-1',
      scheme_subject_id: 'sub-internal',
      examination_year: 2025,
      examination_category: { category_code: 'internal_exams', display_name: 'Internal Exam' },
      assessment_type: { name: 'Mid Sem' },
      paper_student_categories: [{ student_category: 'regular' }],
      is_published: true,
    },
    {
      id: 'p-priv-only',
      academic_program_id: 'prog-1',
      scheme_subject_id: 'sub-priv',
      examination_year: 2024,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'Annual' },
      paper_student_categories: [{ student_category: 'private' }],
      is_published: true,
    },
    {
      id: 'p-dot-only',
      academic_program_id: 'prog-1',
      scheme_subject_id: 'sub-dot',
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      paper_student_categories: [{ student_category: 'regular' }],
      is_published: true,
    },
    {
      id: 'p-excluded',
      academic_program_id: 'prog-1',
      scheme_subject_id: 'sub-excl',
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      paper_student_categories: [{ student_category: 'regular' }, { student_category: 'private' }],
      is_published: true,
    },
  ];

  const rpcLog = [];
  const fakeRpcClient = {
    async rpc(name, payload) {
      assert.equal(name, 'filter_visible_papers_for_institution');
      rpcLog.push(payload);
      const { p_paper_ids, p_institution_id, p_student_category } = payload;
      const visible = [];
      for (const id of p_paper_ids) {
        // D1/D1a: p-internal visible ONLY to inst-a + regular
        if (id === 'p-internal' && p_institution_id === 'inst-a' && p_student_category === 'regular') {
          visible.push({ paper_id: id });
        }
        // D5: p-priv-only visible ONLY to inst-a + private (not inst-b)
        if (id === 'p-priv-only' && p_institution_id === 'inst-a' && p_student_category === 'private') {
          visible.push({ paper_id: id });
        }
        // Manual exclude veto: p-excluded denied everywhere; p-dot-only ignored before RPC because safeSlug === null
        if (id === 'p-dot-only') {
          visible.push({ paper_id: id });
        }
      }
      return { data: visible, error: null };
    },
  };

  const result = await evaluateInstitutionVisibility({
    institutionsById: new Map([
      ['inst-a', instA],
      ['inst-b', instB],
    ]),
    offerings: [offA, offB],
    adoptions,
    schemeSubjects,
    localSubjects: [],
    papers,
    concurrency: 2,
    rpcClient: fakeRpcClient,
  });

  // inst-a is eligible via D4 historical adoption (p-internal regular + p-priv-only private); dot-only & excluded are omitted
  const statsA = result.get('inst-a');
  assert.equal(statsA.isEligible, true);
  assert.equal(statsA.paperIds.size, 2);
  const leavesA = statsA.eligibleOfferings.get('off-a').eligibleSemesters.get(1).eligibleLeaves;
  assert.deepEqual(
    leavesA.map((l) => ({ slug: l.safeSlug, reg: l.regularCount, priv: l.privateCount })),
    [
      { slug: 'TEST_int', reg: 1, priv: 0 },
      { slug: 'TEST_priv', reg: 0, priv: 1 },
    ]
  );

  // inst-b only had p-internal (denied by D1), p-priv-only (denied), p-excluded (vetoed), p-dot-only (null safeSlug) -> NOT eligible
  const statsB = result.get('inst-b');
  assert.equal(statsB.isEligible, false);
  assert.equal(statsB.eligibleOfferings.size, 0);

  // Verify private RPC fallback only received non-regular, private-capable candidate IDs (never p-internal or p-dot-only)
  const instAPrivateCall = rpcLog.find((c) => c.p_institution_id === 'inst-a' && c.p_student_category === 'private');
  assert.ok(instAPrivateCall);
  assert.equal(instAPrivateCall.p_paper_ids.includes('p-internal'), false);
  assert.equal(instAPrivateCall.p_paper_ids.includes('p-dot-only'), false);
  assert.deepEqual(instAPrivateCall.p_paper_ids.sort(), ['p-excluded', 'p-priv-only']);
});

test('discoverEligibleCatalogue paginates >1,000 papers, chunks RPCs by 500, and respects flag-off / errors', async () => {
  // 1. Flag off -> returns only root '/'
  testState.flagsHandler = async () => ({ previous_year_papers: false });
  testState.fromHandler = () => {
    throw new Error('Should not query DB when flag is off');
  };
  const disabled = await discoverEligibleCatalogue();
  assert.deepEqual(disabled, { enabled: false, locations: [`${SITE_ORIGIN}/`] });

  // 2. Flag error -> rejects (fail closed)
  testState.flagsHandler = async () => {
    throw new Error('TEST_flag_unavailable');
  };
  await assert.rejects(discoverEligibleCatalogue(), /TEST_flag_unavailable/);

  // 3. >1,000 papers across paginated pages -> all pages discovered + RPC chunked by 500
  const inst = { id: 'i1', code: 'TEST_scale', name: 'TEST_Scale', short_name: 'TS', institution_type: 'autonomous_college', district: 'Raipur', state: 'Chhattisgarh' };
  const off = { id: 'o1', institution_id: 'i1', academic_program_id: 'p1', code: 'TEST_prog', display_name: 'TEST_Prog' };
  const adoption = { id: 'a1', institution_course_offering_id: 'o1', academic_scheme_id: 's1', is_current: true };
  const sub = { id: 'sub1', academic_scheme_id: 's1', semester_id: 'sem1', subject_code: 'SUB_1', subject_name: 'Subject 1', semester: { id: 'sem1', semester_number: 1 } };
  const manyPapers = Array.from({ length: 1250 }, (_, idx) => ({
    id: `paper-${idx}`,
    academic_program_id: 'p1',
    academic_scheme_id: 's1',
    semester_id: 'sem1',
    scheme_subject_id: 'sub1',
    offering_local_subject_id: null,
    examination_year: 2025,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    assessment_type: { name: 'End Sem' },
    paper_student_categories: [{ student_category: 'regular' }],
  }));

  const rpcChunkSizes = [];
  testState.flagsHandler = async () => ({ previous_year_papers: true });
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      const dataByTable = {
        institutions: [inst],
        institution_relationships: [],
        institution_course_offerings: [off],
        offering_scheme_adoptions: [adoption],
        scheme_subjects: [sub],
        offering_local_subjects: [],
        papers: manyPapers,
      };
      return { data: sliceForRange(dataByTable[table] || [], ctx.rangeArgs), error: null };
    });
  testState.rpcHandler = async (_name, payload) => {
    rpcChunkSizes.push(payload.p_paper_ids.length);
    return { data: payload.p_paper_ids.map((id) => ({ paper_id: id })), error: null };
  };

  const full = await discoverEligibleCatalogue();
  assert.equal(full.enabled, true);
  assert.deepEqual(rpcChunkSizes, [500, 500, 250]);
  assert.deepEqual(full.locations, [
    `${SITE_ORIGIN}/`,
    `${SITE_ORIGIN}/institutions/TEST_scale`,
    `${SITE_ORIGIN}/institutions/TEST_scale/TEST_prog`,
    `${SITE_ORIGIN}/institutions/TEST_scale/TEST_prog/1`,
    `${SITE_ORIGIN}/institutions/TEST_scale/TEST_prog/1/SUB_1`,
  ]);
});

test('listVisiblePapersForStudent paginates >1,000 candidates, chunks RPC by 500, and fails closed on RPC error', async () => {
  const instUuid = '00000000-0000-4000-8000-000000000001';
  const manyCandidates = Array.from({ length: 1200 }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`,
    title: `Paper ${i}`,
    examination_session: 'Nov 2025',
    examination_year: 2025,
    file_size_bytes: 1024,
    is_published: true,
    scheme_subject: { subject_name: 'Sub', subject_code: 'S1' },
    examination_category: { display_name: 'Semester Exam' },
    assessment_type: { name: 'End Sem' },
    academic_scheme: { name: 'S1', code: 'S1' },
  }));

  const rpcChunks = [];
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      if (table === 'institutions') return { data: { id: instUuid, is_active: true }, error: null };
      if (table === 'papers') return { data: sliceForRange(manyCandidates, ctx.rangeArgs), error: null };
      return { data: [], error: null };
    });
  testState.rpcHandler = async (_name, payload) => {
    rpcChunks.push(payload.p_paper_ids.length);
    return { data: payload.p_paper_ids.map((id) => ({ paper_id: id })), error: null };
  };

  const ok = await listVisiblePapersForStudent({ institutionId: instUuid, studentCategory: 'regular' });
  assert.equal(ok.status, 200);
  assert.equal(ok.papers.length, 1200);
  assert.deepEqual(rpcChunks, [500, 500, 200]);

  testState.rpcHandler = async () => ({ data: null, error: new Error('TEST_rpc_fail') });
  const fail = await listVisiblePapersForStudent({ institutionId: instUuid, studentCategory: 'regular' });
  assert.equal(fail.status, 500);
  assert.deepEqual(fail.papers, []);
});

// ============================================================================
// 6. PRO-10 Remediation Tests (B1, B2, B3, B4, B5, Duplicate Subject Slugs)
// ============================================================================

test('B1: listAffiliatedColleges and resolveParentUniversityForInstitution enforce university institution_type', async () => {
  const autoCol = { id: 'auto-1', code: 'TEST_auto', name: 'TEST_Auto', institution_type: 'autonomous_college', is_active: true };
  const affCol = { id: 'aff-1', code: 'TEST_aff', name: 'TEST_Aff', institution_type: 'affiliated_college', is_active: true };
  const uni = { id: 'uni-1', code: 'TEST_uni', name: 'TEST_Uni', institution_type: 'university', is_active: true };

  // Mock enforces .eq('institution_type', ...)
  let observedTypeEq = null;
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      if (table === 'institutions') {
        const typeEq = ctx.eqs.find(([c]) => c === 'institution_type')?.[1] || null;
        observedTypeEq = typeEq;
        const codeEq = ctx.eqs.find(([c]) => c === 'code')?.[1];
        const row = [autoCol, affCol, uni].find((r) => r.code === codeEq && (!typeEq || r.institution_type === typeEq)) || null;
        return { data: row, error: null };
      }
      return { data: [], error: null };
    });

  const autoRes = await listAffiliatedColleges('TEST_auto');
  assert.equal(observedTypeEq, 'university');
  assert.equal(autoRes.university, null);
  assert.match(autoRes.error.message, /not found/i);

  const uniRes = await listAffiliatedColleges('TEST_uni');
  assert.equal(uniRes.error, null);
  assert.equal(uniRes.university.id, 'uni-1');

  // Even if a mock ignores .eq('institution_type', 'university'), JS check still rejects non-university
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: affCol, error: null }));
  const bypassRes = await listAffiliatedColleges('TEST_aff');
  assert.equal(bypassRes.university, null);
  assert.match(bypassRes.error.message, /not found/i);

  // resolveParentUniversityForInstitution rejects non-university parent
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: { parent: autoCol }, error: null }));
  assert.equal(await resolveParentUniversityForInstitution('aff-1'), null);

  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => ({ data: { parent: uni }, error: null }));
  assert.deepEqual(await resolveParentUniversityForInstitution('aff-1'), uni);
});

test('B2: discoverEligibleCatalogue includes orphaned active affiliated_college without /colleges URL and deduplicates directories', async () => {
  const uni = { id: 'u1', code: 'TEST_u1', name: 'TEST_U1', institution_type: 'university', district: 'Raipur', state: 'CG' };
  const linkedAff = { id: 'a1', code: 'TEST_linked', name: 'TEST_Linked', institution_type: 'affiliated_college', district: 'Durg', state: 'CG' };
  const orphanAff = { id: 'a2', code: 'TEST_orphan', name: 'TEST_Orphan', institution_type: 'affiliated_college', district: 'Korba', state: 'CG' };
  const orphanEmpty = { id: 'a3', code: 'TEST_orphan_empty', name: 'TEST_Orphan_Empty', institution_type: 'affiliated_college', district: 'Korba', state: 'CG' };

  const rels = [
    { id: 'r1', parent_institution_id: 'u1', child_institution_id: 'a1', relationship_type: 'affiliated_to' },
    { id: 'r2', parent_institution_id: 'u1', child_institution_id: 'a1', relationship_type: 'affiliated_to' },
  ];
  const offs = [
    { id: 'o-linked', institution_id: 'a1', academic_program_id: 'p1', code: 'TEST_prog', display_name: 'TEST_Prog' },
    { id: 'o-orphan', institution_id: 'a2', academic_program_id: 'p1', code: 'TEST_prog', display_name: 'TEST_Prog' },
  ];
  const adoptions = [
    { id: 'ad1', institution_course_offering_id: 'o-linked', academic_scheme_id: 's1', is_current: true },
    { id: 'ad2', institution_course_offering_id: 'o-orphan', academic_scheme_id: 's1', is_current: true },
  ];
  const subs = [
    { id: 'sub1', academic_scheme_id: 's1', semester_id: 'sem1', subject_code: 'CS101', subject_name: 'CS 101', semester: { id: 'sem1', semester_number: 1 } },
  ];
  const papers = [
    {
      id: 'paper-1',
      academic_program_id: 'p1',
      academic_scheme_id: 's1',
      semester_id: 'sem1',
      scheme_subject_id: 'sub1',
      offering_local_subject_id: null,
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: 'regular' }],
    },
  ];

  testState.flagsHandler = async () => ({ previous_year_papers: true });
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      const dataByTable = {
        institutions: [uni, linkedAff, orphanAff, orphanEmpty],
        institution_relationships: rels,
        institution_course_offerings: offs,
        offering_scheme_adoptions: adoptions,
        scheme_subjects: subs,
        offering_local_subjects: [],
        papers,
      };
      return { data: sliceForRange(dataByTable[table] || [], ctx.rangeArgs), error: null };
    });
  testState.rpcHandler = async (_name, payload) => ({
    data: payload.p_paper_ids.map((id) => ({ paper_id: id })),
    error: null,
  });

  const result = await discoverEligibleCatalogue();
  assert.equal(result.enabled, true);
  assert.ok(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_u1/colleges`));
  assert.ok(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_linked/TEST_prog/1/CS101`));
  assert.ok(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_orphan`));
  assert.ok(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_orphan/TEST_prog/1/CS101`));
  assert.equal(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_orphan/colleges`), false);
  assert.equal(result.locations.includes(`${SITE_ORIGIN}/institutions/TEST_orphan_empty`), false);
  assert.equal(result.locations.length, new Set(result.locations).size);
});

test('B3: evaluateInstitutionVisibility deduplicates shared, regular-only, private-only, and mixed leaf papers by ID', async () => {
  const inst = { id: 'inst-mix', code: 'TEST_mix', name: 'TEST_Mix', institution_type: 'autonomous_college' };
  const off = { id: 'off-mix', institution_id: 'inst-mix', academic_program_id: 'prog-mix', code: 'TEST_p', display_name: 'TEST_P', is_active: true };
  const adoptions = [{ id: 'ad-mix', institution_course_offering_id: 'off-mix', academic_scheme_id: 'sch-mix', is_current: true }];
  const sem1 = { id: 'sem-1', semester_number: 1 };
  const schemeSubjects = [
    { id: 'sub-reg', academic_scheme_id: 'sch-mix', semester_id: 'sem-1', subject_code: 'REG', subject_name: 'RegOnly', semester: sem1, is_active: true },
    { id: 'sub-priv', academic_scheme_id: 'sch-mix', semester_id: 'sem-1', subject_code: 'PRIV', subject_name: 'PrivOnly', semester: sem1, is_active: true },
    { id: 'sub-shared', academic_scheme_id: 'sch-mix', semester_id: 'sem-1', subject_code: 'SHARED', subject_name: 'SharedOnly', semester: sem1, is_active: true },
    { id: 'sub-mixed', academic_scheme_id: 'sch-mix', semester_id: 'sem-1', subject_code: 'MIXED', subject_name: 'MixedLeaf', semester: sem1, is_active: true },
  ];
  const papers = [
    {
      id: 'p-reg-1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-reg',
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: 'regular' }],
      is_published: true,
    },
    {
      id: 'p-priv-1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-priv',
      examination_year: 2023,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'Annual' },
      paper_student_categories: [{ student_category: 'private' }],
      is_published: true,
    },
    {
      id: 'p-shared-1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-shared',
      examination_year: 2024,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: 'regular' }, { student_category: 'private' }],
      is_published: true,
    },
    // Mixed leaf: R1 (2025, regular), S1 (2024, shared), P1 (2022, private)
    {
      id: 'p-mix-r1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-mixed',
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: 'regular' }],
      is_published: true,
    },
    {
      id: 'p-mix-s1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-mixed',
      examination_year: 2024,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: 'regular' }, { student_category: 'private' }],
      is_published: true,
    },
    {
      id: 'p-mix-p1',
      academic_program_id: 'prog-mix',
      scheme_subject_id: 'sub-mixed',
      examination_year: 2022,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'Annual' },
      paper_student_categories: [{ student_category: 'private' }],
      is_published: true,
    },
  ];

  const rpcCalls = [];
  const res = await evaluateInstitutionVisibility({
    institutionsById: new Map([['inst-mix', inst]]),
    offerings: [off],
    adoptions,
    schemeSubjects,
    localSubjects: [],
    papers,
    rpcClient: {
      async rpc(_name, payload) {
        rpcCalls.push(payload);
        const visible = [];
        for (const id of payload.p_paper_ids) {
          const p = papers.find((row) => row.id === id);
          if (p?.paper_student_categories.some((c) => c.student_category === payload.p_student_category)) {
            visible.push({ paper_id: id });
          }
        }
        return { data: visible, error: null };
      },
    },
  });

  const stats = res.get('inst-mix');
  assert.equal(stats.paperIds.size, 6);
  assert.deepEqual([...stats.years].sort(), ['2022', '2023', '2024', '2025']);
  const leaves = stats.eligibleOfferings.get('off-mix').eligibleSemesters.get(1).eligibleLeaves;
  const byCode = Object.fromEntries(leaves.map((l) => [l.safeSlug, l]));

  assert.deepEqual(
    { reg: byCode.REG.regularCount, priv: byCode.REG.privateCount, total: byCode.REG.paperCount, years: byCode.REG.years },
    { reg: 1, priv: 0, total: 1, years: ['2025'] }
  );
  assert.deepEqual(
    { reg: byCode.PRIV.regularCount, priv: byCode.PRIV.privateCount, total: byCode.PRIV.paperCount, years: byCode.PRIV.years },
    { reg: 0, priv: 1, total: 1, years: ['2023'] }
  );
  assert.deepEqual(
    { reg: byCode.SHARED.regularCount, priv: byCode.SHARED.privateCount, total: byCode.SHARED.paperCount, years: byCode.SHARED.years },
    { reg: 1, priv: 1, total: 1, years: ['2024'] }
  );
  assert.deepEqual(
    {
      reg: byCode.MIXED.regularCount,
      priv: byCode.MIXED.privateCount,
      total: byCode.MIXED.paperCount,
      years: byCode.MIXED.years,
      types: byCode.MIXED.examTypes,
    },
    { reg: 2, priv: 2, total: 3, years: ['2022', '2024', '2025'], types: ['Annual', 'End Sem'] }
  );

  // Already regular-visible papers are not re-sent to the private RPC
  const privateRpc = rpcCalls.find((c) => c.p_student_category === 'private');
  assert.deepEqual(privateRpc.p_paper_ids.sort(), ['p-mix-p1', 'p-priv-1']);
});

test('B4: ancestor discovery loaders narrow by academic_scheme_id and getSubjectSiblingEligibility eliminates full-semester scans', async () => {
  const uni = { id: 'u1', code: 'TEST_u', name: 'TEST_U', institution_type: 'university', is_active: true };
  const off = {
    id: 'off-1',
    institution_id: 'u1',
    code: 'TEST_prog',
    display_name: 'TEST_Prog',
    is_active: true,
    academic_program_id: 'prog-1',
    academic_programs: { name: 'TEST_Prog', code: 'TP', award_name: 'BCA', degree_level: 'UG' },
    adoptions: [{ id: 'ad-1', is_current: true, batch_start: 2023, academic_scheme_id: 'sch-1', academic_schemes: { id: 'sch-1', name: 'S1', code: 'S1' } }],
  };
  const sem1 = { id: 'sem-1', semester_number: 1, name: 'Semester 1' };
  const sub1 = { id: 'sub-1', academic_scheme_id: 'sch-1', semester_id: 'sem-1', subject_code: 'CS101', subject_name: 'Sub 1', semester: sem1, is_active: true };
  const sub2 = { id: 'sub-2', academic_scheme_id: 'sch-1', semester_id: 'sem-1', subject_code: 'CS102', subject_name: 'Sub 2', semester: sem1, is_active: true };
  const paper1 = {
    id: 'p-1',
    academic_program_id: 'prog-1',
    academic_scheme_id: 'sch-1',
    semester_id: 'sem-1',
    scheme_subject_id: 'sub-1',
    offering_local_subject_id: null,
    examination_year: 2025,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    assessment_type: { name: 'End Sem' },
    paper_student_categories: [{ student_category: 'regular' }],
  };

  let queries = [];
  testState.flagsHandler = async () => ({ previous_year_papers: true });
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, (ctx) => {
      queries.push({ table, ins: ctx.ins, eqs: ctx.eqs });
      if (table === 'institutions') return { data: uni, error: null };
      if (table === 'institution_relationships') return { data: [], error: null };
      if (table === 'institution_course_offerings') return { data: [off], error: null };
      if (table === 'semesters') return { data: [sem1], error: null };
      if (table === 'scheme_subjects') return { data: [sub1, sub2], error: null };
      if (table === 'offering_local_subjects') return { data: [], error: null };
      if (table === 'papers') return { data: [paper1], error: null };
      return { data: [], error: null };
    });
  testState.rpcHandler = async (_name, payload) => ({
    data: payload.p_paper_ids.map((id) => ({ paper_id: id })),
    error: null,
  });

  // Single-subject semester -> 0 DB/RPC calls in getSubjectSiblingEligibility
  queries = [];
  const singleSibling = await getSubjectSiblingEligibility({
    institution: uni,
    offering: { ...off, subjects: [sub1] },
    semesterNumber: 1,
  });
  assert.deepEqual(singleSibling, { subjects: [], subjectStatsById: {}, error: null });
  assert.equal(queries.length, 0);

  // Multi-subject semester -> only 1 narrowed `papers` query with academic_scheme_id + semester_id
  queries = [];
  const multiSibling = await getSubjectSiblingEligibility({
    institution: uni,
    offering: { ...off, subjects: [sub1, sub2] },
    semesterNumber: 1,
  });
  assert.equal(multiSibling.error, null);
  assert.equal(multiSibling.subjectStatsById['sub-1']?.paperCount, 1);
  assert.equal(queries.length, 1);
  assert.equal(queries[0].table, 'papers');
  assert.deepEqual(queries[0].ins.find(([c]) => c === 'academic_scheme_id')?.[1], ['sch-1']);
  assert.deepEqual(queries[0].ins.find(([c]) => c === 'semester_id')?.[1], ['sem-1']);

  // Ancestor loaders also narrow papers by academic_scheme_id
  for (const call of [
    () => getUniversityDirectoryEligibility('TEST_u'),
    () => getInstitutionEligibilitySummary('TEST_u'),
    () => getOfferingEligibilitySummary('TEST_u', 'TEST_prog'),
    () => getSemesterEligibilitySummary('TEST_u', 'TEST_prog', 1),
  ]) {
    queries = [];
    const res = await call();
    assert.equal(res.error, null);
    const paperQuery = queries.find((q) => q.table === 'papers');
    assert.ok(paperQuery, 'Expected papers query');
    assert.deepEqual(paperQuery.ins.find(([c]) => c === 'academic_scheme_id')?.[1], ['sch-1']);
  }
});

test('B5: sitemapLocations enforces host-keyed single-flight bounded cache, invalidation, and 100,000 pagination/sitemap cap alignment', async () => {
  assert.equal(MAX_TOTAL_SITEMAP_LOCATIONS, DEFAULT_PAGE_SIZE * DEFAULT_MAX_PAGES);
  assert.equal(MAX_TOTAL_SITEMAP_LOCATIONS, 100000);
  assert.equal(MAX_SITEMAP_CACHE_HOSTS, 4);
  assert.equal(normalizeSitemapHostKey('WWW.COLLEGEPAPERS.SITE:443'), 'www.collegepapers.site');
  assert.equal(normalizeSitemapHostKey(''), null);

  // Unpaginated mock safeguard in fetchAllPaginated rejects > pageSize * maxPages
  await assert.rejects(
    fetchAllPaginated(
      async () => ({
        data: Array.from({ length: 12 }, (_, i) => ({ id: i })),
        error: null,
      }),
      { pageSize: 5, maxPages: 2, label: 'test.unpaginated' }
    ),
    /exceeded maximum pagination bound \(2 pages\)/
  );

  invalidateSitemapCache();
  let scanCount = 0;
  let releaseScan = null;
  testState.flagsHandler = async () => {
    scanCount += 1;
    if (releaseScan) {
      await releaseScan;
    }
    return { previous_year_papers: false };
  };

  // Single-flight coalescing across concurrent requests for same host
  let resolveGate;
  releaseScan = new Promise((resolve) => {
    resolveGate = resolve;
  });
  const p1 = sitemapLocations({ host: 'www.collegepapers.site' });
  const p2 = sitemapLocations({ host: 'www.collegepapers.site:443' });
  await new Promise((r) => setTimeout(r, 10));
  resolveGate();
  releaseScan = null;
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(r1, [`${SITE_ORIGIN}/`]);
  assert.deepEqual(r2, [`${SITE_ORIGIN}/`]);
  assert.equal(scanCount, 1);

  // Subsequent warm hit reuses cache without scanning
  await sitemapLocations({ host: 'www.collegepapers.site' });
  assert.equal(scanCount, 1);

  // Bounded LRU eviction at MAX_SITEMAP_CACHE_HOSTS = 4
  for (const h of ['h1.example', 'h2.example', 'h3.example', 'h4.example']) {
    await sitemapLocations({ host: h });
  }
  assert.equal(scanCount, 5);
  // Original host was evicted, so fetching it again triggers a fresh scan
  await sitemapLocations({ host: 'www.collegepapers.site' });
  assert.equal(scanCount, 6);

  // revalidatePublicCatalogue invalidates sitemapCache
  await revalidatePublicCatalogue();
  await sitemapLocations({ host: 'www.collegepapers.site' });
  assert.equal(scanCount, 7);

  // Errors are NEVER cached
  invalidateSitemapCache();
  testState.flagsHandler = async () => {
    scanCount += 1;
    throw new Error('TEST_transient_sitemap_error');
  };
  await assert.rejects(sitemapLocations({ host: 'www.collegepapers.site' }), /TEST_transient_sitemap_error/);
  testState.flagsHandler = async () => {
    scanCount += 1;
    return { previous_year_papers: false };
  };
  const recovered = await sitemapLocations({ host: 'www.collegepapers.site' });
  assert.deepEqual(recovered, [`${SITE_ORIGIN}/`]);
  assert.equal(scanCount, 9);

  // Exceeding MAX_TOTAL_SITEMAP_LOCATIONS (e.g. 50,001 subjects shared across 2 institutions = 100,007 URLs) throws explicit error
  const hugeInsts = [
    { id: 'i1', code: 'TEST_huge_1', name: 'TEST_Huge_1', institution_type: 'autonomous_college' },
    { id: 'i2', code: 'TEST_huge_2', name: 'TEST_Huge_2', institution_type: 'autonomous_college' },
  ];
  const hugeOffs = [
    { id: 'o1', institution_id: 'i1', academic_program_id: 'p1', code: 'TEST_prog', display_name: 'TEST_Prog' },
    { id: 'o2', institution_id: 'i2', academic_program_id: 'p1', code: 'TEST_prog', display_name: 'TEST_Prog' },
  ];
  const hugeAdopts = [
    { id: 'a1', institution_course_offering_id: 'o1', academic_scheme_id: 's1', is_current: true },
    { id: 'a2', institution_course_offering_id: 'o2', academic_scheme_id: 's1', is_current: true },
  ];
  const hugeSubs = Array.from({ length: 50001 }, (_, idx) => ({
    id: `sub-${idx}`,
    academic_scheme_id: 's1',
    semester_id: 'sem1',
    subject_code: `S_${idx}`,
    subject_name: `Subject ${idx}`,
    semester: { id: 'sem1', semester_number: 1 },
  }));
  const hugePapers = hugeSubs.map((s, idx) => ({
    id: `hp-${idx}`,
    academic_program_id: 'p1',
    academic_scheme_id: 's1',
    semester_id: 'sem1',
    scheme_subject_id: s.id,
    offering_local_subject_id: null,
    examination_year: 2025,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    paper_student_categories: [{ student_category: 'regular' }],
  }));
  testState.flagsHandler = async () => ({ previous_year_papers: true });
  testState.fromHandler = (_client, table) =>
    makeQueryBuilder(table, () => {
      const map = {
        institutions: hugeInsts,
        institution_relationships: [],
        institution_course_offerings: hugeOffs,
        offering_scheme_adoptions: hugeAdopts,
        scheme_subjects: hugeSubs,
        offering_local_subjects: [],
        papers: hugePapers,
      };
      return { data: map[table] || [], error: null };
    });
  testState.rpcHandler = async (_name, payload) => ({
    data: payload.p_paper_ids.map((id) => ({ paper_id: id })),
    error: null,
  });
  await assert.rejects(
    sitemapLocations({ host: 'www.collegepapers.site', bypassCache: true }),
    /Sitemap exceeds supported size/
  );
  invalidateSitemapCache();
});

test('AC-DUP: safeSubjectSlug disambiguates duplicate subject_code links and rejects dot-only slugs', () => {
  const subjects = [
    { id: 's1', subject_code: 'CS101', subject_name: 'Data Structures', semester: { semester_number: 1 } },
    { id: 's2', subject_code: 'CS101', subject_name: 'Algorithms', semester: { semester_number: 1 } },
    { id: 's3', subject_code: '..', subject_name: '..', semester: { semester_number: 1 } },
    { id: 's4', subject_code: '.', subject_name: 'Dot Safe Name', semester: { semester_number: 1 } },
  ];
  const offering = { subjects };
  assert.equal(safeSubjectSlug(offering, 1, subjects[0]), 'CS101');
  assert.equal(safeSubjectSlug(offering, 1, subjects[1]), 'Algorithms');
  assert.equal(safeSubjectSlug(offering, 1, subjects[2]), null);
  assert.equal(safeSubjectSlug(offering, 1, subjects[3]), 'Dot Safe Name');
});

test('B4/B5 route isolation: sitemap route handlers verify isPublicSearchHost before touching cache and runWithPublicDataCache never caches errors', async () => {
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevCpEnv = process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV;
  const prevMaxUrls = process.env.SITEMAP_MAX_URLS;
  process.env.VERCEL_ENV = 'production';
  process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV = 'production';
  process.env.SITEMAP_MAX_URLS = '2';

  try {
    invalidateSitemapCache();
    let scans = 0;
    const inst = { id: 'i1', code: 'TEST_host_iso', name: 'TEST_Host_Iso', institution_type: 'autonomous_college' };
    const off = { id: 'o1', institution_id: 'i1', academic_program_id: 'p1', code: 'TEST_p', display_name: 'TEST_P' };
    const adopt = { id: 'a1', institution_course_offering_id: 'o1', academic_scheme_id: 's1', is_current: true };
    const sub = { id: 'sub1', academic_scheme_id: 's1', semester_id: 'sem1', subject_code: 'S1', subject_name: 'S1', semester: { id: 'sem1', semester_number: 1 } };
    const paper = {
      id: 'p1',
      academic_program_id: 'p1',
      academic_scheme_id: 's1',
      semester_id: 'sem1',
      scheme_subject_id: 'sub1',
      offering_local_subject_id: null,
      examination_year: 2025,
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      paper_student_categories: [{ student_category: 'regular' }],
    };

    testState.flagsHandler = async () => {
      scans += 1;
      return { previous_year_papers: true };
    };
    testState.fromHandler = (_client, table) =>
      makeQueryBuilder(table, () => {
        const data = {
          institutions: [inst],
          institution_relationships: [],
          institution_course_offerings: [off],
          offering_scheme_adoptions: [adopt],
          scheme_subjects: [sub],
          offering_local_subjects: [],
          papers: [paper],
        };
        return { data: data[table] || [], error: null };
      });
    testState.rpcHandler = async (_name, payload) => ({
      data: payload.p_paper_ids.map((id) => ({ paper_id: id })),
      error: null,
    });

    // 1. Warm public host sitemapindex + segment 1..3 -> only 1 scan
    const idxRes = await sitemapIndexGet(
      new Request('https://www.collegepapers.site/sitemap.xml', { headers: { host: 'www.collegepapers.site' } })
    );
    assert.equal(idxRes.status, 200);
    assert.equal(idxRes.headers.get('cache-control'), 'no-store');
    assert.match(await idxRes.text(), /<sitemapindex/);

    const seg1Res = await sitemapSegmentGet(
      new Request('https://www.collegepapers.site/sitemap/1.xml', { headers: { host: 'www.collegepapers.site' } }),
      { params: Promise.resolve({ segment: '1.xml' }) }
    );
    assert.equal(seg1Res.status, 200);
    assert.equal(seg1Res.headers.get('cache-control'), 'no-store');
    assert.equal(scans, 1);

    // 2. Non-public hosts MUST return 404 before reading or populating cache (even with X-Forwarded-Host spoof)
    for (const badHost of ['dev.collegepapers.site', 'evil.example', '']) {
      const badIdx = await sitemapIndexGet(
        new Request('https://www.collegepapers.site/sitemap.xml', {
          headers: { host: badHost, 'x-forwarded-host': 'www.collegepapers.site' },
        })
      );
      assert.equal(badIdx.status, 404);
      assert.match(badIdx.headers.get('x-robots-tag') || '', /noindex/);
      assert.equal(badIdx.headers.get('cache-control'), 'no-store');

      const badSeg = await sitemapSegmentGet(
        new Request('https://www.collegepapers.site/sitemap/1.xml', {
          headers: { host: badHost, 'x-forwarded-host': 'www.collegepapers.site' },
        }),
        { params: Promise.resolve({ segment: '1.xml' }) }
      );
      assert.equal(badSeg.status, 404);
    }
    assert.equal(scans, 1);

    // 3. runWithPublicDataCache error propagation & non-caching fallback check
    let attempts = 0;
    await assert.rejects(
      runWithPublicDataCache(['test-err'], ['public-catalogue'], 60, async () => {
        attempts += 1;
        throw new Error('TEST_transient_public_cache_err');
      }),
      /TEST_transient_public_cache_err/
    );
    const okVal = await runWithPublicDataCache(['test-err'], ['public-catalogue'], 60, async () => {
      attempts += 1;
      return { ok: true };
    });
    assert.deepEqual(okVal, { ok: true });
    assert.equal(attempts, 2);
  } finally {
    invalidateSitemapCache();
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevCpEnv === undefined) delete process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV;
    else process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV = prevCpEnv;
    if (prevMaxUrls === undefined) delete process.env.SITEMAP_MAX_URLS;
    else process.env.SITEMAP_MAX_URLS = prevMaxUrls;
  }
});
