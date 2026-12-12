CREATE OR REPLACE FUNCTION public.enforce_profile_safety()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 actor uuid := auth.uid();
 is_admin boolean := public.is_super_admin(actor);
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NOT is_admin THEN
   IF actor IS NOT NULL THEN
    NEW.user_id := actor;
   ELSIF NOT (pg_trigger_depth() > 1 AND NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = NEW.user_id)) THEN
    RAISE EXCEPTION 'Profile creation requires an authenticated owner or auth lifecycle trigger' USING ERRCODE = '42501';
   END IF;
   IF NEW.account_type = 'geocapitals_team'::public.account_type THEN
    RAISE EXCEPTION 'Only super admins can grant geocapitals_team access' USING ERRCODE = '42501';
   END IF;
  END IF;
 ELSIF TG_OP = 'UPDATE' AND NOT is_admin THEN
  NEW.user_id := OLD.user_id;
  IF NEW.account_type IS DISTINCT FROM OLD.account_type AND NOT (
    actor = OLD.user_id AND OLD.account_type IS NULL AND NEW.account_type IN ('investor'::public.account_type, 'mining_owner'::public.account_type)
  ) THEN NEW.account_type := OLD.account_type; END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.prevent_account_type_self_escalation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.account_type IS DISTINCT FROM OLD.account_type
    AND NEW.account_type = 'geocapitals_team'::public.account_type
    AND NOT public.is_super_admin(auth.uid()) THEN
   RAISE EXCEPTION 'Only super admins can grant geocapitals_team access';
 END IF;
 RETURN NEW;
END;
$$;