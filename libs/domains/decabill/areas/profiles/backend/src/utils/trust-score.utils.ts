import {
  CustomerTrustLevel,
  PROFILE_TRUST_SCORE_MAX,
  PROFILE_TRUST_SCORE_MIN,
  PROFILE_TRUST_SCORE_SNAPSHOT_TTL_MS,
  PROFILE_TRUST_SCORE_THRESHOLDS as THRESHOLDS,
  type ProfileTrustScore,
  type ProfileTrustSnapshot,
  TRUST_FACTOR_ORDER,
  type TrustScoreFactor,
  type TrustScoreSummary,
} from '@decabill/profiles-api';

import type { TrustScoreColumns } from '../types/trust-score-columns.types';

const LEVELS_FROM_WORST = [CustomerTrustLevel.RED, CustomerTrustLevel.YELLOW, CustomerTrustLevel.GREEN] as const;

export function isTrustSnapshotFresh(profile: TrustScoreColumns, now: number = Date.now()): boolean {
  if (profile.trustScore == null || !profile.trustLevel || !profile.trustScoreUpdatedAt) return false;

  return now - new Date(profile.trustScoreUpdatedAt).getTime() <= PROFILE_TRUST_SCORE_SNAPSHOT_TTL_MS;
}

export const clampTrustScore = (score: number): number =>
  Math.max(PROFILE_TRUST_SCORE_MIN, Math.min(PROFILE_TRUST_SCORE_MAX, score));

/** Keeps the score below the next level when a factor sets a limit, so a locked account stays red. */
export function applyTrustLevelCaps(score: number, factors: readonly Pick<TrustScoreFactor, 'capLevel'>[]): number {
  const lowest = LEVELS_FROM_WORST.find((level) => factors.some(({ capLevel }) => capLevel === level));

  if (!lowest || lowest === CustomerTrustLevel.GREEN) return score;

  const next = lowest === CustomerTrustLevel.RED ? CustomerTrustLevel.YELLOW : CustomerTrustLevel.GREEN;

  return Math.min(score, THRESHOLDS[next] - 1);
}

export function resolveTrustLevel(score: number): CustomerTrustLevel {
  if (score >= THRESHOLDS[CustomerTrustLevel.GREEN]) return CustomerTrustLevel.GREEN;

  return score >= THRESHOLDS[CustomerTrustLevel.YELLOW] ? CustomerTrustLevel.YELLOW : CustomerTrustLevel.RED;
}

const positionOf = ({ id }: TrustScoreFactor): number => {
  const position = TRUST_FACTOR_ORDER.indexOf(id);

  return position < 0 ? TRUST_FACTOR_ORDER.length : position;
};

/** The same order whoever adds a factor. */
export const inFactorOrder = (factors: readonly TrustScoreFactor[]): TrustScoreFactor[] =>
  [...factors].sort((a, b) => positionOf(a) - positionOf(b));

export const toTrustSnapshot = (profile: TrustScoreColumns): ProfileTrustSnapshot<Date> => ({
  score: profile.trustScore ?? null,
  level: profile.trustLevel ?? null,
  updatedAt: profile.trustScoreUpdatedAt ?? null,
});

export const toProfileTrustScore = (
  profile: { id: string; userId?: string },
  summary: TrustScoreSummary<Date>,
): ProfileTrustScore<Date> => ({ profileId: profile.id, userId: profile.userId ?? null, ...summary });
