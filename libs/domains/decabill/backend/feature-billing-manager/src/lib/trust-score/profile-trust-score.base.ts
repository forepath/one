import type { Logger } from '@nestjs/common';

import type { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';

import type { TrustScoreProviderRegistry } from './trust-score-provider.registry';
import {
  PROFILE_TRUST_SCORE_BASE,
  PROFILE_TRUST_SCORE_MAX,
  PROFILE_TRUST_SCORE_MIN,
  PROFILE_TRUST_SCORE_SNAPSHOT_TTL_MS,
  PROFILE_TRUST_SCORE_THRESHOLDS,
} from './trust-score.constants';
import {
  CustomerTrustLevel,
  type ProfileTrustScoreSummary,
  type TrustScoreSubject,
  type TrustSubjectKind,
} from './trust-score.types';

/** Snapshot columns every scored profile carries (`trust_score`, `trust_level`, `trust_score_updated_at`). */
export interface TrustScoreSnapshot {
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
}

export interface TrustScoredProfile extends TrustScoreSnapshot {
  id: string;
}

/** Webhook events announcing a traffic-light change, one per profile kind. */
export const TRUST_LEVEL_CHANGED_EVENTS = {
  customer: 'customer_trust.level_changed',
  supplier: 'supplier_trust.level_changed',
  employee: 'employee_trust.level_changed',
} as const satisfies Record<TrustSubjectKind, string>;

export function isTrustSnapshotFresh(profile: TrustScoreSnapshot, now: number = Date.now()): boolean {
  if (profile.trustScore == null || !profile.trustLevel || !profile.trustScoreUpdatedAt) {
    return false;
  }

  return now - new Date(profile.trustScoreUpdatedAt).getTime() <= PROFILE_TRUST_SCORE_SNAPSHOT_TTL_MS;
}

export function clampTrustScore(score: number): number {
  return Math.max(PROFILE_TRUST_SCORE_MIN, Math.min(PROFILE_TRUST_SCORE_MAX, score));
}

const TRUST_LEVEL_RANK: Record<CustomerTrustLevel, number> = {
  [CustomerTrustLevel.RED]: 0,
  [CustomerTrustLevel.YELLOW]: 1,
  [CustomerTrustLevel.GREEN]: 2,
};

/** Holds the score below the threshold above the lowest `capLevel` of the factors (e.g. a locked account stays red). */
export function applyTrustLevelCaps(score: number, factors: ReadonlyArray<{ capLevel?: CustomerTrustLevel }>): number {
  const caps = factors.map((factor) => factor.capLevel).filter((level): level is CustomerTrustLevel => !!level);

  if (caps.length === 0) {
    return score;
  }

  const lowest = caps.reduce((min, level) => (TRUST_LEVEL_RANK[level] < TRUST_LEVEL_RANK[min] ? level : min));

  if (lowest === CustomerTrustLevel.GREEN) {
    return score;
  }

  const ceiling =
    lowest === CustomerTrustLevel.RED
      ? PROFILE_TRUST_SCORE_THRESHOLDS[CustomerTrustLevel.YELLOW] - 1
      : PROFILE_TRUST_SCORE_THRESHOLDS[CustomerTrustLevel.GREEN] - 1;

  return Math.min(score, ceiling);
}

export function resolveTrustLevel(score: number): CustomerTrustLevel {
  if (score >= PROFILE_TRUST_SCORE_THRESHOLDS[CustomerTrustLevel.GREEN]) {
    return CustomerTrustLevel.GREEN;
  }

  if (score >= PROFILE_TRUST_SCORE_THRESHOLDS[CustomerTrustLevel.YELLOW]) {
    return CustomerTrustLevel.YELLOW;
  }

  return CustomerTrustLevel.RED;
}

/**
 * Shared trust-score engine: every profile kind starts from the same base, sums the factors of the providers
 * registered for its kind, clamps to the same range, maps to the same traffic light and stores a snapshot that is
 * fresh for the same TTL. Kinds only differ in how the profile is loaded/saved and in their providers.
 */
export abstract class ProfileTrustScoreBase<P extends TrustScoredProfile> {
  protected abstract readonly kind: TrustSubjectKind;
  protected abstract readonly logger: Logger;

  protected constructor(
    protected readonly trustScoreProviderRegistry: TrustScoreProviderRegistry,
    protected readonly billingNotificationPublisher: BillingNotificationPublisher,
  ) {}

  protected abstract findProfileByIdOrThrow(profileId: string): Promise<P>;
  protected abstract saveSnapshot(profileId: string, snapshot: Required<TrustScoreSnapshot>): Promise<void>;
  protected abstract toSubject(profile: P): TrustScoreSubject;
  /** Extra webhook payload fields of the kind (e.g. `userId`). */
  protected abstract eventPayload(profile: P): Record<string, unknown>;
  /** Owner of the webhook event (account id for account-linked kinds, null for admin-only events). */
  protected abstract eventOwner(profile: P): string | null;

  isSnapshotFresh(profile: TrustScoreSnapshot): boolean {
    return isTrustSnapshotFresh(profile);
  }

  async ensureFreshSnapshot(profile: P): Promise<P> {
    if (this.isSnapshotFresh(profile)) {
      return profile;
    }

    try {
      return (await this.recomputeProfile(profile)).profile;
    } catch (error) {
      this.logger.error(`Failed to refresh trust score for ${this.kind} profile ${profile.id}`, error);

      return profile;
    }
  }

  async recomputeForProfileId(profileId: string): Promise<ProfileTrustScoreSummary> {
    const profile = await this.findProfileByIdOrThrow(profileId);

    return (await this.recomputeProfile(profile)).summary;
  }

  async getSummaryForProfileId(profileId: string): Promise<ProfileTrustScoreSummary> {
    const profile = await this.findProfileByIdOrThrow(profileId);

    if (!this.isSnapshotFresh(profile)) {
      return (await this.recomputeProfile(profile)).summary;
    }

    return await this.summarizeProfile(profile);
  }

  /** Fire-and-forget recompute after a mutation; failures are logged, never thrown. */
  triggerRecomputeForProfileId(profileId: string): void {
    void this.recomputeForProfileId(profileId).catch((error: unknown) => {
      this.logger.error(`Failed to recompute trust score for ${this.kind} profile ${profileId}`, error);
    });
  }

  protected async recomputeProfile(profile: P): Promise<{ profile: P; summary: ProfileTrustScoreSummary }> {
    const factors = await this.evaluateFactors(profile);
    const score = applyTrustLevelCaps(
      clampTrustScore(PROFILE_TRUST_SCORE_BASE + factors.reduce((total, factor) => total + factor.points, 0)),
      factors,
    );
    const level = resolveTrustLevel(score);
    const computedAt = new Date();
    const snapshot = { trustScore: score, trustLevel: level, trustScoreUpdatedAt: computedAt };

    await this.saveSnapshot(profile.id, snapshot);

    const updatedProfile: P = { ...profile, ...snapshot };

    if (profile.trustLevel && profile.trustLevel !== level) {
      this.billingNotificationPublisher.publish(
        TRUST_LEVEL_CHANGED_EVENTS[this.kind],
        {
          ...this.eventPayload(profile),
          profileId: profile.id,
          previousLevel: profile.trustLevel,
          level,
          score,
        },
        this.eventOwner(profile) ?? undefined,
      );
    }

    return { profile: updatedProfile, summary: this.buildSummary(score, level, computedAt, factors) };
  }

  protected async summarizeProfile(profile: P): Promise<ProfileTrustScoreSummary> {
    const factors = await this.evaluateFactors(profile);
    // Only called for fresh snapshots (score, level and timestamp are set).
    const score = profile.trustScore ?? PROFILE_TRUST_SCORE_BASE;

    return this.buildSummary(
      score,
      profile.trustLevel ?? resolveTrustLevel(score),
      profile.trustScoreUpdatedAt ?? new Date(),
      factors,
    );
  }

  protected async evaluateFactors(profile: P): Promise<ProfileTrustScoreSummary['factors']> {
    const subject = this.toSubject(profile);
    const subjectKey = subject.userId ?? subject.profileId;

    return (
      await Promise.all(
        this.trustScoreProviderRegistry
          .getProviders(this.kind)
          .map((provider) => provider.evaluate(subjectKey, subject)),
      )
    ).flat();
  }

  protected buildSummary(
    score: number,
    level: CustomerTrustLevel,
    computedAt: Date,
    factors: ProfileTrustScoreSummary['factors'],
  ): ProfileTrustScoreSummary {
    return {
      score,
      level,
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
      computedAt,
      sources: [...new Set(factors.map((factor) => factor.source))],
    };
  }
}
