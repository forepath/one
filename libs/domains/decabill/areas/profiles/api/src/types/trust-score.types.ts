import type { CustomerTrustLevel } from '../constants/trust-score.constants';

export type ProfileKind = 'customer' | 'supplier' | 'employee';

/** Whose trust score is calculated. Suppliers have no account. */
export interface TrustScoreSubject {
  kind: ProfileKind;
  profileId: string;
  userId: string | null;
}

/** Something that raises or lowers the trust in somebody. */
export interface TrustScoreFactor {
  id: string;
  label: string;
  description: string;
  points: number;
  source: string;
  metadata?: Record<string, unknown>;
  /** The profile cannot get better than this while the factor applies. */
  capLevel?: CustomerTrustLevel;
}

/** In answers of the API, `Time` is a text. */
export interface TrustScoreSummary<Time = string> {
  score: number;
  level: CustomerTrustLevel;
  baseScore: number;
  factors: TrustScoreFactor[];
  computedAt: Time;
  sources: string[];
}

export interface ProfileTrustScore<Time = string> extends TrustScoreSummary<Time> {
  profileId: string;
  /** `null` for suppliers. */
  userId: string | null;
}

/** The score as it was stored last. */
export interface ProfileTrustSnapshot<Time = string> {
  score: number | null;
  level: CustomerTrustLevel | null;
  updatedAt: Time | null;
}
