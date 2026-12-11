-- ============================================================================
-- Migration: 20261201142150_enable_pg_cron_and_pg_net_extensions.sql
-- Domain: Enable pg_cron and pg_net extensions on dev (Task 7.3)
-- Rollback notes:
--   DROP EXTENSION IF EXISTS pg_net;
--   DROP EXTENSION IF EXISTS pg_cron;
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
