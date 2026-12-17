
-- Migrar whatsapp_instances de Evolution API para Z-API
-- Remover colunas da Evolution e adicionar colunas da Z-API

-- 1. Adicionar novas colunas Z-API
ALTER TABLE public.whatsapp_instances
  ADD COLUMN IF NOT EXISTS zapi_instance_id text,
  ADD COLUMN IF NOT EXISTS zapi_token text,
  ADD COLUMN IF NOT EXISTS zapi_client_token text;

-- 2. Remover colunas da Evolution API
ALTER TABLE public.whatsapp_instances
  DROP COLUMN IF EXISTS evolution_base_url,
  DROP COLUMN IF EXISTS evolution_api_key;
