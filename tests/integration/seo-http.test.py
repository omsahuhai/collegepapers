#!/usr/bin/env python3
"""Exercise a running local SEO fixture without touching a hosted database."""
import html
import http.client
import json
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 43191
HOST = 'www.collegepapers.site'
BASE = '/institutions/TEST_college/TEST_program/1/'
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

status, headers, data = request('/robots.txt')
check(status == 200 and b'Allow: /' in data and b'https://www.collegepapers.site/sitemap.xml' in data, 'production robots declares canonical sitemap')
status, headers, data = request('/sitemap.xml', host='other.example', headers={'X-Forwarded-Host': HOST})
check(status == 404 and 'noindex' in headers.get('x-robots-tag',''), 'forwarded host cannot enable sitemap')
status, headers, data = request('/robots.txt', host='other.example', headers={'X-Forwarded-Host': HOST})
check(b'Disallow: /' in data and 'noindex' in headers.get('x-robots-tag',''), 'alternate host disallows crawling')
status, headers, data = request('/admin')
check(status in (302,307,308) and 'noindex' in headers.get('x-robots-tag',''), 'admin redirect has noindex')
status, headers, data = request('/api/papers/list')
check('noindex' in headers.get('x-robots-tag',''), 'API response has noindex')
status, headers, data = request('/sitemap.xml')
check(status == 200 and headers['content-type'].startswith('application/xml'), 'sitemap returns XML')
tree = ET.fromstring(data)
locations = [entry.text for entry in tree.findall('{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
check(len(locations) == len(set(locations)), 'sitemap URLs are distinct')
check(all(location.startswith('https://www.collegepapers.site/') for location in locations), 'all sitemap URLs use canonical HTTPS origin')
check(any(location.endswith('/TEST_100%25') for location in locations), 'published percent subject in sitemap')
check(any(location.endswith('/TEST_normal') for location in locations), 'published regular subject in sitemap')
check(any(location.endswith('/TEST_local') for location in locations), 'published local subject in sitemap')
check(any(location.endswith('/TEST_%25%E0%A4') for location in locations) is False, 'fixture paths are encoded once')
check(any(location.endswith('/TEST_%2520') for location in locations), 'literal percent-escape subject in sitemap')
check(any('%E0%A4' in location for location in locations), 'non-ASCII subject in sitemap')
check(any(location.endswith('/TEST_DotSafe') for location in locations), 'dot code uses safe name in sitemap')
check(not any(location.endswith('/.') or location.endswith('/..') for location in locations), 'sitemap excludes dot segments')
check(not any('TEST_draft' in location for location in locations), 'unpublished subject is excluded')
check(not any(re.search(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', location) or '/storage/' in location or '/download' in location or '?' in location for location in locations), 'sitemap omits internal IDs, storage links, downloads and query strings')
check(not any('TEST_private' in location or 'TEST_hidden' in location or '/api/' in location for location in locations), 'private-only and hidden subjects are excluded')
for location in locations:
    path = urllib.parse.urlsplit(location).path
    status, headers, body = request(path)
    markup = body.decode('utf-8')
    check(status == 200 and not re.search(r'<meta name="robots" content="[^"]*noindex', markup), 'sitemap location is indexable ' + path)
    canonical = re.search(r'<link rel="canonical" href="([^"]+)"', markup)
    check(bool(canonical) and html.unescape(canonical.group(1)).rstrip('/') == location.rstrip('/'), 'sitemap URL equals canonical ' + path)
    check('<meta property="og:title"' in markup and '<meta name="twitter:card"' in markup, 'social metadata present ' + path)
status, headers, data = request(BASE + 'TEST_normal')
markup = data.decode()
ld = [json.loads(value) for value in re.findall(r'<script type="application/ld\+json">(.*?)</script>', markup)]
breadcrumb = next(value for value in ld if value['@type'] == 'BreadcrumbList')
check(breadcrumb['itemListElement'][1]['name'] == 'TEST_College <example>', 'breadcrumb JSON escaping round trips unsafe labels')
check(len(breadcrumb['itemListElement']) == 5, 'breadcrumb contains the correct hierarchy')
check('<script type="application/ld+json">' in markup and 'TEST_College <example>' not in re.search(r'<script type="application/ld\+json">(.*?)</script>',markup).group(1), 'JSON-LD escapes markup delimiters')
for suffix in ('TEST_private', 'TEST_hidden', 'TEST_private?category=private'):
    status, headers, body = request(BASE + suffix)
    markup = body.decode()
    check(status == 200 and re.search(r'<meta name="robots" content="[^"]*noindex', markup), 'ineligible/private subject is noindex ' + suffix)
    check('BreadcrumbList' not in markup, 'ineligible/private subject has no breadcrumb ' + suffix)
    check('<meta property="og:' not in markup, 'ineligible/private subject has no Open Graph metadata ' + suffix)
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
dot_ld = [json.loads(value) for value in re.findall(r'<script type="application/ld\+json">(.*?)</script>', dot_page)]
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
    pair.append((title.group(1),description.group(1)))
check(pair[0][0] != pair[1][0] and pair[0][1] != pair[1][1], 'matching labels with distinct codes have distinct title and description')
status, headers, body = request('/')
home = body.decode()
check('width=device-width' in home, 'mobile viewport is present')
check('"@type":"WebSite"' in home, 'homepage contains WebSite data')
match = re.search(r'<meta property="og:image" content="([^"]+)"',home)
check(bool(match), 'homepage has Open Graph image')
image_path = urllib.parse.urlsplit(html.unescape(match.group(1))).path
status, headers, image = request(image_path)
check(status == 200 and headers.get('content-type','').startswith('image/') and 0 < len(image) < 1000000, 'public sharing image has an image MIME type and bounded size')
print('PASS', passed, 'HTTP assertions')
