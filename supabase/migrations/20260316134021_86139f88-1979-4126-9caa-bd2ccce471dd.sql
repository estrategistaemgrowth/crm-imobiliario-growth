-- Allow corretores to also read whatsapp messages by remote_jid of their assigned leads
DROP POLICY IF EXISTS corretor_select_own_whatsapp_messages ON public.whatsapp_messages;

CREATE POLICY corretor_select_own_whatsapp_messages
ON public.whatsapp_messages FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM leads l
    WHERE l.assigned_to = auth.uid()
      AND (
        l.id = whatsapp_messages.lead_id
        OR l.whatsapp_remote_jid = whatsapp_messages.remote_jid
      )
  )
);