import { RANK_TIER_THRESHOLDS } from './ranking.js';

export type AchievementCategory = 'combat' | 'speed' | 'ranked' | 'skill';

export const ACHIEVEMENT_IDS = [
  'first_blood',
  'first_victory',
  'warmup',
  'steady_fingers',
  'combo_starter',
  'clean_fight',
  'bot_slayer',
  'speed_demon',
  'century_club',
  'combo_master',
  'sharpshooter',
  'veteran_warrior',
  'silver_warrior',
  'gold_champion',
  'marathon_runner',
  'comeback_kid',
  'bot_master',
  'hyper_typist',
  'lightning_strike',
  'perfectionist',
  'unbreakable',
  'platinum_elite',
  'diamond_ascendant',
  'master_realm',
  'grandmaster_god',
  'keyboard_god',
  'legendary_warrior',
  'wordsmith_master'
] as const;

export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  icon: string;
  category: AchievementCategory;
  maxProgress: number;
  rewardXp: number;
  rankedOnly?: boolean;
}

export const ACHIEVEMENT_THRESHOLDS = {
  WARMUP_WPM: 40,
  SPEED_DEMON_WPM: 80,
  CENTURY_CLUB_WPM: 100,
  HYPER_TYPIST_WPM: 130,
  LIGHTNING_STRIKE_WPM: 150,
  STEADY_FINGERS_ACCURACY: 90,
  SHARPSHOOTER_ACCURACY: 98,
  PERFECTIONIST_ACCURACY: 100,
  COMBO_STARTER: 5,
  COMBO_MASTER: 20,
  UNBREAKABLE_COMBO: 50,
  CLEAN_FIGHT_MIN_HP: 180, // 90% of 200 starting HP
  COMEBACK_KID_MAX_HP: 50, // 25% of 200 starting HP
  VETERAN_WARRIOR_WINS: 10,
  KEYBOARD_GOD_WINS: 25,
  LEGENDARY_WARRIOR_WINS: 100,
  MARATHON_RUNNER_WORDS: 500,
  WORDSMITH_MASTER_WORDS: 2500,
  SILVER_MMR: RANK_TIER_THRESHOLDS.Silver.min,
  GOLD_MMR: RANK_TIER_THRESHOLDS.Gold.min,
  PLATINUM_MMR: RANK_TIER_THRESHOLDS.Platinum.min,
  DIAMOND_MMR: RANK_TIER_THRESHOLDS.Diamond.min,
  MASTER_MMR: RANK_TIER_THRESHOLDS.Master.min,
  GRANDMASTER_MMR: RANK_TIER_THRESHOLDS.Grandmaster.min
} as const;

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  // --- Beginner Tier (Easy & Onboarding) ---
  { id: 'first_blood', title: 'First Blood', description: 'Complete your first 1v1 typing duel.', icon: '🥊', category: 'combat', maxProgress: 1, rewardXp: 50 },
  { id: 'first_victory', title: 'First Victory', description: 'Win your first Ranked or Quick Duel match.', icon: '🏆', category: 'ranked', maxProgress: 1, rewardXp: 100 },
  { id: 'warmup', title: 'Warmup Specialist', description: 'Reach 40+ WPM in a live match.', icon: '⚡', category: 'speed', maxProgress: 1, rewardXp: 50 },
  { id: 'steady_fingers', title: 'Steady Fingers', description: 'Complete a match with 90%+ typing accuracy.', icon: '🎯', category: 'skill', maxProgress: 1, rewardXp: 50 },
  { id: 'combo_starter', title: 'Combo Starter', description: 'Achieve a 5x combo streak in live combat.', icon: '🔥', category: 'combat', maxProgress: 1, rewardXp: 50 },
  { id: 'clean_fight', title: 'Flawless Victory', description: 'Win a match with 90%+ final health remaining (180+ HP).', icon: '🛡️', category: 'combat', maxProgress: 1, rewardXp: 100 },
  { id: 'bot_slayer', title: 'Bot Crusher', description: 'Defeat an AI Bot opponent in practice mode.', icon: '🤖', category: 'combat', maxProgress: 1, rewardXp: 75 },

  // --- Intermediate Tier (Medium Challenge) ---
  { id: 'speed_demon', title: 'Speed Demon', description: 'Reach 80+ WPM in a live match.', icon: '⚡', category: 'speed', maxProgress: 1, rewardXp: 100 },
  { id: 'century_club', title: 'Century Club', description: 'Reach 100+ WPM in a live match.', icon: '💯', category: 'speed', maxProgress: 1, rewardXp: 150 },
  { id: 'combo_master', title: 'Combo Master', description: 'Achieve a 20x combo streak in live combat.', icon: '🔥', category: 'combat', maxProgress: 1, rewardXp: 150 },
  { id: 'sharpshooter', title: 'Sharpshooter', description: 'Complete a match with 98%+ typing accuracy.', icon: '🎯', category: 'skill', maxProgress: 1, rewardXp: 150 },
  { id: 'veteran_warrior', title: 'Veteran Warrior', description: 'Win 10 Ranked 1v1 matches.', icon: '🥇', category: 'ranked', maxProgress: ACHIEVEMENT_THRESHOLDS.VETERAN_WARRIOR_WINS, rewardXp: 300, rankedOnly: true },
  { id: 'silver_warrior', title: 'Silver Gladiator', description: 'Reach 1200+ MMR rating (Silver Tier).', icon: '⚔️', category: 'ranked', maxProgress: 1, rewardXp: 200 },
  { id: 'gold_champion', title: 'Gold Champion', description: 'Reach 1600+ MMR rating (Gold Tier).', icon: '🎖️', category: 'ranked', maxProgress: 1, rewardXp: 300 },
  { id: 'marathon_runner', title: 'Marathon Typist', description: 'Type 500 total words across all matches.', icon: '🏃', category: 'skill', maxProgress: ACHIEVEMENT_THRESHOLDS.MARATHON_RUNNER_WORDS, rewardXp: 250 },
  { id: 'comeback_kid', title: 'Comeback Kid', description: 'Win a match after dropping to 25% health or below (50 HP or less).', icon: '💖', category: 'combat', maxProgress: 1, rewardXp: 200 },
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
  { id: 'keyboard_god', title: 'Keyboard God', description: 'Win 25 Ranked 1v1 matches.', icon: '👑', category: 'ranked', maxProgress: ACHIEVEMENT_THRESHOLDS.KEYBOARD_GOD_WINS, rewardXp: 500, rankedOnly: true },
  { id: 'legendary_warrior', title: 'Legendary Century', description: 'Win 100 Ranked 1v1 matches.', icon: '⚔️', category: 'ranked', maxProgress: ACHIEVEMENT_THRESHOLDS.LEGENDARY_WARRIOR_WINS, rewardXp: 1500, rankedOnly: true },
  { id: 'wordsmith_master', title: 'Word Titan', description: 'Type 2,500 total words across all matches.', icon: '📚', category: 'skill', maxProgress: ACHIEVEMENT_THRESHOLDS.WORDSMITH_MASTER_WORDS, rewardXp: 800 }
] as const;

export const ACHIEVEMENT_MAX_PROGRESS: Record<AchievementId, number> = Object.fromEntries(
  ACHIEVEMENT_DEFINITIONS.map((def) => [def.id, def.maxProgress])
) as Record<AchievementId, number>;

const ACHIEVEMENT_BY_ID = new Map<string, AchievementDefinition>(
  ACHIEVEMENT_DEFINITIONS.map((def) => [def.id, def])
);

export function getAchievementDefinition(id: string): AchievementDefinition | undefined {
  return ACHIEVEMENT_BY_ID.get(id);
}

export interface MatchAchievementInput {
  result: 'win' | 'loss' | 'draw';
  wpm: number;
  accuracy: number;
  highestCombo: number;
  finalHealth: number;
  wordsCompleted: number;
  newMmr: number;
  isRanked?: boolean;
  isBotMatch?: boolean;
  botDifficulty?: string;
}

export interface ExistingAchievementProgress {
  achievement_id: string;
  progress: number;
  unlocked: boolean;
  unlocked_at?: string | null;
}

export interface AchievementUpsertRow {
  profile_id: string;
  achievement_id: string;
  progress: number;
  unlocked: boolean;
  unlocked_at: string | null;
}

export interface ClientAchievementProgress {
  achievementId: string;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

function evaluateSingleAchievement(
  def: AchievementDefinition,
  stats: MatchAchievementInput,
  prevProgress: number
): { progress: number; unlocked: boolean } {
  const isWin = stats.result === 'win';
  const isRankedWin = isWin && Boolean(stats.isRanked) && !stats.isBotMatch;
  const safePrevProgress = Number.isFinite(prevProgress) ? Math.max(0, Math.floor(prevProgress)) : 0;
  const safeWordsCompleted = Number.isFinite(stats.wordsCompleted) ? Math.max(0, Math.floor(stats.wordsCompleted)) : 0;
  const normalizedBotDifficulty = typeof stats.botDifficulty === 'string' ? stats.botDifficulty.toLowerCase() : '';
  let progress = safePrevProgress;
  let unlocked = false;

  switch (def.id) {
    case 'first_blood':
      progress = 1;
      unlocked = true;
      break;
    case 'first_victory':
      if (isWin) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'warmup':
      if (stats.wpm >= ACHIEVEMENT_THRESHOLDS.WARMUP_WPM) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'speed_demon':
      if (stats.wpm >= ACHIEVEMENT_THRESHOLDS.SPEED_DEMON_WPM) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'century_club':
      if (stats.wpm >= ACHIEVEMENT_THRESHOLDS.CENTURY_CLUB_WPM) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'hyper_typist':
      if (stats.wpm >= ACHIEVEMENT_THRESHOLDS.HYPER_TYPIST_WPM) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'lightning_strike':
      if (stats.wpm >= ACHIEVEMENT_THRESHOLDS.LIGHTNING_STRIKE_WPM) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'steady_fingers':
      if (safeWordsCompleted > 0 && stats.wpm > 0 && stats.accuracy >= ACHIEVEMENT_THRESHOLDS.STEADY_FINGERS_ACCURACY) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'sharpshooter':
      if (safeWordsCompleted > 0 && stats.wpm > 0 && stats.accuracy >= ACHIEVEMENT_THRESHOLDS.SHARPSHOOTER_ACCURACY) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'perfectionist':
      if (stats.accuracy >= ACHIEVEMENT_THRESHOLDS.PERFECTIONIST_ACCURACY && isWin) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'combo_starter':
      if (stats.highestCombo >= ACHIEVEMENT_THRESHOLDS.COMBO_STARTER) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'combo_master':
      if (stats.highestCombo >= ACHIEVEMENT_THRESHOLDS.COMBO_MASTER) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'unbreakable':
      if (stats.highestCombo >= ACHIEVEMENT_THRESHOLDS.UNBREAKABLE_COMBO) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'clean_fight':
      if (isWin && stats.finalHealth >= ACHIEVEMENT_THRESHOLDS.CLEAN_FIGHT_MIN_HP) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'comeback_kid':
      if (isWin && stats.finalHealth <= ACHIEVEMENT_THRESHOLDS.COMEBACK_KID_MAX_HP && stats.finalHealth > 0) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'bot_slayer':
      if (isWin && stats.isBotMatch) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'bot_master':
      if (isWin && stats.isBotMatch && (normalizedBotDifficulty === 'pro' || normalizedBotDifficulty === 'adaptive')) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'veteran_warrior':
    case 'keyboard_god':
    case 'legendary_warrior':
      if (isRankedWin) {
        progress = Math.min(def.maxProgress, progress + 1);
        unlocked = progress >= def.maxProgress;
      }
      break;
    case 'marathon_runner':
    case 'wordsmith_master':
      if (safeWordsCompleted > 0) {
        progress = Math.min(def.maxProgress, progress + safeWordsCompleted);
        unlocked = progress >= def.maxProgress;
      }
      break;
    case 'silver_warrior':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.SILVER_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'gold_champion':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.GOLD_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'platinum_elite':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.PLATINUM_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'diamond_ascendant':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.DIAMOND_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'master_realm':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.MASTER_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
    case 'grandmaster_god':
      if (stats.newMmr >= ACHIEVEMENT_THRESHOLDS.GRANDMASTER_MMR) {
        progress = 1;
        unlocked = true;
      }
      break;
  }

  return {
    progress: unlocked ? def.maxProgress : progress,
    unlocked
  };
}

/**
 * Server-authoritative achievement progression calculator (returns only changed rows for DB upsert).
 */
export function computeMatchAchievementUpdates(
  profileId: string,
  stats: MatchAchievementInput,
  existingRows: ExistingAchievementProgress[],
  nowIso: string = new Date().toISOString()
): AchievementUpsertRow[] {
  const existingMap = new Map(existingRows.map((r) => [r.achievement_id, r]));
  const updates: AchievementUpsertRow[] = [];

  for (const def of ACHIEVEMENT_DEFINITIONS) {
    const prev = existingMap.get(def.id);
    if (prev?.unlocked) continue;

    const prevProgress = prev?.progress ?? 0;
    const { progress, unlocked } = evaluateSingleAchievement(def, stats, prevProgress);

    if (unlocked || progress !== prevProgress) {
      updates.push({
        profile_id: profileId,
        achievement_id: def.id,
        progress,
        unlocked,
        unlocked_at: unlocked ? nowIso : null
      });
    }
  }

  return updates;
}

/**
 * Full-roster achievement evaluator for client/localStorage state (returns all 28 entries + newly unlocked).
 */
export function evaluateMatchAchievements(
  stats: MatchAchievementInput,
  existingRows: ClientAchievementProgress[],
  nowIso: string = new Date().toISOString()
): { updatedAchievements: ClientAchievementProgress[]; newlyUnlocked: AchievementDefinition[] } {
  const existingMap = new Map(existingRows.map((r) => [r.achievementId, r]));
  const newlyUnlocked: AchievementDefinition[] = [];

  const updatedAchievements: ClientAchievementProgress[] = ACHIEVEMENT_DEFINITIONS.map((def) => {
    const existing = existingMap.get(def.id);
    if (existing?.unlocked) {
      return {
        achievementId: def.id,
        progress: def.maxProgress,
        unlocked: true,
        unlockedAt: existing.unlockedAt || nowIso
      };
    }

    const prevProgress = existing?.progress ?? 0;
    const { progress, unlocked } = evaluateSingleAchievement(def, stats, prevProgress);

    if (unlocked) {
      newlyUnlocked.push(def);
    }

    return {
      achievementId: def.id,
      progress,
      unlocked,
      unlockedAt: unlocked ? nowIso : undefined
    };
  });

  return { updatedAchievements, newlyUnlocked };
}
