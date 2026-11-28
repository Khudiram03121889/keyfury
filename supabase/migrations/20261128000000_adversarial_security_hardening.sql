-- KeyFury Adversarial Security Hardening Migration
-- Fixes:
-- 1. Tighten profiles RLS policies (remove WITH CHECK (true) and OR (is_guest = true) bypasses)
-- 2. Fix protect_profile_sensitive_columns() SECURITY DEFINER bug (must be SECURITY INVOKER) & cover INSERT + UPDATE
-- 3. Ensure calculate_rank_tier exists and harden handle_new_user search_path/privileges
-- 4. Revoke public/anon/authenticated EXECUTE on save_match_result and enforce service_role check
-- 5. Lock down user_achievements RLS so clients cannot forge unlocked achievements or progress
-- 6. Lock down friendships & challenge_invites RLS from USING(true) to strict auth.uid() ownership

-- 0. Ensure profile stat/guest columns exist before referencing them in triggers
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS is_guest BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS avg_wpm NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS peak_wpm NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accuracy NUMERIC NOT NULL DEFAULT 0;

-- 1. Tighten profiles RLS policies
DROP POLICY IF EXISTS "Public read profiles" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
DROP POLICY IF EXISTS "Users can read/update own profile" ON profiles;

CREATE POLICY "Public read profiles" ON profiles
  FOR SELECT USING (true);

CREATE POLICY "Users can insert own profile" ON profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. Fix protect_profile_sensitive_columns()
-- CRITICAL FIX: Declaring this SECURITY INVOKER ensures current_user reflects the caller role
-- instead of always evaluating to 'postgres'.
CREATE OR REPLACE FUNCTION protect_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT := COALESCE(current_setting('role', true), '');
  v_is_anon BOOLEAN := COALESCE((auth.jwt()->>'is_anonymous')::boolean, false);
BEGIN
  -- Only service_role (or direct postgres/supabase_admin outside PostgREST anon/authenticated roles)
  -- may mutate competitive ranking and match statistics.
  IF v_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_role NOT IN ('anon', 'authenticated')) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.mmr := 1000;
    NEW.wins := 0;
    NEW.losses := 0;
    NEW.matches_played := 0;
    NEW.rank_tier := 'Bronze';
    NEW.rank_division := 'I';
    NEW.placement_remaining := 5;
    NEW.avg_wpm := 0;
    NEW.peak_wpm := 0;
    NEW.accuracy := 0;
    NEW.is_guest := v_is_anon;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE': Revert all competitive/stat columns to OLD values
  NEW.mmr := OLD.mmr;
  NEW.wins := OLD.wins;
  NEW.losses := OLD.losses;
  NEW.matches_played := OLD.matches_played;
  NEW.rank_tier := OLD.rank_tier;
  NEW.rank_division := OLD.rank_division;
  NEW.placement_remaining := OLD.placement_remaining;
  NEW.avg_wpm := OLD.avg_wpm;
  NEW.peak_wpm := OLD.peak_wpm;
  NEW.accuracy := OLD.accuracy;

  -- Anonymous sessions cannot promote themselves to non-guest leaderboard status
  IF v_is_anon THEN
    NEW.is_guest := OLD.is_guest;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION protect_profile_sensitive_columns();

-- 3. Ensure calculate_rank_tier exists with fixed search_path & harden handle_new_user
CREATE OR REPLACE FUNCTION calculate_rank_tier(p_mmr INT)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tier TEXT;
  v_division TEXT;
BEGIN
  IF p_mmr < 400 THEN
    v_tier := 'Bronze'; v_division := 'III';
  ELSIF p_mmr < 800 THEN
    v_tier := 'Bronze'; v_division := 'II';
  ELSIF p_mmr < 1200 THEN
    v_tier := 'Bronze'; v_division := 'I';
  ELSIF p_mmr < 1334 THEN
    v_tier := 'Silver'; v_division := 'III';
  ELSIF p_mmr < 1467 THEN
    v_tier := 'Silver'; v_division := 'II';
  ELSIF p_mmr < 1600 THEN
    v_tier := 'Silver'; v_division := 'I';
  ELSIF p_mmr < 1734 THEN
    v_tier := 'Gold'; v_division := 'III';
  ELSIF p_mmr < 1867 THEN
    v_tier := 'Gold'; v_division := 'II';
  ELSIF p_mmr < 2000 THEN
    v_tier := 'Gold'; v_division := 'I';
  ELSIF p_mmr < 2134 THEN
    v_tier := 'Platinum'; v_division := 'III';
  ELSIF p_mmr < 2267 THEN
    v_tier := 'Platinum'; v_division := 'II';
  ELSIF p_mmr < 2400 THEN
    v_tier := 'Platinum'; v_division := 'I';
  ELSIF p_mmr < 2534 THEN
    v_tier := 'Diamond'; v_division := 'III';
  ELSIF p_mmr < 2667 THEN
    v_tier := 'Diamond'; v_division := 'II';
  ELSIF p_mmr < 2800 THEN
    v_tier := 'Diamond'; v_division := 'I';
  ELSIF p_mmr < 3200 THEN
    v_tier := 'Master'; v_division := 'I';
  ELSE
    v_tier := 'Grandmaster'; v_division := 'I';
  END IF;

  RETURN jsonb_build_object('tier', v_tier, 'division', v_division);
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, is_guest)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', 'Swift Falcon ' || floor(random() * 900 + 100)::text),
    COALESCE(NEW.is_anonymous, false)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 4. Harden save_match_result RPC: restrict to service_role only & block MMR updates on flagged/unranked matches
CREATE OR REPLACE FUNCTION save_match_result(
  p_match JSONB,
  p_players JSONB,
  p_events JSONB DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT := COALESCE(current_setting('role', true), '');
  v_match_id UUID := (p_match->>'id')::uuid;
  p_elem JSONB;
  v_profile_id UUID;
  v_elo_delta INT;
  v_is_win BOOLEAN;
  v_is_loss BOOLEAN;
  v_new_mmr INT;
  v_rank JSONB;
  v_match_already_saved BOOLEAN;
  v_integrity_status TEXT;
  v_is_ranked BOOLEAN;
  v_old_matches INT;
  v_old_avg_wpm NUMERIC;
  v_old_peak_wpm NUMERIC;
  v_old_acc NUMERIC;
  v_elem_wpm NUMERIC;
  v_elem_acc NUMERIC;
BEGIN
  IF v_role IN ('anon', 'authenticated')
     OR (v_role <> 'service_role' AND session_user NOT IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'Forbidden: save_match_result may only be executed by service_role';
  END IF;

  v_integrity_status := COALESCE(p_match->>'integrity_status', 'normal');
  v_is_ranked := COALESCE((p_match->>'is_ranked')::boolean, true);

  SELECT EXISTS (
    SELECT 1 FROM matches WHERE id = v_match_id
  ) INTO v_match_already_saved;

  INSERT INTO matches (
    id, rules_version, deck_seed, status, started_at, ended_at, winner_profile_id, end_reason, integrity_status
  ) VALUES (
    v_match_id,
    p_match->>'rules_version',
    p_match->>'deck_seed',
    p_match->>'status',
    (p_match->>'started_at')::timestamptz,
    (p_match->>'ended_at')::timestamptz,
    CASE WHEN p_match->>'winner_profile_id' IS NULL THEN NULL ELSE (p_match->>'winner_profile_id')::uuid END,
    p_match->>'end_reason',
    v_integrity_status
  ) ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status,
    ended_at = EXCLUDED.ended_at,
    winner_profile_id = EXCLUDED.winner_profile_id,
    end_reason = EXCLUDED.end_reason,
    integrity_status = EXCLUDED.integrity_status;

  IF jsonb_typeof(p_players) = 'array' THEN
    FOR p_elem IN SELECT * FROM jsonb_array_elements(p_players) LOOP
      v_profile_id := (p_elem->>'profile_id')::uuid;
      v_elo_delta := COALESCE((p_elem->>'elo_delta')::int, (p_elem->>'mmr_delta')::int, 0);
      v_elem_wpm := COALESCE((p_elem->>'accepted_wpm')::numeric, 0);
      v_elem_acc := COALESCE((p_elem->>'accuracy')::numeric, 0);

      INSERT INTO match_players (
        match_id, profile_id, side, joined_at, left_at, final_health, accepted_wpm, accuracy, highest_combo, words_completed, result
      ) VALUES (
        v_match_id,
        v_profile_id,
        p_elem->>'side',
        COALESCE((p_elem->>'joined_at')::timestamptz, now()),
        (p_elem->>'left_at')::timestamptz,
        (p_elem->>'final_health')::int,
        v_elem_wpm,
        v_elem_acc,
        (p_elem->>'highest_combo')::int,
        (p_elem->>'words_completed')::int,
        p_elem->>'result'
      ) ON CONFLICT DO NOTHING;

      -- Atomically update profile stats only for clean, ranked, non-duplicate matches
      IF NOT v_match_already_saved AND v_is_ranked AND v_integrity_status <> 'flagged' THEN
        v_is_win := (p_elem->>'result' = 'win')
          OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid = v_profile_id);
        v_is_loss := (p_elem->>'result' = 'loss')
          OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid <> v_profile_id AND NOT v_is_win);

        SELECT matches_played, avg_wpm, peak_wpm, accuracy, mmr
          INTO v_old_matches, v_old_avg_wpm, v_old_peak_wpm, v_old_acc, v_new_mmr
          FROM profiles
          WHERE id = v_profile_id
          FOR UPDATE;

        IF FOUND THEN
          IF (p_elem->>'new_mmr') IS NOT NULL THEN
            v_new_mmr := GREATEST(0, (p_elem->>'new_mmr')::int);
          ELSE
            v_new_mmr := GREATEST(0, COALESCE(v_new_mmr, 1000) + v_elo_delta);
          END IF;

          v_rank := calculate_rank_tier(v_new_mmr);

          UPDATE profiles SET
            matches_played = COALESCE(v_old_matches, 0) + 1,
            wins = wins + CASE WHEN v_is_win THEN 1 ELSE 0 END,
            losses = losses + CASE WHEN v_is_loss THEN 1 ELSE 0 END,
            placement_remaining = GREATEST(0, placement_remaining - 1),
            mmr = v_new_mmr,
            rank_tier = v_rank->>'tier',
            rank_division = v_rank->>'division',
            avg_wpm = ROUND(((COALESCE(v_old_avg_wpm, 0) * COALESCE(v_old_matches, 0)) + v_elem_wpm) / (COALESCE(v_old_matches, 0) + 1), 1),
            peak_wpm = GREATEST(COALESCE(v_old_peak_wpm, 0), v_elem_wpm),
            accuracy = ROUND(((COALESCE(v_old_acc, v_elem_acc) * COALESCE(v_old_matches, 0)) + v_elem_acc) / (COALESCE(v_old_matches, 0) + 1), 1),
            last_seen_at = now()
          WHERE id = v_profile_id;
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF p_events IS NOT NULL THEN
    INSERT INTO match_events (match_id, event_version, event_data)
    VALUES (
      v_match_id,
      COALESCE(p_events->>'event_version', '1.0'),
      p_events->'event_data'
    ) ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION save_match_result(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION save_match_result(JSONB, JSONB, JSONB) TO service_role;

-- 5. Lock down user_achievements RLS (clients can read own achievements; only service_role may write)
DROP POLICY IF EXISTS "Users insert/update own achievements" ON user_achievements;
DROP POLICY IF EXISTS "Users view own achievements" ON user_achievements;

CREATE POLICY "Users view own achievements" ON user_achievements
  FOR SELECT USING (auth.uid() = profile_id);

-- 6. Lock down friendships & challenge_invites RLS policies
DROP POLICY IF EXISTS "Public read friendships" ON friendships;
DROP POLICY IF EXISTS "Users can create friendship requests" ON friendships;
DROP POLICY IF EXISTS "Users can update friendships" ON friendships;
DROP POLICY IF EXISTS "Users can delete friendships" ON friendships;

CREATE POLICY "Users read own friendships" ON friendships
  FOR SELECT USING (auth.uid() = user_id OR auth.uid() = friend_id);

CREATE POLICY "Users create own friendship requests" ON friendships
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND user_id <> friend_id
    AND status = 'pending'
  );

CREATE POLICY "Recipients respond to friendship requests" ON friendships
  FOR UPDATE
  USING (auth.uid() = friend_id)
  WITH CHECK (auth.uid() = friend_id AND status IN ('accepted', 'declined'));

CREATE POLICY "Users delete own friendships" ON friendships
  FOR DELETE USING (auth.uid() = user_id OR auth.uid() = friend_id);

DROP POLICY IF EXISTS "Public read challenge invites" ON challenge_invites;
DROP POLICY IF EXISTS "Users can create challenge invites" ON challenge_invites;
DROP POLICY IF EXISTS "Users can update challenge invites" ON challenge_invites;
DROP POLICY IF EXISTS "Users can delete challenge invites" ON challenge_invites;

CREATE POLICY "Participants read own challenge invites" ON challenge_invites
  FOR SELECT USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

CREATE POLICY "Users send own challenge invites" ON challenge_invites
  FOR INSERT WITH CHECK (
    auth.uid() = sender_id
    AND sender_id <> receiver_id
    AND status = 'pending'
  );

CREATE POLICY "Participants update own challenge invites" ON challenge_invites
  FOR UPDATE
  USING (auth.uid() = receiver_id OR auth.uid() = sender_id)
  WITH CHECK (
    (auth.uid() = receiver_id AND status IN ('accepted', 'declined'))
    OR (auth.uid() = sender_id AND status = 'expired')
  );

CREATE POLICY "Participants delete own challenge invites" ON challenge_invites
  FOR DELETE USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
