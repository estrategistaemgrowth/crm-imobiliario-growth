
-- Add delay_minutes to auto replies (0 = instant)
ALTER TABLE public.whatsapp_auto_replies 
ADD COLUMN IF NOT EXISTS delay_minutes integer NOT NULL DEFAULT 0;

-- Queue table for delayed messages
CREATE TABLE IF NOT EXISTS public.whatsapp_scheduled_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_name text NOT NULL,
  phone text NOT NULL,
  remote_jid text,
  message text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  sent_at timestamptz,
  error text,
  rule_id uuid REFERENCES public.whatsapp_auto_replies(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index for the cron job to find pending messages efficiently
CREATE INDEX IF NOT EXISTS idx_scheduled_messages_pending 
ON public.whatsapp_scheduled_messages (status, scheduled_at) 
WHERE status = 'pending';

-- RLS
ALTER TABLE public.whatsapp_scheduled_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_scheduled_messages" ON public.whatsapp_scheduled_messages
FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
