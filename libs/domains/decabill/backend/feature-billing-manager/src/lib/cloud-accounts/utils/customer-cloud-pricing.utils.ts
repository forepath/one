import {
  CustomerCloudPricingMode,
  SubscriptionPriceVariant,
  isCustomerCloudVariant,
  normalizeCustomerCloudPricingMode,
} from '@forepath/decabill/backend/util-contributor-host';

import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';

/**
 * Pricing views of the customer cloud price set. A view is a copy of the plan / addon with the price fields of the
 * customer cloud set in place of the standard ones and `pricingVariant: 'customer_cloud'`:
 *
 * - `PricingService.calculate` ignores the server type infrastructure base for it (the customer pays the provider),
 * - explicit prices in other currencies come from the `*_customer_cloud` catalog targets ({@link planCatalogTarget}).
 *
 * Standard pricing mode (the default) returns the item unchanged: the standard prices apply to customer cloud
 * subscriptions as well. Views are for pricing only and must never be persisted.
 */
export function customerCloudPlanPricingView<T extends ServicePlanEntity>(plan: T): T {
  if (normalizeCustomerCloudPricingMode(plan.customerCloudPricingMode) !== CustomerCloudPricingMode.CUSTOM) {
    return plan;
  }

  return {
    ...plan,
    basePrice: plan.customerCloudBasePrice ?? '0',
    marginPercent: plan.customerCloudMarginPercent ?? '0',
    marginFixed: plan.customerCloudMarginFixed ?? '0',
    baseCurrencyBasePrice: plan.customerCloudBaseCurrencyBasePrice ?? null,
    baseCurrencyMarginFixed: plan.customerCloudBaseCurrencyMarginFixed ?? null,
    setupFee: plan.customerCloudSetupFee ?? null,
    firstBasePrice: plan.customerCloudFirstBasePrice ?? null,
    baseCurrencySetupFee: plan.customerCloudBaseCurrencySetupFee ?? null,
    baseCurrencyFirstBasePrice: plan.customerCloudBaseCurrencyFirstBasePrice ?? null,
    // The infrastructure base is never charged on customer cloud prices: nothing to recalculate.
    autoRecalculatePriceDaily: false,
    pricingVariant: 'customer_cloud',
  };
}

/** The plan priced for a subscription / order of `variant` (standard: the plan itself). */
export function planPricingViewFor<T extends ServicePlanEntity>(plan: T, variant: string | null | undefined): T {
  return isCustomerCloudVariant(variant) ? customerCloudPlanPricingView(plan) : plan;
}

export function customerCloudAddonPricingView<T extends Pick<AddonEntity, 'id' | 'basePrice'> & Partial<AddonEntity>>(
  addon: T,
): T {
  if (normalizeCustomerCloudPricingMode(addon.customerCloudPricingMode) !== CustomerCloudPricingMode.CUSTOM) {
    return addon;
  }

  return {
    ...addon,
    basePrice: addon.customerCloudBasePrice ?? '0',
    baseCurrencyBasePrice: addon.customerCloudBaseCurrencyBasePrice ?? null,
    setupFee: addon.customerCloudSetupFee ?? null,
    firstBasePrice: addon.customerCloudFirstBasePrice ?? null,
    baseCurrencySetupFee: addon.customerCloudBaseCurrencySetupFee ?? null,
    baseCurrencyFirstBasePrice: addon.customerCloudBaseCurrencyFirstBasePrice ?? null,
    pricingVariant: 'customer_cloud',
  };
}

export function addonPricingViewFor<T extends Pick<AddonEntity, 'id' | 'basePrice'> & Partial<AddonEntity>>(
  addon: T,
  variant: string | null | undefined,
): T {
  return isCustomerCloudVariant(variant) ? customerCloudAddonPricingView(addon) : addon;
}

/** Catalog target of a plan's explicit period prices (customer cloud view: its own price set). */
export function planCatalogTarget(
  plan: Pick<ServicePlanEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return plan?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD
    : CatalogPriceTargetType.SERVICE_PLAN;
}

/** Catalog target of an addon's explicit base prices (customer cloud view: its own price set). */
export function addonCatalogTarget(
  addon: Pick<AddonEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return addon?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD
    : CatalogPriceTargetType.ADDON;
}

/** Catalog target of a plan's explicit setup fee (customer cloud view: its own price set). */
export function planSetupCatalogTarget(
  plan: Pick<ServicePlanEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return plan?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.SERVICE_PLAN_SETUP_CUSTOMER_CLOUD
    : CatalogPriceTargetType.SERVICE_PLAN_SETUP;
}

/** Catalog target of a plan's explicit first rate (customer cloud view: its own price set). */
export function planFirstCatalogTarget(
  plan: Pick<ServicePlanEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return plan?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.SERVICE_PLAN_FIRST_CUSTOMER_CLOUD
    : CatalogPriceTargetType.SERVICE_PLAN_FIRST;
}

/** Catalog target of an add-on's explicit setup fee (customer cloud view: its own price set). */
export function addonSetupCatalogTarget(
  addon: Pick<AddonEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return addon?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.ADDON_SETUP_CUSTOMER_CLOUD
    : CatalogPriceTargetType.ADDON_SETUP;
}

/** Catalog target of an add-on's explicit first rate (customer cloud view: its own price set). */
export function addonFirstCatalogTarget(
  addon: Pick<AddonEntity, 'pricingVariant'> | null | undefined,
): CatalogPriceTargetType {
  return addon?.pricingVariant === 'customer_cloud'
    ? CatalogPriceTargetType.ADDON_FIRST_CUSTOMER_CLOUD
    : CatalogPriceTargetType.ADDON_FIRST;
}

/** Whether a plan view ignores the server type infrastructure base. */
export function ignoresInfrastructureBase(plan: Pick<ServicePlanEntity, 'pricingVariant'> | null | undefined): boolean {
  return plan?.pricingVariant === 'customer_cloud';
}

export function priceVariantOf(customerCloud: boolean): SubscriptionPriceVariant {
  return customerCloud ? SubscriptionPriceVariant.CUSTOMER_CLOUD : SubscriptionPriceVariant.STANDARD;
}
