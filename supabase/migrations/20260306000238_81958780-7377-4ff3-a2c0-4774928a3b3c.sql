ALTER TABLE public.sales 
  ADD COLUMN partner_split_mode text NOT NULL DEFAULT 'percentage',
  ADD COLUMN partner_split_value numeric NOT NULL DEFAULT 0;