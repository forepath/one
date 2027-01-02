import {
  PROFILE_TRUST_SCORE_BASE,
  type ProfileKind,
  type TrustScoreFactor,
  type TrustScoreSubject,
  type TrustScoreSummary,
} from '@decabill/profiles-api';
import type { EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import type { Logger } from '@nestjs/common';

import type { TrustScoreColumns, TrustScoredProfile } from '../../types/trust-score-columns.types';
import {
  applyTrustLevelCaps,
  clampTrustScore,
  inFactorOrder,
  isTrustSnapshotFresh,
  resolveTrustLevel,
} from '../../utils/trust-score.utils';
import type { ProfileContributionsService } from '../profile-contributions.service';

/**
 * Trust scores of one kind of profiles. All kinds start from the same score, add the factors of their own and of other
 * areas, and have the same levels. The result is stored and used for an hour.
 */
export abstract class ProfileTrustScoreBaseService<P extends TrustScoredProfile> {
  protected abstract readonly kind: ProfileKind;
  protected abstract readonly logger: Logger;

  protected constructor(
    protected readonly contributions: ProfileContributionsService,
    protected readonly events: EventsApi,
  ) {}

  /** With a score that is not older than an hour. The stored one stays when it cannot be calculated. */
  async ensureFreshSnapshot(profile: P): Promise<P> {
    if (isTrustSnapshotFresh(profile)) return profile;

    try {
      return (await this.recomputeProfile(profile)).profile;
    } catch (error) {
      this.logger.error(`Failed to refresh trust score for ${this.kind} profile ${profile.id}`, error);

      return profile;
    }
  }

  async recomputeForProfileId(profileId: string): Promise<TrustScoreSummary<Date>> {
    return (await this.recomputeProfile(await this.getProfile(profileId))).summary;
  }

  async getSummaryForProfileId(profileId: string): Promise<TrustScoreSummary<Date>> {
    const profile = await this.getProfile(profileId);

    if (!isTrustSnapshotFresh(profile)) return (await this.recomputeProfile(profile)).summary;

    const factors = await this.evaluateFactors(profile);
    const score = profile.trustScore ?? PROFILE_TRUST_SCORE_BASE;

    return this.buildSummary(
      {
        trustScore: score,
        trustLevel: profile.trustLevel ?? resolveTrustLevel(score),
        trustScoreUpdatedAt: profile.trustScoreUpdatedAt ?? new Date(),
      },
      factors,
    );
  }

  /** In the background. Errors are only logged. */
  triggerRecomputeForProfileId(profileId: string): void {
    void this.recomputeForProfileId(profileId).catch((error: unknown) => {
      this.logger.error(`Failed to recompute trust score for ${this.kind} profile ${profileId}`, error);
    });
  }

  protected abstract getProfile(profileId: string): Promise<P>;
  protected abstract saveSnapshot(profileId: string, snapshot: Required<TrustScoreColumns>): Promise<void>;
  protected abstract toSubject(profile: P): TrustScoreSubject;
  /** What the profile itself says. */
  protected abstract listOwnFactors(profile: P): TrustScoreFactor[];
  /** Fields of the event besides the score. */
  protected abstract eventPayload(profile: P): Record<string, unknown>;

  protected async recomputeProfile(profile: P): Promise<{ profile: P; summary: TrustScoreSummary<Date> }> {
    const factors = await this.evaluateFactors(profile);
    const sum = factors.reduce((total, { points }) => total + points, PROFILE_TRUST_SCORE_BASE);
    const score = applyTrustLevelCaps(clampTrustScore(sum), factors);
    const level = resolveTrustLevel(score);
    const snapshot = { trustScore: score, trustLevel: level, trustScoreUpdatedAt: new Date() };

    await this.saveSnapshot(profile.id, snapshot);

    if (profile.trustLevel && profile.trustLevel !== level) {
      this.events.publish(
        `${this.kind}_trust.level_changed`,
        {
          ...this.eventPayload(profile),
          profileId: profile.id,
          previousLevel: profile.trustLevel,
          level,
          score,
        },
        this.toSubject(profile).userId ?? undefined,
      );
    }

    return { profile: { ...profile, ...snapshot }, summary: this.buildSummary(snapshot, factors) };
  }

  private async evaluateFactors(profile: P): Promise<TrustScoreFactor[]> {
    return inFactorOrder([
      ...this.listOwnFactors(profile),
      ...(await this.contributions.listTrustFactors(this.toSubject(profile))),
    ]);
  }

  private buildSummary(
    {
      trustScore,
      trustLevel,
      trustScoreUpdatedAt,
    }: { [Key in keyof TrustScoreColumns]-?: NonNullable<TrustScoreColumns[Key]> },
    factors: TrustScoreFactor[],
  ): TrustScoreSummary<Date> {
    return {
      score: trustScore,
      level: trustLevel,
      baseScore: PROFILE_TRUST_SCORE_BASE,
      factors: [
        {
          id: 'base_score',
          label: 'Base score',
          description: 'Every profile starts from a neutral trust baseline before its history is applied.',
          points: PROFILE_TRUST_SCORE_BASE,
          source: 'system',
        },
        ...factors,
      ],
      computedAt: trustScoreUpdatedAt,
      sources: [...new Set(factors.map(({ source }) => source))],
    };
  }
}
