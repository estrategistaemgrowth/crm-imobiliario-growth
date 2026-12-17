
-- ============================================================
-- 1. property_lists — curated list created by agent
-- ============================================================
CREATE TABLE public.property_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  property_codes text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_lists ENABLE ROW LEVEL SECURITY;

-- Admin full access
CREATE POLICY "admin_all_property_lists" ON public.property_lists
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Agent CRUD own lists
CREATE POLICY "agent_crud_own_property_lists" ON public.property_lists
  FOR ALL TO authenticated
  USING (agent_id = auth.uid())
  WITH CHECK (agent_id = auth.uid());

-- Public (anon) can SELECT by slug for the public page
CREATE POLICY "anon_select_property_lists" ON public.property_lists
  FOR SELECT TO anon
  USING (true);

-- Authenticated can also select (for the public page when logged in)
CREATE POLICY "auth_select_property_lists" ON public.property_lists
  FOR SELECT TO authenticated
  USING (true);

-- ============================================================
-- 2. property_list_visits — visit requests from clients
-- ============================================================
CREATE TABLE public.property_list_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.property_lists(id) ON DELETE CASCADE,
  property_code text NOT NULL,
  client_name text NOT NULL,
  client_phone text NOT NULL,
  preferred_date date,
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_list_visits ENABLE ROW LEVEL SECURITY;

-- Anon can insert (public form)
CREATE POLICY "anon_insert_property_list_visits" ON public.property_list_visits
  FOR INSERT TO anon
  WITH CHECK (true);

-- Authenticated can also insert (public page when logged in)
CREATE POLICY "auth_insert_property_list_visits" ON public.property_list_visits
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- Admin full access
CREATE POLICY "admin_all_property_list_visits" ON public.property_list_visits
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Agent can read visits for their own lists (security definer to avoid recursion)
CREATE OR REPLACE FUNCTION public.is_list_owner(_list_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.property_lists
    WHERE id = _list_id AND agent_id = auth.uid()
  )
$$;

CREATE POLICY "agent_select_own_list_visits" ON public.property_list_visits
  FOR SELECT TO authenticated
  USING (public.is_list_owner(list_id));

-- ============================================================
-- 3. Trigger: push notification on new visit request
-- ============================================================
CREATE OR REPLACE FUNCTION public.notify_visit_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _agent_id uuid;
  _list_title text;
  _supabase_url text;
  _service_key text;
BEGIN
  SELECT agent_id, title INTO _agent_id, _list_title
  FROM public.property_lists WHERE id = NEW.list_id;

  IF _agent_id IS NULL THEN RETURN NEW; END IF;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN RETURN NEW; END IF;

  PERFORM extensions.http_post(
    url := _supabase_url || '/functions/v1/send-push',
    body := jsonb_build_object(
      'user_id', _agent_id,
      'title', '📋 Solicitação de Visita!',
      'body', NEW.client_name || ' quer visitar imóvel ' || NEW.property_code || ' (' || COALESCE(_list_title, 'lista') || ')',
      'url', '/properties?tab=lists',
      'tag', 'visit-request-' || NEW.id
    )::text,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )::jsonb
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_visit_request
  AFTER INSERT ON public.property_list_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_visit_request();

-- Also allow anon to read imoview_properties (for public page)
CREATE POLICY "anon_select_imoview_properties" ON public.imoview_properties
  FOR SELECT TO anon
  USING (status = 'active');
