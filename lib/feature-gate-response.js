import 'server-only';
import { NextResponse } from 'next/server';
import { featureGate } from './feature-flags.js';

export async function requireFeatures(keys) {
  const state = await featureGate(keys);
  if (state === 'enabled') return null;
  return NextResponse.json(
    { error: state === 'disabled' ? 'Feature unavailable.' : 'Service unavailable.' },
    { status: state === 'disabled' ? 404 : 503, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
  );
}
