SET LOCAL lock_timeout = '5s';
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.analytics_events_visitor_identity_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.analytics_events_visitor_identity_fk_idx') AND t.oid='public.analytics_events'::regclass AND a.attname='visitor_identity_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index analytics_events_visitor_identity_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS analytics_events_visitor_identity_fk_idx ON public.analytics_events (visitor_identity_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.ai_usage_ledger_quota_daily_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.ai_usage_ledger_quota_daily_fk_idx') AND t.oid='public.ai_usage_ledger'::regclass AND a.attname='quota_daily_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index ai_usage_ledger_quota_daily_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS ai_usage_ledger_quota_daily_fk_idx ON public.ai_usage_ledger (quota_daily_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.marketing_leads_visitor_identity_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.marketing_leads_visitor_identity_fk_idx') AND t.oid='public.marketing_leads'::regclass AND a.attname='visitor_identity_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index marketing_leads_visitor_identity_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS marketing_leads_visitor_identity_fk_idx ON public.marketing_leads (visitor_identity_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.paper_comparison_groups_program_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.paper_comparison_groups_program_fk_idx') AND t.oid='public.paper_comparison_groups'::regclass AND a.attname='academic_program_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index paper_comparison_groups_program_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS paper_comparison_groups_program_fk_idx ON public.paper_comparison_groups (academic_program_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.paper_comparison_groups_scheme_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.paper_comparison_groups_scheme_fk_idx') AND t.oid='public.paper_comparison_groups'::regclass AND a.attname='academic_scheme_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index paper_comparison_groups_scheme_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS paper_comparison_groups_scheme_fk_idx ON public.paper_comparison_groups (academic_scheme_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.paper_comparison_groups_exam_category_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.paper_comparison_groups_exam_category_fk_idx') AND t.oid='public.paper_comparison_groups'::regclass AND a.attname='examination_category_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index paper_comparison_groups_exam_category_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS paper_comparison_groups_exam_category_fk_idx ON public.paper_comparison_groups (examination_category_id);
DO $migration$ BEGIN
  IF pg_catalog.to_regclass('public.paper_comparison_groups_semester_fk_idx') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_am m ON m.oid=x.relam WHERE i.indexrelid=pg_catalog.to_regclass('public.paper_comparison_groups_semester_fk_idx') AND t.oid='public.paper_comparison_groups'::regclass AND a.attname='semester_id' AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND m.amname='btree'
  ) THEN RAISE EXCEPTION 'Existing index paper_comparison_groups_semester_fk_idx is incompatible'; END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS paper_comparison_groups_semester_fk_idx ON public.paper_comparison_groups (semester_id);
