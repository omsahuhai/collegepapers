import { isPublicSearchHost, SITE_ORIGIN } from '@/lib/seo/shared.mjs';

export const dynamic = 'force-dynamic';

export function GET(request) {
  const allowed = isPublicSearchHost(request.headers.get('host'));
  const body = allowed
    ? `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
