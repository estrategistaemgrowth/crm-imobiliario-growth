ALTER TABLE public.sales 
  ADD COLUMN agency_split_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN agency_split_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN agent_split_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN agent_split_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN secondary_split_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN secondary_split_value numeric NOT NULL DEFAULT 0;