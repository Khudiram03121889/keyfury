import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { computeMatchAchievementUpdates } from '@keyfury/game-core';

export interface Env {
  DUEL_ROOM: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CLIENT_ORIGIN?: string;
}

export interface MatchPersistencePayload {
  match: {
    id: string;
    rules_version: string;
    deck_seed: string;
    status: 'completed' | 'forfeit';
    started_at: string;
    ended_at: string;
    winner_profile_id?: string;
    end_reason: 'time' | 'knockout' | 'forfeit' | 'disconnect' | 'draw';
    integrity_status: 'normal' | 'flagged' | 'forfeit';
    is_ranked?: boolean;
    is_bot_match?: boolean;
    bot_difficulty?: string;
  };
  players: Array<{
    profile_id: string;
    side: 'left' | 'right';
    joined_at: string;
    left_at?: string;
    final_health: number;
    accepted_wpm: number;
    accuracy: number;
    highest_combo: number;
    words_completed: number;
    result: 'win' | 'loss' | 'draw';
    mmr_delta?: number;
    new_mmr?: number;
  }>;
  events?: {
    event_version: string;
    event_data: unknown;
  };
}

export interface VerifiedUserProfile {
  valid: boolean;
  profileId?: string;
  displayName?: string;
  mmr: number;
  matchesPlayed: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string | undefined | null): boolean {
  if (!id) return false;
  return UUID_REGEX.test(id);
}

function getSupabaseClient(env: Env): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

/**
 * Verifies a Supabase JWT and fetches authoritative profile MMR/stats from the database.
 */
export async function verifyUserTokenAndFetchProfile(
  env: Env,
  token: string
): Promise<VerifiedUserProfile> {
  const supabase = getSupabaseClient(env);
  if (!supabase) {
    return { valid: false, mmr: 1000, matchesPlayed: 0 };
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return { valid: false, mmr: 1000, matchesPlayed: 0 };
    }

    const userId = data.user.id;
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name, mmr, matches_played')
      .eq('id', userId)
      .maybeSingle();

    return {
      valid: true,
      profileId: userId,
      displayName: profile?.display_name || undefined,
      mmr: typeof profile?.mmr === 'number' ? profile.mmr : 1000,
      matchesPlayed: typeof profile?.matches_played === 'number' ? profile.matches_played : 0
    };
  } catch {
    return { valid: false, mmr: 1000, matchesPlayed: 0 };
  }
}

export async function updatePlayerProfileMmr(
  env: Env,
  profileId: string,
  newMmr: number,
  isWin: boolean
): Promise<boolean> {
  const supabase = getSupabaseClient(env);
  if (!supabase || !isValidUuid(profileId)) return false;

  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('matches_played, wins, losses')
      .eq('id', profileId)
      .single();

    const matchesPlayed = (profile?.matches_played || 0) + 1;
    const wins = (profile?.wins || 0) + (isWin ? 1 : 0);
    const losses = (profile?.losses || 0) + (isWin ? 0 : 1);

    const { error } = await supabase
      .from('profiles')
      .update({
        mmr: newMmr,
        matches_played: matchesPlayed,
        wins,
        losses,
        last_seen_at: new Date().toISOString()
      })
      .eq('id', profileId);

    if (error) {
      console.error(`[CF Supabase] Failed updating MMR for ${profileId}:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[CF Supabase] Exception updating MMR for ${profileId}:`, err);
    return false;
  }
}

export async function persistMatchResult(
  env: Env,
  payload: MatchPersistencePayload
): Promise<boolean> {
  const supabase = getSupabaseClient(env);
  if (!supabase) {
    console.warn('[CF Supabase] Skipping persistence: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.');
    return false;
  }

  const sanitizedMatch = {
    ...payload.match,
    winner_profile_id: isValidUuid(payload.match.winner_profile_id)
      ? payload.match.winner_profile_id
      : undefined
  };

  const sanitizedPlayers = payload.players.filter((p) => isValidUuid(p.profile_id));
  if (sanitizedPlayers.length === 0) {
    return true;
  }

  try {
    const { error } = await supabase.rpc('save_match_result', {
      p_match: sanitizedMatch,
      p_players: sanitizedPlayers,
      p_events: payload.events || null
    });

    if (error) {
      console.error('[CF Supabase] Failed to save match result:', error.message);
      return false;
    }

    if (sanitizedMatch.integrity_status !== 'flagged') {
      for (const p of sanitizedPlayers) {
        try {
          const { data: existing } = await supabase
            .from('user_achievements')
            .select('achievement_id, progress, unlocked, unlocked_at')
            .eq('profile_id', p.profile_id);

          const updates = computeMatchAchievementUpdates(
            p.profile_id,
            {
              result: p.result,
              wpm: p.accepted_wpm,
              accuracy: p.accuracy,
              highestCombo: p.highest_combo,
              finalHealth: p.final_health,
              wordsCompleted: p.words_completed,
              newMmr: p.new_mmr ?? 1000,
              isBotMatch: sanitizedMatch.is_bot_match,
              botDifficulty: sanitizedMatch.bot_difficulty
            },
            existing || []
          );

          if (updates.length > 0) {
            await supabase
              .from('user_achievements')
              .upsert(updates, { onConflict: 'profile_id,achievement_id' });
          }
        } catch (err) {
          console.warn(`[CF Supabase] Failed awarding achievements for ${p.profile_id}:`, err);
        }
      }
    }
    return true;
  } catch (err) {
    console.error('[CF Supabase] Exception persisting match result:', err);
    return false;
  }
}
