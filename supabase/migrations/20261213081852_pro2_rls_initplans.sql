SET LOCAL lock_timeout = '5s';
ALTER POLICY profiles_select ON public.profiles USING ((SELECT auth.uid()) = id);
ALTER POLICY profiles_insert ON public.profiles WITH CHECK ((SELECT auth.uid()) = id);
ALTER POLICY profiles_update ON public.profiles USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);
ALTER POLICY bookmarks_select ON public.bookmarks USING ((SELECT auth.uid()) = user_id);
ALTER POLICY bookmarks_insert ON public.bookmarks WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY bookmarks_delete ON public.bookmarks USING ((SELECT auth.uid()) = user_id);
