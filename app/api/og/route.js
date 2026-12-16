import { createOgImageResponse } from '../../../lib/og/render.jsx';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return createOgImageResponse({
      kind: searchParams.get('kind') || 'site',
      subject: searchParams.get('subject') || '',
      course: searchParams.get('course') || '',
      sem: searchParams.get('sem') || '',
      exam: searchParams.get('exam') || '',
      session: searchParams.get('session') || '',
      title: searchParams.get('title') || '',
      subtitle: searchParams.get('subtitle') || '',
      eyebrow: searchParams.get('eyebrow') || '',
      college: searchParams.get('college') || '',
    });
  } catch (err) {
    console.error('GET /api/og failed:', err);
    return new Response('Failed to generate preview image', { status: 500 });
  }
}
