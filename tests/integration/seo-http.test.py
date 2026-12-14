#!/usr/bin/env python3
"""Exercise a running local SEO fixture without touching a hosted database."""
import html
import http.client
import json
import os
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 43191
PARTITIONED_MODE = '--partitioned' in sys.argv[2:]
RUN_DIR = os.environ.get('PRO9_TEST_RUN_DIR', '')
MODE_FILE = os.path.join(RUN_DIR, 'pro9-fixture-mode') if RUN_DIR else ''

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


def run_partitioned_checks():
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

    if MODE_FILE:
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
    check(any(location.endswith('/TEST_hist_sub') for location in locations), 'D4 historical scheme subject in sitemap')
    check(any(location.endswith('/TEST_univ/colleges') for location in locations), 'eligible university directory in sitemap')
    check(any(location.endswith('/TEST_aff_college/TEST_aff_prog/1/TEST_aff_sub') for location in locations), 'D1 internal exam subject eligible for conducting college')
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

    # Private-only clean URL vs ?category=private
    status, headers, body = request(BASE + 'TEST_private')
    priv_clean = body.decode('utf-8')
    check(status == 200 and 'Private-category' in priv_clean and 'rel="nofollow"' in priv_clean, 'private-only clean page shows accurate private summary and rel=nofollow link')
    check('/api/download' not in priv_clean and 'token=' not in priv_clean, 'private-only clean page leaks zero download/signed URLs')
    status, headers, body = request(BASE + 'TEST_private?category=private')
    priv_query = body.decode('utf-8')
    check(status == 200 and re.search(r'<meta name="robots" content="[^"]*noindex', priv_query), '?category=private is noindex')
    check(f'<link rel="canonical" href="https://www.collegepapers.site{BASE}TEST_private"' in priv_query, '?category=private canonical points to clean URL')
    check('<meta property="og:' not in priv_query and 'BreadcrumbList' not in priv_query and 'CollectionPage' not in priv_query, '?category=private omits OG and JSON-LD')

    # DB-driven non-Raipur location & CrossLinks checks
    status, headers, body = request('/institutions/TEST_aff_college')
    aff_markup = body.decode('utf-8')
    check(status == 200 and 'Bilaspur, TEST_State' in aff_markup, 'non-Raipur institution shows verified Bilaspur, TEST_State')
    check('Raipur' not in aff_markup and 'Chhattisgarh' not in aff_markup, 'non-Raipur institution does not invent Raipur or Chhattisgarh')
    check('href="/institutions/TEST_univ/colleges"' in aff_markup, 'affiliated college renders crawlable CrossLink to parent directory')

    status, headers, body = request('/institutions/TEST_college/TEST_program')
    prog_markup = body.decode('utf-8')
    check('href="/institutions/TEST_college/TEST_hist_prog"' in prog_markup, 'offering page renders crawlable sibling CrossLink')

    status, headers, data = request(BASE + 'TEST_normal')
    markup = data.decode()
    ld = parse_json_ld(markup)
    breadcrumb = next(value for value in ld if value['@type'] == 'BreadcrumbList')
    check(breadcrumb['itemListElement'][1]['name'] == 'TEST_College <example>', 'breadcrumb JSON escaping round trips unsafe labels')
    check(len(breadcrumb['itemListElement']) == 5, 'breadcrumb contains the correct hierarchy')
    check('<script type="application/ld+json">' in markup and 'TEST_College <example>' not in re.search(r'<script type="application/ld\+json">(.*?)</script>', markup).group(1), 'JSON-LD escapes markup delimiters')

    status, headers, body = request(BASE + 'TEST_Normal?year=2025&category=regular')
    alias = body.decode()
    check(status == 200 and '<link rel="canonical" href="https://www.collegepapers.site' + BASE + 'TEST_normal"' in alias, 'name alias and filter queries use clean canonical')
    status, headers, body = request(BASE + 'TEST_not_found')
    check(b'noindex' in body or status == 404, 'invalid subject is not indexable')
    status, headers, body = request('/institutions/TEST_college/TEST_program/1')
    check(b'href="/institutions/TEST_college/TEST_program/1/TEST_normal"' in body, 'academic navigation is server-rendered as a link')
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

    if MODE_FILE:
        try:
            set_fixture_mode('flag-off')
            f_status, _, f_data = request('/sitemap.xml')
            f_tree = ET.fromstring(f_data)
            f_locs = [el.text for el in f_tree.findall('sm:url/sm:loc', NS)]
            check(f_status == 200 and f_locs == ['https://www.collegepapers.site/'], 'flag-off sitemap returns only homepage')
            for ancestor in ('/institutions/TEST_univ/colleges', '/institutions/TEST_college', '/institutions/TEST_college/TEST_program', '/institutions/TEST_college/TEST_program/1'):
                a_status, _, a_body = request(ancestor)
                a_html = a_body.decode('utf-8')
                check(a_status == 200 and re.search(r'<meta name="robots" content="[^"]*noindex', a_html), 'flag-off ancestor is noindex: ' + ancestor)
            l_status, _, _ = request(BASE + 'TEST_normal')
            check(l_status == 404, 'flag-off subject leaf returns 404')

            for err_mode in ('flag-error', 'visibility-error'):
                set_fixture_mode(err_mode)
                e_status, e_headers, _ = request('/sitemap.xml')
                check(
                    e_status == 503
                    and e_headers.get('retry-after') == '60'
                    and 'no-store' in e_headers.get('cache-control', ''),
                    f'{err_mode} fails closed with 503 + Retry-After: 60',
                )
        finally:
            set_fixture_mode('')


if PARTITIONED_MODE:
    run_partitioned_checks()
else:
    run_full_checks()

print('PASS', passed, 'HTTP assertions')
