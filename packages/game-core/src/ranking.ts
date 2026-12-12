import { EloResult, RankDivision, RankTier } from '@keyfury/protocol';

export const PLACEMENT_MATCH_COUNT = 10;
export const DEFAULT_STARTING_MMR = 1000;

export const RANK_TIER_THRESHOLDS: Record<RankTier, { min: number; max: number | null }> = {
  Bronze: { min: 0, max: 1199 },
  Silver: { min: 1200, max: 1599 },
  Gold: { min: 1600, max: 1999 },
  Platinum: { min: 2000, max: 2399 },
  Diamond: { min: 2400, max: 2799 },
  Master: { min: 2800, max: 3199 },
  Grandmaster: { min: 3200, max: null }
} as const;

export function getRankTier(mmr: number): RankTier {
  const safeMmr = Number.isFinite(mmr) ? mmr : DEFAULT_STARTING_MMR;
  if (safeMmr >= RANK_TIER_THRESHOLDS.Grandmaster.min) return 'Grandmaster';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Master.min) return 'Master';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Diamond.min) return 'Diamond';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Platinum.min) return 'Platinum';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Gold.min) return 'Gold';
  if (safeMmr >= RANK_TIER_THRESHOLDS.Silver.min) return 'Silver';
  return 'Bronze';
}

export function getRankTierAndDivision(mmr: number): { tier: RankTier; division: RankDivision } {
  const safeMmr = Number.isFinite(mmr) ? mmr : DEFAULT_STARTING_MMR;
  if (safeMmr < 400) return { tier: 'Bronze', division: 'III' };
  if (safeMmr < 800) return { tier: 'Bronze', division: 'II' };
  if (safeMmr < 1200) return { tier: 'Bronze', division: 'I' };
  if (safeMmr < 1334) return { tier: 'Silver', division: 'III' };
  if (safeMmr < 1467) return { tier: 'Silver', division: 'II' };
  if (safeMmr < 1600) return { tier: 'Silver', division: 'I' };
  if (safeMmr < 1734) return { tier: 'Gold', division: 'III' };
  if (safeMmr < 1867) return { tier: 'Gold', division: 'II' };
  if (safeMmr < 2000) return { tier: 'Gold', division: 'I' };
  if (safeMmr < 2134) return { tier: 'Platinum', division: 'III' };
  if (safeMmr < 2267) return { tier: 'Platinum', division: 'II' };
  if (safeMmr < 2400) return { tier: 'Platinum', division: 'I' };
  if (safeMmr < 2534) return { tier: 'Diamond', division: 'III' };
  if (safeMmr < 2667) return { tier: 'Diamond', division: 'II' };
  if (safeMmr < 2800) return { tier: 'Diamond', division: 'I' };
  if (safeMmr < 3200) return { tier: 'Master', division: 'I' };
  return { tier: 'Grandmaster', division: 'I' };
}

export function getRankTierBounds(mmr: number): { min: number; max: number; nextTier: RankTier | null } {
  const safeMmr = Number.isFinite(mmr) ? mmr : DEFAULT_STARTING_MMR;
  if (safeMmr >= RANK_TIER_THRESHOLDS.Grandmaster.min) {
    return { min: 3200, max: 4000, nextTier: null };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Master.min) {
    return { min: 2800, max: 3200, nextTier: 'Grandmaster' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Diamond.min) {
    return { min: 2400, max: 2800, nextTier: 'Master' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Platinum.min) {
    return { min: 2000, max: 2400, nextTier: 'Diamond' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Gold.min) {
    return { min: 1600, max: 2000, nextTier: 'Platinum' };
  }
  if (safeMmr >= RANK_TIER_THRESHOLDS.Silver.min) {
    return { min: 1200, max: 1600, nextTier: 'Gold' };
  }
  return { min: 0, max: 1200, nextTier: 'Silver' };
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

  const kFactor = isPlacement ? 64 : 32;
  const expectedA = 1 / (1 + Math.pow(10, (safeRatingB - safeRatingA) / 400));
  const expectedB = 1 / (1 + Math.pow(10, (safeRatingA - safeRatingB) / 400));

  const scoreB = 1 - safeScoreA;
  const deltaA = Math.round(kFactor * (safeScoreA - expectedA));
  const deltaB = Math.round(kFactor * (scoreB - expectedB));

  const newRatingA = Math.max(0, safeRatingA + deltaA);
  const newRatingB = Math.max(0, safeRatingB + deltaB);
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
