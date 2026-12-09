-- Fix: trg_freeze_profile_account_type (20260719022117) reverts ANY change
-- to profiles.account_type made by a non-super_admin back to OLD.account_type,
-- with no exception for OLD.account_type IS NULL. This silently nullified the
-- very first role selection in OnboardingWizard (pickRole) and in
-- accept_partner_invitation, so every signup kept account_type = NULL and
-- stayed stuck on the generic business dashboard instead of their role home.
--
-- Fix allows exactly one case for non-admins: a first-time self-assignment
-- (OLD.account_type IS NULL) to a non-privileged role (investor /
-- mining_owner). Every other transition stays frozen, and self-escalation to
-- the privileged 'geocapitals_team' role remains blocked here and by
-- trg_profiles_prevent_privileged_account_type_upd.
CREATE OR REPLACE FUNCTION public.freeze_profile_account_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.account_type IS DISTINCT FROM OLD.account_type
     AND NOT public.has_role(auth.uid(), 'super_admin'::app_role)
     AND NOT (
       OLD.account_type IS NULL
       AND NEW.account_type IN ('investor'::account_type, 'mining_owner'::account_type)
     )
  THEN
    NEW.account_type := OLD.account_type;
  END IF;
  RETURN NEW;
END;
$$;

-- Honor the signup_intent captured at /auth (account_type_hint in
-- raw_user_meta_data) so a visitor who clicked "Simular inversión" lands
-- straight on their investor home instead of the generic dashboard while
-- still completing onboarding. Never honors 'geocapitals_team' here (that
-- stays admin-only, enforced by trg_profiles_prevent_privileged_account_type_ins).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hint text := NEW.raw_user_meta_data->>'account_type_hint';
  initial_account_type account_type;
BEGIN
  IF hint IN ('investor', 'mining_owner') THEN
    initial_account_type := hint::account_type;
  END IF;

  INSERT INTO public.profiles (user_id, email, display_name, account_type, account_type_selected_at)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    initial_account_type,
    CASE WHEN initial_account_type IS NOT NULL THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
