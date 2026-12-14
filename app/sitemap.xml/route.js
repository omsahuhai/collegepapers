import { isPublicSearchHost } from '@/lib/seo/shared.mjs';
import { sitemapLocations } from '@/lib/seo/sitemap.js';

export const dynamic = 'force-dynamic';

function escapeXml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[char]);
}

export async function GET(request) {
  if (!isPublicSearchHost(request.headers.get('host'))) {
    return new Response('Not found', {
      status: 404,
      headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
    });
  }
  try {
    const locations = await sitemapLocations();
    const body = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      locations.map((url) => `<url><loc>${escapeXml(url)}</loc></url>`).join('') +
      '</urlset>';
    if (new TextEncoder().encode(body).length > 50 * 1024 * 1024) {
      throw new Error('Sitemap exceeds supported size');
    }
    return new Response(body, { headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
    } });
  } catch {
    return new Response('Sitemap temporarily unavailable', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }
}
