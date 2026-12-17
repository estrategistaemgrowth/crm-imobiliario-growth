
CREATE OR REPLACE FUNCTION public.get_stuck_pool_leads()
RETURNS TABLE(id uuid, name text, source text, phone text, created_at timestamptz, assignment_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.id, l.name, l.source, l.phone, l.created_at, COUNT(la.id) AS assignment_count
  FROM public.leads l
  JOIN public.lead_assignments la ON la.lead_id = l.id
  WHERE l.assigned_to IS NULL
    AND l.status = 'novo'
  GROUP BY l.id, l.name, l.source, l.phone, l.created_at
  HAVING COUNT(la.id) >= 6
  ORDER BY l.created_at ASC;
$$;
