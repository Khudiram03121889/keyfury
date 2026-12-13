import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_DEFINITIONS,
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_MAX_PROGRESS,
  ACHIEVEMENT_THRESHOLDS,
  DEFAULT_STARTING_MMR,
  MATCH_RULES,
  PLACEMENT_MATCH_COUNT,
  RANK_TIER_THRESHOLDS,
  calculateElo,
  computeMatchAchievementUpdates,
  evaluateMatchAchievements,
  getAchievementDefinition,
  getPlacementRemaining,
  getRankTier,
  getRankTierAndDivision,
  getRankTierBounds,
  isPlacementMatch
} from '../src/index.js';

describe('Achievements Single Source of Truth', () => {
  it('defines exactly 28 unique achievements with valid metadata', () => {
    expect(ACHIEVEMENT_DEFINITIONS).toHaveLength(28);
    expect(ACHIEVEMENT_IDS).toHaveLength(28);

    const uniqueIds = new Set(ACHIEVEMENT_DEFINITIONS.map((d) => d.id));
    expect(uniqueIds.size).toBe(28);

    for (const def of ACHIEVEMENT_DEFINITIONS) {
      expect(ACHIEVEMENT_MAX_PROGRESS[def.id]).toBe(def.maxProgress);
      expect(getAchievementDefinition(def.id)).toEqual(def);
      expect(def.maxProgress).toBeGreaterThan(0);
      expect(def.rewardXp).toBeGreaterThan(0);
    }
  });

  it('uses 200 HP scale for clean_fight (180+) and comeback_kid (1..50)', () => {
    expect(MATCH_RULES.STARTING_HEALTH).toBe(200);
    expect(ACHIEVEMENT_THRESHOLDS.CLEAN_FIGHT_MIN_HP).toBe(180);
    expect(ACHIEVEMENT_THRESHOLDS.COMEBACK_KID_MAX_HP).toBe(50);

    // 90 HP is NOT clean_fight on 200 HP scale
    const at90Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 90,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at90Hp.some((r) => r.achievement_id === 'clean_fight')).toBe(false);

    // 179 HP is NOT clean_fight
    const at179Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 179,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at179Hp.some((r) => r.achievement_id === 'clean_fight')).toBe(false);

    // 180 HP unlocks clean_fight
    const at180Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 180,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at180Hp.find((r) => r.achievement_id === 'clean_fight')?.unlocked).toBe(true);

    // 50 HP unlocks comeback_kid, 51 HP and 0 HP do not
    const at50Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 50,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at50Hp.find((r) => r.achievement_id === 'comeback_kid')?.unlocked).toBe(true);

    const at51Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 51,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at51Hp.some((r) => r.achievement_id === 'comeback_kid')).toBe(false);

    const at0Hp = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 50,
      accuracy: 95,
      highestCombo: 5,
      finalHealth: 0,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at0Hp.some((r) => r.achievement_id === 'comeback_kid')).toBe(false);
  });

  it('enforces WPM thresholds (80 for speed_demon, 100 for century_club)', () => {
    const at79 = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 79,
      accuracy: 90,
      highestCombo: 3,
      finalHealth: 100,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at79.some((r) => r.achievement_id === 'speed_demon')).toBe(false);

    const at80 = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 80,
      accuracy: 90,
      highestCombo: 3,
      finalHealth: 100,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at80.find((r) => r.achievement_id === 'speed_demon')?.unlocked).toBe(true);
    expect(at80.some((r) => r.achievement_id === 'century_club')).toBe(false);

    const at100 = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 100,
      accuracy: 90,
      highestCombo: 3,
      finalHealth: 100,
      wordsCompleted: 20,
      newMmr: 1000
    }, []);
    expect(at100.find((r) => r.achievement_id === 'century_club')?.unlocked).toBe(true);
  });

  it('restricts ranked-only win achievements to ranked non-bot matches', () => {
    // Bot match win should NOT increment veteran_warrior, keyboard_god, legendary_warrior
    const botWin = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 90,
      accuracy: 95,
      highestCombo: 10,
      finalHealth: 150,
      wordsCompleted: 30,
      newMmr: 1000,
      isRanked: false,
      isBotMatch: true,
      botDifficulty: 'pro'
    }, []);
    expect(botWin.some((r) => r.achievement_id === 'veteran_warrior')).toBe(false);
    expect(botWin.some((r) => r.achievement_id === 'keyboard_god')).toBe(false);
    expect(botWin.some((r) => r.achievement_id === 'legendary_warrior')).toBe(false);
    // All-mode & bot achievements still unlock
    expect(botWin.find((r) => r.achievement_id === 'first_victory')?.unlocked).toBe(true);
    expect(botWin.find((r) => r.achievement_id === 'bot_slayer')?.unlocked).toBe(true);
    expect(botWin.find((r) => r.achievement_id === 'bot_master')?.unlocked).toBe(true);

    // Even if isRanked=true is passed alongside isBotMatch=true, bot match must not count
    const botWithRankedFlag = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 90,
      accuracy: 95,
      highestCombo: 10,
      finalHealth: 150,
      wordsCompleted: 30,
      newMmr: 1000,
      isRanked: true,
      isBotMatch: true
    }, []);
    expect(botWithRankedFlag.some((r) => r.achievement_id === 'veteran_warrior')).toBe(false);

    // True ranked 1v1 win increments ranked-only win counters
    const rankedWin = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 90,
      accuracy: 95,
      highestCombo: 10,
      finalHealth: 150,
      wordsCompleted: 30,
      newMmr: 1200,
      isRanked: true,
      isBotMatch: false
    }, []);
    expect(rankedWin.find((r) => r.achievement_id === 'veteran_warrior')?.progress).toBe(1);
    expect(rankedWin.find((r) => r.achievement_id === 'keyboard_god')?.progress).toBe(1);
    expect(rankedWin.find((r) => r.achievement_id === 'legendary_warrior')?.progress).toBe(1);
  });

  it('evaluateMatchAchievements returns all 28 entries and deduplicates unlocked achievements', () => {
    const first = evaluateMatchAchievements({
      result: 'win',
      wpm: 85,
      accuracy: 95,
      highestCombo: 10,
      finalHealth: 185,
      wordsCompleted: 30,
      newMmr: 1000,
      isRanked: true
    }, []);

    expect(first.updatedAchievements).toHaveLength(28);
    const firstIds = first.newlyUnlocked.map((a) => a.id);
    expect(firstIds).toContain('first_blood');
    expect(firstIds).toContain('speed_demon');
    expect(firstIds).toContain('clean_fight');

    const second = evaluateMatchAchievements({
      result: 'win',
      wpm: 85,
      accuracy: 95,
      highestCombo: 10,
      finalHealth: 185,
      wordsCompleted: 30,
      newMmr: 1000,
      isRanked: true
    }, first.updatedAchievements);

    expect(second.newlyUnlocked).toHaveLength(0);
  });
});

describe('Ranking & Placement Single Source of Truth', () => {
  it('enforces 10 placement matches', () => {
    expect(PLACEMENT_MATCH_COUNT).toBe(10);
    expect(getPlacementRemaining(0)).toBe(10);
    expect(getPlacementRemaining(5)).toBe(5);
    expect(getPlacementRemaining(9)).toBe(1);
    expect(getPlacementRemaining(10)).toBe(0);
    expect(getPlacementRemaining(25)).toBe(0);
    expect(getPlacementRemaining(-3)).toBe(10);
    expect(getPlacementRemaining(Number.NaN)).toBe(10);

    expect(isPlacementMatch(0)).toBe(true);
    expect(isPlacementMatch(9)).toBe(true);
    expect(isPlacementMatch(10)).toBe(false);
  });

  it('maps MMR to rank tiers with 0 starting MMR and 200 MMR gap per tier', () => {
    expect(DEFAULT_STARTING_MMR).toBe(0);
    expect(RANK_TIER_THRESHOLDS.Bronze).toEqual({ min: 0, max: 199 });
    expect(RANK_TIER_THRESHOLDS.Silver).toEqual({ min: 200, max: 399 });
    expect(RANK_TIER_THRESHOLDS.Gold).toEqual({ min: 400, max: 599 });
    expect(RANK_TIER_THRESHOLDS.Platinum).toEqual({ min: 600, max: 799 });
    expect(RANK_TIER_THRESHOLDS.Diamond).toEqual({ min: 800, max: 999 });
    expect(RANK_TIER_THRESHOLDS.Master).toEqual({ min: 1000, max: 1199 });
    expect(RANK_TIER_THRESHOLDS.Grandmaster).toEqual({ min: 1200, max: null });

    expect(getRankTier(-50)).toBe('Bronze');
    expect(getRankTier(0)).toBe('Bronze');
    expect(getRankTier(199)).toBe('Bronze');
    expect(getRankTier(200)).toBe('Silver');
    expect(getRankTier(399)).toBe('Silver');
    expect(getRankTier(400)).toBe('Gold');
    expect(getRankTier(599)).toBe('Gold');
    expect(getRankTier(600)).toBe('Platinum');
    expect(getRankTier(799)).toBe('Platinum');
    expect(getRankTier(800)).toBe('Diamond');
    expect(getRankTier(999)).toBe('Diamond');
    expect(getRankTier(1000)).toBe('Master');
    expect(getRankTier(1199)).toBe('Master');
    expect(getRankTier(1200)).toBe('Grandmaster');
    expect(getRankTier(Number.NaN)).toBe('Bronze');

    expect(getRankTierAndDivision(0)).toEqual({ tier: 'Bronze', division: 'III' });
    expect(getRankTierAndDivision(66)).toEqual({ tier: 'Bronze', division: 'III' });
    expect(getRankTierAndDivision(67)).toEqual({ tier: 'Bronze', division: 'II' });
    expect(getRankTierAndDivision(133)).toEqual({ tier: 'Bronze', division: 'II' });
    expect(getRankTierAndDivision(134)).toEqual({ tier: 'Bronze', division: 'I' });
    expect(getRankTierAndDivision(199)).toEqual({ tier: 'Bronze', division: 'I' });
    expect(getRankTierAndDivision(200)).toEqual({ tier: 'Silver', division: 'III' });
    expect(getRankTierAndDivision(399)).toEqual({ tier: 'Silver', division: 'I' });
    expect(getRankTierAndDivision(400)).toEqual({ tier: 'Gold', division: 'III' });
    expect(getRankTierAndDivision(600)).toEqual({ tier: 'Platinum', division: 'III' });
    expect(getRankTierAndDivision(799)).toEqual({ tier: 'Platinum', division: 'I' });
    expect(getRankTierAndDivision(800)).toEqual({ tier: 'Diamond', division: 'III' });
    expect(getRankTierAndDivision(1000)).toEqual({ tier: 'Master', division: 'III' });
    expect(getRankTierAndDivision(1067)).toEqual({ tier: 'Master', division: 'II' });
    expect(getRankTierAndDivision(1134)).toEqual({ tier: 'Master', division: 'I' });
    expect(getRankTierAndDivision(1199)).toEqual({ tier: 'Master', division: 'I' });
    expect(getRankTierAndDivision(1200)).toEqual({ tier: 'Grandmaster', division: 'I' });

    expect(getRankTierBounds(0)).toEqual({ min: 0, max: 200, nextTier: 'Silver' });
    expect(getRankTierBounds(250)).toEqual({ min: 200, max: 400, nextTier: 'Gold' });
    expect(getRankTierBounds(450)).toEqual({ min: 400, max: 600, nextTier: 'Platinum' });
    expect(getRankTierBounds(650)).toEqual({ min: 600, max: 800, nextTier: 'Diamond' });
    expect(getRankTierBounds(850)).toEqual({ min: 800, max: 1000, nextTier: 'Master' });
    expect(getRankTierBounds(1050)).toEqual({ min: 1000, max: 1200, nextTier: 'Grandmaster' });
    expect(getRankTierBounds(1250)).toEqual({ min: 1200, max: 1400, nextTier: null });
  });

  it('calculates Elo with placement K=64, standard K=32, and floors at 0 MMR', () => {
    const placementElo = calculateElo(1000, 1000, 1, true);
    expect(placementElo.kFactor).toBe(64);
    expect(placementElo.deltaA).toBe(32);
    expect(placementElo.deltaB).toBe(-32);

    const standardElo = calculateElo(1000, 1000, 1, false);
    expect(standardElo.kFactor).toBe(32);
    expect(standardElo.deltaA).toBe(16);
    expect(standardElo.deltaB).toBe(-16);

    // Losing at 0 MMR floors at 0 and never goes negative
    const floorAtZero = calculateElo(0, 0, 1, false);
    expect(floorAtZero.newRatingA).toBe(16);
    expect(floorAtZero.newRatingB).toBe(0);
    expect(floorAtZero.deltaA).toBe(16);
    expect(floorAtZero.deltaB).toBe(0);
    expect(floorAtZero.loserRating).toBe(0);
    expect(floorAtZero.loserDelta).toBe(0);

    // Losing from low MMR clamps to 0
    const clampToZero = calculateElo(10, 10, 0, false);
    expect(clampToZero.newRatingA).toBe(0);
    expect(clampToZero.deltaA).toBe(-10);

    const sanitizedElo = calculateElo(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, false);
    expect(Number.isFinite(sanitizedElo.newRatingA)).toBe(true);
    expect(Number.isFinite(sanitizedElo.newRatingB)).toBe(true);
    expect(sanitizedElo.newRatingA).toBeGreaterThanOrEqual(0);
    expect(sanitizedElo.newRatingB).toBeGreaterThanOrEqual(0);
    expect(sanitizedElo.deltaA).toBe(0);

    expect(getAchievementDefinition('diamond_ascendant')?.description).toBe('Reach 800+ MMR (Diamond Tier).');
  });

  it('handles case-insensitive botDifficulty and non-finite/negative progress safely', () => {
    const botWinUpper = computeMatchAchievementUpdates('p1', {
      result: 'win',
      wpm: 60,
      accuracy: 92,
      highestCombo: 8,
      finalHealth: 120,
      wordsCompleted: -5,
      newMmr: 1000,
      isBotMatch: true,
      botDifficulty: 'Pro'
    }, [{ achievement_id: 'marathon_runner', progress: -10, unlocked: false }]);

    expect(botWinUpper.find((r) => r.achievement_id === 'bot_master')?.unlocked).toBe(true);
    const marathon = botWinUpper.find((r) => r.achievement_id === 'marathon_runner');
    expect(marathon?.progress).toBe(0);
  });

  it('does not unlock steady_fingers or sharpshooter when wordsCompleted or wpm is 0 despite 100% accuracy', () => {
    const zeroMatch = computeMatchAchievementUpdates('p1', {
      result: 'loss',
      wpm: 0,
      accuracy: 100,
      highestCombo: 0,
      finalHealth: 0,
      wordsCompleted: 0,
      newMmr: 1000
    }, []);
    expect(zeroMatch.some((r) => r.achievement_id === 'steady_fingers')).toBe(false);
    expect(zeroMatch.some((r) => r.achievement_id === 'sharpshooter')).toBe(false);

    const zeroWords = evaluateMatchAchievements({
      result: 'loss',
      wpm: 45,
      accuracy: 100,
      highestCombo: 0,
      finalHealth: 0,
      wordsCompleted: 0,
      newMmr: 1000
    }, []);
    expect(zeroWords.newlyUnlocked.some((a) => a.id === 'steady_fingers' || a.id === 'sharpshooter')).toBe(false);

    const validMatch = evaluateMatchAchievements({
      result: 'win',
      wpm: 45,
      accuracy: 98,
      highestCombo: 5,
      finalHealth: 150,
      wordsCompleted: 12,
      newMmr: 1000
    }, []);
    expect(validMatch.newlyUnlocked.some((a) => a.id === 'steady_fingers')).toBe(true);
    expect(validMatch.newlyUnlocked.some((a) => a.id === 'sharpshooter')).toBe(true);
  });
});
