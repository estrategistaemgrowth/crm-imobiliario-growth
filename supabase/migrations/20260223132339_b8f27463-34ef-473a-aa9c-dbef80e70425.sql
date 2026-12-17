
-- Add status column to imoview_properties
ALTER TABLE public.imoview_properties
ADD COLUMN status text NOT NULL DEFAULT 'active';

-- Mark existing properties as active
UPDATE public.imoview_properties SET status = 'active' WHERE status IS NULL OR status = '';

-- Create index for fast filtering
CREATE INDEX idx_imoview_properties_status ON public.imoview_properties (status);
