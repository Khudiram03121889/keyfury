export interface MatchAchievementInput {
  result: 'win' | 'loss' | 'draw';
  wpm: number;
  accuracy: number;
  highestCombo: number;
  finalHealth: number;
  wordsCompleted: number;
  newMmr: number;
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

const ACHIEVEMENT_MAX_PROGRESS: Record<string, number> = {
  first_blood: 1,
  first_victory: 1,
  warmup: 1,
  steady_fingers: 1,
  combo_starter: 1,
  clean_fight: 1,
  bot_slayer: 1,
  speed_demon: 1,
  century_club: 1,
  combo_master: 1,
  sharpshooter: 1,
  veteran_warrior: 10,
  silver_warrior: 1,
  gold_champion: 1,
  marathon_runner: 500,
  comeback_kid: 1,
  bot_master: 1,
  hyper_typist: 1,
  lightning_strike: 1,
  perfectionist: 1,
  unbreakable: 1,
  platinum_elite: 1,
  diamond_ascendant: 1,
  master_realm: 1,
  grandmaster_god: 1,
  keyboard_god: 25,
  legendary_warrior: 100,
  wordsmith_master: 2500
};

/**
 * Server-authoritative achievement progression calculator.
 */
export function computeMatchAchievementUpdates(
  profileId: string,
  stats: MatchAchievementInput,
  existingRows: ExistingAchievementProgress[],
  nowIso: string = new Date().toISOString()
): AchievementUpsertRow[] {
  const existingMap = new Map(existingRows.map((r) => [r.achievement_id, r]));
  const isWin = stats.result === 'win';
  const updates: AchievementUpsertRow[] = [];

  for (const [id, maxProgress] of Object.entries(ACHIEVEMENT_MAX_PROGRESS)) {
    const prev = existingMap.get(id);
    if (prev?.unlocked) continue;

    let progress = prev?.progress ?? 0;
    let unlocked = false;

    if (id === 'first_blood') { progress = 1; unlocked = true; }
    else if (id === 'first_victory' && isWin) { progress = 1; unlocked = true; }
    else if (id === 'warmup' && stats.wpm >= 40) { progress = 1; unlocked = true; }
    else if (id === 'speed_demon' && stats.wpm >= 80) { progress = 1; unlocked = true; }
    else if (id === 'century_club' && stats.wpm >= 100) { progress = 1; unlocked = true; }
    else if (id === 'hyper_typist' && stats.wpm >= 130) { progress = 1; unlocked = true; }
    else if (id === 'lightning_strike' && stats.wpm >= 150) { progress = 1; unlocked = true; }
    else if (id === 'steady_fingers' && stats.accuracy >= 90) { progress = 1; unlocked = true; }
    else if (id === 'sharpshooter' && stats.accuracy >= 98) { progress = 1; unlocked = true; }
    else if (id === 'perfectionist' && stats.accuracy >= 100 && isWin) { progress = 1; unlocked = true; }
    else if (id === 'combo_starter' && stats.highestCombo >= 5) { progress = 1; unlocked = true; }
    else if (id === 'combo_master' && stats.highestCombo >= 20) { progress = 1; unlocked = true; }
    else if (id === 'unbreakable' && stats.highestCombo >= 50) { progress = 1; unlocked = true; }
    else if (id === 'clean_fight' && isWin && stats.finalHealth >= 180) { progress = 1; unlocked = true; }
    else if (id === 'comeback_kid' && isWin && stats.finalHealth <= 50 && stats.finalHealth > 0) { progress = 1; unlocked = true; }
    else if (id === 'bot_slayer' && isWin && stats.isBotMatch) { progress = 1; unlocked = true; }
    else if (id === 'bot_master' && isWin && stats.isBotMatch && (stats.botDifficulty === 'pro' || stats.botDifficulty === 'adaptive')) {
      progress = 1; unlocked = true;
    }
    else if (id === 'veteran_warrior' || id === 'keyboard_god' || id === 'legendary_warrior') {
      if (isWin) {
        progress = Math.min(maxProgress, progress + 1);
        unlocked = progress >= maxProgress;
      }
    }
    else if (id === 'marathon_runner' || id === 'wordsmith_master') {
      if (stats.wordsCompleted > 0) {
        progress = Math.min(maxProgress, progress + stats.wordsCompleted);
        unlocked = progress >= maxProgress;
      }
    }
    else if (id === 'silver_warrior' && stats.newMmr >= 1200) { progress = 1; unlocked = true; }
    else if (id === 'gold_champion' && stats.newMmr >= 1600) { progress = 1; unlocked = true; }
    else if (id === 'platinum_elite' && stats.newMmr >= 2000) { progress = 1; unlocked = true; }
    else if (id === 'diamond_ascendant' && stats.newMmr >= 2400) { progress = 1; unlocked = true; }
    else if (id === 'master_realm' && stats.newMmr >= 2800) { progress = 1; unlocked = true; }
    else if (id === 'grandmaster_god' && stats.newMmr >= 3200) { progress = 1; unlocked = true; }

    if (unlocked || progress !== (prev?.progress ?? 0)) {
      updates.push({
        profile_id: profileId,
        achievement_id: id,
        progress: unlocked ? maxProgress : progress,
        unlocked,
        unlocked_at: unlocked ? nowIso : null
      });
    }
  }

  return updates;
}
