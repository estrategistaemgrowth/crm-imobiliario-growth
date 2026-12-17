CREATE INDEX IF NOT EXISTS idx_imoview_properties_status_synced 
ON public.imoview_properties (status, synced_at DESC);