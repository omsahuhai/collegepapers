-- ============================================================================
-- Migration: 20261130182042_ai_queue_status_enum_values.sql
-- Domain: AI Processing Status Enum Extension (Task 7.1, Migration A)
-- Purpose: Add 'dead_letter' and 'cancelled' to public.paper_processing_status.
--          Isolated in its own migration because new enum values must commit
--          before being referenced by indexes or functions.
-- Rollback notes: PostgreSQL does not support DROP VALUE on an enum directly.
--          To roll back, ensure no rows reference 'dead_letter'/'cancelled',
--          create a replacement enum without them, alter columns, and swap.
-- ============================================================================

ALTER TYPE public.paper_processing_status ADD VALUE IF NOT EXISTS 'dead_letter';
ALTER TYPE public.paper_processing_status ADD VALUE IF NOT EXISTS 'cancelled';
