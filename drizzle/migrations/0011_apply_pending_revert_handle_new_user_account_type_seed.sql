-- Incident: after 20261209003000, new signups on production started failing
-- with "Database error saving new user" (confirmed with a disposable test
-- account, reproduced both with and without account_type_hint metadata, so
-- it is not specific to the hint branch). Revert handle_new_user() to the
-- exact 3-column INSERT it had before, to restore signups immediately while
-- the cause of the INSERT failure (likely the extra account_type /
-- account_type_selected_at columns or a trigger interaction on that path)
-- is investigated. freeze_profile_account_type() is left untouched — it is
-- an UPDATE trigger, not on the signup path, and is not implicated here.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
