ALTER TABLE public.whatsapp_campaign_tags ADD COLUMN IF NOT EXISTS ad_platform text NOT NULL DEFAULT 'meta';
COMMENT ON COLUMN public.whatsapp_campaign_tags.ad_platform IS 'Platform: meta or google';