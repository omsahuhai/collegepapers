import { isPublicSearchHost } from '@/lib/seo/shared.mjs';
import {
  getConfiguredSitemapPageSize,
  resolveSitemapXmlResponse,
  sitemapLocations,
} from '@/lib/seo/sitemap.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const host = request.headers.get('host');
  if (!isPublicSearchHost(host)) {
    return new Response('Not found', {
      status: 404,
      headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
    });
  }
  try {
    const locations = await sitemapLocations({ host });
    const { xml } = resolveSitemapXmlResponse({
      locations,
      segment: null,
      pageSize: getConfiguredSitemapPageSize(),
    });
    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('Sitemap temporarily unavailable', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }
}
