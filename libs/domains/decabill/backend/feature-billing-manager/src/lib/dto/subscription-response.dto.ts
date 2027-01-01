import { SubscriptionStatus } from '../entities/subscription.entity';
import type { DeliveryAddressSnapshot } from '../shop/constants/shop.constants';

import type { CustomerReferencesResponseDto } from './customer-reference.dto';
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
  /** Where the plan's articles ship to (plans that ship goods). */
  deliveryAddress?: DeliveryAddressSnapshot | null;
  /** When an administrator confirmed / declined an order of a plan with confirmation handling. */
  confirmationDecidedAt?: Date | null;
  /** The customer's references used by the subscription's future invoices; null when none. */
  customerReferences?: CustomerReferencesResponseDto | null;
  withdrawalEligibility?: WithdrawalEligibilityDto;
  withdrawalResult?: WithdrawalResultDto;
  /** Gross plan price per billing period in `currency` (missing when it cannot be priced right now). */
  periodTotalPrice?: number;
  /** Gross setup fee of the plan, charged once with the first invoice (missing without one). */
  setupFeeTotalPrice?: number;
  /** Gross plan price per billing period until `firstPeriodEndsAt`; `periodTotalPrice` applies afterwards. */
  firstPeriodTotalPrice?: number;
  firstPeriodEndsAt?: Date;
  /** ISO 4217 code the subscription bills in (snapshot of the customer currency at order time; EUR default). */
  currency?: string;
  /** Price set the subscription bills with: `standard` or `customer_cloud` (runs in the customer's cloud account). */
  priceVariant?: string;
  meters!: SubscriptionMeterSummaryDto[];
  items!: SubscriptionItemResponseDto[];
  createdAt!: Date;
  updatedAt!: Date;
}
