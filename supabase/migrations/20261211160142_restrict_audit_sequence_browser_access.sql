-- Match the verified production hardening on fresh development/fixture schemas.
-- Browsers cannot read or advance the audit-log sequence. Server audit writes
-- retain their existing service_role privileges. No rows or sequence values change.
REVOKE ALL PRIVILEGES ON SEQUENCE public.audit_logs_id_seq FROM PUBLIC, anon, authenticated;
