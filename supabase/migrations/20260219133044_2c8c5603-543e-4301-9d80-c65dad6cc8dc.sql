
-- Migration 1: Expandir enum app_role com novos roles de marketing
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'marketing';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'marketing_lead';
