import { EloResult, RankDivision, RankTier } from '@keyfury/protocol';

export const PLACEMENT_MATCH_COUNT = 10;
export const DEFAULT_STARTING_MMR = 0;

export const RANK_TIER_THRESHOLDS: Record<RankTier, { min: number; max: number | null }> = {
  Bronze: { min: 0, max: 199 },
  Silver: { min: 200, max: 399 },
  Gold: { min: 400, max: 599 },
  Platinum: { min: 600, max: 799 },
  Diamond: { min: 800, max: 999 },
  Master: { min: 1000, max: 1199 },
  Grandmaster: { min: 1200, max: null }
} as const;

export function getRankTier(mmr: number): RankTier {
  const safeMmr = Number.isFinite(mmr) ? Math.max(0, mmr) : DEFAULT_STARTING_MMR;
  if (safeMmr >= RANK_TIER_THRESHOLDS.Grandmaster.min) return 'Grandmaster';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Master.min) return 'Master';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Diamond.min) return 'Diamond';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Platinum.min) return 'Platinum';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Gold.min) return 'Gold';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Silver.min) return 'Silver';
  return 'Bronze';
}

export function getRankTierAndDivision(mmr: number): { tier: RankTier; division: RankDivision } {
  const safeMmr = Number.isFinite(mmr) ? Math.max(0, mmr) : DEFAULT_STARTING_MMR;
  const tier = getRankTier(safeMmr);
  if (tier === 'Grandmaster') return { tier, division: 'I' };

  const offset = safeMmr - RANK_TIER_THRESHOLDS[tier].min;
  const division: RankDivision = offset < 67 ? 'III' : offset < 134 ? 'II' : 'I';
  return { tier, division };
}

export function getRankTierBounds(mmr: number): { min: number; max: number; nextTier: RankTier | null } {
  const safeMmr = Number.isFinite(mmr) ? Math.max(0, mmr) : DEFAULT_STARTING_MMR;
  if (safeMmr >= RANK_TIER_THRESHOLDS.Grandmaster.min) {
    return { min: 1200, max: 1400, nextTier: null };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Master.min) {
    return { min: 1000, max: 1200, nextTier: 'Grandmaster' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Diamond.min) {
    return { min: 800, max: 1000, nextTier: 'Master' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Platinum.min) {
    return { min: 600, max: 800, nextTier: 'Diamond' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Gold.min) {
    return { min: 400, max: 600, nextTier: 'Platinum' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Silver.min) {
    return { min: 200, max: 400, nextTier: 'Gold' };
  }
  return { min: 0, max: 200, nextTier: 'Silver' };
}

export function getPlacementRemaining(matchesPlayed: number): number {
  const safePlayed = Number.isFinite(matchesPlayed) ? Math.max(0, Math.floor(matchesPlayed)) : 0;
  return Math.max(0, PLACEMENT_MATCH_COUNT - safePlayed);
}

export function isPlacementMatch(matchesPlayed: number): boolean {
  return getPlacementRemaining(matchesPlayed) > 0;
}

export function calculateElo(
  ratingA: number,
  ratingB: number,
  scoreA: number,
  isPlacement: boolean = false
): EloResult & { deltaA: number; deltaB: number; newRatingA: number; newRatingB: number } {
  const safeRatingA = Number.isFinite(ratingA) ? Math.max(0, ratingA) : DEFAULT_STARTING_MMR;
  const safeRatingB = Number.isFinite(ratingB) ? Math.max(0, ratingB) : DEFAULT_STARTING_MMR;
  const safeScoreA = Number.isFinite(scoreA) ? Math.min(1, Math.max(0, scoreA)) : 0.5;

  // Tuned for 200-MMR tier gaps: ~10 MMR per even placement match, ~6 MMR post-placement
  const kFactor = isPlacement ? 20 : 12;
  const expectedA = 1 / (1 + Math.pow(10, (safeRatingB - safeRatingA) / 400));
  const expectedB = 1 / (1 + Math.pow(10, (safeRatingA - safeRatingB) / 400));

  const scoreB = 1 - safeScoreA;
  const rawDeltaA = Math.round(kFactor * (safeScoreA - expectedA));
  const rawDeltaB = Math.round(kFactor * (scoreB - expectedB));

  const newRatingA = Math.max(0, safeRatingA + rawDeltaA);
  const newRatingB = Math.max(0, safeRatingB + rawDeltaB);
  const deltaA = newRatingA - safeRatingA;
  const deltaB = newRatingB - safeRatingB;
  const isAWinner = safeScoreA >= 0.5;

  return {
    deltaA,
    deltaB,
    newRatingA,
    newRatingB,
    winnerRating: isAWinner ? newRatingA : newRatingB,
    loserRating: isAWinner ? newRatingB : newRatingA,
    winnerDelta: isAWinner ? deltaA : deltaB,
    loserDelta: isAWinner ? deltaB : deltaA,
    kFactor
  };
}
