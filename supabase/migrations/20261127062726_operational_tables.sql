-- ============================================================================
-- Migration: 20261126000600_operational_tables.sql
-- Domain: Profiles, Role-Based Access Control, Bookmarks, and Append-Only Audit Logs
-- Implements: Section 5 of Requirements (RBAC, Audit Trails, Operational Separation)
-- ============================================================================

-- 1. User Profiles extending auth.users
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;


-- 2. Role-Based Administrative Assignments
CREATE TABLE public.admin_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_roles_role_check CHECK (role IN ('super_admin', 'institution_admin', 'paper_editor')),
  CONSTRAINT admin_roles_scope_unique UNIQUE (user_id, institution_id, role)
);

CREATE INDEX idx_admin_roles_user ON public.admin_roles(user_id);
CREATE INDEX idx_admin_roles_institution ON public.admin_roles(institution_id);

ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;


-- 3. Saved Papers (Bookmarks)
CREATE TABLE public.bookmarks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paper_id uuid NOT NULL REFERENCES public.papers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, paper_id)
);

CREATE INDEX idx_bookmarks_user ON public.bookmarks(user_id);
CREATE INDEX idx_bookmarks_paper ON public.bookmarks(paper_id);

ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;


-- 4. Append-Only Security Audit Logs (Revoked UPDATE / DELETE)
CREATE TABLE public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_actor ON public.audit_logs(actor_user_id);
CREATE INDEX idx_audit_logs_institution ON public.audit_logs(institution_id);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Guarantee append-only integrity at the engine level
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM public, anon, authenticated;
