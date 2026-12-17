
CREATE TABLE public.meta_catalog_sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id TEXT NOT NULL,
  properties_sent INTEGER NOT NULL DEFAULT 0,
  properties_errors INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  details JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.meta_catalog_sync_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage catalog sync logs"
  ON public.meta_catalog_sync_log
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
