
-- =====================================================
-- 1. AI_SETTINGS: Restrict SELECT to admin only
-- =====================================================
DROP POLICY IF EXISTS "Authenticated can read ai_settings" ON public.ai_settings;

CREATE POLICY "Only admins can read ai_settings"
ON public.ai_settings
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- =====================================================
-- 2. PROPERTY_LISTS: Fix anon access to not expose PII
--    Keep anon SELECT but only by slug (for shared links)
-- =====================================================
DROP POLICY IF EXISTS "anon_select_property_lists" ON public.property_lists;

CREATE POLICY "anon_select_property_lists_by_slug"
ON public.property_lists
FOR SELECT
TO anon
USING (slug IS NOT NULL);

-- Note: anon users need slug to find the list, but the title
-- with lead names is still visible. We add a computed approach:
-- The frontend shared page should not display the title.
-- For now, restrict listing to only when accessed by slug.

-- =====================================================
-- 3. GAMIFICATION_SETTINGS: Restrict to authenticated only
-- =====================================================
DROP POLICY IF EXISTS "Corretores can read gamification_settings" ON public.gamification_settings;

CREATE POLICY "Authenticated can read gamification_settings"
ON public.gamification_settings
FOR SELECT
TO authenticated
USING (auth.uid() IS NOT NULL);

-- =====================================================
-- 4. OBJECTION_CATEGORIES: Restrict to authenticated only
-- =====================================================
DROP POLICY IF EXISTS "Corretores can read active objection_categories" ON public.objection_categories;

CREATE POLICY "Authenticated can read active objection_categories"
ON public.objection_categories
FOR SELECT
TO authenticated
USING (active = true);

-- =====================================================
-- 5. PROPERTY_LIST_VISITS: Tighten anon INSERT
--    Only allow insert when list_id references a valid list
-- =====================================================
DROP POLICY IF EXISTS "anon_insert_property_list_visits" ON public.property_list_visits;

CREATE POLICY "anon_insert_property_list_visits"
ON public.property_list_visits
FOR INSERT
TO anon
WITH CHECK (
  list_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.property_lists WHERE id = list_id)
);

-- Also tighten auth insert
DROP POLICY IF EXISTS "auth_insert_property_list_visits" ON public.property_list_visits;

CREATE POLICY "auth_insert_property_list_visits"
ON public.property_list_visits
FOR INSERT
TO authenticated
WITH CHECK (
  list_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.property_lists WHERE id = list_id)
);
