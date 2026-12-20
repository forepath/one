export enum CustomerTrustLevel {
  GREEN = 'green',
  YELLOW = 'yellow',
  RED = 'red',
}

/** Trust levels are the same traffic light for every profile kind. */
export { CustomerTrustLevel as ProfileTrustLevel };

/** Profile kinds that carry a trust score. All kinds share scale, thresholds, snapshot TTL and level semantics. */
export type TrustSubjectKind = 'customer' | 'supplier' | 'employee';

export const TRUST_SUBJECT_KINDS: readonly TrustSubjectKind[] = ['customer', 'supplier', 'employee'];

/**
 * The profile a trust score is evaluated for. `userId` is the linked account (customers and employees);
 * suppliers have no account.
 */
export interface TrustScoreSubject {
  kind: TrustSubjectKind;
  profileId: string;
  userId: string | null;
}

export interface CustomerTrustScoreFactor {
  id: string;
  label: string;
  description: string;
  points: number;
  source: string;
  metadata?: Record<string, unknown>;
  /** Highest level the profile may reach while this factor applies (score is held below the next threshold). */
  capLevel?: CustomerTrustLevel;
}

export type ProfileTrustScoreFactor = CustomerTrustScoreFactor;

export interface CustomerTrustScoreSummary {
  score: number;
  level: CustomerTrustLevel;
  baseScore: number;
  factors: CustomerTrustScoreFactor[];
  computedAt: Date;
  sources: string[];
}

export type ProfileTrustScoreSummary = CustomerTrustScoreSummary;
