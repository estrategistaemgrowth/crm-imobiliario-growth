
-- ============================================================
-- ENUMS
-- ============================================================
CREATE TYPE public.app_role AS ENUM ('admin', 'corretor');

-- ============================================================
-- TABLE: profiles
-- ============================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- TABLE: user_roles (roles separadas — evita privilege escalation)
-- ============================================================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- FUNCTION: has_role (security definer — evita recursão RLS)
-- ============================================================
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- ============================================================
-- RLS POLICIES: profiles
-- ============================================================
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Admins can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- ============================================================
-- RLS POLICIES: user_roles
-- ============================================================
CREATE POLICY "Users can view own roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- TABLE: leads
-- ============================================================
CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  campaign TEXT,
  ad_set TEXT,
  status TEXT NOT NULL DEFAULT 'novo',
  property_code TEXT,
  cpl NUMERIC,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  first_contact_at TIMESTAMP WITH TIME ZONE,
  qualified_at TIMESTAMP WITH TIME ZONE,
  objection TEXT,
  price_range TEXT,
  region TEXT,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can do everything on leads"
  ON public.leads FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view assigned leads"
  ON public.leads FOR SELECT
  TO authenticated
  USING (assigned_to = auth.uid());

CREATE POLICY "Corretores can update assigned leads"
  ON public.leads FOR UPDATE
  TO authenticated
  USING (assigned_to = auth.uid())
  WITH CHECK (assigned_to = auth.uid());

-- ============================================================
-- TABLE: lead_assignments
-- ============================================================
CREATE TABLE public.lead_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  active BOOLEAN NOT NULL DEFAULT true
);

ALTER TABLE public.lead_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage all assignments"
  ON public.lead_assignments FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own assignments"
  ON public.lead_assignments FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ============================================================
-- TABLE: lead_tasks
-- ============================================================
CREATE TABLE public.lead_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL,
  required_day_offset INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  payload JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE,
  CONSTRAINT lead_tasks_task_type_check CHECK (
    task_type IN ('FIRST_MESSAGE_SENT','FOLLOWUP_SCHEDULED','VISIT_SCHEDULED','OBJECTION_LOGGED','FOLLOWUP_DONE')
  ),
  CONSTRAINT lead_tasks_status_check CHECK (
    status IN ('pending','done')
  )
);

ALTER TABLE public.lead_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all tasks"
  ON public.lead_tasks FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own tasks"
  ON public.lead_tasks FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Corretores can insert own tasks"
  ON public.lead_tasks FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Corretores can update own tasks"
  ON public.lead_tasks FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- TABLE: daily_quota
-- ============================================================
CREATE TABLE public.daily_quota (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  base_limit INTEGER NOT NULL DEFAULT 10,
  bonus_limit INTEGER NOT NULL DEFAULT 0,
  released_count INTEGER NOT NULL DEFAULT 0,
  penalty_applied BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);

ALTER TABLE public.daily_quota ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage all quotas"
  ON public.daily_quota FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own quota"
  ON public.daily_quota FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ============================================================
-- FUNCTION: get_or_create_daily_quota
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_or_create_daily_quota(_user_id UUID, _date DATE)
RETURNS public.daily_quota
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota public.daily_quota;
BEGIN
  SELECT * INTO _quota FROM public.daily_quota
  WHERE user_id = _user_id AND date = _date;

  IF NOT FOUND THEN
    INSERT INTO public.daily_quota (user_id, date)
    VALUES (_user_id, _date)
    RETURNING * INTO _quota;
  END IF;

  RETURN _quota;
END;
$$;

-- ============================================================
-- FUNCTION: can_receive_lead
-- ============================================================
CREATE OR REPLACE FUNCTION public.can_receive_lead(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota public.daily_quota;
BEGIN
  _quota := public.get_or_create_daily_quota(_user_id, CURRENT_DATE);
  RETURN _quota.released_count < (_quota.base_limit + _quota.bonus_limit);
END;
$$;

-- ============================================================
-- FUNCTION: calculate_bonus_for_user
-- Libera +5 leads se todas as tarefas D0 do dia estiverem done
-- ============================================================
CREATE OR REPLACE FUNCTION public.calculate_bonus_for_user(_user_id UUID, _date DATE)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _total_d0 INTEGER;
  _done_d0  INTEGER;
  _bonus    INTEGER := 0;
BEGIN
  -- Conta tarefas D0 atribuídas no dia
  SELECT
    COUNT(*) FILTER (WHERE TRUE),
    COUNT(*) FILTER (WHERE lt.status = 'done')
  INTO _total_d0, _done_d0
  FROM public.lead_tasks lt
  JOIN public.leads l ON l.id = lt.lead_id
  WHERE lt.user_id = _user_id
    AND lt.required_day_offset = 0
    AND DATE(l.created_at) = _date;

  IF _total_d0 > 0 AND _total_d0 = _done_d0 THEN
    _bonus := 5;
  END IF;

  RETURN _bonus;
END;
$$;

-- ============================================================
-- FUNCTION: apply_d1_penalty
-- ============================================================
CREATE OR REPLACE FUNCTION public.apply_d1_penalty(_user_id UUID, _date DATE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _total_d1 INTEGER;
  _done_d1  INTEGER;
BEGIN
  SELECT
    COUNT(*) FILTER (WHERE TRUE),
    COUNT(*) FILTER (WHERE lt.status = 'done')
  INTO _total_d1, _done_d1
  FROM public.lead_tasks lt
  JOIN public.leads l ON l.id = lt.lead_id
  WHERE lt.user_id = _user_id
    AND lt.required_day_offset = 1
    AND DATE(l.created_at) = _date - INTERVAL '1 day';

  IF _total_d1 > 0 AND _done_d1 < _total_d1 THEN
    UPDATE public.daily_quota
    SET penalty_applied = true,
        base_limit = GREATEST(base_limit - 2, 5),
        updated_at = now()
    WHERE user_id = _user_id AND date = _date;
  END IF;
END;
$$;

-- ============================================================
-- TRIGGER: recalculate bonus when task is completed
-- ============================================================
CREATE OR REPLACE FUNCTION public.on_task_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _bonus INTEGER;
  _lead_date DATE;
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS NULL OR OLD.status <> 'done') THEN
    SELECT DATE(l.created_at) INTO _lead_date
    FROM public.leads l WHERE l.id = NEW.lead_id;

    _bonus := public.calculate_bonus_for_user(NEW.user_id, CURRENT_DATE);

    UPDATE public.daily_quota
    SET bonus_limit = _bonus,
        updated_at = now()
    WHERE user_id = NEW.user_id AND date = CURRENT_DATE;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_task_completed
  AFTER INSERT OR UPDATE ON public.lead_tasks
  FOR EACH ROW EXECUTE FUNCTION public.on_task_completed();

-- ============================================================
-- TRIGGER: auto-update updated_at
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_lead_tasks_updated_at
  BEFORE UPDATE ON public.lead_tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_daily_quota_updated_at
  BEFORE UPDATE ON public.daily_quota
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- TRIGGER: create profile on user signup
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
