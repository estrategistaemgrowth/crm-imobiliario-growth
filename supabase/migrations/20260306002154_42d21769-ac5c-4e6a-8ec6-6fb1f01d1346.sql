-- Add receives_leads column to profiles
ALTER TABLE public.profiles ADD COLUMN receives_leads boolean NOT NULL DEFAULT true;

-- Update can_receive_lead to check receives_leads
CREATE OR REPLACE FUNCTION public.can_receive_lead(_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _quota public.daily_quota;
  _receives boolean;
BEGIN
  -- Check if user is allowed to receive leads
  SELECT receives_leads INTO _receives FROM public.profiles WHERE id = _user_id;
  IF _receives IS DISTINCT FROM true THEN
    RETURN false;
  END IF;

  _quota := public.get_or_create_daily_quota(_user_id, CURRENT_DATE);
  RETURN _quota.released_count < (_quota.base_limit + _quota.bonus_limit);
END;
$function$;