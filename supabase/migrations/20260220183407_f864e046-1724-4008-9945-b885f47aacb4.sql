ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS creci text,
ADD COLUMN IF NOT EXISTS phone text;