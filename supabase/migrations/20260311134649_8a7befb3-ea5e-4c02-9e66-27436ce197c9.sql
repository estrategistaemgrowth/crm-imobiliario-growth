
-- ============================================================
-- 1. UNIQUE CONSTRAINT: single role per user (single-role system)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS unique_user_single_role ON public.user_roles(user_id);

-- ============================================================
-- 2. PARTIAL UNIQUE INDEX: single active assignment per lead
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_assignment_per_lead
  ON public.lead_assignments(lead_id) WHERE (active = true);

-- ============================================================
-- 3. RPC: transfer_lead — atomic lead transfer
-- ============================================================
CREATE OR REPLACE FUNCTION public.transfer_lead(
  p_lead_id uuid,
  p_to_user_id uuid,
  p_by_user_id uuid,
  p_to_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _lead public.leads;
BEGIN
  -- Lock lead row
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  -- Update lead owner
  UPDATE public.leads
  SET assigned_to = p_to_user_id, updated_at = now()
  WHERE id = p_lead_id;

  -- Deactivate old assignments
  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = p_lead_id AND active = true;

  -- Insert new assignment
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, p_to_user_id, true, now());

  -- Audit event
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (p_by_user_id, p_lead_id, 'LEAD_TRANSFERRED',
    jsonb_build_object(
      'to_user', p_to_user_id,
      'to_name', COALESCE(p_to_name, ''),
      'from_user', _lead.assigned_to
    ));

  RETURN jsonb_build_object('success', true, 'lead_id', p_lead_id, 'assigned_to', p_to_user_id);
END;
$$;

-- ============================================================
-- 4. RPC: create_sale_with_lead — atomic sale + optional lead creation
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_sale_with_lead(
  p_sale_data jsonb,
  p_new_lead jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _lead_id uuid;
  _sale_id uuid;
  _user_id uuid;
BEGIN
  _user_id := auth.uid();
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Create lead if provided
  IF p_new_lead IS NOT NULL AND (p_new_lead->>'name') IS NOT NULL THEN
    INSERT INTO public.leads (name, phone, email, source, status, assigned_to)
    VALUES (
      p_new_lead->>'name',
      NULLIF(p_new_lead->>'phone', ''),
      NULLIF(p_new_lead->>'email', ''),
      COALESCE(p_new_lead->>'source', 'manual'),
      'novo',
      (p_sale_data->>'primary_agent_id')::uuid
    )
    RETURNING id INTO _lead_id;
  ELSE
    _lead_id := NULLIF(p_sale_data->>'lead_id', '')::uuid;
  END IF;

  -- Create sale
  INSERT INTO public.sales (
    property_code, sale_value, sale_date,
    primary_agent_id, secondary_agent_id,
    commission_mode, commission_pct, commission_value,
    agency_split_mode, agency_split_pct, agency_split_value,
    agent_split_mode, agent_split_pct, agent_split_value,
    secondary_split_mode, secondary_split_pct, secondary_split_value,
    partner_name, partner_split_mode, partner_split_pct, partner_split_value,
    notes, lead_id, created_by
  ) VALUES (
    p_sale_data->>'property_code',
    (p_sale_data->>'sale_value')::numeric,
    COALESCE((p_sale_data->>'sale_date')::date, CURRENT_DATE),
    (p_sale_data->>'primary_agent_id')::uuid,
    NULLIF(p_sale_data->>'secondary_agent_id', '')::uuid,
    COALESCE(p_sale_data->>'commission_mode', 'percentage'),
    COALESCE((p_sale_data->>'commission_pct')::numeric, 6.0),
    COALESCE((p_sale_data->>'commission_value')::numeric, 0),
    COALESCE(p_sale_data->>'agency_split_mode', 'percentage'),
    COALESCE((p_sale_data->>'agency_split_pct')::numeric, 50.0),
    COALESCE((p_sale_data->>'agency_split_value')::numeric, 0),
    COALESCE(p_sale_data->>'agent_split_mode', 'percentage'),
    COALESCE((p_sale_data->>'agent_split_pct')::numeric, 50.0),
    COALESCE((p_sale_data->>'agent_split_value')::numeric, 0),
    COALESCE(p_sale_data->>'secondary_split_mode', 'percentage'),
    COALESCE((p_sale_data->>'secondary_split_pct')::numeric, 0),
    COALESCE((p_sale_data->>'secondary_split_value')::numeric, 0),
    NULLIF(p_sale_data->>'partner_name', ''),
    COALESCE(p_sale_data->>'partner_split_mode', 'percentage'),
    COALESCE((p_sale_data->>'partner_split_pct')::numeric, 0),
    COALESCE((p_sale_data->>'partner_split_value')::numeric, 0),
    NULLIF(p_sale_data->>'notes', ''),
    _lead_id,
    _user_id
  )
  RETURNING id INTO _sale_id;

  RETURN jsonb_build_object('success', true, 'sale_id', _sale_id, 'lead_id', _lead_id);
END;
$$;
