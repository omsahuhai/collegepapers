#!/usr/bin/env python3
"""Exercise a running local SEO fixture without touching a hosted database."""
import base64
import html
import http.client
import json
import os
import re
import sys
import urllib.parse
import uuid
import xml.etree.ElementTree as ET

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 43191
PARTITIONED_MODE = '--partitioned' in sys.argv[2:]
MODE = None
for idx, arg in enumerate(sys.argv[2:]):
    if arg.startswith('--mode='):
        MODE = arg.split('=', 1)[1]
    elif arg == '--mode' and idx + 3 < len(sys.argv):
        MODE = sys.argv[idx + 3]

if MODE not in (None, 'flag-off', 'flag-error', 'visibility-error', 'no-mode-checks'):
    raise SystemExit(f'Unsupported --mode value: {MODE}')

RUN_DIR = os.environ.get('PRO9_TEST_RUN_DIR', '')
MODE_FILE = os.path.join(RUN_DIR, 'pro9-fixture-mode') if RUN_DIR else ''
QUERY_LOG_FILE = os.path.join(RUN_DIR, 'pro9-fixture-queries.log') if RUN_DIR else ''

HOST = 'www.collegepapers.site'
BASE = '/institutions/TEST_college/TEST_program/1/'
NS = {'sm': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
passed = 0


def request(path, host=HOST, headers=None):
    connection = http.client.HTTPConnection('127.0.0.1', PORT, timeout=15)
    request_headers = {'Host': host, 'User-Agent': 'Twitterbot/1.0', **(headers or {})}
    connection.request('GET', path, headers=request_headers)
    response = connection.getresponse()
    data = response.read()
    result = (response.status, {key.lower(): value for key, value in response.getheaders()}, data)
    connection.close()
    return result


def check(condition, description):
    global passed
    if not condition:
        raise AssertionError(description)
    passed += 1
    print('PASS', description)


def set_fixture_mode(mode):
    if not MODE_FILE:
        return
    if mode:
        with open(MODE_FILE, 'w', encoding='utf-8') as fh:
            fh.write(mode)
    elif os.path.exists(MODE_FILE):
        os.remove(MODE_FILE)


def parse_json_ld(markup):
    return [json.loads(value) for value in re.findall(r'<script type="application/ld\+json">(.*?)</script>', markup)]


def count_h1(markup):
    return len(re.findall(r'<h1\b', markup))


def count_query_log_lines(prefix):
    if not QUERY_LOG_FILE or not os.path.exists(QUERY_LOG_FILE):
        return None
    with open(QUERY_LOG_FILE, 'r', encoding='utf-8') as fh:
        return sum(1 for line in fh if line.startswith(prefix))


def run_flag_off_checks():
    if MODE_FILE:
        set_fixture_mode('flag-off')
    f_status, _, f_data = request('/sitemap.xml')
    f_tree = ET.fromstring(f_data)
    f_locs = [el.text for el in f_tree.findall('sm:url/sm:loc', NS)]
    check(f_status == 200 and f_locs == ['https://www.collegepapers.site/'], 'flag-off sitemap returns only homepage')
    for ancestor in (
        '/institutions/TEST_univ/colleges',
        '/institutions/TEST_college',
        '/institutions/TEST_college/TEST_program',
        '/institutions/TEST_college/TEST_program/1',
    ):
        a_status, _, a_body = request(ancestor)
        a_html = a_body.decode('utf-8')
        check(a_status == 200 and re.search(r'<meta name="robots" content="[^"]*noindex', a_html), 'flag-off ancestor is noindex: ' + ancestor)
    l_status, _, _ = request(BASE + 'TEST_normal')
    check(l_status == 404, 'flag-off subject leaf returns 404')


def run_error_mode_checks(err_mode):
    if MODE_FILE:
        set_fixture_mode(err_mode)
    e_status, e_headers, _ = request('/sitemap.xml')
    check(
        e_status == 503
        and e_headers.get('retry-after') == '60'
        and 'no-store' in e_headers.get('cache-control', ''),
        f'{err_mode} fails closed with 503 + Retry-After: 60 on /sitemap.xml',
    )
    if PARTITIONED_MODE and err_mode == 'visibility-error':
        s_status, s_headers, _ = request('/sitemap/1.xml')
        check(
            s_status == 503
            and s_headers.get('retry-after') == '60'
            and 'no-store' in s_headers.get('cache-control', ''),
            'visibility-error fails closed with 503 + Retry-After: 60 on /sitemap/1.xml',
        )
    for ancestor in ('/institutions/TEST_univ/colleges', '/institutions/TEST_college'):
        a_status, _, a_body = request(ancestor)
        a_html = a_body.decode('utf-8')
        check(
            a_status == 200
            and 'Directory temporarily unavailable' in a_html
            and re.search(r'<meta name="robots" content="[^"]*noindex', a_html),
            f'{err_mode} ancestor renders unavailable + noindex: {ancestor}',
        )


def run_partitioned_checks():
    before_inst_scans = count_query_log_lines('institutions ')
    status, headers, data = request('/sitemap.xml')
    check(
        status == 200
        and headers.get('content-type', '').startswith('application/xml')
        and 'no-store' in headers.get('cache-control', ''),
        'partitioned /sitemap.xml returns XML with no-store',
    )
    tree = ET.fromstring(data)
    check(tree.tag.endswith('sitemapindex'), 'SITEMAP_MAX_URLS=5 emits <sitemapindex>')
    child_locs = [el.text for el in tree.findall('sm:sitemap/sm:loc', NS)]
    check(len(child_locs) >= 2, f'sitemapindex has multiple child sitemaps ({len(child_locs)})')
    check(
        all(loc == f'https://www.collegepapers.site/sitemap/{idx + 1}.xml' for idx, loc in enumerate(child_locs)),
        'child sitemap locs are sequential canonical URLs',
    )

    all_urls = []
    for loc in child_locs:
        seg_path = urllib.parse.urlsplit(loc).path
        s_status, s_headers, s_data = request(seg_path)
        check(
            s_status == 200
            and s_headers.get('content-type', '').startswith('application/xml')
            and 'no-store' in s_headers.get('cache-control', ''),
            f'{seg_path} returns 200 XML with no-store',
        )
        child_tree = ET.fromstring(s_data)
        check(child_tree.tag.endswith('urlset'), f'{seg_path} returns valid <urlset>')
        chunk_urls = [el.text for el in child_tree.findall('sm:url/sm:loc', NS)]
        check(1 <= len(chunk_urls) <= 5, f'{seg_path} obeys SITEMAP_MAX_URLS=5 ({len(chunk_urls)})')
        all_urls.extend(chunk_urls)

    check(len(all_urls) == len(set(all_urls)) and len(all_urls) > 10, 'union of partitioned sitemaps is unique and complete')
    check(any(u.endswith('/TEST_private') for u in all_urls), 'partitioned union includes private-only eligible subject')

    after_inst_scans = count_query_log_lines('institutions ')
    if before_inst_scans is not None and after_inst_scans is not None:
        scan_delta = after_inst_scans - before_inst_scans
        check(
            scan_delta <= 1,
            f'partitioned sitemapindex + {len(child_locs)} segments executed <= 1 discovery scan ({scan_delta})',
        )

    for bad_seg in ('/sitemap/999.xml', '/sitemap/0.xml', '/sitemap/foo.xml'):
        b_status, b_headers, _ = request(bad_seg)
        check(
            b_status == 404
            and 'noindex' in b_headers.get('x-robots-tag', '')
            and 'no-store' in b_headers.get('cache-control', ''),
            f'invalid child segment {bad_seg} returns 404 + noindex + no-store',
        )

    h_status, h_headers, _ = request('/sitemap/1.xml', host='other.example', headers={'X-Forwarded-Host': HOST})
    check(h_status == 404 and 'noindex' in h_headers.get('x-robots-tag', ''), 'non-public host rejected on /sitemap/1.xml')

    if MODE_FILE and MODE != 'no-mode-checks':
        try:
            set_fixture_mode('visibility-error')
            e_status, e_headers, _ = request('/sitemap/1.xml')
            check(
                e_status == 503
                and e_headers.get('retry-after') == '60'
                and 'no-store' in e_headers.get('cache-control', ''),
                'visibility-error fails closed with 503 + Retry-After: 60 on /sitemap/1.xml',
            )
        finally:
            set_fixture_mode('')


def visible_text(markup):
    no_head = re.sub(r'<head\b[^>]*>.*?</head>', ' ', markup, flags=re.S)
    no_code = re.sub(r'<(script|style)\b[^>]*>.*?</\1>', ' ', no_head, flags=re.S)
    no_meta = re.sub(r'<meta\b[^>]*>', ' ', no_code, flags=re.S)
    return re.sub(r'<[^>]+>', ' ', no_meta)

def extract_hrefs(markup):
    return [html.unescape(m) for m in re.findall(r'<a[^>]+href="([^"]+)"', markup)]


def run_full_checks():
    status, headers, data = request('/robots.txt')
    check(
        status == 200
        and b'Allow: /' in data
        and b'https://www.collegepapers.site/sitemap.xml' in data
        and 'no-store' in headers.get('cache-control', ''),
        'production robots declares canonical sitemap with no-store',
    )
    status, headers, data = request('/sitemap.xml', host='other.example', headers={'X-Forwarded-Host': HOST})
    check(status == 404 and 'noindex' in headers.get('x-robots-tag', ''), 'forwarded host cannot enable sitemap')
    status, headers, data = request('/robots.txt', host='other.example', headers={'X-Forwarded-Host': HOST})
    check(b'Disallow: /' in data and 'noindex' in headers.get('x-robots-tag', ''), 'alternate host disallows crawling')
    status, headers, data = request('/admin')
    check(status in (302, 307, 308) and 'noindex' in headers.get('x-robots-tag', ''), 'admin redirect has noindex')
    status, headers, data = request('/api/papers/list')
    check('noindex' in headers.get('x-robots-tag', ''), 'API response has noindex')

    status, headers, data = request('/sitemap.xml')
    check(
        status == 200
        and headers['content-type'].startswith('application/xml')
        and 'no-store' in headers.get('cache-control', ''),
        'sitemap returns XML with no-store',
    )
    tree = ET.fromstring(data)
    locations = [entry.text for entry in tree.findall('sm:url/sm:loc', NS)]
    check(len(locations) == len(set(locations)), 'sitemap URLs are distinct')
    check(all(location.startswith('https://www.collegepapers.site/') for location in locations), 'all sitemap URLs use canonical HTTPS origin')
    check(any(location.endswith('/TEST_100%25') for location in locations), 'published percent subject in sitemap')
    check(any(location.endswith('/TEST_normal') for location in locations), 'published regular subject in sitemap')
    check(any(location.endswith('/TEST_local') for location in locations), 'published local subject in sitemap')
    check(any(location.endswith('/TEST_%25%E0%A4') for location in locations) is False, 'fixture paths are encoded once')
    check(any(location.endswith('/TEST_%2520') for location in locations), 'literal percent-escape subject in sitemap')
    check(any('%E0%A4' in location for location in locations), 'non-ASCII subject in sitemap')
    check(any(location.endswith('/TEST_DotSafe') for location in locations), 'dot code uses safe name in sitemap')
    check(any(location.endswith('/TEST_private') for location in locations), 'PRO-10 private-only eligible subject in sitemap')
    check(any(location.endswith('/TEST_shared') for location in locations), 'PRO-10 shared eligible subject in sitemap')
    check(any(location.endswith('/TEST_hist_sub') for location in locations), 'D4 historical scheme subject in sitemap')
    check(any(location.endswith('/TEST_univ/colleges') for location in locations), 'eligible university directory in sitemap')
    check(any(location.endswith('/TEST_aff_college/TEST_aff_prog/1/TEST_aff_sub') for location in locations), 'D1 internal exam subject eligible for conducting college')
    check(any(location.endswith('/TEST_orphan_college/TEST_orphan_prog/1/TEST_orphan_sub') for location in locations), 'B2 orphaned active affiliated_college included in sitemap')
    check(not any(location.endswith('/TEST_orphan_college/colleges') for location in locations), 'B2 orphaned affiliated_college has no /colleges URL in sitemap')
    check(not any(location.endswith('/TEST_college/colleges') or location.endswith('/TEST_aff_college/colleges') for location in locations), 'B1 non-university /colleges URLs absent from sitemap')
    check(not any(location.endswith('/.') or location.endswith('/..') for location in locations), 'sitemap excludes dot segments')
    check(not any('TEST_draft' in location for location in locations), 'unpublished subject is excluded')
    check(
        not any(
            re.search(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', location)
            or '/storage/' in location
            or '/download' in location
            or '?' in location
            for location in locations
        ),
        'sitemap omits internal IDs, storage links, downloads and query strings',
    )
    check(
        not any(
            'TEST_hidden' in location
            or 'TEST_empty_' in location
            or 'TEST_peer_empty' in location
            or '/api/' in location
            for location in locations
        ),
        'hidden, empty ancestors, and peer-isolated internal subjects are excluded',
    )

    # Host isolation check AFTER /sitemap.xml cache is warm for canonical host
    for bad_host in ('other.example', 'dev.collegepapers.site'):
        bh_status, bh_headers, _ = request('/sitemap.xml', host=bad_host, headers={'X-Forwarded-Host': HOST})
        check(
            bh_status == 404
            and 'noindex' in bh_headers.get('x-robots-tag', '')
            and 'no-store' in bh_headers.get('cache-control', ''),
            f'warm sitemap cache still rejects non-public host {bad_host} with 404',
        )

    # 100% parity between /sitemap.xml and SSR responses across every listed URL
    for location in locations:
        path = urllib.parse.urlsplit(location).path
        status, headers, body = request(path)
        markup = body.decode('utf-8')
        check(status == 200 and not re.search(r'<meta name="robots" content="[^"]*noindex', markup), 'sitemap location is indexable ' + path)
        canonical = re.search(r'<link rel="canonical" href="([^"]+)"', markup)
        check(bool(canonical) and html.unescape(canonical.group(1)).rstrip('/') == location.rstrip('/'), 'sitemap URL equals canonical ' + path)
        check('<meta property="og:title"' in markup and '<meta name="twitter:card"' in markup, 'social metadata present ' + path)
        check(count_h1(markup) == 1, 'single <h1> present on ' + path)
        ld_types = [item.get('@type') for item in parse_json_ld(markup)]
        check('CollectionPage' in ld_types, 'CollectionPage JSON-LD present on ' + path)
        if path != '/':
            check('BreadcrumbList' in ld_types, 'BreadcrumbList JSON-LD present on ' + path)

    # Empty ancestors & empty/hidden leaves: HTTP 200 + noindex + omit canonical/OG/JSON-LD
    empty_paths = (
        '/institutions/TEST_empty_univ/colleges',
        '/institutions/TEST_empty_inst',
        '/institutions/TEST_empty_inst/TEST_empty_inst_prog',
        '/institutions/TEST_empty_inst/TEST_empty_inst_prog/1',
        '/institutions/TEST_peer_empty',
        '/institutions/TEST_college/TEST_empty_off',
        '/institutions/TEST_college/TEST_empty_off/1',
        BASE + 'TEST_hidden',
    )
    for empty_path in empty_paths:
        status, headers, body = request(empty_path)
        markup = body.decode('utf-8')
        check(status == 200 and re.search(r'<meta name="robots" content="[^"]*noindex', markup), 'empty/ineligible route is 200 + noindex: ' + empty_path)
        check('<link rel="canonical"' not in markup, 'empty/ineligible omits canonical: ' + empty_path)
        check('<meta property="og:' not in markup and '<meta name="twitter:card"' not in markup, 'empty/ineligible omits OG/Twitter: ' + empty_path)
        check('BreadcrumbList' not in markup and 'CollectionPage' not in markup, 'empty/ineligible omits JSON-LD: ' + empty_path)

    # B1: Non-university /colleges routes return 404 + noindex and omit canonical/OG/JSON-LD
    for non_uni_colleges in (
        '/institutions/TEST_college/colleges',
        '/institutions/TEST_aff_college/colleges',
        '/institutions/TEST_orphan_college/colleges',
    ):
        status, headers, body = request(non_uni_colleges)
        markup = body.decode('utf-8')
        check(status == 404, 'B1 non-university /colleges returns 404: ' + non_uni_colleges)
        check(bool(re.search(r'<meta name="robots" content="[^"]*noindex', markup)), 'B1 non-university /colleges has noindex: ' + non_uni_colleges)
        check('<link rel="canonical"' not in markup and '<meta property="og:' not in markup and 'CollectionPage' not in markup, 'B1 non-university /colleges omits canonical/OG/JSON-LD: ' + non_uni_colleges)

    # ATKT-only archive exposes its paper on the clean and historical category URL.
    status, headers, body = request(BASE + 'TEST_private')
    priv_clean = body.decode('utf-8')
    check(status == 200 and 'ATKT' in visible_text(priv_clean), 'ATKT-only clean archive displays the distinct ATKT label')
    check(len([h for h in extract_hrefs(priv_clean) if h.startswith('/api/download?')]) == 1 and 'token=' not in priv_clean, 'ATKT-only archive exposes one public download anchor without signing secrets')
    status, headers, body = request(BASE + 'TEST_private?category=private')
    priv_query = body.decode('utf-8')
    check(status == 200 and not re.search(r'<meta name="robots" content="[^"]*noindex', priv_query), 'old category query is not a candidate gate')
    check(f'<link rel="canonical" href="https://www.collegepapers.site{BASE}TEST_private"' in priv_query, 'legacy category URL canonical points to clean URL')
    check('BreadcrumbList' in priv_query and 'CollectionPage' in priv_query, 'legacy category URL preserves canonical collection metadata')

    # Pre-PRO-10 UI parity: zero CrossLinks, zero visible SEO summaries, and semantic crawlable navigation


    for ui_route in (
        '/',
        '/institutions/TEST_univ/colleges',
        '/institutions/TEST_aff_college',
        '/institutions/TEST_college/TEST_program',
        '/institutions/TEST_college/TEST_program/1',
        BASE + 'TEST_normal',
    ):
        ui_status, _, ui_body = request(ui_route)
        ui_html = ui_body.decode('utf-8')
        ui_visible = visible_text(ui_html)
        check(ui_status == 200, 'UI parity route reachable: ' + ui_route)
        for forbidden in (
            'Directory Navigation',
            'Related Directories',
            'Other Programmes at',
            'Other Semesters in',
            'More Semester',
            'verified papers (',
            'verified paper (',
        ):
            check(forbidden not in ui_visible, f'pre-PRO-10 UI parity omits "{forbidden}" in visible HTML on {ui_route}')

    # DB-driven non-Raipur location & existing breadcrumb crawlability
    status, headers, body = request('/institutions/TEST_aff_college')
    aff_markup = body.decode('utf-8')
    check(status == 200 and 'Bilaspur, TEST_State' in aff_markup, 'non-Raipur institution shows verified Bilaspur, TEST_State')
    aff_description = re.search(r'<meta name="description" content="([^"]+)"', aff_markup).group(1)
    check('Raipur' not in aff_description and 'Chhattisgarh' not in aff_description, 'non-Raipur institution description uses its own verified location')
    check('href="/institutions/TEST_univ/colleges"' in aff_markup, 'affiliated college renders crawlable breadcrumb/back Link to parent directory')

    # Real HTML link crawl from '/' discovers eligible university -> colleges -> institution -> offering -> semester -> subject links


    _, _, home_body = request('/')
    home_markup = home_body.decode('utf-8')
    home_hrefs = extract_hrefs(home_markup)
    check('/brand/icon-192.png' in home_markup and '192x192' in home_markup, 'homepage declares the stable approved 192px icon')
    for image_path, mime in (('/favicon.ico', ('image/vnd.microsoft.icon', 'image/x-icon')), ('/brand/icon-192.png', 'image/png'), ('/brand/apple-touch-icon.png', 'image/png'), ('/collegepapers-share.png?v=2', 'image/png')):
        image_status, image_headers, image_data = request(image_path)
        check(image_status == 200 and image_headers.get('content-type', '').startswith(mime) and len(image_data) > 0, 'public image served with expected MIME: ' + image_path)
    check('/institutions/TEST_univ/colleges' in home_hrefs and '/institutions/TEST_college' in home_hrefs, 'home renders crawlable <a href> links to university directory and autonomous college')

    _, _, uni_dir_body = request('/institutions/TEST_univ/colleges')
    uni_dir_hrefs = extract_hrefs(uni_dir_body.decode('utf-8'))
    check('/institutions/TEST_aff_college' in uni_dir_hrefs, 'university directory renders crawlable <a href> link to affiliated college')

    _, _, inst_body = request('/institutions/TEST_college')
    inst_hrefs = extract_hrefs(inst_body.decode('utf-8'))
    check('/institutions/TEST_college/TEST_program' in inst_hrefs and '/institutions/TEST_college/TEST_hist_prog' in inst_hrefs, 'institution page renders crawlable <a href> links to offerings')

    _, _, prog_body = request('/institutions/TEST_college/TEST_program')
    prog_hrefs = extract_hrefs(prog_body.decode('utf-8'))
    check('/institutions/TEST_college/TEST_program/1' in prog_hrefs, 'offering page renders crawlable <a href> link to semester')

    status, headers, data = request(BASE + 'TEST_normal')
    markup = data.decode()
    ld = parse_json_ld(markup)
    breadcrumb = next(value for value in ld if value['@type'] == 'BreadcrumbList')
    check(breadcrumb['itemListElement'][1]['name'] == 'TEST_College <example>', 'breadcrumb JSON escaping round trips unsafe labels')
    check(len(breadcrumb['itemListElement']) == 5, 'breadcrumb contains the correct hierarchy')
    check('<script type="application/ld+json">' in markup and 'TEST_College <example>' not in re.search(r'<script type="application/ld\+json">(.*?)</script>', markup).group(1), 'JSON-LD escapes markup delimiters')
    check('2023\u20132025' in markup, 'B3 mixed leaf metadata captures verified examination years')
    regular_downloads = [href for href in extract_hrefs(markup) if href.startswith('/api/download?')]
    check(len(regular_downloads) == 3 and all('category=' not in href for href in regular_downloads), 'unfiltered subject serves three Main and ATKT paper anchors')
    check('Nov-Dec 2024' in visible_text(markup), 'unfiltered subject includes visible examination session')
    status, _, filtered_data = request(BASE + 'TEST_normal?year=2024')
    filtered_downloads = [href for href in extract_hrefs(filtered_data.decode()) if href.startswith('/api/download?')]
    check(status == 200 and len(filtered_downloads) == 1 and filtered_downloads[0] in regular_downloads, 'year filter narrows the default list')
    status, _, private_data = request(BASE + 'TEST_normal?category=private')
    private_downloads = [href for href in extract_hrefs(private_data.decode()) if href.startswith('/api/download?')]
    check(status == 200 and private_downloads == regular_downloads, 'legacy category shows the same paper anchors')

    def share_path(download, private=False):
        paper_id = urllib.parse.parse_qs(urllib.parse.urlsplit(download).query)['id'][0]
        token = base64.urlsafe_b64encode(uuid.UUID(paper_id).bytes).decode().rstrip('=')
        return '/p/' + ('p_' if private else '') + token

    for download, private in ((regular_downloads[0], False), (private_downloads[-1], True)):
        share = share_path(download, private)
        share_status, _, share_body = request(share)
        share_markup = share_body.decode()
        check(share_status == 200 and 'noindex, nofollow' in share_markup and 'og:title' in share_markup, 'existing shared paper remains accessible with social metadata and noindex')
        check('https://www.collegepapers.site' + BASE + 'TEST_normal' in share_markup, 'existing share retains subject canonical')
    download_status, download_headers, _ = request(regular_downloads[0])
    check(download_status == 302 and 'no-store' in download_headers.get('cache-control', '') and 'noindex' in download_headers.get('x-robots-tag', ''), 'eligible paper download retains signed redirect and indexing exclusion')
    missing_token = base64.urlsafe_b64encode(uuid.UUID('00000000-0000-4000-8000-000000000105').bytes).decode().rstrip('=')
    absent_status, _, absent_body = request('/p/' + missing_token)
    check(absent_status == 404 and 'noindex' in absent_body.decode(), 'unpublished or absent share returns 404 and noindex')

    status, headers, shared_data = request(BASE + 'TEST_shared')
    shared_markup = shared_data.decode('utf-8')
    check(status == 200 and '2025' in shared_markup and len([h for h in extract_hrefs(shared_markup) if h.startswith('/api/download?')]) == 1, 'shared-category leaf exposes one regular paper')

    status, headers, local_data = request(BASE + 'TEST_local')
    local_markup = local_data.decode('utf-8')
    check(status == 200 and '2025' in local_markup and '(Private student category)' not in local_markup and len([h for h in extract_hrefs(local_markup) if h.startswith('/api/download?')]) == 1, 'regular-only leaf exposes one eligible paper without private note')
    status, _, internal_data = request('/institutions/TEST_aff_college/TEST_aff_prog/1/TEST_aff_sub')
    check(status == 200 and 'includes internal exams' in internal_data.decode(), 'verified internal exam category is reflected in search metadata')

    status, headers, body = request(BASE + 'TEST_Normal?year=2025&category=regular')
    alias = body.decode()
    check(status == 200 and '<link rel="canonical" href="https://www.collegepapers.site' + BASE + 'TEST_normal"' in alias, 'name alias and filter queries use clean canonical')
    status, headers, body = request(BASE + 'TEST_not_found')
    check(b'noindex' in body or status == 404, 'invalid subject is not indexable')
    status, headers, body = request('/institutions/TEST_college/TEST_program/1')
    sem_html = body.decode('utf-8')
    check('href="/institutions/TEST_college/TEST_program/1/TEST_normal"' in sem_html, 'academic navigation is server-rendered as a link')
    check('href="/institutions/TEST_college/TEST_program/1/TEST_Normal%20duplicate"' in sem_html, 'duplicate subject_code resolves to distinct safe slug link in SubjectSelector')
    check('href="/institutions/TEST_college/TEST_program/1/."' not in sem_html and 'href="/institutions/TEST_college/TEST_program/1/.."' not in sem_html, 'SubjectSelector never emits dot-only links')
    check('TEST_normal \u00b7 3 papers' not in sem_html and 'TEST_shared \u00b7 1 paper' not in sem_html, 'pre-PRO-10 UI parity keeps original subject card subtitles without paper counts')
    status, headers, body = request(BASE + 'TEST_DotSafe')
    dot_page = body.decode()
    check(status == 200 and '<link rel="canonical" href="https://www.collegepapers.site' + BASE + 'TEST_DotSafe"' in dot_page, 'dot code has safe canonical')
    dot_ld = parse_json_ld(dot_page)
    dot_breadcrumb = next(value for value in dot_ld if value['@type'] == 'BreadcrumbList')
    check(dot_breadcrumb['itemListElement'][-1]['item'].endswith('/TEST_DotSafe'), 'dot code breadcrumb uses safe name')
    status, headers, body = request(BASE + '%252E%252E')
    unsafe_page = body.decode()
    check(status == 404 or re.search(r'<meta name="robots" content="[^"]*noindex', unsafe_page), 'dot-only subject is not indexable')
    check('<link rel="canonical"' not in unsafe_page and 'BreadcrumbList' not in unsafe_page, 'dot-only subject omits canonical and breadcrumb')
    status, headers, body = request('/institutions/TEST_college/TEST_program/1')
    check(('href="' + BASE + 'TEST_DotSafe"').encode() in body, 'subject selector links safe dot-code fallback')

    pair = []
    for name in ('TEST_pair_A', 'TEST_pair_B'):
        status, headers, body = request(BASE + name)
        markup = body.decode()
        title = re.search(r'<title>(.*?)</title>', markup)
        description = re.search(r'<meta name="description" content="(.*?)"', markup)
        check(status == 200 and bool(title) and bool(description), 'matching-label subject metadata available ' + name)
        pair.append((title.group(1), description.group(1)))
    check(pair[0][0] != pair[1][0] and pair[0][1] != pair[1][1], 'matching labels with distinct codes have distinct title and description')

    status, headers, body = request('/')
    home = body.decode()
    check('width=device-width' in home, 'mobile viewport is present')
    check('"@type":"WebSite"' in home and '"@type":"CollectionPage"' in home, 'homepage contains WebSite and CollectionPage data')
    check('Raipur, Chhattisgarh' in home, 'homepage includes verified Raipur, Chhattisgarh location')
    check(count_h1(home) == 1, 'homepage has single <h1>')
    match = re.search(r'<meta property="og:image" content="([^"]+)"', home)
    check(bool(match), 'homepage has Open Graph image')
    image_path = urllib.parse.urlsplit(html.unescape(match.group(1))).path
    status, headers, image = request(image_path)
    check(status == 200 and headers.get('content-type', '').startswith('image/') and 0 < len(image) < 1000000, 'public sharing image has an image MIME type and bounded size')

    if MODE_FILE and MODE != 'no-mode-checks':
        try:
            run_flag_off_checks()
            for err_mode in ('flag-error', 'visibility-error'):
                run_error_mode_checks(err_mode)
        finally:
            set_fixture_mode('')


def run_academic_period_checks():
    root = '/institutions/TEST_college/TEST_program'
    status, _, body = request('/sitemap.xml')
    check(status == 200, 'academic sitemap available')
    locations = [e.text for e in ET.fromstring(body).findall('.//{*}loc')]
    for n, segment, label in [
        (505, 'scheme/test-semester/1', 'Semester 1'),
        (515, 'scheme/test-annual_part/part-1', 'Part I'),
        (525, 'scheme/test-coursework/coursework-1', 'Coursework'),
    ]:
        period = f'{root}/{segment}'
        path = f'{period}/TEST_normal'
        url = 'https://www.collegepapers.site' + path
        check(locations.count(url) == 1, 'one canonical subject ' + segment)
        status, _, body = request(period)
        markup = body.decode()
        check(status == 200 and path in extract_hrefs(markup), 'subject navigation ' + segment)
        check(label in visible_text(markup), 'period label ' + segment)
        status, _, body = request(path)
        markup = body.decode()
        check(status == 200 and f'<link rel="canonical" href="{url}"' in markup, 'subject canonical ' + segment)
        check('BreadcrumbList' in markup and 'CollectionPage' in markup, 'structured data ' + segment)
        downloads = [h for h in extract_hrefs(markup) if h.startswith('/api/download?')]
        paper = f'00000000-0000-4000-8000-{n:012}'
        check(len(downloads) == 1 and paper in downloads[0], 'one matching paper ' + segment)
        token = base64.urlsafe_b64encode(uuid.UUID(paper).bytes).decode().rstrip('=')
        status, _, body = request('/p/' + token + '?i=TEST_college&o=TEST_program')
        check(status == 200 and url in body.decode(), 'share canonical ' + segment)
    status, _, body = request(root + '/1/TEST_normal')
    check(status == 200 and 'TEST_annual_part' not in visible_text(body.decode()), 'legacy archive unchanged')
    for suffix in ['/scheme/test-annual_part/1/TEST_normal', '/scheme/test-unknown/1/TEST_normal',
                   '/scheme/test-annual_part/part-1/TEST_private']:
        check(request(root + suffix)[0] == 404, 'reject invalid academic context ' + suffix)


if '--academic-periods' in sys.argv:
    run_academic_period_checks()
elif MODE == 'flag-off':
    run_flag_off_checks()
elif MODE in ('flag-error', 'visibility-error'):
    run_error_mode_checks(MODE)
elif PARTITIONED_MODE:
    run_partitioned_checks()
else:
    run_full_checks()

print('PASS', passed, 'HTTP assertions')
