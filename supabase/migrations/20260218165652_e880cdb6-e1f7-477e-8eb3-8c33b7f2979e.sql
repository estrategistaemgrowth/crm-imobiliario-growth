
-- Corrigir políticas de INSERT muito permissivas nas tabelas de auditoria
-- As funções que inserem nestas tabelas usam SECURITY DEFINER, então
-- podemos restringir ao service_role ao invés de WITH CHECK (true)

DROP POLICY IF EXISTS "Service role can insert audit_events" ON public.audit_events;
DROP POLICY IF EXISTS "Service can insert score_events" ON public.score_events;

-- audit_events: apenas funções SECURITY DEFINER inserem (via RPC/triggers)
-- Corretores e admins podem ver. Inserção controlada pelas RPCs server-side.
-- Para permitir inserção via RPC SECURITY DEFINER, precisamos de uma policy que permita
-- que o próprio user insira seus próprios eventos, e admins insiram qualquer coisa.
CREATE POLICY "Users can insert own audit_events"
  ON public.audit_events FOR INSERT
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- score_events: idem — inserção via trigger on_task_completed (SECURITY DEFINER)
CREATE POLICY "Users can insert own score_events"
  ON public.score_events FOR INSERT
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
