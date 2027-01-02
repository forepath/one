import {
  CUSTOMER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';

import { BackordersRepository } from '../../repositories/backorders.repository';

/** Orders of a customer that could not be delivered. */
@Injectable()
export class BackordersOfProfilesService implements ProfileContribution {
  constructor(private readonly backorders: BackordersRepository) {}

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    const count = kind === 'customer' && userId ? await this.backorders.countFailedByUserId(userId) : 0;
    const appliedCount = Math.min(count, CONFIG.backorderFailures.cap);

    return appliedCount > 0
      ? [
          {
            id: CONFIG.backorderFailures.id,
            label: 'Backorder failures',
            description: `The customer has ${count} failed backorder attempt${count === 1 ? '' : 's'}.`,
            points: appliedCount * CONFIG.backorderFailures.points,
            source: TrustFactorSource.CUSTOMER,
            metadata: { count, appliedCount },
          },
        ]
      : [];
  }
}
