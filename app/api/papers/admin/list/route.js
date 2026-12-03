import { NextResponse } from 'next/server';
import { supabase } from '../../../../../lib/supabase.js';
import { extractAdminUserId } from '../../../../../lib/papers-storage.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/papers/admin/list
 * Lists question papers scoped to the authenticated admin's institution (or all for super_admin).
 * Query parameters:
 *   - is_published: 'true' | 'false' (optional)
 *   - examination_category: category UUID or category code (optional)
 *   - limit: integer (optional, default 50, max 100)
 *   - offset: integer (optional, default 0)
 */
export async function GET(request) {
  try {
    const userId = await extractAdminUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      );
    }

    // 1. Resolve caller roles from admin_roles
    const { data: roles, error: rolesErr } = await supabase
      .from('admin_roles')
      .select('role, institution_id')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (rolesErr || !roles || roles.length === 0) {
      return NextResponse.json(
        { error: 'Forbidden: No admin roles assigned to user' },
        { status: 403 }
      );
    }

    const isSuperAdmin = roles.some((r) => r.role === 'super_admin');
    const allowedInstIds = roles
      .filter((r) => r.role === 'institution_admin' || r.role === 'paper_editor')
      .map((r) => r.institution_id)
      .filter(Boolean);

    if (!isSuperAdmin && allowedInstIds.length === 0) {
      return NextResponse.json(
        { error: 'Forbidden: No administrative institution scope found.' },
        { status: 403 }
      );
    }

    // 2. Parse query parameters
    const { searchParams } = new URL(request.url);
    const isPublishedParam = searchParams.get('is_published');
    const categoryParam = searchParams.get('examination_category');
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10), 1), 100);
    const offset = Math.max(parseInt(searchParams.get('offset') || '0', 10), 0);

    // 3. Build query
    let query = supabase
      .from('papers')
      .select(`
        id,
        conducting_institution_id,
        examination_category_id,
        assessment_type_id,
        academic_program_id,
        academic_scheme_id,
        semester_id,
        scheme_subject_id,
        offering_local_subject_id,
        examination_session,
        examination_year,
        storage_bucket,
        storage_path,
        original_filename,
        mime_type,
        file_size_bytes,
        checksum_sha256,
        is_published,
        published_at,
        created_at,
        updated_at,
        examination_category:examination_categories(id, category_code, display_name),
        scheme_subject:scheme_subjects(subject_name, subject_code),
        offering_local_subject:offering_local_subjects(subject_name, subject_code),
        student_categories:paper_student_categories(student_category)
      `, { count: 'exact' });

    // Scope enforcement
    if (!isSuperAdmin) {
      query = query.in('conducting_institution_id', allowedInstIds);
    } else {
      const filterInst = searchParams.get('institution_id');
      if (filterInst) {
        query = query.eq('conducting_institution_id', filterInst);
      }
    }

    // Filters
    if (isPublishedParam === 'true') {
      query = query.eq('is_published', true);
    } else if (isPublishedParam === 'false') {
      query = query.eq('is_published', false);
    }

    if (categoryParam) {
      // If UUID: match examination_category_id directly
      const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (UUID_REGEX.test(categoryParam)) {
        query = query.eq('examination_category_id', categoryParam);
      } else {
        // Resolve code to UUID first
        const { data: cat } = await supabase
          .from('examination_categories')
          .select('id')
          .eq('category_code', categoryParam)
          .single();
        if (cat) {
          query = query.eq('examination_category_id', cat.id);
        }
      }
    }

    query = query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data: papers, count, error: listErr } = await query;

    if (listErr) {
      console.error('List papers error:', listErr.message);
      return NextResponse.json({ error: 'Failed to retrieve papers list.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      total: count || 0,
      limit,
      offset,
      papers: papers || [],
    });
  } catch (err) {
    console.error('List route exception:', err);
    return NextResponse.json({ error: 'Internal server error retrieving papers list.' }, { status: 500 });
  }
}
