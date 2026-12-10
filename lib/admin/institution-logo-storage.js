import 'server-only';
import crypto from 'node:crypto';
import { getPublicSupabaseUrl } from '../supabase-public-config.js';
import { supabase } from '../supabase.js';
import {
  buildInstitutionLogoObjectPath,
  buildInstitutionLogoPublicUrl,
  extractManagedLogoObjectPath,
  INSTITUTION_LOGOS_BUCKET,
} from './institution-logo-guards.js';

export function getSupabasePublicUrlBase() {
  const url = getPublicSupabaseUrl();
  if (!url || typeof url !== 'string' || !url.trim()) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL environment variable.');
  }
  return url.trim().replace(/\/+$/, '');
}

/**
 * Uploads raw verified logo bytes to `institution-logos/<institutionCode>/<uuid>.<ext>`
 * without modification or server-side re-encoding.
 */
export async function uploadInstitutionLogoObject({
  institutionCode,
  buffer,
  mimeType,
  ext,
  uuid = crypto.randomUUID(),
  supabaseClient = supabase,
  supabaseUrl = getSupabasePublicUrlBase(),
}) {
  const objectPath = buildInstitutionLogoObjectPath(institutionCode, uuid, ext);
  const { error } = await supabaseClient.storage
    .from(INSTITUTION_LOGOS_BUCKET)
    .upload(objectPath, buffer, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '31536000',
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return {
    objectPath,
    publicUrl: buildInstitutionLogoPublicUrl(supabaseUrl, objectPath),
  };
}

/**
 * Best-effort deletes a prior managed logo object if `logoUrl` belongs to
 * `${supabaseUrl}/storage/v1/object/public/institution-logos/...`.
 * Never throws so primary DB mutations or deletions cannot fail due to cleanup.
 */
export async function removeManagedInstitutionLogoByUrl(
  logoUrl,
  { supabaseClient = supabase, supabaseUrl = getSupabasePublicUrlBase() } = {}
) {
  const objectPath = extractManagedLogoObjectPath(logoUrl, supabaseUrl);
  if (!objectPath) {
    return { attempted: false, removed: false, objectPath: null, error: null };
  }

  try {
    const { error } = await supabaseClient.storage
      .from(INSTITUTION_LOGOS_BUCKET)
      .remove([objectPath]);
    if (error) {
      console.warn(
        `Best-effort institution logo cleanup failed for ${objectPath}:`,
        error.message
      );
      return { attempted: true, removed: false, objectPath, error: error.message };
    }
    return { attempted: true, removed: true, objectPath, error: null };
  } catch (err) {
    const message = err?.message || 'Unexpected storage removal error';
    console.warn(`Best-effort institution logo cleanup threw for ${objectPath}:`, message);
    return { attempted: true, removed: false, objectPath, error: message };
  }
}

/**
 * Uploads a new institution logo, updates `institutions.logo_url`, rolls back
 * the newly uploaded Storage object if the DB update fails, and best-effort
 * deletes any distinct prior managed logo object after DB success.
 */
export async function replaceInstitutionLogoWithRollback({
  existing,
  buffer,
  mimeType,
  ext,
  uuid = crypto.randomUUID(),
  supabaseClient = supabase,
  supabaseUrl = getSupabasePublicUrlBase(),
}) {
  const { objectPath, publicUrl } = await uploadInstitutionLogoObject({
    institutionCode: existing.code,
    buffer,
    mimeType,
    ext,
    uuid,
    supabaseClient,
    supabaseUrl,
  });

  const { data: updated, error: updateErr } = await supabaseClient
    .from('institutions')
    .update({ logo_url: publicUrl })
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updateErr || !updated) {
    // Rollback newly uploaded object so no orphan remains in institution-logos.
    try {
      const { error: rbErr } = await supabaseClient.storage
        .from(INSTITUTION_LOGOS_BUCKET)
        .remove([objectPath]);
      if (rbErr) {
        console.warn(`Logo rollback removal failed for ${objectPath}:`, rbErr.message);
      }
    } catch (rbCatchErr) {
      console.warn(
        `Logo rollback removal threw for ${objectPath}:`,
        rbCatchErr?.message || rbCatchErr
      );
    }

    return {
      ok: false,
      error: updateErr || new Error('Failed updating institution logo_url.'),
      rolledBack: true,
    };
  }

  const priorObjectPath = extractManagedLogoObjectPath(existing.logo_url, supabaseUrl);
  if (priorObjectPath && priorObjectPath !== objectPath) {
    await removeManagedInstitutionLogoByUrl(existing.logo_url, {
      supabaseClient,
      supabaseUrl,
    });
  }

  return {
    ok: true,
    data: updated,
    objectPath,
    publicUrl,
  };
}
