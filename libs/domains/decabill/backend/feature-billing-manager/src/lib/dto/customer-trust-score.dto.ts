import type { CustomerTrustLevel } from '../trust-score/trust-score.types';

export class CustomerTrustScoreFactorDto {
  id!: string;
  label!: string;
  description!: string;
  points!: number;
  source!: string;
  metadata?: Record<string, unknown>;
  /** Highest level reachable while the factor applies (e.g. `red` for a locked account). */
  capLevel?: CustomerTrustLevel;
}

export class CustomerTrustScoreResponseDto {
  profileId!: string;
  userId!: string;
  score!: number;
  level!: CustomerTrustLevel;
  baseScore!: number;
  factors!: CustomerTrustScoreFactorDto[];
  computedAt!: Date;
  sources!: string[];
}

/** Trust score detail of any profile kind (same shape as the customer response; suppliers have no `userId`). */
export class ProfileTrustScoreResponseDto {
  profileId!: string;
  userId!: string | null;
  score!: number;
  level!: CustomerTrustLevel;
  baseScore!: number;
  factors!: CustomerTrustScoreFactorDto[];
  computedAt!: Date;
  sources!: string[];
}
