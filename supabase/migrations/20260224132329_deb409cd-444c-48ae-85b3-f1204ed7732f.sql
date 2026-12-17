
-- ============================================================
-- PHASE 1: Performance Indices
-- ============================================================

-- leads
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads (status);
CREATE INDEX IF NOT EXISTS idx_leads_created_at_desc ON public.leads (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_updated_at_desc ON public.leads (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON public.leads (phone);
CREATE INDEX IF NOT EXISTS idx_leads_assigned_status ON public.leads (assigned_to, status);

-- lead_tasks
CREATE INDEX IF NOT EXISTS idx_lead_tasks_lead_id ON public.lead_tasks (lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_tasks_lead_status ON public.lead_tasks (lead_id, status);
CREATE INDEX IF NOT EXISTS idx_lead_tasks_user_status ON public.lead_tasks (user_id, status);

-- marketing_cards
CREATE INDEX IF NOT EXISTS idx_marketing_cards_status_created ON public.marketing_cards (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_cards_assignee_status ON public.marketing_cards (assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_marketing_cards_requester ON public.marketing_cards (requester_id);

-- marketing_tasks
CREATE INDEX IF NOT EXISTS idx_marketing_tasks_card_id ON public.marketing_tasks (card_id);
CREATE INDEX IF NOT EXISTS idx_marketing_tasks_card_status ON public.marketing_tasks (card_id, status);

-- audit_events
CREATE INDEX IF NOT EXISTS idx_audit_events_created_desc ON public.audit_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_action_created ON public.audit_events (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_lead_id ON public.audit_events (lead_id);

-- whatsapp_conversations
CREATE INDEX IF NOT EXISTS idx_wa_conversations_instance_last ON public.whatsapp_conversations (instance_name, last_message_at DESC);

-- whatsapp_messages
CREATE INDEX IF NOT EXISTS idx_wa_messages_instance_ts ON public.whatsapp_messages (instance_name, message_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_wa_messages_lead_id ON public.whatsapp_messages (lead_id);

-- score_events
CREATE INDEX IF NOT EXISTS idx_score_events_user_id ON public.score_events (user_id);

-- lead_assignments
CREATE INDEX IF NOT EXISTS idx_lead_assignments_lead_active ON public.lead_assignments (lead_id, active);
CREATE INDEX IF NOT EXISTS idx_lead_assignments_user_active ON public.lead_assignments (user_id, active);

-- daily_quota
CREATE INDEX IF NOT EXISTS idx_daily_quota_user_date ON public.daily_quota (user_id, date);

-- ============================================================
-- PHASE 2: Realtime Publications
-- ============================================================

ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_assignments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.marketing_cards;
ALTER PUBLICATION supabase_realtime ADD TABLE public.marketing_tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.marketing_comments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_quota;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_scores;
