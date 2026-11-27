-- Migrate default character_id on challenge_invites to Avengers roster ('ironman')
ALTER TABLE IF EXISTS challenge_invites
  ALTER COLUMN character_id SET DEFAULT 'ironman';

UPDATE challenge_invites
SET character_id = 'ironman'
WHERE character_id IS NULL
   OR character_id NOT IN ('ironman', 'captain_america', 'thor', 'hulk');
