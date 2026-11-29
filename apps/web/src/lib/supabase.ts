import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { RankTier, getRankTier } from '../components/ranked/RankBadge';
import { CharacterId, DEFAULT_CHARACTER_ID, isValidCharacterId, ArenaId, DEFAULT_ARENA_ID } from '@keyfury/game-core';
import { formatWarriorId } from './warriorId';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

export const SELECTED_CHARACTER_KEY = 'keyfury_selected_character';
export const SELECTED_ARENA_KEY = 'keyfury_selected_arena';

export function getSavedSelectedCharacter(): CharacterId {
  if (typeof localStorage === 'undefined') return DEFAULT_CHARACTER_ID;
  try {
    const saved = localStorage.getItem(SELECTED_CHARACTER_KEY);
    if (saved && isValidCharacterId(saved)) {
      return saved;
    }
    if (saved) {
      localStorage.setItem(SELECTED_CHARACTER_KEY, DEFAULT_CHARACTER_ID);
    }
  } catch (_e) {}
  return DEFAULT_CHARACTER_ID;
}

export function saveSelectedCharacter(charId: CharacterId): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (isValidCharacterId(charId)) {
      localStorage.setItem(SELECTED_CHARACTER_KEY, charId);
    }
  } catch (_e) {}
}

export function getSavedSelectedArena(): ArenaId {
  if (typeof localStorage === 'undefined') return DEFAULT_ARENA_ID;
  try {
    const saved = localStorage.getItem(SELECTED_ARENA_KEY);
    if (saved && (saved === 'cyber_rooftop' || saved === 'celestial_void' || saved === 'volcanic_caldera' || saved === 'highland_sanctuary')) {
      return saved as ArenaId;
    }
  } catch (_e) {}
  return DEFAULT_ARENA_ID;
}

export function saveSelectedArena(arenaId: ArenaId): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SELECTED_ARENA_KEY, arenaId);
  } catch (_e) {}
}

export const SELECTED_CAMERA_ANGLE_KEY = 'keyfury_selected_camera_angle';

export function getSavedSelectedCameraAngle(): string {
  if (typeof localStorage === 'undefined') return 'front';
  try {
    const saved = localStorage.getItem(SELECTED_CAMERA_ANGLE_KEY);
    if (saved && ['front', 'left', 'right', 'spider_cam', 'focused_60', 'back', 'wide_front'].includes(saved)) {
      return saved;
    }
  } catch (_e) {}
  return 'front';
}

export function saveSelectedCameraAngle(angle: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SELECTED_CAMERA_ANGLE_KEY, angle);
  } catch (_e) {}
}

export interface GuestProfile {
  id: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  keycapTheme?: string;
  accentColor?: string;
  selectedCharacter?: CharacterId;
  characterId?: CharacterId;
  mmr?: number;
  rankTier?: RankTier;
  rankDivision?: string;
  wins?: number;
  losses?: number;
  matchesPlayed?: number;
  avgWpm?: number;
  peakWpm?: number;
  accuracy?: number;
  isGuest?: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  email?: string;
  avatarUrl: string;
  bio: string;
  keycapTheme: string;
  accentColor: string;
  selectedCharacter?: CharacterId;
  characterId?: CharacterId;
  mmr: number;
  rankTier: RankTier;
  rankDivision: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  placementRemaining?: number;
  avgWpm: number;
  peakWpm: number;
  accuracy: number;
  isGuest: boolean;
  createdAt?: string;
}

export interface MatchHistoryItem {
  id?: string;
  match_id: string;
  result: 'WIN' | 'LOSS' | 'DRAW' | 'win' | 'loss' | 'draw';
  final_health: number;
  accepted_wpm: number;
  accuracy: number;
  highest_combo: number;
  words_completed: number;
  joined_at: string;
  opponent_name?: string;
  mode?: string;
  mmr_delta?: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: 'combat' | 'speed' | 'ranked' | 'skill';
  maxProgress: number;
  rewardXp: number;
}

export interface UserAchievement {
  achievementId: string;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export const DEFAULT_ACHIEVEMENTS: Achievement[] = [
  // --- Beginner Tier (Easy & Onboarding) ---
  { id: 'first_blood', title: 'First Blood', description: 'Complete your first 1v1 typing duel.', icon: '🥊', category: 'combat', maxProgress: 1, rewardXp: 50 },
  { id: 'first_victory', title: 'First Victory', description: 'Win your first Ranked or Quick Duel match.', icon: '🏆', category: 'ranked', maxProgress: 1, rewardXp: 100 },
  { id: 'warmup', title: 'Warmup Specialist', description: 'Reach 40+ WPM in a live match.', icon: '⚡', category: 'speed', maxProgress: 1, rewardXp: 50 },
  { id: 'steady_fingers', title: 'Steady Fingers', description: 'Complete a match with 90%+ typing accuracy.', icon: '🎯', category: 'skill', maxProgress: 1, rewardXp: 50 },
  { id: 'combo_starter', title: 'Combo Starter', description: 'Achieve a 5x combo streak in live combat.', icon: '🔥', category: 'combat', maxProgress: 1, rewardXp: 50 },
  { id: 'clean_fight', title: 'Flawless Victory', description: 'Win a match with 90%+ final health remaining.', icon: '🛡️', category: 'combat', maxProgress: 1, rewardXp: 100 },
  { id: 'bot_slayer', title: 'Bot Crusher', description: 'Defeat an AI Bot opponent in practice mode.', icon: '🤖', category: 'combat', maxProgress: 1, rewardXp: 75 },

  // --- Intermediate Tier (Medium Challenge) ---
  { id: 'speed_demon', title: 'Speed Demon', description: 'Reach 80+ WPM in a live match.', icon: '⚡', category: 'speed', maxProgress: 1, rewardXp: 100 },
  { id: 'century_club', title: 'Century Club', description: 'Reach 100+ WPM in a live match.', icon: '💯', category: 'speed', maxProgress: 1, rewardXp: 150 },
  { id: 'combo_master', title: 'Combo Master', description: 'Achieve a 20x combo streak in live combat.', icon: '🔥', category: 'combat', maxProgress: 1, rewardXp: 150 },
  { id: 'sharpshooter', title: 'Sharpshooter', description: 'Complete a match with 98%+ typing accuracy.', icon: '🎯', category: 'skill', maxProgress: 1, rewardXp: 150 },
  { id: 'veteran_warrior', title: 'Veteran Warrior', description: 'Win 10 Ranked 1v1 matches.', icon: '🥇', category: 'ranked', maxProgress: 10, rewardXp: 300 },
  { id: 'silver_warrior', title: 'Silver Gladiator', description: 'Reach 1200+ MMR rating (Silver Tier).', icon: '⚔️', category: 'ranked', maxProgress: 1, rewardXp: 200 },
  { id: 'gold_champion', title: 'Gold Champion', description: 'Reach 1600+ MMR rating (Gold Tier).', icon: '🎖️', category: 'ranked', maxProgress: 1, rewardXp: 300 },
  { id: 'marathon_runner', title: 'Marathon Typist', description: 'Type 500 total words across all matches.', icon: '🏃', category: 'skill', maxProgress: 500, rewardXp: 250 },
  { id: 'comeback_kid', title: 'Comeback Kid', description: 'Win a match after dropping below 25% health.', icon: '💖', category: 'combat', maxProgress: 1, rewardXp: 200 },
  { id: 'bot_master', title: 'AI Dominator', description: 'Defeat a Pro or Adaptive AI Bot.', icon: '🧠', category: 'combat', maxProgress: 1, rewardXp: 150 },

  // --- High Level & Elite Tier (Advanced & Hardcore) ---
  { id: 'hyper_typist', title: 'Hyper Typist', description: 'Reach 130+ WPM in a live match.', icon: '🚀', category: 'speed', maxProgress: 1, rewardXp: 250 },
  { id: 'lightning_strike', title: 'Lightning Velocity', description: 'Reach 150+ WPM in a live match.', icon: '⚡', category: 'speed', maxProgress: 1, rewardXp: 500 },
  { id: 'perfectionist', title: 'Pure Perfection', description: 'Win a 1v1 match with 100% typing accuracy.', icon: '✨', category: 'skill', maxProgress: 1, rewardXp: 300 },
  { id: 'unbreakable', title: 'Unbreakable Combo', description: 'Achieve a 50x combo streak in a live duel.', icon: '💥', category: 'combat', maxProgress: 1, rewardXp: 350 },
  { id: 'platinum_elite', title: 'Platinum Elite', description: 'Reach 2000+ MMR rating (Platinum Tier).', icon: '💠', category: 'ranked', maxProgress: 1, rewardXp: 400 },
  { id: 'diamond_ascendant', title: 'Diamond Ascendant', description: 'Reach 2400+ MMR rating (Diamond Tier).', icon: '💎', category: 'ranked', maxProgress: 1, rewardXp: 500 },
  { id: 'master_realm', title: 'Master Realm', description: 'Reach 2800+ MMR rating (Master Tier).', icon: '⚡', category: 'ranked', maxProgress: 1, rewardXp: 750 },
  { id: 'grandmaster_god', title: 'Grandmaster Deity', description: 'Reach 3200+ MMR rating (Grandmaster Tier).', icon: '👑', category: 'ranked', maxProgress: 1, rewardXp: 1000 },
  { id: 'keyboard_god', title: 'Keyboard God', description: 'Win 25 Ranked 1v1 matches.', icon: '👑', category: 'ranked', maxProgress: 25, rewardXp: 500 },
  { id: 'legendary_warrior', title: 'Legendary Century', description: 'Win 100 Ranked 1v1 matches.', icon: '⚔️', category: 'ranked', maxProgress: 100, rewardXp: 1500 },
  { id: 'wordsmith_master', title: 'Word Titan', description: 'Type 2,500 total words across all matches.', icon: '📚', category: 'skill', maxProgress: 2500, rewardXp: 800 }
];

// Fallback profiles array for offline or fallback global leaderboard
const MOCK_LEADERBOARD: UserProfile[] = [];

function getGameServerHttpBase(): string {
  const envUrl = import.meta.env.VITE_GAME_SERVER_URL || 'wss://keyfury-game-server.keyfury-sameer.workers.dev';
  return envUrl.replace(/^ws(s)?:/, 'http$1:').replace(/\/+$/, '');
}

/**
 * Migrates temporary guest match history & stats stored in browser localStorage
 * to the newly signed-in / signed-up user profile (both locally and on Supabase via Worker).
 */
export async function migrateGuestDataToProfile(
  oldGuestId: string,
  targetUserId: string,
  accessToken?: string
): Promise<void> {
  if (!oldGuestId || !targetUserId || oldGuestId === targetUserId) return;

  try {
    const guestHistoryRaw = localStorage.getItem(`keyfury_history_${oldGuestId}`);
    const guestHistory: MatchHistoryItem[] = guestHistoryRaw ? JSON.parse(guestHistoryRaw) : [];

    const guestAchRaw = localStorage.getItem(`keyfury_achievements_${oldGuestId}`);
    const guestAch: UserAchievement[] = guestAchRaw ? JSON.parse(guestAchRaw) : [];

    if (guestAch.length > 0) {
      const targetAchRaw = localStorage.getItem(`keyfury_achievements_${targetUserId}`);
      const targetAch: UserAchievement[] = targetAchRaw ? JSON.parse(targetAchRaw) : [];
      const mergedAchMap = new Map<string, UserAchievement>();
      targetAch.forEach((a) => mergedAchMap.set(a.achievementId, a));
      guestAch.forEach((g) => {
        const existing = mergedAchMap.get(g.achievementId);
        if (!existing) {
          mergedAchMap.set(g.achievementId, g);
        } else {
          mergedAchMap.set(g.achievementId, {
            achievementId: g.achievementId,
            progress: Math.max(existing.progress, g.progress),
            unlocked: existing.unlocked || g.unlocked,
            unlockedAt: existing.unlockedAt || g.unlockedAt
          });
        }
      });
      localStorage.setItem(`keyfury_achievements_${targetUserId}`, JSON.stringify(Array.from(mergedAchMap.values())));
    }

    if (guestHistory.length > 0) {
      const targetHistoryRaw = localStorage.getItem(`keyfury_history_${targetUserId}`);
      const targetHistory: MatchHistoryItem[] = targetHistoryRaw ? JSON.parse(targetHistoryRaw) : [];
      const existingIds = new Set(targetHistory.map((m) => m.match_id));
      const merged = [
        ...guestHistory.filter((m) => !existingIds.has(m.match_id)),
        ...targetHistory
      ].slice(0, 50);
      localStorage.setItem(`keyfury_history_${targetUserId}`, JSON.stringify(merged));
    }

    // Sync to Supabase profile + match_players + user_achievements + Global Leaderboard via Worker
    if (accessToken && (guestHistory.length > 0 || guestAch.length > 0)) {
      try {
        await fetch(`${getGameServerHttpBase()}/api/sync-guest-history`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`
          },
          body: JSON.stringify({ matches: guestHistory, achievements: guestAch })
        });
      } catch (err) {
        console.warn('[GuestMigration] Failed syncing guest history to server:', err);
      }
    }

    // Clean up temporary guest storage so it is only migrated once
    localStorage.removeItem(`keyfury_history_${oldGuestId}`);
    localStorage.removeItem(`keyfury_achievements_${oldGuestId}`);
    localStorage.removeItem(`keyfury_profile_${oldGuestId}`);
    localStorage.removeItem('keyfury_pending_guest_id');

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('keyfury_stats_updated'));
    }
  } catch (err) {
    console.warn('[GuestMigration] Exception migrating guest data:', err);
  }
}

export async function ensureGuestSession(): Promise<GuestProfile> {
  const localId = localStorage.getItem('keyfury_guest_id');
  const localName = localStorage.getItem('keyfury_guest_name');
  const localTheme = localStorage.getItem('keyfury_theme') || 'cyberpunk';
  const localAvatar = localStorage.getItem('keyfury_avatar') || '';
  const savedCharacter = getSavedSelectedCharacter();

  if (localId && localName) {
    const savedProfile = localStorage.getItem(`keyfury_profile_${localId}`);
    let savedMmr = 1000;
    if (savedProfile) {
      try {
        const parsed = JSON.parse(savedProfile);
        if (typeof parsed?.mmr === 'number') savedMmr = parsed.mmr;
      } catch (_e) {}
    } else {
      const gMmr = localStorage.getItem('keyfury_guest_mmr');
      if (gMmr) savedMmr = parseInt(gMmr, 10) || 1000;
    }

    return {
      id: localId,
      displayName: localName,
      keycapTheme: localTheme,
      avatarUrl: localAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${localName}`,
      selectedCharacter: savedCharacter,
      characterId: savedCharacter,
      mmr: savedMmr,
      rankTier: getRankTier(savedMmr),
      rankDivision: 'I',
      isGuest: true
    };
  }

  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const isAnon = Boolean((session.user as any).is_anonymous);
        if (!isAnon) {
          const pendingGuestId = localStorage.getItem('keyfury_pending_guest_id') || localStorage.getItem('keyfury_guest_id');
          if (pendingGuestId && pendingGuestId !== session.user.id) {
            await migrateGuestDataToProfile(pendingGuestId, session.user.id, session.access_token);
          }
        }
        const profile = await getUserProfile(session.user.id);
        if (profile) {
          if (isAnon || profile.isGuest) {
            localStorage.setItem('keyfury_pending_guest_id', profile.id);
          }
          localStorage.setItem('keyfury_guest_id', profile.id);
          localStorage.setItem('keyfury_guest_name', profile.displayName);
          return profile;
        }
      }

      const { data: authData } = await supabase.auth.signInAnonymously();
      if (authData?.session?.user) {
        const generatedName = `Swift Falcon ${Math.floor(Math.random() * 900 + 100)}`;
        const g: GuestProfile = {
          id: authData.session.user.id,
          displayName: generatedName,
          keycapTheme: 'cyberpunk',
          avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${generatedName}`,
          selectedCharacter: savedCharacter,
          characterId: savedCharacter,
          mmr: 1000,
          rankTier: 'Bronze',
          rankDivision: 'I',
          isGuest: true
        };
        localStorage.setItem('keyfury_guest_id', g.id);
        localStorage.setItem('keyfury_pending_guest_id', g.id);
        localStorage.setItem('keyfury_guest_name', g.displayName);

        // Attempt creating profile in DB
        await supabase.from('profiles').upsert([{
          id: g.id,
          display_name: g.displayName,
          avatar_url: g.avatarUrl,
          keycap_theme: g.keycapTheme || 'cyberpunk',
          mmr: 1000,
          rank_tier: 'Bronze',
          rank_division: 'I'
        }]);

        return g;
      }
    } catch (err) {
      console.warn('[Supabase] Anonymous session setup warning:', err);
    }
  }

  // Fallback guest UUID generation for offline / local mode
  const generatedName = `Swift Falcon ${Math.floor(Math.random() * 900 + 100)}`;
  const guestUuid = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `00000000-0000-4000-a000-${Date.now().toString(16).padStart(12, '0')}`;

  const g: GuestProfile = {
    id: guestUuid,
    displayName: generatedName,
    keycapTheme: 'cyberpunk',
    avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${generatedName}`,
    selectedCharacter: savedCharacter,
    characterId: savedCharacter,
    mmr: 1000,
    rankTier: 'Bronze',
    rankDivision: 'I',
    isGuest: true
  };
  localStorage.setItem('keyfury_guest_id', g.id);
  localStorage.setItem('keyfury_guest_name', g.displayName);
  return g;
}

export async function signUpWithEmail(email: string, pass: string, displayName?: string) {
  const finalName = displayName || email.split('@')[0];

  if (!supabase) {
    // Local fallback user registration
    const existingAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
    const existing = existingAccounts.find((a: any) => a.email.toLowerCase() === email.toLowerCase());
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }

    const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newAccount = {
      id: userId,
      email,
      password: pass,
      displayName: finalName,
      createdAt: new Date().toISOString()
    };
    existingAccounts.push(newAccount);
    localStorage.setItem('keyfury_user_accounts', JSON.stringify(existingAccounts));

    localStorage.setItem('keyfury_guest_id', userId);
    localStorage.setItem('keyfury_guest_name', finalName);

    // Initialize local profile
    const profile: UserProfile = {
      id: userId,
      displayName: finalName,
      email,
      avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${finalName}`,
      bio: 'KeyFury Competitive Warrior',
      keycapTheme: 'cyberpunk',
      accentColor: '#00ffcc',
      mmr: 1000,
      rankTier: 'Bronze',
      rankDivision: 'I',
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      avgWpm: 0,
      peakWpm: 0,
      accuracy: 0,
      isGuest: false,
      createdAt: new Date().toISOString()
    };
    localStorage.setItem(`keyfury_profile_${userId}`, JSON.stringify(profile));

    return { user: { id: userId, email }, session: { user: { id: userId } } };
  }

  const previousGuestId = localStorage.getItem('keyfury_pending_guest_id') || localStorage.getItem('keyfury_guest_id');

  const { data, error } = await supabase.auth.signUp({
    email,
    password: pass,
    options: {
      data: {
        display_name: finalName
      }
    }
  });

  if (error) throw error;

  let activeSession = data.session;

  if (data.user) {
    localStorage.setItem('keyfury_guest_id', data.user.id);
    localStorage.setItem('keyfury_guest_name', finalName);

    // Save registered user profile locally to guarantee instant login
    const regProfile: UserProfile = {
      id: data.user.id,
      displayName: finalName,
      email,
      avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${finalName}`,
      bio: 'KeyFury Competitive Warrior',
      keycapTheme: 'cyberpunk',
      accentColor: '#00ffcc',
      mmr: 1000,
      rankTier: 'Bronze',
      rankDivision: 'I',
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      avgWpm: 0,
      peakWpm: 0,
      accuracy: 0,
      isGuest: false,
      createdAt: new Date().toISOString()
    };
    localStorage.setItem(`keyfury_profile_${data.user.id}`, JSON.stringify(regProfile));

    // Save to user accounts list for offline/local fallback login
    const existingAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
    if (!existingAccounts.some((a: any) => a.email.toLowerCase() === email.toLowerCase())) {
      existingAccounts.push({ id: data.user.id, email, password: pass, displayName: finalName, createdAt: new Date().toISOString() });
      localStorage.setItem('keyfury_user_accounts', JSON.stringify(existingAccounts));
    }

    try {
      await supabase.from('profiles').upsert([{
        id: data.user.id,
        display_name: finalName,
        mmr: 1000,
        rank_tier: 'Bronze',
        rank_division: 'I'
      }]);
    } catch (_e) {
      // Ignore if table RLS prevents
    }

    // Try instant sign in
    if (!activeSession) {
      try {
        const signin = await supabase.auth.signInWithPassword({ email, password: pass });
        if (signin.data?.session) {
          activeSession = signin.data.session;
        }
      } catch (_e) {
        // Fallback below
      }
    }

    if (previousGuestId && previousGuestId !== data.user.id) {
      await migrateGuestDataToProfile(previousGuestId, data.user.id, activeSession?.access_token);
    }
  }

  return { user: data.user, session: activeSession || { user: data.user } };
}

export async function signInWithEmail(email: string, pass: string) {
  const previousGuestId = localStorage.getItem('keyfury_pending_guest_id') || localStorage.getItem('keyfury_guest_id');

  if (!supabase) {
    // Local fallback sign in
    const existingAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
    const user = existingAccounts.find(
      (a: any) => a.email.toLowerCase() === email.toLowerCase() && a.password === pass
    );

    if (!user) {
      throw new Error('Invalid email or password. Please check your credentials.');
    }

    if (previousGuestId && previousGuestId !== user.id) {
      await migrateGuestDataToProfile(previousGuestId, user.id);
    }

    localStorage.setItem('keyfury_guest_id', user.id);
    localStorage.setItem('keyfury_guest_name', user.displayName);

    return { user: { id: user.id, email: user.email }, session: { user: { id: user.id } } };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: pass
  });

  if (error) throw error;

  if (data.user) {
    if (previousGuestId && previousGuestId !== data.user.id) {
      await migrateGuestDataToProfile(previousGuestId, data.user.id, data.session?.access_token);
    }
    const profile = await getUserProfile(data.user.id);
    if (profile) {
      localStorage.setItem('keyfury_guest_id', profile.id);
      localStorage.setItem('keyfury_guest_name', profile.displayName);
    }
  }

  return data;
}

/**
 * Links/restores a player profile by its 10-character Warrior ID (e.g. KF83920194).
 * Allows players to have the exact same identity, MMR, and stats across web browsers and Android APK.
 */
export async function linkWarriorId(
  warriorCode: string
): Promise<{ success: boolean; message: string; profile?: UserProfile }> {
  const code = warriorCode.trim().toUpperCase();
  if (!code) {
    return { success: false, message: 'Please enter a Warrior ID.' };
  }
  if (!/^KF\d{8}$/i.test(code)) {
    return { success: false, message: 'Warrior ID must start with KF followed by 8 digits (e.g. KF83920194).' };
  }

  // 1. Try finding matching profile in Supabase profiles
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .limit(1000);

      if (!error && data && data.length > 0) {
        const match = data.find(p => formatWarriorId(p.id).toUpperCase() === code);
        if (match) {
          localStorage.setItem('keyfury_guest_id', match.id);
          localStorage.setItem('keyfury_guest_name', match.display_name);
          if (match.avatar_url) localStorage.setItem('keyfury_avatar', match.avatar_url);
          if (match.keycap_theme) localStorage.setItem('keyfury_theme', match.keycap_theme);
          localStorage.setItem(`keyfury_profile_${match.id}`, JSON.stringify({
            id: match.id,
            displayName: match.display_name,
            mmr: match.mmr || 1000,
            rankTier: match.rank_tier || 'Bronze',
            avatarUrl: match.avatar_url,
            keycapTheme: match.keycap_theme || 'cyberpunk',
            matchesPlayed: match.matches_played || 0,
            wins: match.wins || 0,
            losses: match.losses || 0
          }));

          const fullProfile = await getUserProfile(match.id);
          return {
            success: true,
            message: `Linked to Warrior ${match.display_name} (${code})!`,
            profile: fullProfile || undefined
          };
        }
      }
    } catch (err: any) {
      console.warn('Supabase lookup warning during linkWarriorId:', err);
    }
  }

  // 2. Check local accounts
  try {
    const accounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
    const accountMatch = accounts.find((a: any) => formatWarriorId(a.id).toUpperCase() === code);
    if (accountMatch) {
      localStorage.setItem('keyfury_guest_id', accountMatch.id);
      localStorage.setItem('keyfury_guest_name', accountMatch.displayName);
      const p = await getUserProfile(accountMatch.id);
      return {
        success: true,
        message: `Linked to Warrior ${accountMatch.displayName} (${code})!`,
        profile: p || undefined
      };
    }
  } catch (_e) {}

  // 3. Fallback: adopt the warrior code directly as the player's persistent identity
  localStorage.setItem('keyfury_guest_id', code);
  const existingName = localStorage.getItem('keyfury_guest_name') || `Warrior ${code.slice(-4)}`;
  localStorage.setItem('keyfury_guest_name', existingName);

  // If supabase is available, attempt to register this profile so other devices find it immediately
  if (supabase) {
    try {
      await supabase.from('profiles').upsert([{
        id: code,
        display_name: existingName,
        keycap_theme: localStorage.getItem('keyfury_theme') || 'cyberpunk',
        mmr: 1000,
        rank_tier: 'Bronze',
        rank_division: 'I'
      }]);
    } catch (_e) {}
  }

  const p = await getUserProfile(code);
  return {
    success: true,
    message: `Warrior ID linked: ${code}!`,
    profile: p || undefined
  };
}

export async function signInWithOAuth(provider: 'github' | 'google' | 'discord') {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: window.location.origin
    }
  });

  if (error) throw error;
  return data;
}

export async function convertGuestToAccount(email: string, pass: string, displayName?: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const currentGuestId = localStorage.getItem('keyfury_guest_id');
  const currentGuestName = localStorage.getItem('keyfury_guest_name');
  const finalDisplayName = displayName || currentGuestName || email.split('@')[0];

  // Try updating the current user session if already logged in anonymously
  const { data: sessionData } = await supabase.auth.getSession();

  if (sessionData?.session?.user?.is_anonymous) {
    const { data: updateData, error: updateError } = await supabase.auth.updateUser({
      email,
      password: pass,
      data: { display_name: finalDisplayName }
    });

    if (updateError) throw updateError;

    if (updateData.user) {
      await supabase.from('profiles').upsert([{
        id: updateData.user.id,
        display_name: finalDisplayName,
        mmr: 1000,
        rank_tier: 'Bronze',
        rank_division: 'I',
        placement_remaining: 5
      }]);
    }
    return updateData;
  }

  // Otherwise perform standard registration and transfer guest profile ID if applicable
  const signupResult: any = await signUpWithEmail(email, pass, finalDisplayName);
  const targetUser = signupResult?.user || signupResult?.data?.user;

  if (targetUser && currentGuestId && currentGuestId !== targetUser.id) {
    // Re-link match history from old guest ID to new registered user ID
    try {
      await supabase?.from('match_players').update({ profile_id: targetUser.id }).eq('profile_id', currentGuestId);
    } catch (_e) {
      // Ignore if table RLS prevents or legacy ID missing
    }
  }

  return signupResult;
}

export const upgradeGuestSession = convertGuestToAccount;

export async function signOut(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut();
  }
  localStorage.removeItem('keyfury_guest_id');
  localStorage.removeItem('keyfury_guest_name');
  localStorage.removeItem('keyfury_avatar');
  localStorage.removeItem('keyfury_theme');
  localStorage.removeItem('keyfury_guest_mmr');
}

export async function getUserProfile(userId?: string): Promise<UserProfile | null> {
  const targetId = userId || localStorage.getItem('keyfury_guest_id');
  if (!targetId) return null;

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', targetId)
        .single();

      if (!error && data) {
        // Server DB is authoritative for ranking and match statistics; localStorage only supplies cosmetic fallbacks
        const localAvatar = localStorage.getItem('keyfury_avatar');
        const localTheme = localStorage.getItem('keyfury_theme');
        const localName = localStorage.getItem('keyfury_guest_name');

        const mmr = data.mmr ?? 1000;
        const matchesPlayed = data.matches_played ?? 0;
        const wins = data.wins ?? 0;
        const losses = data.losses ?? 0;
        const avgWpm = Number(data.avg_wpm) || 0;
        const peakWpm = Number(data.peak_wpm) || 0;
        const accuracy = Number(data.accuracy) || 0;

        const isGuestUser = data.is_guest ?? false;
        // For registered users, data.display_name from DB is the primary source of truth
        const displayName = (!isGuestUser && data.display_name)
          ? data.display_name
          : (localName || data.display_name || 'Warrior');

        if (!isGuestUser && data.display_name) {
          localStorage.setItem('keyfury_guest_name', data.display_name);
        }

        const savedCharacter = getSavedSelectedCharacter();

        return {
          id: data.id,
          displayName: displayName,
          email: data.email || undefined,
          avatarUrl: localAvatar || data.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${displayName}`,
          bio: data.bio || '',
          keycapTheme: localTheme || data.keycap_theme || 'cyberpunk',
          accentColor: data.accent_color || '#00ffcc',
          selectedCharacter: savedCharacter,
          characterId: savedCharacter,
          mmr,
          rankTier: getRankTier(mmr),
          rankDivision: data.rank_division || 'I',
          matchesPlayed,
          wins,
          losses,
          placementRemaining: data.placement_remaining ?? 5,
          avgWpm,
          peakWpm,
          accuracy,
          isGuest: isGuestUser,
          createdAt: data.created_at
        };
      }
    } catch (_err) {
      // Fallback below
    }
  }

  // Local fallback profile
  const savedCharacter = getSavedSelectedCharacter();
  const savedProfile = localStorage.getItem(`keyfury_profile_${targetId}`);
  if (savedProfile) {
    try {
      const parsed = JSON.parse(savedProfile);
      if (parsed) {
        const validChar = isValidCharacterId(parsed.selectedCharacter)
          ? parsed.selectedCharacter
          : isValidCharacterId(parsed.characterId)
          ? parsed.characterId
          : savedCharacter;
        return {
          ...parsed,
          selectedCharacter: validChar,
          characterId: validChar
        };
      }
    } catch (_e) {}
  }

  const localName = localStorage.getItem('keyfury_guest_name') || 'Swift Falcon';
  const gMmr = parseInt(localStorage.getItem('keyfury_guest_mmr') || '1000', 10) || 1000;
  return {
    id: targetId,
    displayName: localName,
    avatarUrl: localStorage.getItem('keyfury_avatar') || `https://api.dicebear.com/7.x/bottts/svg?seed=${localName}`,
    bio: 'Competitive typing stick-fighter.',
    keycapTheme: localStorage.getItem('keyfury_theme') || 'cyberpunk',
    accentColor: '#00ffcc',
    selectedCharacter: savedCharacter,
    characterId: savedCharacter,
    mmr: gMmr,
    rankTier: getRankTier(gMmr),
    rankDivision: 'I',
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    placementRemaining: 5,
    avgWpm: 0,
    peakWpm: 0,
    accuracy: 0,
    isGuest: true
  };
}

export async function updateUserProfile(
  arg1: string | Partial<UserProfile>,
  arg2?: Partial<UserProfile>
): Promise<boolean> {
  let userId: string | undefined;
  let updates: Partial<UserProfile>;

  if (typeof arg1 === 'string') {
    userId = arg1;
    updates = arg2 || {};
  } else {
    updates = arg1;
    userId = updates.id || localStorage.getItem('keyfury_guest_id') || undefined;
  }

  if (updates.keycapTheme) {
    localStorage.setItem('keyfury_theme', updates.keycapTheme);
  }
  if (updates.displayName) {
    localStorage.setItem('keyfury_guest_name', updates.displayName);
  }
  if (updates.avatarUrl) {
    localStorage.setItem('keyfury_avatar', updates.avatarUrl);
  }
  if (updates.selectedCharacter || updates.characterId) {
    saveSelectedCharacter((updates.selectedCharacter || updates.characterId)!);
  }

  // ponytail: always persist merged profile to localStorage cache so getUserProfile fallback works
  if (userId) {
    const saved = localStorage.getItem(`keyfury_profile_${userId}`);
    const parsed = saved ? (() => { try { return JSON.parse(saved); } catch (_e) { return null; } })() : null;
    const merged = { ...(parsed || { id: userId }), ...updates };
    localStorage.setItem(`keyfury_profile_${userId}`, JSON.stringify(merged));
  }

  if (!userId || !supabase) return true;

  try {
    // Security Fix: Client-side updates are strictly restricted to cosmetic profile fields.
    // MMR, wins, losses, matches_played, and rank tiers are managed exclusively by server authority.
    const payload: any = { id: userId };
    if (updates.displayName !== undefined) payload.display_name = updates.displayName;
    if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;
    if (updates.bio !== undefined) payload.bio = updates.bio;
    if (updates.keycapTheme !== undefined) payload.keycap_theme = updates.keycapTheme;
    if (updates.accentColor !== undefined) payload.accent_color = updates.accentColor;

    const { error } = await supabase.from('profiles').upsert([payload]);
    if (error) {
      console.warn('[updateUserProfile] Supabase upsert error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[updateUserProfile] Exception in updateUserProfile:', err);
    return false;
  }
}

export async function getLeaderboard(limit = 100, offset = 0): Promise<UserProfile[]> {
  const localAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
  const localCurrentId = localStorage.getItem('keyfury_guest_id');

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('is_guest', false)
        .order('mmr', { ascending: false })
        .range(offset, offset + limit - 1);

      if (!error && data && data.length > 0) {
        const mapped = data.map((row) => {
          const mmr = row.mmr ?? 1000;
          const wins = row.wins ?? 0;
          const losses = row.losses ?? 0;
          const matchesPlayed = row.matches_played ?? (wins + losses);
          const avgWpm = row.avg_wpm ? Number(row.avg_wpm) : 0;
          const peakWpm = row.peak_wpm ? Number(row.peak_wpm) : 0;
          const accuracy = row.accuracy ? Number(row.accuracy) : 0;

          return {
            id: row.id,
            displayName: row.display_name || 'Anonymous Warrior',
            avatarUrl: row.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${row.display_name}`,
            bio: row.bio || '',
            keycapTheme: row.keycap_theme || 'cyberpunk',
            accentColor: row.accent_color || '#00ffcc',
            mmr,
            rankTier: (row.rank_tier as RankTier) || getRankTier(mmr),
            rankDivision: row.rank_division || 'I',
            matchesPlayed,
            wins,
            losses,
            placementRemaining: row.placement_remaining ?? (matchesPlayed >= 5 ? 0 : 5 - matchesPlayed),
            avgWpm,
            peakWpm,
            accuracy,
            isGuest: false
          };
        });

        // Merge any local accounts not already in remote data
        for (const acc of localAccounts) {
          if (!mapped.some((m) => m.id === acc.id)) {
            const saved = localStorage.getItem(`keyfury_profile_${acc.id}`);
            if (saved) {
              try {
                const p = JSON.parse(saved);
                mapped.push({ ...p, isGuest: false });
              } catch (_e) {}
            }
          }
        }

        mapped.sort((a, b) => b.mmr - a.mmr);
        return mapped.slice(offset, offset + limit);
      }
    } catch (_err) {
      // Fallback below
    }
  }

  // Real user accounts leaderboard (from user signups)
  const profiles: UserProfile[] = [];

  for (const acc of localAccounts) {
    const saved = localStorage.getItem(`keyfury_profile_${acc.id}`);
    if (saved) {
      try {
        const p = JSON.parse(saved);
        profiles.push({ ...p, isGuest: false });
      } catch (_e) {}
    } else {
      profiles.push({
        id: acc.id,
        displayName: acc.displayName,
        email: acc.email,
        avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${acc.displayName}`,
        bio: 'KeyFury Competitive Warrior',
        keycapTheme: 'cyberpunk',
        accentColor: '#00ffcc',
        mmr: 1000,
        rankTier: 'Bronze',
        rankDivision: 'I',
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        avgWpm: 0,
        peakWpm: 0,
        accuracy: 0,
        isGuest: false
      });
    }
  }

  if (localCurrentId && !profiles.some((p) => p.id === localCurrentId)) {
    const saved = localStorage.getItem(`keyfury_profile_${localCurrentId}`);
    if (saved) {
      try {
        const p = JSON.parse(saved);
        if (!p.isGuest) profiles.push(p);
      } catch (_e) {}
    }
  }

  const BENCHMARKS: Partial<UserProfile>[] = [
    { id: 'bm-gm-1', displayName: 'ZenithOverlord', mmr: 3340, rankTier: 'Grandmaster', wins: 88, losses: 12, avgWpm: 142, peakWpm: 158, accuracy: 99.4, bio: 'Apex Keyboard Grandmaster' },
    { id: 'bm-m-1', displayName: 'OdinsonPrime', mmr: 2920, rankTier: 'Master', wins: 64, losses: 18, avgWpm: 126, peakWpm: 140, accuracy: 98.8, bio: 'Asgardian Thunder Master' },
    { id: 'bm-d-1', displayName: 'SentinelCap', mmr: 2510, rankTier: 'Diamond', wins: 49, losses: 21, avgWpm: 112, peakWpm: 128, accuracy: 98.1, bio: 'Vibranium Shield Ace' },
    { id: 'bm-p-1', displayName: 'StarkMark85', mmr: 2140, rankTier: 'Platinum', wins: 38, losses: 22, avgWpm: 98, peakWpm: 115, accuracy: 97.5, bio: 'Arc Repulsor Duelist' },
    { id: 'bm-g-1', displayName: 'HyperStrike', mmr: 1720, rankTier: 'Gold', wins: 28, losses: 20, avgWpm: 84, peakWpm: 98, accuracy: 96.8, bio: 'Gold Tier Gladiator' },
    { id: 'bm-s-1', displayName: 'SwiftStriker', mmr: 1350, rankTier: 'Silver', wins: 18, losses: 16, avgWpm: 68, peakWpm: 82, accuracy: 95.4, bio: 'Silver League Challenger' }
  ];

  BENCHMARKS.forEach((bm) => {
    if (!profiles.some((p) => p.displayName.toLowerCase() === bm.displayName?.toLowerCase())) {
      const mmr = bm.mmr || 1000;
      profiles.push({
        id: bm.id!,
        displayName: bm.displayName!,
        avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${bm.displayName}`,
        bio: bm.bio || 'Competitive Warrior',
        keycapTheme: 'cyberpunk',
        accentColor: '#38bdf8',
        mmr,
        rankTier: bm.rankTier || getRankTier(mmr),
        rankDivision: 'I',
        matchesPlayed: (bm.wins || 0) + (bm.losses || 0),
        wins: bm.wins || 0,
        losses: bm.losses || 0,
        avgWpm: bm.avgWpm || 75,
        peakWpm: bm.peakWpm || 90,
        accuracy: bm.accuracy || 96,
        isGuest: false
      });
    }
  });

  profiles.sort((a, b) => (b.mmr ?? 1000) - (a.mmr ?? 1000));
  return profiles.slice(offset, offset + limit);
}

export const getGlobalLeaderboard = (limit = 100) => getLeaderboard(limit, 0);

export async function getMatchHistory(userId: string, limit = 10): Promise<MatchHistoryItem[]> {
  let remoteHistory: MatchHistoryItem[] = [];
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('match_players')
        .select('match_id, result, final_health, accepted_wpm, accuracy, highest_combo, words_completed, joined_at')
        .eq('profile_id', userId)
        .order('joined_at', { ascending: false })
        .limit(limit);

      if (!error && data && data.length > 0) {
        remoteHistory = data.map((d: any) => ({
          match_id: d.match_id,
          result: (String(d.result || '').toUpperCase() || 'LOSS') as 'WIN' | 'LOSS' | 'DRAW',
          final_health: d.final_health,
          accepted_wpm: Number(d.accepted_wpm),
          accuracy: Number(d.accuracy),
          highest_combo: d.highest_combo,
          words_completed: d.words_completed,
          joined_at: d.joined_at,
          opponent_name: 'Opponent Warrior',
          mode: '1v1 Duel'
        }));
      }
    } catch (_err) {
      // Fall through
    }
  }

  const localHistory: MatchHistoryItem[] = JSON.parse(localStorage.getItem(`keyfury_history_${userId}`) || '[]');
  const combined = [...remoteHistory, ...localHistory];
  // ponytail: deduplicate across remote & local by match_id or matching timestamp/stats
  const uniqueHistory = combined.filter((item, index, self) =>
    index === self.findIndex((t) => (
      t.match_id === item.match_id ||
      (String(t.result).toUpperCase() === String(item.result).toUpperCase() &&
       t.accepted_wpm === item.accepted_wpm &&
       Math.abs(new Date(t.joined_at).getTime() - new Date(item.joined_at).getTime()) < 5000)
    ))
  );
  uniqueHistory.sort((a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime());
  return uniqueHistory.slice(0, limit);
}

export const getRecentGuestMatches = getMatchHistory;

export async function getUserAchievements(userId: string): Promise<UserAchievement[]> {
  const localAchievements: UserAchievement[] = (() => {
    try {
      return JSON.parse(localStorage.getItem(`keyfury_achievements_${userId}`) || '[]');
    } catch {
      return [];
    }
  })();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('user_achievements')
        .select('*')
        .eq('profile_id', userId);

      if (!error && data && data.length > 0) {
        const remoteList: UserAchievement[] = data.map((d: any) => ({
          achievementId: d.achievement_id,
          progress: d.progress,
          unlocked: d.unlocked,
          unlockedAt: d.unlocked_at
        }));

        const mergedMap = new Map<string, UserAchievement>();
        localAchievements.forEach((a) => mergedMap.set(a.achievementId, a));
        remoteList.forEach((r) => {
          const existing = mergedMap.get(r.achievementId);
          if (!existing) {
            mergedMap.set(r.achievementId, r);
          } else {
            mergedMap.set(r.achievementId, {
              achievementId: r.achievementId,
              progress: Math.max(existing.progress, r.progress),
              unlocked: existing.unlocked || r.unlocked,
              unlockedAt: existing.unlockedAt || r.unlockedAt
            });
          }
        });
        const merged = Array.from(mergedMap.values());
        localStorage.setItem(`keyfury_achievements_${userId}`, JSON.stringify(merged));
        return merged;
      }
    } catch (_e) {
      // Fallback below
    }
  }

  return localAchievements;
}

export async function saveMatchStats(
  userId: string,
  stats: {
    result: 'WIN' | 'LOSS' | 'DRAW';
    wpm: number;
    accuracy: number;
    maxCombo: number;
    finalHealth: number;
    wordsCompleted: number;
    opponentName?: string;
    mode?: string;
    mmrDelta?: number;
    finalMmr?: number;
  }
): Promise<{ newAchievements: Achievement[] }> {
  // 1. Save match item to user local/remote history
  const matchItem: MatchHistoryItem = {
    match_id: `m_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    result: stats.result,
    final_health: stats.finalHealth,
    accepted_wpm: stats.wpm,
    accuracy: stats.accuracy,
    highest_combo: stats.maxCombo,
    words_completed: stats.wordsCompleted,
    joined_at: new Date().toISOString(),
    opponent_name: stats.opponentName || 'Opponent Warrior',
    mode: stats.mode || 'Ranked 1v1',
    mmr_delta: stats.mmrDelta || (stats.result === 'WIN' ? 24 : -16)
  };

  const currentHistory: MatchHistoryItem[] = JSON.parse(localStorage.getItem(`keyfury_history_${userId}`) || '[]');
  
  // ponytail: deduplicate if identical match was recorded within 3 seconds
  if (currentHistory.length > 0) {
    const last = currentHistory[0];
    const timeDiff = Math.abs(Date.now() - new Date(last.joined_at).getTime());
    if (timeDiff < 3000 && last.result === stats.result && last.accepted_wpm === stats.wpm && last.accuracy === stats.accuracy) {
      return { newAchievements: [] };
    }
  }

  currentHistory.unshift(matchItem);
  localStorage.setItem(`keyfury_history_${userId}`, JSON.stringify(currentHistory.slice(0, 50)));

  // Authoritative DB writes to match_players, profiles MMR, and user_achievements are handled server-side via service_role.

  // Update profile metrics locally & remotely for all accounts
  const currentProfile = await getUserProfile(userId);
  const prevMatches = currentProfile?.matchesPlayed || 0;
  const updatedMatches = prevMatches + 1;
  const updatedWins = (currentProfile?.wins || 0) + (stats.result === 'WIN' ? 1 : 0);
  const updatedLosses = (currentProfile?.losses || 0) + (stats.result === 'LOSS' ? 1 : 0);
  const updatedPeak = Math.max(currentProfile?.peakWpm || 0, stats.wpm);
  const updatedAvg = Math.round(
    ((currentProfile?.avgWpm || 0) * prevMatches + stats.wpm) / updatedMatches
  );
  const updatedAcc = Number(
    ((((currentProfile?.accuracy || stats.accuracy) * prevMatches) + stats.accuracy) / updatedMatches).toFixed(1)
  );
  const newMmr = stats.finalMmr !== undefined
    ? Math.max(0, stats.finalMmr)
    : Math.max(0, (currentProfile?.mmr || 1000) + (stats.mmrDelta || (stats.result === 'WIN' ? 24 : -16)));
  const newTier = getRankTier(newMmr);

  const isRegistered = (() => {
    try {
      const localAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
      return localAccounts.some((a: any) => a.id === userId);
    } catch { return false; }
  })();

  const updatedProfile: UserProfile = {
    id: userId,
    displayName: currentProfile?.displayName || localStorage.getItem('keyfury_guest_name') || 'Warrior',
    email: currentProfile?.email,
    avatarUrl: currentProfile?.avatarUrl || localStorage.getItem('keyfury_avatar') || `https://api.dicebear.com/7.x/bottts/svg?seed=${userId}`,
    bio: currentProfile?.bio || '',
    keycapTheme: currentProfile?.keycapTheme || localStorage.getItem('keyfury_theme') || 'cyberpunk',
    accentColor: currentProfile?.accentColor || '#00ffcc',
    selectedCharacter: currentProfile?.selectedCharacter,
    characterId: currentProfile?.characterId,
    matchesPlayed: updatedMatches,
    wins: updatedWins,
    losses: updatedLosses,
    peakWpm: updatedPeak,
    avgWpm: updatedAvg,
    accuracy: updatedAcc,
    mmr: newMmr,
    rankTier: newTier,
    rankDivision: 'I',
    placementRemaining: Math.max(0, 5 - updatedMatches),
    isGuest: isRegistered ? false : (currentProfile?.isGuest ?? true)
  };

  localStorage.setItem(`keyfury_profile_${userId}`, JSON.stringify(updatedProfile));
  localStorage.setItem('keyfury_guest_mmr', String(newMmr));
  if (updatedProfile.isGuest) {
    localStorage.setItem('keyfury_pending_guest_id', userId);
  }

  try {
    const localAccounts = JSON.parse(localStorage.getItem('keyfury_user_accounts') || '[]');
    const accIdx = localAccounts.findIndex((a: any) => a.id === userId);
    if (accIdx >= 0) {
      localAccounts[accIdx] = {
        ...localAccounts[accIdx],
        matchesPlayed: updatedMatches,
        wins: updatedWins,
        losses: updatedLosses,
        avgWpm: updatedAvg,
        peakWpm: updatedPeak,
        accuracy: updatedAcc,
        mmr: newMmr,
        rankTier: newTier
      };
      localStorage.setItem('keyfury_user_accounts', JSON.stringify(localAccounts));
    }
  } catch (_e) {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('keyfury_stats_updated', { detail: updatedProfile }));
  }

  // 2. Evaluate Achievements (strictly once per achievement)
  const currentAchievements: UserAchievement[] = await getUserAchievements(userId);
  const newlyUnlocked: Achievement[] = [];

  const updatedAchievements: UserAchievement[] = DEFAULT_ACHIEVEMENTS.map((ach) => {
    const existing = currentAchievements.find((a) => a.achievementId === ach.id);
    let progress = existing ? existing.progress : 0;
    const isAlreadyUnlocked = existing ? existing.unlocked : false;

    if (isAlreadyUnlocked) {
      return {
        achievementId: ach.id,
        progress: ach.maxProgress,
        unlocked: true,
        unlockedAt: existing?.unlockedAt || new Date().toISOString()
      };
    }

    let newlyEarned = false;
    const userMmr = newMmr;

    // Speed milestones
    if (ach.id === 'warmup' && stats.wpm >= 40) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'speed_demon' && stats.wpm >= 80) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'century_club' && stats.wpm >= 100) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'hyper_typist' && stats.wpm >= 130) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'lightning_strike' && stats.wpm >= 150) { progress = 1; newlyEarned = true; }

    // Accuracy & Skill
    else if (ach.id === 'steady_fingers' && stats.accuracy >= 90) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'sharpshooter' && stats.accuracy >= 98) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'perfectionist' && stats.accuracy >= 100 && stats.result === 'WIN') { progress = 1; newlyEarned = true; }

    // Combo streaks
    else if (ach.id === 'combo_starter' && stats.maxCombo >= 5) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'combo_master' && stats.maxCombo >= 20) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'unbreakable' && stats.maxCombo >= 50) { progress = 1; newlyEarned = true; }

    // Combat & Health
    else if (ach.id === 'first_blood') { progress = 1; newlyEarned = true; }
    else if (ach.id === 'first_victory' && stats.result === 'WIN') { progress = 1; newlyEarned = true; }
    else if (ach.id === 'clean_fight' && stats.result === 'WIN' && stats.finalHealth >= 90) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'comeback_kid' && stats.result === 'WIN' && stats.finalHealth <= 25 && stats.finalHealth > 0) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'bot_slayer' && stats.result === 'WIN' && stats.opponentName?.toLowerCase().includes('bot')) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'bot_master' && stats.result === 'WIN' && (stats.opponentName?.toLowerCase().includes('pro') || stats.opponentName?.toLowerCase().includes('adaptive'))) { progress = 1; newlyEarned = true; }

    // Cumulative Match Wins & Words
    else if (ach.id === 'veteran_warrior') {
      progress = Math.min(10, (existing?.progress || 0) + (stats.result === 'WIN' ? 1 : 0));
      if (progress >= 10) newlyEarned = true;
    }
    else if (ach.id === 'keyboard_god') {
      progress = Math.min(25, (existing?.progress || 0) + (stats.result === 'WIN' ? 1 : 0));
      if (progress >= 25) newlyEarned = true;
    }
    else if (ach.id === 'legendary_warrior') {
      progress = Math.min(100, (existing?.progress || 0) + (stats.result === 'WIN' ? 1 : 0));
      if (progress >= 100) newlyEarned = true;
    }
    else if (ach.id === 'marathon_runner') {
      progress = Math.min(500, (existing?.progress || 0) + (stats.wordsCompleted || 0));
      if (progress >= 500) newlyEarned = true;
    }
    else if (ach.id === 'wordsmith_master') {
      progress = Math.min(2500, (existing?.progress || 0) + (stats.wordsCompleted || 0));
      if (progress >= 2500) newlyEarned = true;
    }

    // Competitive Rank Tiers & MMR
    else if (ach.id === 'silver_warrior' && userMmr >= 1200) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'gold_champion' && userMmr >= 1600) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'platinum_elite' && userMmr >= 2000) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'diamond_ascendant' && userMmr >= 2400) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'master_realm' && userMmr >= 2800) { progress = 1; newlyEarned = true; }
    else if (ach.id === 'grandmaster_god' && userMmr >= 3200) { progress = 1; newlyEarned = true; }

    if (newlyEarned) {
      newlyUnlocked.push(ach);
    }

    return {
      achievementId: ach.id,
      progress: newlyEarned ? ach.maxProgress : progress,
      unlocked: newlyEarned,
      unlockedAt: newlyEarned ? new Date().toISOString() : undefined
    };
  });

  localStorage.setItem(`keyfury_achievements_${userId}`, JSON.stringify(updatedAchievements));

  // Persist achievements to Supabase for signed-in (non-anonymous) users via Cloudflare Worker
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token && session.user?.id === userId && !(session.user as any).is_anonymous) {
        void fetch(`${getGameServerHttpBase()}/api/sync-achievements`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`
          },
          body: JSON.stringify({ achievements: updatedAchievements })
        }).catch(() => {});
      }
    } catch (_e) {}
  }

  return { newAchievements: newlyUnlocked };
}

