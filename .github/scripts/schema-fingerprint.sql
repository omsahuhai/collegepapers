-- Application DDL only. Excludes managed-service internals, extension members,
-- data rows and automatically created analytics partitions.
WITH app_rel AS (
 SELECT c.oid,n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p','v','m','S') AND NOT c.relispartition
), entries AS (
 SELECT 'relation:'||nspname||'.'||relname AS identity,
 jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity,relacl::text)::text AS definition FROM app_rel
 UNION ALL
 SELECT 'column:'||r.nspname||'.'||r.relname||'.'||a.attname,
 jsonb_build_array(format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)::text
 FROM app_rel r JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped
 LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
 UNION ALL
 SELECT 'constraint:'||r.nspname||'.'||r.relname||'.'||c.conname,pg_get_constraintdef(c.oid,true)
 FROM pg_constraint c JOIN app_rel r ON r.oid=c.conrelid
 UNION ALL
 SELECT 'index:'||r.nspname||'.'||r.relname||'.'||i.relname,pg_get_indexdef(i.oid)
 FROM pg_index x JOIN app_rel r ON r.oid=x.indrelid JOIN pg_class i ON i.oid=x.indexrelid
 UNION ALL
 SELECT 'function:'||n.nspname||'.'||p.oid::regprocedure::text,
 pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','private') AND p.prokind='f'
 AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
 UNION ALL
 SELECT 'trigger:'||r.nspname||'.'||r.relname||'.'||t.tgname,pg_get_triggerdef(t.oid,true)
 FROM pg_trigger t JOIN app_rel r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal
 UNION ALL
 SELECT 'policy:'||schemaname||'.'||tablename||'.'||policyname,
 jsonb_build_array(permissive,roles,cmd,qual,with_check)::text
 FROM pg_policies WHERE schemaname IN ('public','private','storage')
)
SELECT coalesce(jsonb_object_agg(identity,definition),'{}') FROM entries;
