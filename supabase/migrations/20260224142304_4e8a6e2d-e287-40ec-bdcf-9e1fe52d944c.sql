
-- Create sales table
CREATE TABLE public.sales (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  property_code text NOT NULL,
  sale_value numeric NOT NULL,
  sale_date date NOT NULL DEFAULT CURRENT_DATE,
  primary_agent_id uuid NOT NULL REFERENCES public.profiles(id),
  secondary_agent_id uuid REFERENCES public.profiles(id),
  commission_pct numeric NOT NULL DEFAULT 6.0,
  agency_split_pct numeric NOT NULL DEFAULT 50.0,
  agent_split_pct numeric NOT NULL DEFAULT 50.0,
  secondary_split_pct numeric NOT NULL DEFAULT 0,
  notes text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

-- Admin full access
CREATE POLICY "Admins can manage all sales"
ON public.sales
FOR ALL
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Corretores can view their own sales
CREATE POLICY "Corretores can view own sales"
ON public.sales
FOR SELECT
USING (
  primary_agent_id = auth.uid() OR secondary_agent_id = auth.uid()
);

-- Corretores can insert sales (for the win flow)
CREATE POLICY "Corretores can insert sales"
ON public.sales
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'corretor') AND created_by = auth.uid()
);

-- Trigger for updated_at
CREATE TRIGGER update_sales_updated_at
BEFORE UPDATE ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Index for common queries
CREATE INDEX idx_sales_primary_agent ON public.sales(primary_agent_id);
CREATE INDEX idx_sales_sale_date ON public.sales(sale_date);
