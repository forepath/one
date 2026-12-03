import { SubscriptionStatus } from '../entities/subscription.entity';

import { SubscriptionMeterSummaryDto } from './meter-response.dto';
import type { SubscriptionItemResponseDto } from './subscription-item-response.dto';
import { WithdrawalEligibilityDto, WithdrawalResultDto } from './withdrawal-policy.dto';

export class SubscriptionResponseDto {
  id!: string;
  number!: string;
  planId!: string;
  /** Denormalized plan display name when the plan row is available. */
  planName?: string;
  userId!: string;
  status!: SubscriptionStatus;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  nextBillingAt?: Date;
  cancelRequestedAt?: Date;
  cancelEffectiveAt?: Date;
  resumedAt?: Date;
  withdrawnAt?: Date;
  instantRemoval?: boolean;
  instantCanceledAt?: Date;
  withdrawalEligibility?: WithdrawalEligibilityDto;
  withdrawalResult?: WithdrawalResultDto;
  /** Gross plan price per billing period in `currency` (missing when it cannot be priced right now). */
  periodTotalPrice?: number;
  /** ISO 4217 code the subscription bills in (snapshot of the customer currency at order time; EUR default). */
  currency?: string;
  meters!: SubscriptionMeterSummaryDto[];
  items!: SubscriptionItemResponseDto[];
  createdAt!: Date;
  updatedAt!: Date;
}
