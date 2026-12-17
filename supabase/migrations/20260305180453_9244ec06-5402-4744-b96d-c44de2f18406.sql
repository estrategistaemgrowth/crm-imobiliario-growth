
ALTER TABLE public.sales
  ADD COLUMN commission_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN commission_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN partner_name text,
  ADD COLUMN partner_split_pct numeric NOT NULL DEFAULT 0;
