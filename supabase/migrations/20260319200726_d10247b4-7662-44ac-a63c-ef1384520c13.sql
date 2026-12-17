-- Allow corretores to see ALL agent_scores (for ranking)
CREATE POLICY "Corretores can view all agent_scores for ranking"
ON public.agent_scores FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'corretor'::app_role));

-- Drop the old restrictive policy
DROP POLICY IF EXISTS "Corretores can view own agent_scores" ON public.agent_scores;

-- Allow corretores to see ALL corretor profiles (for ranking)
CREATE POLICY "Corretores can view all corretor profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'corretor'::app_role)
  AND has_role(id, 'corretor'::app_role)
);

-- Allow corretores to see ALL score_events (for ranking points)
CREATE POLICY "Corretores can view all score_events"
ON public.score_events FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'corretor'::app_role));

-- Allow corretores to see ALL lead_tasks (for ranking task counts)
CREATE POLICY "Corretores can view all lead_tasks for ranking"
ON public.lead_tasks FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'corretor'::app_role));