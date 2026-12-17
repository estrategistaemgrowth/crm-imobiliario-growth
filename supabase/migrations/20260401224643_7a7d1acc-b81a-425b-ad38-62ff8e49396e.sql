
CREATE OR REPLACE FUNCTION public.auto_distribute_on_phone_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  dist_result jsonb;
BEGIN
  -- Only fire when phone goes from NULL to a value, lead is novo, and unassigned
  IF OLD.phone IS NULL
     AND NEW.phone IS NOT NULL
     AND NEW.status = 'novo'
     AND NEW.assigned_to IS NULL
  THEN
    -- Call the existing auto_distribute_lead RPC
    SELECT public.auto_distribute_lead(NEW.id) INTO dist_result;

    -- Log the auto-distribution
    INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
    VALUES (
      auth.uid(),
      NEW.id,
      'LEAD_PHONE_FILLED_AUTO_DISTRIBUTE',
      jsonb_build_object(
        'phone', NEW.phone,
        'distribution_result', dist_result
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_distribute_on_phone_fill ON public.leads;

CREATE TRIGGER trg_auto_distribute_on_phone_fill
  AFTER UPDATE OF phone ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_distribute_on_phone_fill();
