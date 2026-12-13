import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  computeMatchAchievementUpdates,
  DEFAULT_STARTING_MMR,
  getRankTierAndDivision,
  getPlacementRemaining
} from '@keyfury/game-core';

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
    match_mode: 'ranked' | 'bot' | 'challenge';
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
  isGuest?: boolean;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string | undefined | null): boolean {
  if (!id) return false;
  return UUID_REGEX.test(id);
}

export function getSupabaseClient(env: Env): SupabaseClient | null {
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
    return { valid: false, mmr: DEFAULT_STARTING_MMR, matchesPlayed: 0 };
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return { valid: false, mmr: DEFAULT_STARTING_MMR, matchesPlayed: 0 };
    }

    const userId = data.user.id;
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name, mmr, matches_played, is_guest')
      .eq('id', userId)
      .maybeSingle();

    return {
      valid: true,
      profileId: userId,
      displayName: profile?.display_name || undefined,
      mmr: typeof profile?.mmr === 'number' ? Math.max(0, profile.mmr) : DEFAULT_STARTING_MMR,
      matchesPlayed: typeof profile?.matches_played === 'number' ? profile.matches_played : 0,
      isGuest: Boolean((data.user as any).is_anonymous) || Boolean(profile?.is_guest)
    };
  } catch {
    return { valid: false, mmr: DEFAULT_STARTING_MMR, matchesPlayed: 0 };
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

  const isBotMatch = Boolean(payload.match.is_bot_match || payload.match.match_mode === 'bot');
  const isChallengeMatch = !isBotMatch && (
    payload.match.match_mode === 'challenge' ||
    payload.match.is_ranked === false
  );
  const matchMode: 'ranked' | 'bot' | 'challenge' = isBotMatch
    ? 'bot'
    : isChallengeMatch
      ? 'challenge'
      : 'ranked';
  const isRanked = matchMode === 'ranked' && payload.match.integrity_status !== 'flagged';

  const sanitizedMatch = {
    ...payload.match,
    is_bot_match: isBotMatch,
    is_ranked: isRanked,
    match_mode: matchMode,
    winner_profile_id: isValidUuid(payload.match.winner_profile_id)
      ? payload.match.winner_profile_id
      : undefined
  };

  const sanitizedPlayers = payload.players
    .filter((p) => isValidUuid(p.profile_id))
    .map((p) => (
      isRanked
        ? p
        : { ...p, mmr_delta: 0 }
    ));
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
              newMmr: p.new_mmr ?? DEFAULT_STARTING_MMR,
              isRanked: sanitizedMatch.is_ranked,
              isBotMatch: sanitizedMatch.is_bot_match,
              botDifficulty: sanitizedMatch.bot_difficulty
            },
            existing || []
          );

          if (updates.length > 0) {
            const { error: achErr } = await supabase
              .from('user_achievements')
              .upsert(updates, { onConflict: 'profile_id,achievement_id' });
            if (achErr) {
              console.warn(`[CF Supabase] Failed upserting user_achievements for ${p.profile_id}:`, achErr.message);
            }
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

export interface GuestHistorySyncItem {
  match_id: string;
  result: 'WIN' | 'LOSS' | 'DRAW';
  final_health: number;
  accepted_wpm: number;
  accuracy: number;
  highest_combo: number;
  words_completed: number;
  joined_at: string;
  mmr_delta?: number;
}

export interface AchievementSyncItem {
  achievementId: string;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export async function syncUserAchievements(
  env: Env,
  accessToken: string,
  achievements: AchievementSyncItem[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient(env);
  if (!supabase) return { ok: false, error: 'Supabase not configured on worker' };
  if (!accessToken) return { ok: false, error: 'Missing access token' };

  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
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

  const { error } = await supabase
    .from('user_achievements')
    .upsert(rows, { onConflict: 'profile_id,achievement_id' });

  if (error) {
    console.error('[CF Supabase] Failed syncing user_achievements:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncGuestHistoryToUser(
  env: Env,
  accessToken: string,
  matches: GuestHistorySyncItem[],
  achievements: AchievementSyncItem[] = []
): Promise<{ ok: boolean; syncedCount: number; error?: string }> {
  const supabase = getSupabaseClient(env);
  if (!supabase) {
    return { ok: false, syncedCount: 0, error: 'Supabase not configured on worker' };
  }
  if (!accessToken) {
    return { ok: false, syncedCount: 0, error: 'Missing access token' };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
  if (userErr || !userData?.user?.id) {
    return { ok: false, syncedCount: 0, error: 'Invalid or expired auth token' };
  }

  const userId = userData.user.id;
  const isAnon = Boolean((userData.user as any).is_anonymous);
  if (isAnon) {
    return { ok: false, syncedCount: 0, error: 'Cannot sync guest history to an anonymous session' };
  }

  const validMatches = (Array.isArray(matches) ? matches : []).slice(0, 50);

  if (validMatches.length > 0) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('mmr, wins, losses, matches_played, avg_wpm, peak_wpm, accuracy')
      .eq('id', userId)
      .single();

    let matchesPlayed = profile?.matches_played ?? 0;
    let wins = profile?.wins ?? 0;
    let losses = profile?.losses ?? 0;
    let mmr = profile?.mmr ?? DEFAULT_STARTING_MMR;
    let avgWpm = Number(profile?.avg_wpm ?? 0);
    let peakWpm = Number(profile?.peak_wpm ?? 0);
    let accuracy = Number(profile?.accuracy ?? 0);

    let syncedCount = 0;
    for (const item of validMatches) {
      const wpm = Math.max(0, Math.min(250, Number(item.accepted_wpm) || 0));
      const acc = Math.max(0, Math.min(100, Number(item.accuracy) || 0));
      const delta = Math.max(-50, Math.min(64, Number(item.mmr_delta ?? (item.result === 'WIN' ? 24 : -16))));

      const newTotal = matchesPlayed + 1;
      avgWpm = Number((((avgWpm * matchesPlayed) + wpm) / newTotal).toFixed(2));
      peakWpm = Math.max(peakWpm, wpm);
      accuracy = Number((((accuracy * matchesPlayed) + acc) / newTotal).toFixed(2));
      matchesPlayed = newTotal;
      if (item.result === 'WIN') wins += 1;
      else if (item.result === 'LOSS') losses += 1;
      mmr = Math.max(0, mmr + delta);
      syncedCount += 1;

      // Also persist match + match_players row so History section loads from Supabase across devices
      const matchUuid = crypto.randomUUID();
      const joinedAt = item.joined_at || new Date().toISOString();
      const resultStr = item.result === 'WIN' ? 'win' : item.result === 'LOSS' ? 'loss' : 'draw';
      await supabase.from('matches').insert({
        id: matchUuid,
        rules_version: '1.6.0',
        deck_seed: `guest-sync-${item.match_id || matchUuid}`,
        status: 'completed',
        started_at: joinedAt,
        ended_at: joinedAt,
        winner_profile_id: item.result === 'WIN' ? userId : null,
        end_reason: 'time',
        integrity_status: 'normal'
      });
      await supabase.from('match_players').insert({
        match_id: matchUuid,
        profile_id: userId,
        side: 'left',
        joined_at: joinedAt,
        final_health: Math.max(0, Math.floor(Number(item.final_health) || 0)),
        accepted_wpm: wpm,
        accuracy: acc,
        highest_combo: Math.max(0, Math.floor(Number(item.highest_combo) || 0)),
        words_completed: Math.max(0, Math.floor(Number(item.words_completed) || 0)),
        result: resultStr
      });
    }

    const rank = getRankTierAndDivision(mmr);
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({
        mmr,
        wins,
        losses,
        matches_played: matchesPlayed,
        placement_remaining: getPlacementRemaining(matchesPlayed),
        rank_tier: rank.tier,
        rank_division: rank.division,
        avg_wpm: avgWpm,
        peak_wpm: peakWpm,
        accuracy,
        is_guest: false,
        last_seen_at: new Date().toISOString()
      })
      .eq('id', userId);

    if (updateErr) {
      console.error('[CF Supabase] Failed syncing guest history to profile:', updateErr.message);
      return { ok: false, syncedCount: 0, error: updateErr.message };
    }

    if (achievements.length > 0) {
      await syncUserAchievements(env, accessToken, achievements);
    }
    return { ok: true, syncedCount };
  }

  const { error: guestFlagErr } = await supabase
    .from('profiles')
    .update({
      is_guest: false,
      last_seen_at: new Date().toISOString()
    })
    .eq('id', userId);

  if (guestFlagErr) {
    console.error('[CF Supabase] Failed clearing is_guest flag on profile:', guestFlagErr.message);
    return { ok: false, syncedCount: 0, error: guestFlagErr.message };
  }

  if (achievements.length > 0) {
    await syncUserAchievements(env, accessToken, achievements);
  }
  return { ok: true, syncedCount: 0 };
}
