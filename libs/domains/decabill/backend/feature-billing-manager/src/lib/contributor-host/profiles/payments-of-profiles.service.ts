import {
  CUSTOMER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';

import { PaymentAttemptsRepository } from '../../repositories/payment-attempts.repository';

const source = TrustFactorSource.CUSTOMER;

/** How reliably a customer pays. */
@Injectable()
export class PaymentsOfProfilesService implements ProfileContribution {
  constructor(private readonly attempts: PaymentAttemptsRepository) {}

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'customer' || !userId) return [];

    const [onTime, failed] = await Promise.all([
      this.attempts.countSucceededOnTimeByUserId(userId),
      this.attempts.countFailedByUserId(userId),
    ]);
    const onTimeApplied = Math.min(onTime, CONFIG.onTimePayments.cap);
    const failedApplied = Math.min(failed, CONFIG.failedPayments.cap);

    return [
      ...(onTimeApplied > 0
        ? [
            {
              id: CONFIG.onTimePayments.id,
              label: 'On-time payments',
              description: `The customer has ${onTimeApplied} recorded payment attempt${
                onTimeApplied === 1 ? '' : 's'
              } completed on or before the invoice due date.`,
              points: onTimeApplied * CONFIG.onTimePayments.points,
              source,
              metadata: { count: onTime, appliedCount: onTimeApplied },
            },
          ]
        : []),
      ...(failedApplied > 0
        ? [
            {
              id: CONFIG.failedPayments.id,
              label: 'Failed payments',
              description: `The customer has ${failed} failed payment attempt${failed === 1 ? '' : 's'} recorded.`,
              points: failedApplied * CONFIG.failedPayments.points,
              source,
              metadata: { count: failed, appliedCount: failedApplied },
            },
          ]
        : []),
    ];
  }
}
