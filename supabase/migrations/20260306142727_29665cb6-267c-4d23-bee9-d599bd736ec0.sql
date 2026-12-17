
-- Phone blacklist table
CREATE TABLE public.phone_blacklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id)
);

ALTER TABLE public.phone_blacklist ENABLE ROW LEVEL SECURITY;

-- Only admins can manage blacklist
CREATE POLICY "admin_manage_phone_blacklist"
ON public.phone_blacklist
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));
