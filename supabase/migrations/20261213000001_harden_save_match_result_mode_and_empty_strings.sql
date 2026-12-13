-- Harden save_match_result: fail-closed non-ranked match_mode handling and empty-string UUID/INT safety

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
  v_winner_profile_id UUID := NULLIF(trim(p_match->>'winner_profile_id'), '')::uuid;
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
  v_match_mode := lower(NULLIF(trim(p_match->>'match_mode'), ''));
  v_is_bot_match := COALESCE((p_match->>'is_bot_match')::boolean, false)
                    OR v_match_mode = 'bot';
  v_is_ranked := COALESCE((p_match->>'is_ranked')::boolean, true);

  IF v_is_bot_match OR v_match_mode = 'bot' THEN
    v_is_bot_match := true;
    v_is_ranked := false;
    v_match_mode := 'bot';
  ELSIF NOT v_is_ranked OR (v_match_mode IS NOT NULL AND v_match_mode <> 'ranked') THEN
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
    v_winner_profile_id,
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
              OR (v_winner_profile_id IS NOT NULL AND v_winner_profile_id = v_profile_id);
            v_is_loss := (p_elem->>'result' = 'loss')
              OR (v_winner_profile_id IS NOT NULL AND v_winner_profile_id <> v_profile_id AND NOT v_is_win);

            IF NULLIF(trim(p_elem->>'new_mmr'), '') IS NOT NULL THEN
              v_new_mmr := GREATEST(0, trim(p_elem->>'new_mmr')::int);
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
