-- KeyFury v1.1: 0 Starting MMR, 0 Floor, 200-MMR Tiers, Strict Match Modes & Unranked Rules

-- 1. Update profiles defaults to 0 MMR / Bronze III and add unranked/bot match counters
ALTER TABLE profiles
  ALTER COLUMN mmr SET DEFAULT 0,
  ALTER COLUMN rank_tier SET DEFAULT 'Bronze',
  ALTER COLUMN rank_division SET DEFAULT 'III';

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS bot_matches_played INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unranked_matches_played INT NOT NULL DEFAULT 0;

-- 2. Update handle_new_user trigger function to initialize 0 MMR / Bronze III
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, is_guest, mmr, rank_tier, rank_division)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', 'Swift Falcon ' || floor(random() * 900 + 100)::text),
    COALESCE(NEW.is_anonymous, false),
    0,
    'Bronze',
    'III'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. Update protect_profile_sensitive_columns() to initialize 0 MMR / Bronze III and protect new counters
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
  IF v_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_role NOT IN ('anon', 'authenticated')) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.mmr := 0;
    NEW.wins := 0;
    NEW.losses := 0;
    NEW.matches_played := 0;
    NEW.bot_matches_played := 0;
    NEW.unranked_matches_played := 0;
    NEW.rank_tier := 'Bronze';
    NEW.rank_division := 'III';
    NEW.placement_remaining := 10;
    NEW.avg_wpm := 0;
    NEW.peak_wpm := 0;
    NEW.accuracy := 0;
    NEW.is_guest := v_is_anon;
    RETURN NEW;
  END IF;

  NEW.mmr := OLD.mmr;
  NEW.wins := OLD.wins;
  NEW.losses := OLD.losses;
  NEW.matches_played := OLD.matches_played;
  NEW.bot_matches_played := OLD.bot_matches_played;
  NEW.unranked_matches_played := OLD.unranked_matches_played;
  NEW.rank_tier := OLD.rank_tier;
  NEW.rank_division := OLD.rank_division;
  NEW.placement_remaining := OLD.placement_remaining;
  NEW.avg_wpm := OLD.avg_wpm;
  NEW.peak_wpm := OLD.peak_wpm;
  NEW.accuracy := OLD.accuracy;

  IF v_is_anon THEN
    NEW.is_guest := OLD.is_guest;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Update calculate_rank_tier(p_mmr INT) to 200-MMR tiers starting at 0
CREATE OR REPLACE FUNCTION calculate_rank_tier(p_mmr INT)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mmr INT := GREATEST(0, COALESCE(p_mmr, 0));
  v_tier TEXT;
  v_division TEXT;
BEGIN
  IF v_mmr < 67 THEN
    v_tier := 'Bronze'; v_division := 'III';
  ELSIF v_mmr < 134 THEN
    v_tier := 'Bronze'; v_division := 'II';
  ELSIF v_mmr < 200 THEN
    v_tier := 'Bronze'; v_division := 'I';
  ELSIF v_mmr < 267 THEN
    v_tier := 'Silver'; v_division := 'III';
  ELSIF v_mmr < 334 THEN
    v_tier := 'Silver'; v_division := 'II';
  ELSIF v_mmr < 400 THEN
    v_tier := 'Silver'; v_division := 'I';
  ELSIF v_mmr < 467 THEN
    v_tier := 'Gold'; v_division := 'III';
  ELSIF v_mmr < 534 THEN
    v_tier := 'Gold'; v_division := 'II';
  ELSIF v_mmr < 600 THEN
    v_tier := 'Gold'; v_division := 'I';
  ELSIF v_mmr < 667 THEN
    v_tier := 'Platinum'; v_division := 'III';
  ELSIF v_mmr < 734 THEN
    v_tier := 'Platinum'; v_division := 'II';
  ELSIF v_mmr < 800 THEN
    v_tier := 'Platinum'; v_division := 'I';
  ELSIF v_mmr < 867 THEN
    v_tier := 'Diamond'; v_division := 'III';
  ELSIF v_mmr < 934 THEN
    v_tier := 'Diamond'; v_division := 'II';
  ELSIF v_mmr < 1000 THEN
    v_tier := 'Diamond'; v_division := 'I';
  ELSIF v_mmr < 1200 THEN
    v_tier := 'Master'; v_division := 'I';
  ELSE
    v_tier := 'Grandmaster'; v_division := 'I';
  END IF;

  RETURN jsonb_build_object('tier', v_tier, 'division', v_division);
END;
$$;

-- 5. Add strict match mode classification columns on matches & mmr_delta on match_players
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS is_ranked BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_bot_match BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS match_mode TEXT NOT NULL DEFAULT 'ranked';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.matches'::regclass
      AND conname = 'matches_match_mode_check'
  ) THEN
    ALTER TABLE matches
      ADD CONSTRAINT matches_match_mode_check
      CHECK (match_mode IN ('ranked', 'bot', 'challenge'));
  END IF;
END $$;

ALTER TABLE match_players
  ADD COLUMN IF NOT EXISTS mmr_delta INT NOT NULL DEFAULT 0;

-- 6. Update save_match_result with strict match mode classification, 0 MMR floor, guest exclusion, and mmr_delta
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
  v_actual_mmr_delta INT;
  v_is_win BOOLEAN;
  v_is_loss BOOLEAN;
  v_old_mmr INT;
  v_new_mmr INT;
  v_is_guest BOOLEAN;
  v_rank JSONB;
  v_match_already_saved BOOLEAN;
  v_integrity_status TEXT;
  v_is_ranked BOOLEAN;
  v_is_bot_match BOOLEAN;
  v_match_mode TEXT;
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
  v_is_bot_match := COALESCE((p_match->>'is_bot_match')::boolean, false)
                    OR COALESCE(p_match->>'match_mode', '') = 'bot';
  v_match_mode := NULLIF(p_match->>'match_mode', '');
  v_is_ranked := COALESCE((p_match->>'is_ranked')::boolean, true);

  IF v_is_bot_match OR v_match_mode = 'bot' THEN
    v_is_bot_match := true;
    v_is_ranked := false;
    v_match_mode := 'bot';
  ELSIF NOT v_is_ranked OR v_match_mode = 'challenge' THEN
    v_is_bot_match := false;
    v_is_ranked := false;
    v_match_mode := 'challenge';
  ELSE
    v_is_bot_match := false;
    v_is_ranked := true;
    v_match_mode := 'ranked';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM matches WHERE id = v_match_id
  ) INTO v_match_already_saved;

  INSERT INTO matches (
    id, rules_version, deck_seed, status, started_at, ended_at, winner_profile_id, end_reason, integrity_status,
    is_ranked, is_bot_match, match_mode
  ) VALUES (
    v_match_id,
    p_match->>'rules_version',
    p_match->>'deck_seed',
    p_match->>'status',
    (p_match->>'started_at')::timestamptz,
    (p_match->>'ended_at')::timestamptz,
    CASE WHEN p_match->>'winner_profile_id' IS NULL THEN NULL ELSE (p_match->>'winner_profile_id')::uuid END,
    p_match->>'end_reason',
    v_integrity_status,
    v_is_ranked,
    v_is_bot_match,
    v_match_mode
  ) ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status,
    ended_at = EXCLUDED.ended_at,
    winner_profile_id = EXCLUDED.winner_profile_id,
    end_reason = EXCLUDED.end_reason,
    integrity_status = EXCLUDED.integrity_status,
    is_ranked = EXCLUDED.is_ranked,
    is_bot_match = EXCLUDED.is_bot_match,
    match_mode = EXCLUDED.match_mode;

  IF jsonb_typeof(p_players) = 'array' THEN
    FOR p_elem IN SELECT * FROM jsonb_array_elements(p_players) LOOP
      v_profile_id := (p_elem->>'profile_id')::uuid;
      v_elo_delta := COALESCE((p_elem->>'elo_delta')::int, (p_elem->>'mmr_delta')::int, 0);
      v_elem_wpm := COALESCE((p_elem->>'accepted_wpm')::numeric, 0);
      v_elem_acc := COALESCE((p_elem->>'accuracy')::numeric, 0);
      v_actual_mmr_delta := 0;

      IF NOT v_match_already_saved AND v_integrity_status <> 'flagged' THEN
        SELECT matches_played, avg_wpm, peak_wpm, accuracy, mmr, is_guest
          INTO v_old_matches, v_old_avg_wpm, v_old_peak_wpm, v_old_acc, v_old_mmr, v_is_guest
          FROM profiles
          WHERE id = v_profile_id
          FOR UPDATE;

        IF FOUND THEN
          IF v_is_ranked AND NOT COALESCE(v_is_guest, false) THEN
            v_is_win := (p_elem->>'result' = 'win')
              OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid = v_profile_id);
            v_is_loss := (p_elem->>'result' = 'loss')
              OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid <> v_profile_id AND NOT v_is_win);

            IF (p_elem->>'new_mmr') IS NOT NULL THEN
              v_new_mmr := GREATEST(0, (p_elem->>'new_mmr')::int);
            ELSE
              v_new_mmr := GREATEST(0, COALESCE(v_old_mmr, 0) + v_elo_delta);
            END IF;

            v_actual_mmr_delta := v_new_mmr - COALESCE(v_old_mmr, 0);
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
          ELSE
            v_actual_mmr_delta := 0;

            UPDATE profiles SET
              matches_played = COALESCE(v_old_matches, 0) + 1,
              bot_matches_played = COALESCE(bot_matches_played, 0) + CASE WHEN v_is_bot_match THEN 1 ELSE 0 END,
              unranked_matches_played = COALESCE(unranked_matches_played, 0) + CASE WHEN NOT v_is_ranked THEN 1 ELSE 0 END,
              avg_wpm = ROUND(((COALESCE(v_old_avg_wpm, 0) * COALESCE(v_old_matches, 0)) + v_elem_wpm) / (COALESCE(v_old_matches, 0) + 1), 1),
              peak_wpm = GREATEST(COALESCE(v_old_peak_wpm, 0), v_elem_wpm),
              accuracy = ROUND(((COALESCE(v_old_acc, v_elem_acc) * COALESCE(v_old_matches, 0)) + v_elem_acc) / (COALESCE(v_old_matches, 0) + 1), 1),
              last_seen_at = now()
            WHERE id = v_profile_id;
          END IF;
        END IF;
      END IF;

      INSERT INTO match_players (
        match_id, profile_id, side, joined_at, left_at, final_health, accepted_wpm, accuracy, highest_combo, words_completed, result, mmr_delta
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
        p_elem->>'result',
        v_actual_mmr_delta
      ) ON CONFLICT (match_id, profile_id) DO NOTHING;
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

-- 7. Align diamond_ascendant achievement description with 800+ MMR Diamond Tier
UPDATE public.achievements
SET description = 'Reach 800+ MMR (Diamond Tier)'
WHERE id = 'diamond_ascendant';
