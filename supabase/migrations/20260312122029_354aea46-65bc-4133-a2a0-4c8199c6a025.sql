-- Allow corretores to see all audit events for leads assigned to them
CREATE POLICY "Corretores can view audit_events for their leads"
  ON public.audit_events
  FOR SELECT
  USING (
    lead_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.leads
      WHERE leads.id = audit_events.lead_id
        AND leads.assigned_to = auth.uid()
    )
  );