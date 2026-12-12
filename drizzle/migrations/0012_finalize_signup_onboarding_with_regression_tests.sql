-- Finalize the two pending source migrations without losing onboarding setup.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 INSERT INTO public.profiles (user_id, email, display_name)
 VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)))
 ON CONFLICT (user_id) DO NOTHING;
 INSERT INTO public.onboarding_status (user_id, state)
 VALUES (NEW.id, 'not_started') ON CONFLICT (user_id) DO NOTHING;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.freeze_profile_account_type()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.account_type IS DISTINCT FROM OLD.account_type
    AND NOT public.is_super_admin(auth.uid())
    AND NOT (auth.uid() = OLD.user_id AND OLD.account_type IS NULL
      AND NEW.account_type IN ('investor'::public.account_type, 'mining_owner'::public.account_type)) THEN
  NEW.account_type := OLD.account_type;
 END IF;
 RETURN NEW;
END;
$$;

-- Transaction-local behavioral regression tests: no auth.users writes,
-- no real profiles changes, no email, no access-policy changes.
CREATE TEMP TABLE signup_profile_regression (
 id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
 user_id uuid NOT NULL,
 account_type public.account_type
) ON COMMIT DROP;
CREATE TEMP TABLE signup_event_regression (user_id uuid NOT NULL) ON COMMIT DROP;
CREATE TRIGGER trg_enforce_profile_safety BEFORE INSERT OR UPDATE ON signup_profile_regression
 FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_safety();
CREATE TRIGGER trg_freeze_profile_account_type BEFORE UPDATE ON signup_profile_regression
 FOR EACH ROW EXECUTE FUNCTION public.freeze_profile_account_type();
CREATE TRIGGER trg_prevent_account_type_escalation BEFORE UPDATE OF account_type ON signup_profile_regression
 FOR EACH ROW EXECUTE FUNCTION public.prevent_account_type_self_escalation();
CREATE TRIGGER trg_profiles_prevent_privileged_account_type_ins BEFORE INSERT ON signup_profile_regression
 FOR EACH ROW EXECUTE FUNCTION public.prevent_privileged_account_type_self_assign();
CREATE TRIGGER trg_profiles_prevent_privileged_account_type_upd BEFORE UPDATE OF account_type ON signup_profile_regression
 FOR EACH ROW EXECUTE FUNCTION public.prevent_privileged_account_type_self_assign();
CREATE FUNCTION pg_temp.signup_seed_regression() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO pg_temp.signup_profile_regression (user_id) VALUES (NEW.user_id);
 RETURN NEW;
END;
$$;
CREATE TRIGGER signup_seed_regression AFTER INSERT ON signup_event_regression
 FOR EACH ROW EXECUTE FUNCTION pg_temp.signup_seed_regression();
DO $$
DECLARE
 owner_id uuid;
 value public.account_type;
 saved_claims text := current_setting('request.jwt.claims', true);
 saved_sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
 SELECT u.id INTO owner_id FROM auth.users u WHERE NOT public.is_super_admin(u.id) LIMIT 1;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Regression requires one existing non-admin auth identity'; END IF;
 PERFORM set_config('request.jwt.claims', '{}', true);
 PERFORM set_config('request.jwt.claim.sub', '', true);
 -- Rule 1: no-JWT lifecycle inserts retain auth identity, never NULL it.
 INSERT INTO signup_event_regression VALUES (owner_id);
 IF NOT EXISTS (SELECT 1 FROM signup_profile_regression WHERE user_id = owner_id) THEN
  RAISE EXCEPTION 'Lifecycle profile identity lost';
 END IF;
 -- Rule 2: a direct unauthenticated insert must still be rejected.
 BEGIN
  INSERT INTO signup_profile_regression (user_id) VALUES (owner_id);
  RAISE EXCEPTION 'Direct unauthenticated insertion was accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
 PERFORM set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
 -- Rule 3: owner can choose investor once.
 UPDATE signup_profile_regression SET account_type = 'investor' WHERE user_id = owner_id;
 SELECT account_type INTO value FROM signup_profile_regression WHERE user_id = owner_id;
 IF value IS DISTINCT FROM 'investor'::public.account_type THEN RAISE EXCEPTION 'Initial investor selection blocked'; END IF;
 -- Rule 4: subsequent account-type changes remain frozen.
 UPDATE signup_profile_regression SET account_type = 'mining_owner' WHERE user_id = owner_id;
 SELECT account_type INTO value FROM signup_profile_regression WHERE user_id = owner_id;
 IF value IS DISTINCT FROM 'investor'::public.account_type THEN RAISE EXCEPTION 'Subsequent role switch accepted'; END IF;
 DELETE FROM signup_profile_regression;
 INSERT INTO signup_profile_regression (user_id) VALUES (owner_id);
 -- Rule 5: owner can choose mining_owner once.
 UPDATE signup_profile_regression SET account_type = 'mining_owner' WHERE user_id = owner_id;
 SELECT account_type INTO value FROM signup_profile_regression WHERE user_id = owner_id;
 IF value IS DISTINCT FROM 'mining_owner'::public.account_type THEN RAISE EXCEPTION 'Initial owner selection blocked'; END IF;
 -- Rule 6: identity spoofing is overwritten on insert, immutable on update.
 DELETE FROM signup_profile_regression;
 INSERT INTO signup_profile_regression (user_id) VALUES (gen_random_uuid());
 IF NOT EXISTS (SELECT 1 FROM signup_profile_regression WHERE user_id = owner_id) THEN RAISE EXCEPTION 'Insert identity spoof accepted'; END IF;
 UPDATE signup_profile_regression SET user_id = gen_random_uuid();
 IF NOT EXISTS (SELECT 1 FROM signup_profile_regression WHERE user_id = owner_id) THEN RAISE EXCEPTION 'Update identity spoof accepted'; END IF;
 -- Rule 7: privileged first assignment is blocked, on both insert and update.
 UPDATE signup_profile_regression SET account_type = 'geocapitals_team';
 IF EXISTS (SELECT 1 FROM signup_profile_regression WHERE account_type = 'geocapitals_team') THEN RAISE EXCEPTION 'Privileged update accepted'; END IF;
 BEGIN
  INSERT INTO signup_profile_regression (user_id, account_type) VALUES (owner_id, 'geocapitals_team');
  RAISE EXCEPTION 'Privileged insert accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('request.jwt.claims', COALESCE(saved_claims, ''), true);
 PERFORM set_config('request.jwt.claim.sub', COALESCE(saved_sub, ''), true);
END;
$$;
DROP FUNCTION pg_temp.signup_seed_regression() CASCADE;
