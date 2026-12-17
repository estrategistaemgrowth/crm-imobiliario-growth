
-- Migration 2: Tabelas do módulo Marketing

-- A. marketing_cards
CREATE TABLE public.marketing_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  type text NOT NULL DEFAULT 'OTHER' CHECK (type IN ('CREATIVE','VIDEO','PHOTO','COPY','EDIT','POST','OTHER')),
  priority text NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','URGENT')),
  status text NOT NULL DEFAULT 'BRIEFING' CHECK (status IN ('BRIEFING','PRODUCTION','APPROVAL','SCHEDULED','PUBLISHED','ARCHIVED')),
  due_date timestamptz,
  channel text NOT NULL DEFAULT 'OTHER' CHECK (channel IN ('INSTAGRAM','TIKTOK','YOUTUBE','SITE','PORTAIS','OTHER')),
  tags text[] DEFAULT '{}',
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  property_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- B. marketing_tasks
CREATE TABLE public.marketing_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.marketing_cards(id) ON DELETE CASCADE,
  title text NOT NULL,
  task_type text NOT NULL DEFAULT 'OTHER' CHECK (task_type IN ('CAPTURE','EDIT','DESIGN','COPY','APPROVAL','SCHEDULE','PUBLISH','OTHER')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date timestamptz,
  completed_at timestamptz,
  payload jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- C. marketing_comments
CREATE TABLE public.marketing_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.marketing_cards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- D. marketing_assets
CREATE TABLE public.marketing_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.marketing_cards(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- E. marketing_scores
CREATE TABLE public.marketing_scores (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_points integer NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 1,
  streak integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- F. marketing_score_events
CREATE TABLE public.marketing_score_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  card_id uuid REFERENCES public.marketing_cards(id) ON DELETE SET NULL,
  task_id uuid REFERENCES public.marketing_tasks(id) ON DELETE SET NULL,
  points integer NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- G. marketing_settings
CREATE TABLE public.marketing_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Storage bucket marketing
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('marketing', 'marketing', false, 52428800, ARRAY['image/jpeg','image/png','image/gif','image/webp','video/mp4','video/quicktime','application/pdf','application/zip'])
ON CONFLICT (id) DO NOTHING;

-- Triggers updated_at
CREATE OR REPLACE FUNCTION public.update_marketing_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER trg_marketing_cards_updated_at
  BEFORE UPDATE ON public.marketing_cards
  FOR EACH ROW EXECUTE FUNCTION public.update_marketing_updated_at();

CREATE TRIGGER trg_marketing_tasks_updated_at
  BEFORE UPDATE ON public.marketing_tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_marketing_updated_at();

CREATE TRIGGER trg_marketing_settings_updated_at
  BEFORE UPDATE ON public.marketing_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_marketing_updated_at();

-- Seeds: configurações iniciais
INSERT INTO public.marketing_settings (key, value) VALUES
  ('marketing_task_points', '{"CAPTURE":15,"EDIT":20,"DESIGN":18,"COPY":12,"APPROVAL":10,"SCHEDULE":8,"PUBLISH":25,"OTHER":5}'::jsonb),
  ('marketing_levels', '[{"level":1,"label":"Iniciante","min":0},{"level":2,"label":"Júnior","min":250},{"level":3,"label":"Pleno","min":800},{"level":4,"label":"Sênior","min":2000},{"level":5,"label":"Expert","min":5000},{"level":6,"label":"Master","min":10000}]'::jsonb),
  ('marketing_bonus_rules', '{"on_time_publish_bonus":30,"all_tasks_done_bonus":20}'::jsonb),
  ('marketing_penalty_rules', '{"late_penalty_per_day":-10}'::jsonb)
ON CONFLICT (key) DO NOTHING;
