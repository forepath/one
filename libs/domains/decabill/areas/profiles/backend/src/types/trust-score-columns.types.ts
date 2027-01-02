import type { CustomerTrustLevel } from '@decabill/profiles-api';

/** The stored score, in every table of profiles. */
export interface TrustScoreColumns {
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
}

export interface TrustScoredProfile extends TrustScoreColumns {
  id: string;
}
