
-- Table to store monthly ranking snapshots
CREATE TABLE public.ranking_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_year integer NOT NULL,
  period_month integer NOT NULL,
  total_points integer NOT NULL DEFAULT 0,
  tasks_done integer NOT NULL DEFAULT 0,
  visits integer NOT NULL DEFAULT 0,
  followups integer NOT NULL DEFAULT 0,
  objections integer NOT NULL DEFAULT 0,
  first_messages integer NOT NULL DEFAULT 0,
  proposals integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 1,
  rank_position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, period_year, period_month)
);

-- RLS
ALTER TABLE public.ranking_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage ranking_snapshots"
  ON public.ranking_snapshots FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Corretores can view ranking_snapshots"
  ON public.ranking_snapshots FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'corretor'::app_role));

-- Index for fast period queries
CREATE INDEX idx_ranking_snapshots_period ON public.ranking_snapshots(period_year, period_month);
