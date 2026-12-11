-- ============================================================================
-- Migration: 20261203093120_admin_roles_management_and_soft_revoke.sql
-- Domain: Admin Roles Management, Accountability, Soft Revocation & Guards
-- Implements: Task 8.2 — Primary key, created_by/revoked tracking, soft revoke,
--             strict role-institution scope invariants, last-super_admin DB guard,
--             tightened RLS/grants, and service_role-only session revocation RPC.
-- ============================================================================

-- 1. Extend public.admin_roles with surrogate PK, creator tracking, soft revocation, and timestamps
ALTER TABLE public.admin_roles
  ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.admin_roles'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.admin_roles ADD PRIMARY KEY (id);
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_admin_roles_updated_at ON public.admin_roles;
CREATE TRIGGER trg_admin_roles_updated_at
BEFORE UPDATE ON public.admin_roles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Invariants & clean uniqueness:
--    - Active rows have NULL revoked_at; revoked rows require non-null revoked_at.
--    - super_admin must have NULL institution_id; institution_admin & paper_editor must be scoped to one institution.
--    - One admin assignment row per auth user (prevents conflicting dual-institution or duplicate role rows).
ALTER TABLE public.admin_roles
  DROP CONSTRAINT IF EXISTS admin_roles_active_revoked_consistency_check,
  ADD CONSTRAINT admin_roles_active_revoked_consistency_check CHECK (
    (is_active = true AND revoked_at IS NULL)
    OR (is_active = false AND revoked_at IS NOT NULL)
  );

ALTER TABLE public.admin_roles
  DROP CONSTRAINT IF EXISTS admin_roles_role_institution_scope_check,
  ADD CONSTRAINT admin_roles_role_institution_scope_check CHECK (
    (role = 'super_admin' AND institution_id IS NULL)
    OR (role IN ('institution_admin', 'paper_editor') AND institution_id IS NOT NULL)
  );

ALTER TABLE public.admin_roles
  DROP CONSTRAINT IF EXISTS admin_roles_scope_unique;
DROP INDEX IF EXISTS public.idx_admin_roles_global_unique;
DROP INDEX IF EXISTS public.idx_admin_roles_user;

ALTER TABLE public.admin_roles
  DROP CONSTRAINT IF EXISTS admin_roles_user_unique,
  ADD CONSTRAINT admin_roles_user_unique UNIQUE (user_id);

CREATE INDEX IF NOT EXISTS idx_admin_roles_active_super
  ON public.admin_roles (user_id)
  WHERE is_active = true AND role = 'super_admin';

-- 3. Update private.has_role so soft-revoked rows immediately lose all RLS access
--    and scoped roles strictly require a matching non-null p_institution_id.
CREATE OR REPLACE FUNCTION private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles
    WHERE user_id = (SELECT auth.uid())
      AND is_active = true
      AND role = p_role
      AND (
        (role = 'super_admin' AND institution_id IS NULL)
        OR (
          role <> 'super_admin'
          AND p_institution_id IS NOT NULL
          AND institution_id = p_institution_id
        )
      )
  );
$$;

-- 4. Database-enforced last active super_admin guard (atomic via advisory lock)
CREATE OR REPLACE FUNCTION public.trg_fn_admin_roles_last_super_admin_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_remaining_super_admins integer;
BEGIN
  IF OLD.role = 'super_admin' AND OLD.is_active = true THEN
    IF TG_OP = 'DELETE'
       OR NEW.role <> 'super_admin'
       OR NEW.is_active = false THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(8820261203);

      SELECT count(*) INTO v_remaining_super_admins
      FROM public.admin_roles
      WHERE role = 'super_admin'
        AND is_active = true
        AND id <> OLD.id;

      IF v_remaining_super_admins = 0 THEN
        RAISE EXCEPTION 'Invariant Violation: Cannot revoke, demote, or delete the last active super_admin';
      END IF;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_roles_last_super_admin_guard ON public.admin_roles;
CREATE TRIGGER trg_admin_roles_last_super_admin_guard
BEFORE UPDATE OR DELETE ON public.admin_roles
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_admin_roles_last_super_admin_guard();

-- 5. Tighten public.admin_roles Data API grants and RLS:
--    - authenticated users may only SELECT their own active role (or all rows if active super_admin).
--    - All writes must flow through server-validated, audit-logged admin API endpoints (service_role).
REVOKE INSERT, UPDATE, DELETE ON TABLE public.admin_roles FROM authenticated;
GRANT SELECT ON TABLE public.admin_roles TO authenticated;

DROP POLICY IF EXISTS admin_roles_insert ON public.admin_roles;
DROP POLICY IF EXISTS admin_roles_update ON public.admin_roles;
DROP POLICY IF EXISTS admin_roles_delete ON public.admin_roles;
DROP POLICY IF EXISTS admin_roles_select ON public.admin_roles;

CREATE POLICY admin_roles_select ON public.admin_roles
  FOR SELECT TO authenticated
  USING (
    ((SELECT auth.uid()) = user_id AND is_active = true)
    OR private.has_role('super_admin')
  );

-- 6. Service-role-only helper to immediately revoke all Supabase Auth sessions when an admin is deactivated
CREATE OR REPLACE FUNCTION public.revoke_user_auth_sessions(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_user_auth_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_user_auth_sessions(uuid) TO service_role;
