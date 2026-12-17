
-- Update create_sale_with_lead to check for existing leads before creating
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
  _clean_phone text;
  _clean_email text;
  _existing_lead_id uuid;
BEGIN
  _user_id := auth.uid();
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Create lead if provided (with dedup check)
  IF p_new_lead IS NOT NULL AND (p_new_lead->>'name') IS NOT NULL THEN
    _clean_phone := NULLIF(TRIM(p_new_lead->>'phone'), '');
    _clean_email := NULLIF(LOWER(TRIM(p_new_lead->>'email')), '');

    -- Strip non-digits from phone
    IF _clean_phone IS NOT NULL THEN
      _clean_phone := regexp_replace(_clean_phone, '\D', '', 'g');
      -- Strip leading 55 (BR country code)
      IF length(_clean_phone) >= 12 AND _clean_phone LIKE '55%' THEN
        _clean_phone := substring(_clean_phone from 3);
      END IF;
      -- Strip leading 0
      IF length(_clean_phone) >= 11 AND _clean_phone LIKE '0%' THEN
        _clean_phone := substring(_clean_phone from 2);
      END IF;
    END IF;

    -- Check for existing lead by phone or email (last 30 days)
    IF _clean_phone IS NOT NULL OR _clean_email IS NOT NULL THEN
      SELECT id INTO _existing_lead_id
      FROM public.leads
      WHERE created_at >= (now() - interval '30 days')
        AND (
          (_clean_phone IS NOT NULL AND (phone = _clean_phone OR phone = '55' || _clean_phone))
          OR
          (_clean_email IS NOT NULL AND email = _clean_email)
        )
      ORDER BY created_at DESC
      LIMIT 1;
    END IF;

    IF _existing_lead_id IS NOT NULL THEN
      -- Use existing lead instead of creating duplicate
      _lead_id := _existing_lead_id;
    ELSE
      INSERT INTO public.leads (name, phone, email, source, status, assigned_to)
      VALUES (
        p_new_lead->>'name',
        _clean_phone,
        _clean_email,
        COALESCE(p_new_lead->>'source', 'manual'),
        'novo',
        (p_sale_data->>'primary_agent_id')::uuid
      )
      RETURNING id INTO _lead_id;
    END IF;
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

  RETURN jsonb_build_object(
    'success', true,
    'sale_id', _sale_id,
    'lead_id', _lead_id,
    'lead_reused', _existing_lead_id IS NOT NULL
  );
END;
$$;
