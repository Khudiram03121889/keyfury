-- Fix infinite recursion in match_players RLS policy, align achievement descriptions,
-- and harden Realtime/default settings for friendships & challenge_invites.

-- 1. SECURITY DEFINER helper to check match participation without self-referencing RLS recursion
CREATE OR REPLACE FUNCTION public.is_match_participant(p_match_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.match_players
    WHERE match_id = p_match_id
      AND profile_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_match_participant(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_match_participant(UUID) TO anon, authenticated, service_role;

-- 2. Replace recursive SELECT policies on matches, match_players, match_events
DROP POLICY IF EXISTS "Matches readable by participants" ON matches;
DROP POLICY IF EXISTS "Players can select their matches" ON matches;
CREATE POLICY "Matches readable by participants" ON matches
  FOR SELECT USING (public.is_match_participant(id));

DROP POLICY IF EXISTS "Match players readable by participants" ON match_players;
DROP POLICY IF EXISTS "Players can select match player records" ON match_players;
CREATE POLICY "Match players readable by participants" ON match_players
  FOR SELECT USING (profile_id = auth.uid() OR public.is_match_participant(match_id));

DROP POLICY IF EXISTS "Match events readable by participants" ON match_events;
DROP POLICY IF EXISTS "Players can select match events" ON match_events;
CREATE POLICY "Match events readable by participants" ON match_events
  FOR SELECT USING (public.is_match_participant(match_id));

-- 3. Align remaining achievement descriptions with packages/game-core/src/achievements.ts
UPDATE achievements
SET description = 'Win a match with 90%+ final health remaining (180+ HP).'
WHERE id = 'clean_fight';

UPDATE achievements
SET description = 'Win a match after dropping to 25% health or below (50 HP or less).'
WHERE id = 'comeback_kid';

-- 4. Ensure Realtime REPLICA IDENTITY FULL on friendships & challenge_invites
--    and align challenge_invites.character_id default with 'ironman'
ALTER TABLE friendships REPLICA IDENTITY FULL;
ALTER TABLE challenge_invites REPLICA IDENTITY FULL;
ALTER TABLE challenge_invites ALTER COLUMN character_id SET DEFAULT 'ironman';
