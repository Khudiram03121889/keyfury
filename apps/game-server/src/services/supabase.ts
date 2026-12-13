import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { computeMatchAchievementUpdates, DEFAULT_STARTING_MMR } from '@keyfury/game-core';

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export let supabaseServer: SupabaseClient | null = null;

if (supabaseUrl && supabaseKey) {
  supabaseServer = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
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
    match_mode?: 'ranked' | 'bot' | 'challenge';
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
    event_data: any;
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string | undefined | null): boolean {
  if (!id) return false;
  return UUID_REGEX.test(id);
}

export async function fetchAuthoritativeProfile(
  userId: string
): Promise<{ displayName?: string; mmr: number; matchesPlayed: number }> {
  if (!supabaseServer || !isValidUuid(userId)) {
    return { mmr: DEFAULT_STARTING_MMR, matchesPlayed: 0 };
  }
  try {
    const { data } = await supabaseServer
      .from('profiles')
      .select('display_name, mmr, matches_played')
      .eq('id', userId)
      .maybeSingle();
    return {
      displayName: data?.display_name || undefined,
      mmr: typeof data?.mmr === 'number' ? data.mmr : DEFAULT_STARTING_MMR,
      matchesPlayed: typeof data?.matches_played === 'number' ? data.matches_played : 0
    };
  } catch {
    return { mmr: DEFAULT_STARTING_MMR, matchesPlayed: 0 };
  }
}

export async function updatePlayerProfileMmr(profileId: string, mmrDelta: number, newMmr: number, isWin: boolean): Promise<boolean> {
  if (!supabaseServer || !isValidUuid(profileId)) {
    return false;
  }
  try {
    const { data: profile } = await supabaseServer
      .from('profiles')
      .select('matches_played, wins, losses')
      .eq('id', profileId)
      .single();

    const matchesPlayed = (profile?.matches_played || 0) + 1;
    const wins = (profile?.wins || 0) + (isWin ? 1 : 0);
    const losses = (profile?.losses || 0) + (isWin ? 0 : 1);

    const { error } = await supabaseServer
      .from('profiles')
      .update({
        mmr: newMmr,
        matches_played: matchesPlayed,
        wins: wins,
        losses: losses,
        last_seen_at: new Date().toISOString()
      })
      .eq('id', profileId);

    if (error) {
      console.error(`[SupabaseServer] Failed updating MMR for profile ${profileId}:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[SupabaseServer] Exception updating MMR for profile ${profileId}:`, err);
    return false;
  }
}

async function awardAchievementsForMatch(
  players: MatchPersistencePayload['players'],
  match: MatchPersistencePayload['match']
): Promise<void> {
  if (!supabaseServer) return;
  for (const p of players) {
    try {
      const { data: existing } = await supabaseServer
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
          newMmr: p.new_mmr ?? DEFAULT_STARTING_MMR,
          isRanked: match.is_ranked,
          isBotMatch: match.is_bot_match,
          botDifficulty: match.bot_difficulty
        },
        existing || []
      );

      if (updates.length > 0) {
        const { error: achErr } = await supabaseServer
          .from('user_achievements')
          .upsert(updates, { onConflict: 'profile_id,achievement_id' });
        if (achErr) {
          console.warn(`[SupabaseServer] Failed upserting user_achievements for ${p.profile_id}:`, achErr.message);
        }
      }
    } catch (err) {
      console.warn(`[SupabaseServer] Failed awarding achievements for ${p.profile_id}:`, err);
    }
  }
}

export async function persistMatchResult(payload: MatchPersistencePayload): Promise<boolean> {
  if (!supabaseServer) {
    console.warn('[SupabaseServer] Skipping persistence: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.');
    return false;
  }

  const sanitizedMatch = {
    ...payload.match,
    winner_profile_id: isValidUuid(payload.match.winner_profile_id) ? payload.match.winner_profile_id : undefined
  };

  const sanitizedPlayers = payload.players.filter((p) => isValidUuid(p.profile_id));

  if (sanitizedPlayers.length === 0) {
    console.log('[SupabaseServer] Skipping RPC match result save: guest/bot match with no registered UUID profiles.');
    return true;
  }

  const attemptPersist = async (): Promise<boolean> => {
    try {
      const { error } = await supabaseServer!.rpc('save_match_result', {
        p_match: sanitizedMatch,
        p_players: sanitizedPlayers,
        p_events: payload.events || null
      });

      if (error) {
        console.error('[SupabaseServer] Failed to save match result:', error.message);
        return false;
      }

      console.log('[SupabaseServer] Match persisted successfully:', payload.match.id);
      if (sanitizedMatch.integrity_status !== 'flagged') {
        await awardAchievementsForMatch(sanitizedPlayers, sanitizedMatch);
      }
      return true;
    } catch (err) {
      console.error('[SupabaseServer] Exception persisting match result:', err);
      return false;
    }
  };

  // Attempt 1
  let success = await attemptPersist();
  if (!success) {
    console.warn('[SupabaseServer] Persistence attempt 1 failed. Retrying in 500ms...');
    await new Promise((res) => setTimeout(res, 500));
    success = await attemptPersist();
    if (!success) {
      console.error('[SupabaseServer] Persistence attempt 2 failed. Queueing for background retry...');
      if (failedMatchQueue.length < 100) {
        failedMatchQueue.push(payload);
      }
    }
  }

  return success;
}

export interface AchievementSyncItem {
  achievementId: string;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export async function syncUserAchievements(
  accessToken: string,
  achievements: AchievementSyncItem[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabaseServer) return { ok: false, error: 'Supabase not configured on server' };
  if (!accessToken) return { ok: false, error: 'Missing access token' };

  const { data: userData, error: userErr } = await supabaseServer.auth.getUser(accessToken);
  if (userErr || !userData?.user?.id) {
    return { ok: false, error: 'Invalid or expired auth token' };
  }
  if ((userData.user as any).is_anonymous) {
    return { ok: false, error: 'Anonymous guest achievements stay in browser only' };
  }

  const userId = userData.user.id;
  const rows = (Array.isArray(achievements) ? achievements : [])
    .filter((a) => a && typeof a.achievementId === 'string' && (a.progress > 0 || a.unlocked))
    .map((a) => ({
      profile_id: userId,
      achievement_id: a.achievementId,
      progress: Math.max(0, Math.floor(Number(a.progress) || 0)),
      unlocked: Boolean(a.unlocked),
      unlocked_at: a.unlocked ? (a.unlockedAt || new Date().toISOString()) : null
    }));

  if (rows.length === 0) return { ok: true };

  const { error } = await supabaseServer
    .from('user_achievements')
    .upsert(rows, { onConflict: 'profile_id,achievement_id' });

  if (error) {
    console.error('[SupabaseServer] Failed syncing user_achievements:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

const failedMatchQueue: MatchPersistencePayload[] = [];
let isFlushingQueue = false;

async function flushFailedMatchQueue() {
  if (isFlushingQueue || failedMatchQueue.length === 0 || !supabaseServer) return;
  isFlushingQueue = true;
  try {
    const pending = [...failedMatchQueue];
    failedMatchQueue.length = 0;
    for (const payload of pending) {
      const sanitizedMatch = {
        ...payload.match,
        winner_profile_id: isValidUuid(payload.match.winner_profile_id) ? payload.match.winner_profile_id : undefined
      };
      const sanitizedPlayers = payload.players.filter((p) => isValidUuid(p.profile_id));

      const { error } = await supabaseServer.rpc('save_match_result', {
        p_match: sanitizedMatch,
        p_players: sanitizedPlayers,
        p_events: payload.events || null
      });

      if (error) {
        console.error('[SupabaseServer] Background flush failed for match:', payload.match.id, error.message);
        if (failedMatchQueue.length < 100) {
          failedMatchQueue.push(payload);
        }
      } else {
        console.log('[SupabaseServer] Background flush succeeded for match:', payload.match.id);
        if (sanitizedMatch.integrity_status !== 'flagged') {
          await awardAchievementsForMatch(sanitizedPlayers, sanitizedMatch);
        }
      }
    }
  } catch (err) {
    console.error('[SupabaseServer] Exception in flushFailedMatchQueue:', err);
  } finally {
    isFlushingQueue = false;
  }
}

if (typeof setInterval !== 'undefined') {
  const timer = setInterval(flushFailedMatchQueue, 30000);
  if (timer && typeof timer === 'object' && 'unref' in timer) {
    (timer as any).unref();
  }
}
