import type { TaxCategory } from '../constants/tax-category.constants';
import type { UpdateServicePlanDto } from '../dto/update-service-plan.dto';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import type { PlanCommercialPricingSnapshot } from '../queue/plan-price-migrate.payload';

import { resolvePlanTaxCategory } from './plan-tax.utils';

function normalizePriceField(value?: string | null): string {
  if (value == null || !String(value).trim()) {
    return '';
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return String(value).trim();
  }

  return parsed.toFixed(4);
}

export function snapshotCommercialPricing(plan: ServicePlanEntity): PlanCommercialPricingSnapshot {
  return {
    basePrice: plan.basePrice ?? null,
    marginPercent: plan.marginPercent ?? null,
    marginFixed: plan.marginFixed ?? null,
    taxCategory: resolvePlanTaxCategory(plan),
    customerCloudPricingMode: plan.customerCloudPricingMode ?? null,
    customerCloudBasePrice: plan.customerCloudBasePrice ?? null,
    customerCloudMarginPercent: plan.customerCloudMarginPercent ?? null,
    customerCloudMarginFixed: plan.customerCloudMarginFixed ?? null,
  };
}

/** The plan with other commercial terms; a missing `basePrice` keeps the plan's. */
export function planWithPricing<T extends ServicePlanEntity>(
  plan: T,
  pricing: Partial<PlanCommercialPricingSnapshot>,
): T {
  return {
    ...plan,
    ...(pricing.basePrice !== undefined ? { basePrice: pricing.basePrice ?? undefined } : {}),
    marginPercent: pricing.marginPercent ?? undefined,
    marginFixed: pricing.marginFixed ?? undefined,
    taxCategory: pricing.taxCategory ?? plan.taxCategory,
    ...(pricing.customerCloudPricingMode !== undefined
      ? {
          customerCloudPricingMode: pricing.customerCloudPricingMode ?? 'standard',
          customerCloudBasePrice: pricing.customerCloudBasePrice ?? null,
          customerCloudMarginPercent: pricing.customerCloudMarginPercent ?? null,
          customerCloudMarginFixed: pricing.customerCloudMarginFixed ?? null,
        }
      : {}),
  };
}

/** The plan with the terms a subscription is billed with (kept when the plan changed for new orders only). */
export function subscriptionPlan<T extends ServicePlanEntity>(
  plan: T,
  subscription: Pick<SubscriptionEntity, 'frozenPricing'>,
): T {
  return subscription.frozenPricing ? planWithPricing(plan, subscription.frozenPricing) : plan;
}

/** Terms existing subscriptions keep on a plan change; recalculated plans take their base price from the daily run. */
export function frozenPricingOf(plan: ServicePlanEntity): PlanCommercialPricingSnapshot {
  const { basePrice, ...terms } = snapshotCommercialPricing(plan);

  return plan.autoRecalculatePriceDaily ? terms : { basePrice, ...terms };
}

/** True when the update payload changes base price, margins, or VAT category vs the stored plan. */
export function commercialPricingFieldsChanged(existing: ServicePlanEntity, dto: UpdateServicePlanDto): boolean {
  if (dto.basePrice !== undefined && normalizePriceField(dto.basePrice) !== normalizePriceField(existing.basePrice)) {
    return true;
  }

  if (
    dto.marginPercent !== undefined &&
    normalizePriceField(dto.marginPercent) !== normalizePriceField(existing.marginPercent)
  ) {
    return true;
  }

  if (
    dto.marginFixed !== undefined &&
    normalizePriceField(dto.marginFixed) !== normalizePriceField(existing.marginFixed)
  ) {
    return true;
  }

  if (dto.taxCategory !== undefined) {
    const next = dto.taxCategory as TaxCategory;

    if (next !== resolvePlanTaxCategory(existing)) {
      return true;
    }
  }

  return customerCloudPricingFieldsChanged(existing, dto);
}

/** True when the update changes the customer cloud price set (mode or EUR amounts) vs the stored plan. */
export function customerCloudPricingFieldsChanged(existing: ServicePlanEntity, dto: UpdateServicePlanDto): boolean {
  if (
    dto.customerCloudPricingMode !== undefined &&
    dto.customerCloudPricingMode !== existing.customerCloudPricingMode
  ) {
    return true;
  }

  const pairs: Array<[string | null | undefined, string | null | undefined]> = [
    [dto.customerCloudBasePrice, existing.customerCloudBasePrice],
    [dto.customerCloudMarginPercent, existing.customerCloudMarginPercent],
    [dto.customerCloudMarginFixed, existing.customerCloudMarginFixed],
  ];

  return pairs.some(
    ([next, current]) => next !== undefined && normalizePriceField(next) !== normalizePriceField(current),
  );
}
