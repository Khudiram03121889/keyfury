-- KeyFury Match Persistence, Achievements Seed & Placement Alignment Migration
-- Fixes:
-- 1. Idempotently ensure matches.id, match_players.match_id, match_events.match_id are UUID
--    (aligns initial_schema.sql TEXT columns with live DB UUID columns so save_match_result never hits text = uuid)
-- 2. Idempotently ensure UNIQUE (match_id, profile_id) on match_players (deduplicating if needed)
-- 3. Align profiles.placement_remaining default to 10 (matching backend matchesPlayed < 10)
-- 4. Update save_match_result so non-ranked / bot / challenge matches update non-MMR stats
--    (matches_played, avg_wpm, peak_wpm, accuracy) while keeping mmr/wins/losses/rank_tier/placement_remaining
--    restricted to ranked, non-flagged matches
-- 5. Seed all 28 achievements matching packages/game-core/src/achievements.ts and align descriptions

-- 1. Idempotently normalize match ID columns to UUID if any fresh DB still has TEXT
DO $$
DECLARE
  v_type TEXT;
BEGIN
  SELECT data_type INTO v_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'matches' AND column_name = 'id';

  IF v_type = 'text' THEN
    DROP POLICY IF EXISTS "Players can select their matches" ON matches;
    DROP POLICY IF EXISTS "Matches readable by participants" ON matches;
    DROP POLICY IF EXISTS "Players can select match player records" ON match_players;
    DROP POLICY IF EXISTS "Match players readable by participants" ON match_players;
    DROP POLICY IF EXISTS "Players can select match events" ON match_events;
    DROP POLICY IF EXISTS "Match events readable by participants" ON match_events;

    ALTER TABLE match_players DROP CONSTRAINT IF EXISTS match_players_match_id_fkey;
    ALTER TABLE match_events DROP CONSTRAINT IF EXISTS match_events_match_id_fkey;

    ALTER TABLE matches ALTER COLUMN id TYPE UUID USING id::uuid;
    ALTER TABLE match_players ALTER COLUMN match_id TYPE UUID USING match_id::uuid;
    ALTER TABLE match_events ALTER COLUMN match_id TYPE UUID USING match_id::uuid;

    ALTER TABLE match_players
      ADD CONSTRAINT match_players_match_id_fkey FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE;
    ALTER TABLE match_events
      ADD CONSTRAINT match_events_match_id_fkey FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE;

    CREATE OR REPLACE FUNCTION public.is_match_participant(p_match_id UUID)
    RETURNS BOOLEAN
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
      SELECT EXISTS (
        SELECT 1 FROM public.match_players
        WHERE match_id = p_match_id AND profile_id = auth.uid()
      );
    $fn$;

    REVOKE ALL ON FUNCTION public.is_match_participant(UUID) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.is_match_participant(UUID) TO anon, authenticated, service_role;

    CREATE POLICY "Matches readable by participants" ON matches
      FOR SELECT USING (public.is_match_participant(id));
    CREATE POLICY "Match players readable by participants" ON match_players
      FOR SELECT USING (profile_id = auth.uid() OR public.is_match_participant(match_id));
    CREATE POLICY "Match events readable by participants" ON match_events
      FOR SELECT USING (public.is_match_participant(match_id));
  END IF;
END $$;

-- 2. Idempotently ensure UNIQUE (match_id, profile_id) on match_players
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'match_players'
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) ILIKE '%(match_id, profile_id)%'
  ) THEN
    DELETE FROM match_players a
    USING match_players b
    WHERE a.match_id = b.match_id
      AND a.profile_id = b.profile_id
      AND a.ctid > b.ctid;

    ALTER TABLE match_players
      ADD CONSTRAINT match_players_match_profile_key UNIQUE (match_id, profile_id);
  END IF;
END $$;

-- 3. Align placement_remaining default to 10 (column default + INSERT trigger)
ALTER TABLE profiles
  ALTER COLUMN placement_remaining SET DEFAULT 10;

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
    NEW.mmr := 1000;
    NEW.wins := 0;
    NEW.losses := 0;
    NEW.matches_played := 0;
    NEW.rank_tier := 'Bronze';
    NEW.rank_division := 'I';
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

-- 4. Update save_match_result:
--    - Non-ranked / bot / challenge matches (is_ranked = false, integrity_status <> 'flagged')
--      update non-MMR stats (matches_played, avg_wpm, peak_wpm, accuracy, last_seen_at)
--    - Ranked, non-flagged matches also update mmr, wins, losses, rank_tier, rank_division, placement_remaining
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
      ) ON CONFLICT (match_id, profile_id) DO NOTHING;

      IF NOT v_match_already_saved AND v_integrity_status <> 'flagged' THEN
        SELECT matches_played, avg_wpm, peak_wpm, accuracy, mmr
          INTO v_old_matches, v_old_avg_wpm, v_old_peak_wpm, v_old_acc, v_new_mmr
          FROM profiles
          WHERE id = v_profile_id
          FOR UPDATE;

        IF FOUND THEN
          IF v_is_ranked THEN
            v_is_win := (p_elem->>'result' = 'win')
              OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid = v_profile_id);
            v_is_loss := (p_elem->>'result' = 'loss')
              OR (p_match->>'winner_profile_id' IS NOT NULL AND (p_match->>'winner_profile_id')::uuid <> v_profile_id AND NOT v_is_win);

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
          ELSE
            UPDATE profiles SET
              matches_played = COALESCE(v_old_matches, 0) + 1,
              avg_wpm = ROUND(((COALESCE(v_old_avg_wpm, 0) * COALESCE(v_old_matches, 0)) + v_elem_wpm) / (COALESCE(v_old_matches, 0) + 1), 1),
              peak_wpm = GREATEST(COALESCE(v_old_peak_wpm, 0), v_elem_wpm),
              accuracy = ROUND(((COALESCE(v_old_acc, v_elem_acc) * COALESCE(v_old_matches, 0)) + v_elem_acc) / (COALESCE(v_old_matches, 0) + 1), 1),
              last_seen_at = now()
            WHERE id = v_profile_id;
          END IF;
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

-- 5. Seed all 28 achievements matching packages/game-core/src/achievements.ts
INSERT INTO achievements (id, title, description, icon, category, max_progress, reward_xp) VALUES
  ('first_blood', 'First Blood', 'Complete your first 1v1 typing duel.', '🥊', 'combat', 1, 50),
  ('first_victory', 'First Victory', 'Win your first Ranked or Quick Duel match.', '🏆', 'ranked', 1, 100),
  ('warmup', 'Warmup Specialist', 'Reach 40+ WPM in a live match.', '⚡', 'speed', 1, 50),
  ('steady_fingers', 'Steady Fingers', 'Complete a match with 90%+ typing accuracy.', '🎯', 'skill', 1, 50),
  ('combo_starter', 'Combo Starter', 'Achieve a 5x combo streak in live combat.', '🔥', 'combat', 1, 50),
  ('clean_fight', 'Flawless Victory', 'Win a match with 90%+ final health remaining (180+ HP).', '🛡️', 'combat', 1, 100),
  ('bot_slayer', 'Bot Crusher', 'Defeat an AI Bot opponent in practice mode.', '🤖', 'combat', 1, 75),
  ('speed_demon', 'Speed Demon', 'Reach 80+ WPM in a live match.', '⚡', 'speed', 1, 100),
  ('century_club', 'Century Club', 'Reach 100+ WPM in a live match.', '💯', 'speed', 1, 150),
  ('combo_master', 'Combo Master', 'Achieve a 20x combo streak in live combat.', '🔥', 'combat', 1, 150),
  ('sharpshooter', 'Sharpshooter', 'Complete a match with 98%+ typing accuracy.', '🎯', 'skill', 1, 150),
  ('veteran_warrior', 'Veteran Warrior', 'Win 10 Ranked 1v1 matches.', '🥇', 'ranked', 10, 300),
  ('silver_warrior', 'Silver Gladiator', 'Reach 1200+ MMR rating (Silver Tier).', '⚔️', 'ranked', 1, 200),
  ('gold_champion', 'Gold Champion', 'Reach 1600+ MMR rating (Gold Tier).', '🎖️', 'ranked', 1, 300),
  ('marathon_runner', 'Marathon Typist', 'Type 500 total words across all matches.', '🏃', 'skill', 500, 250),
  ('comeback_kid', 'Comeback Kid', 'Win a match after dropping to 25% health or below (50 HP or less).', '💖', 'combat', 1, 200),
  ('bot_master', 'AI Dominator', 'Defeat a Pro or Adaptive AI Bot.', '🧠', 'combat', 1, 150),
  ('hyper_typist', 'Hyper Typist', 'Reach 130+ WPM in a live match.', '🚀', 'speed', 1, 250),
  ('lightning_strike', 'Lightning Velocity', 'Reach 150+ WPM in a live match.', '⚡', 'speed', 1, 500),
  ('perfectionist', 'Pure Perfection', 'Win a 1v1 match with 100% typing accuracy.', '✨', 'skill', 1, 300),
  ('unbreakable', 'Unbreakable Combo', 'Achieve a 50x combo streak in a live duel.', '💥', 'combat', 1, 350),
  ('platinum_elite', 'Platinum Elite', 'Reach 2000+ MMR rating (Platinum Tier).', '💠', 'ranked', 1, 400),
  ('diamond_ascendant', 'Diamond Ascendant', 'Reach 2400+ MMR rating (Diamond Tier).', '💎', 'ranked', 1, 500),
  ('master_realm', 'Master Realm', 'Reach 2800+ MMR rating (Master Tier).', '⚡', 'ranked', 1, 750),
  ('grandmaster_god', 'Grandmaster Deity', 'Reach 3200+ MMR rating (Grandmaster Tier).', '👑', 'ranked', 1, 1000),
  ('keyboard_god', 'Keyboard God', 'Win 25 Ranked 1v1 matches.', '👑', 'ranked', 25, 500),
  ('legendary_warrior', 'Legendary Century', 'Win 100 Ranked 1v1 matches.', '⚔️', 'ranked', 100, 1500),
  ('wordsmith_master', 'Word Titan', 'Type 2,500 total words across all matches.', '📚', 'skill', 2500, 800)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  category = EXCLUDED.category,
  max_progress = EXCLUDED.max_progress,
  reward_xp = EXCLUDED.reward_xp;
