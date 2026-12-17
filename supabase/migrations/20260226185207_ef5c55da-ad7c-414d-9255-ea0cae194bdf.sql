
-- Add unique constraint on ad_id + date_start + date_stop
ALTER TABLE public.meta_campaigns
ADD CONSTRAINT meta_campaigns_ad_date_unique UNIQUE (ad_id, date_start, date_stop);
