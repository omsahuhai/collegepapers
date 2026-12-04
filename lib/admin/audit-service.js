import 'server-only';
import { supabase } from '../supabase.js';
import { writeAdminAuditLog } from './audit.js';
import {
  AUDIT_CSV_MAX_ROWS,
  AUDIT_EXPORT_ROLES,
  AUDIT_PAGE_DEFAULT_LIMIT,
  AUDIT_PAGE_MAX_LIMIT,
  buildAuditCsv,
  buildAuditDiffRows,
  decodeAuditCursor,
  encodeAuditCursor,
  redactAuditPayload,
  resolveAuditScope,
} from './system-guards.js';

function normalizeDateBoundary(rawDate, endOfDay = false) {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function buildFilteredAuditQuery({ scope, filters, cursorObj = null, limit = AUDIT_PAGE_DEFAULT_LIMIT }) {
  let query = supabase
    .from('audit_logs')
    .select(
      'id, actor_user_id, institution_id, action, entity_type, entity_id, before_data, after_data, created_at'
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });

  if (scope.mode === 'institution' && scope.institutionId) {
    query = query.eq('institution_id', scope.institutionId);
  } else if (scope.mode === 'actor_self' && scope.actorUserId) {
    query = query.eq('actor_user_id', scope.actorUserId);
  } else if (scope.mode === 'global') {
    if (scope.institutionId) {
      query = query.eq('institution_id', scope.institutionId);
    }
    if (scope.actorUserId) {
      query = query.eq('actor_user_id', scope.actorUserId);
    }
  }

  if (scope.mode === 'institution' && scope.actorUserId) {
    query = query.eq('actor_user_id', scope.actorUserId);
  }

  const fromIso = normalizeDateBoundary(filters.from, false);
  const toIso = normalizeDateBoundary(filters.to, true);
  if (fromIso) {
    query = query.gte('created_at', fromIso);
  }
  if (toIso) {
    query = query.lte('created_at', toIso);
  }

  if (filters.action && typeof filters.action === 'string' && filters.action.trim()) {
    query = query.eq('action', filters.action.trim());
  }
  if (
    filters.entityType &&
    typeof filters.entityType === 'string' &&
    filters.entityType.trim()
  ) {
    query = query.eq('entity_type', filters.entityType.trim());
  }

  if (cursorObj) {
    query = query.or(
      `created_at.lt.${cursorObj.createdAt},and(created_at.eq.${cursorObj.createdAt},id.lt.${cursorObj.id})`
    );
  }

  return query.limit(limit);
}

async function resolveAuditDirectoryContext(session, rows = []) {
  const actorMap = new Map();
  const institutionMap = new Map();

  if (session.role === 'super_admin') {
    const [{ data: instRows }, usersResp] = await Promise.all([
      supabase
        .from('institutions')
        .select('id, code, name')
        .order('name', { ascending: true }),
      supabase.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

    for (const inst of instRows || []) {
      institutionMap.set(inst.id, inst);
    }
    for (const u of usersResp?.data?.users || []) {
      actorMap.set(u.id, u.email || u.id);
    }

    const actorOptions = Array.from(actorMap.entries())
      .map(([id, email]) => ({ id, email }))
      .sort((a, b) => a.email.localeCompare(b.email));

    return {
      actorMap,
      institutionMap,
      actorOptions,
      institutionOptions: instRows || [],
      extraDbQueries: 1,
    };
  }

  if (session.institution) {
    institutionMap.set(session.institution.id, session.institution);
  }

  if (session.role === 'institution_admin') {
    const { data: instRoles } = await supabase
      .from('admin_roles')
      .select('user_id')
      .eq('institution_id', session.institutionId);

    const allowedIds = new Set((instRoles || []).map((r) => r.user_id));
    allowedIds.add(session.userId);

    await Promise.all(
      Array.from(allowedIds).map(async (uid) => {
        if (uid === session.userId) {
          actorMap.set(uid, session.email);
          return;
        }
        const { data } = await supabase.auth.admin.getUserById(uid);
        if (data?.user?.email) {
          actorMap.set(uid, data.user.email);
        }
      })
    );

    for (const r of rows) {
      if (r.actor_user_id && !actorMap.has(r.actor_user_id)) {
        actorMap.set(r.actor_user_id, 'Platform Super Admin');
      }
    }

    const actorOptions = Array.from(actorMap.entries())
      .filter(([id]) => allowedIds.has(id))
      .map(([id, email]) => ({ id, email }))
      .sort((a, b) => a.email.localeCompare(b.email));

    return {
      actorMap,
      institutionMap,
      actorOptions,
      institutionOptions: session.institution ? [session.institution] : [],
      extraDbQueries: 1,
    };
  }

  // paper_editor: only own actor option
  actorMap.set(session.userId, session.email);
  return {
    actorMap,
    institutionMap,
    actorOptions: [{ id: session.userId, email: session.email }],
    institutionOptions: session.institution ? [session.institution] : [],
    extraDbQueries: 0,
  };
}

function enrichRedactedAuditRows(rows, actorMap, institutionMap) {
  return rows.map((row) => {
    const safeBefore = redactAuditPayload(row.before_data ?? null);
    const safeAfter = redactAuditPayload(row.after_data ?? null);
    const inst = row.institution_id ? institutionMap.get(row.institution_id) || null : null;
    const actorEmail = row.actor_user_id
      ? actorMap.get(row.actor_user_id) || 'Platform Admin'
      : 'System';

    return {
      id: row.id,
      actor_user_id: row.actor_user_id,
      actor_email: actorEmail,
      institution_id: row.institution_id,
      institution_name: inst ? `${inst.name} (${inst.code})` : row.institution_id ? 'Scoped Institution' : 'Global / Platform',
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      before_data: safeBefore,
      after_data: safeAfter,
      diff_rows: buildAuditDiffRows(row.before_data, row.after_data),
      created_at: row.created_at,
    };
  });
}

/**
 * Loads paginated, role-scoped, server-redacted audit logs for /admin/audit.
 * Pagination: Keyset cursor on (created_at DESC, id DESC) to prevent duplicate/skipped rows
 * under concurrent inserts and avoid O(offset) scans on Postgres.
 */
export async function listAuditLogsForSession(session, rawFilters = {}) {
  const scope = resolveAuditScope(session, {
    requestedInstitutionId: rawFilters.institutionId || null,
    requestedActorUserId: rawFilters.actorUserId || null,
  });
  if (!scope.allowed) {
    return { allowed: false, status: scope.status, error: scope.error };
  }

  const parsedLimit = Number.parseInt(String(rawFilters.limit || AUDIT_PAGE_DEFAULT_LIMIT), 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(AUDIT_PAGE_MAX_LIMIT, Math.max(1, parsedLimit))
    : AUDIT_PAGE_DEFAULT_LIMIT;

  const cursorObj = rawFilters.cursor ? decodeAuditCursor(rawFilters.cursor) : null;
  if (rawFilters.cursor && !cursorObj) {
    return { allowed: false, status: 400, error: 'Invalid pagination cursor.' };
  }

  const filters = {
    from: rawFilters.from || '',
    to: rawFilters.to || '',
    actorUserId: scope.actorUserId || '',
    institutionId: scope.institutionId || '',
    action: rawFilters.action || '',
    entityType: rawFilters.entityType || '',
  };

  const { data: rawRows, error } = await buildFilteredAuditQuery({
    scope,
    filters,
    cursorObj,
    limit: limit + 1,
  });

  if (error) {
    throw new Error(`Failed querying audit_logs: ${error.message}`);
  }

  const fetched = rawRows || [];
  const hasMore = fetched.length > limit;
  const pageRows = hasMore ? fetched.slice(0, limit) : fetched;
  const nextCursor = hasMore ? encodeAuditCursor(pageRows[pageRows.length - 1]) : null;

  const directory = await resolveAuditDirectoryContext(session, pageRows);
  const items = enrichRedactedAuditRows(
    pageRows,
    directory.actorMap,
    directory.institutionMap
  );

  return {
    allowed: true,
    role: session.role,
    scopeMode: scope.mode,
    canExportCsv: scope.canExportCsv,
    limit,
    hasMore,
    nextCursor,
    filters,
    queryCount: 1 + directory.extraDbQueries,
    actorOptions: directory.actorOptions,
    institutionOptions: directory.institutionOptions,
    items,
  };
}

/**
 * super_admin-only capped CSV export (max 5,000 rows) of the currently filtered audit view.
 * Applies identical redaction rules and audit-logs the export action itself.
 */
export async function exportAuditLogsCsvForSession(session, rawFilters = {}, actorUserId) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!AUDIT_EXPORT_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Only super_admin may export audit log CSV archives.',
    };
  }

  const scope = resolveAuditScope(session, {
    requestedInstitutionId: rawFilters.institutionId || null,
    requestedActorUserId: rawFilters.actorUserId || null,
  });
  if (!scope.allowed) {
    return { allowed: false, status: scope.status, error: scope.error };
  }

  const filters = {
    from: rawFilters.from || '',
    to: rawFilters.to || '',
    actorUserId: scope.actorUserId || '',
    institutionId: scope.institutionId || '',
    action: rawFilters.action || '',
    entityType: rawFilters.entityType || '',
  };

  const collected = [];
  let cursorObj = null;
  let truncated = false;
  const chunkLimit = 1000;

  while (collected.length < AUDIT_CSV_MAX_ROWS + 1) {
    const remainingWithSentinel = AUDIT_CSV_MAX_ROWS + 1 - collected.length;
    const batchSize = Math.min(chunkLimit, remainingWithSentinel);
    const { data, error } = await buildFilteredAuditQuery({
      scope,
      filters,
      cursorObj,
      limit: batchSize,
    });
    if (error) {
      throw new Error(`Failed exporting audit_logs: ${error.message}`);
    }
    const batch = data || [];
    if (batch.length === 0) break;
    collected.push(...batch);
    if (batch.length < batchSize || collected.length > AUDIT_CSV_MAX_ROWS) {
      break;
    }
    cursorObj = {
      createdAt: new Date(batch[batch.length - 1].created_at).toISOString(),
      id: Number(batch[batch.length - 1].id),
    };
  }

  if (collected.length > AUDIT_CSV_MAX_ROWS) {
    truncated = true;
    collected.length = AUDIT_CSV_MAX_ROWS;
  }

  const directory = await resolveAuditDirectoryContext(session, collected);
  const enriched = enrichRedactedAuditRows(
    collected,
    directory.actorMap,
    directory.institutionMap
  );
  const csvContent = buildAuditCsv(enriched);

  await writeAdminAuditLog({
    actorUserId: actorUserId || session.userId,
    institutionId: null,
    action: 'AUDIT_LOGS_EXPORTED',
    entityType: 'audit_logs',
    entityId: null,
    beforeData: null,
    afterData: {
      exported_count: enriched.length,
      truncated,
      max_rows: AUDIT_CSV_MAX_ROWS,
      filters: {
        from: filters.from || null,
        to: filters.to || null,
        institution_id: filters.institutionId || null,
        actor_user_id: filters.actorUserId || null,
        action: filters.action || null,
        entity_type: filters.entityType || null,
      },
    },
  });

  return {
    allowed: true,
    csvContent,
    exportedCount: enriched.length,
    truncated,
  };
}
