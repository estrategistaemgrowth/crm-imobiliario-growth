
CREATE OR REPLACE FUNCTION public.create_marketing_request_with_tasks(
  p_title text,
  p_description text DEFAULT NULL,
  p_type text DEFAULT 'CREATIVE',
  p_channel text DEFAULT 'INSTAGRAM',
  p_priority text DEFAULT 'MEDIUM',
  p_due_date timestamptz DEFAULT NULL,
  p_tags text[] DEFAULT '{}',
  p_property_code text DEFAULT NULL,
  p_lead_id uuid DEFAULT NULL,
  p_tasks jsonb DEFAULT '[]'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _card_id uuid;
  _task jsonb;
BEGIN
  -- Validate caller is authenticated
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Validate role: admin, corretor, marketing, and marketing_lead can create requests
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('admin', 'corretor', 'marketing', 'marketing_lead')
  ) THEN
    RAISE EXCEPTION 'Perfil não autorizado a criar solicitações de marketing';
  END IF;

  -- Insert card
  INSERT INTO public.marketing_cards (
    title, description, type, channel, priority, status,
    due_date, tags, property_code, lead_id, requester_id
  ) VALUES (
    p_title, p_description, p_type, p_channel, p_priority, 'BRIEFING',
    p_due_date, p_tags, p_property_code, p_lead_id, auth.uid()
  )
  RETURNING id INTO _card_id;

  -- Insert tasks
  FOR _task IN SELECT jsonb_array_elements(p_tasks) LOOP
    INSERT INTO public.marketing_tasks (card_id, title, task_type, status)
    VALUES (
      _card_id,
      _task->>'title',
      COALESCE(_task->>'task_type', 'OTHER'),
      'pending'
    );
  END LOOP;

  -- Audit event
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (
    auth.uid(),
    p_lead_id,
    'MARKETING_REQUEST_CREATED',
    jsonb_build_object(
      'card_id', _card_id,
      'title', p_title,
      'type', p_type,
      'channel', p_channel,
      'property_code', p_property_code,
      'tasks_count', jsonb_array_length(p_tasks)
    )
  );

  RETURN _card_id;
END;
$$;
