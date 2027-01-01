import { ignoresInfrastructureBase } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { PricingService } from '../services/pricing.service';
import type { ServerTypeCatalogOptions } from '../services/provider-module-registry.service';
import {
  ProviderCatalogUnavailableException,
  ProviderPriceUnavailableException,
  ProviderServerTypesService,
} from '../services/provider-server-types.service';
import type { TaxCalculationService } from '../services/tax-calculation.service';

import { resolvePlanTaxCategory } from './plan-tax.utils';
import { normalizeStoredProviderDefaults } from './provider-env-defaults.utils';

/**
 * Resolves provider infrastructure monthly price (EUR) for a server type id (slug/name).
 * Throws ProviderPriceUnavailableException when the catalog is in another currency and no exchange rate is available
 * (never uses the foreign amount as EUR); `null` when the type or its price is unknown.
 */
export async function resolveServerTypePriceMonthly(
  providerServerTypesService: ProviderServerTypesService,
  providerId: string | null | undefined,
  serverTypeId: string,
  providerDefaults?: Record<string, string>,
  options?: ServerTypeCatalogOptions,
): Promise<number | null> {
  if (!providerId?.trim() || !serverTypeId?.trim()) return null;

  const types = options
    ? await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults, options)
    : await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults);
  const match = types.find((st) => st.id === serverTypeId.trim());

  if (match?.priceUnavailable) {
    throw new ProviderPriceUnavailableException(match.id, match.providerCurrency ?? 'non-EUR');
  }

  return match && isUsablePrice(match.priceMonthly) ? match.priceMonthly : null;
}

/** Providers never give servers away: a price of zero is a catalog error and must not make plans cheaper. */
export function isUsablePrice(price: number | null | undefined): price is number {
  return price != null && Number.isFinite(price) && price > 0;
}

/**
 * Resolves the lowest monthly infrastructure price (EUR) across allowed server types. Types whose price is unavailable
 * (no exchange rate) are left out.
 */
export async function resolveLowestServerTypePriceMonthly(
  providerServerTypesService: ProviderServerTypesService,
  providerId: string | null | undefined,
  allowedServerTypes: string[],
  providerDefaults?: Record<string, string>,
  options?: ServerTypeCatalogOptions,
): Promise<number | null> {
  if (!providerId?.trim() || !Array.isArray(allowedServerTypes) || allowedServerTypes.length === 0) {
    return null;
  }

  const types = options
    ? await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults, options)
    : await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults);
  const allowed = new Set(allowedServerTypes);
  let lowest: number | null = null;

  for (const st of types) {
    if (!allowed.has(st.id) || st.priceUnavailable || !isUsablePrice(st.priceMonthly)) continue;

    if (lowest === null || st.priceMonthly < lowest) {
      lowest = st.priceMonthly;
    }
  }

  return lowest;
}

/**
 * Display paths only: no price instead of a failed response when the price needs an exchange rate that does not exist
 * or the provider catalog cannot be read (missing credentials, outage). Never use in paths that charge money.
 */
export function ignoreProviderPriceUnavailable(error: unknown): undefined {
  if (error instanceof ProviderPriceUnavailableException || error instanceof ProviderCatalogUnavailableException) {
    return undefined;
  }

  throw error;
}

export const BILLING_BASE_PRICE_CONFIG_KEY = 'billingBasePrice';
/** Cost of the first period at the provider when it differs from `billingBasePrice` (domains: registration). */
export const BILLING_FIRST_BASE_PRICE_CONFIG_KEY = 'billingFirstBasePrice';

/**
 * Builds the backorder `requestedConfigSnapshot` from customer input plus resolved
 * server-type pricing fields computed before availability checks.
 */
export function buildBackorderRequestedConfigSnapshot(
  sanitizedRequested: Record<string, unknown>,
  effectiveConfig: Record<string, unknown>,
): Record<string, unknown> {
  const snapshot: Record<string, unknown> = { ...sanitizedRequested };
  const serverType = effectiveConfig['serverType'];

  if (typeof serverType === 'string' && serverType.trim()) {
    snapshot.serverType = serverType.trim();
  }

  const billingBasePrice = extractBillingBasePriceOverride(effectiveConfig);

  if (billingBasePrice != null) {
    snapshot[BILLING_BASE_PRICE_CONFIG_KEY] = billingBasePrice;
  }

  return snapshot;
}

export interface SubscriptionItemBillingContext {
  configSnapshot?: Record<string, unknown>;
  serviceType?: {
    provider?: string | null;
    providerDefaults?: Record<string, string>;
  };
}

export type PlanBasePriceSource = Pick<
  ServicePlanEntity,
  'autoRecalculatePriceDaily' | 'allowCustomerServerTypeSelection' | 'basePrice' | 'pricingVariant'
>;

/**
 * Plans without daily recalculation and without a server type choice have one fixed price: their own base price. The
 * provider's current price must never replace it, neither on orders nor on bills.
 */
function hasFixedBasePrice(plan: PlanBasePriceSource): boolean {
  return (
    plan.autoRecalculatePriceDaily !== true &&
    plan.allowCustomerServerTypeSelection !== true &&
    Number(plan.basePrice) > 0
  );
}

/**
 * Resolves per-subscription infrastructure base price from item snapshots, falling back to
 * live provider catalog lookup when only serverType was persisted (legacy orders). `undefined`: the plan's own base
 * price applies (always for plans with a fixed price and no frozen base).
 */
export async function resolveSubscriptionBillingBaseOverride(
  items: SubscriptionItemBillingContext[],
  plan: PlanBasePriceSource,
  providerServerTypesService: ProviderServerTypesService,
): Promise<number | undefined> {
  // Own prices of customer cloud accounts never contain the server: the platform may have no credentials to ask.
  if (!items.length || ignoresInfrastructureBase(plan)) {
    return undefined;
  }

  for (const item of items) {
    const fromSnapshot = extractBillingBasePriceOverride(item.configSnapshot);

    if (fromSnapshot != null) {
      return fromSnapshot;
    }
  }

  if (hasFixedBasePrice(plan)) {
    return undefined;
  }

  for (const item of items) {
    const serverType = item.configSnapshot?.['serverType'];

    if (typeof serverType !== 'string' || !serverType.trim()) {
      continue;
    }

    const provider = item.serviceType?.provider;

    // Regional catalogs have no single price per type: without a frozen base the plan's base price applies.
    if (provider && providerServerTypesService.isRegionalCatalog?.(provider)) {
      continue;
    }

    const providerDefaults = normalizeStoredProviderDefaults(item.serviceType?.providerDefaults);
    const priceMonthly = await resolveServerTypePriceMonthly(
      providerServerTypesService,
      provider,
      serverType,
      providerDefaults,
    );

    if (priceMonthly != null) {
      return priceMonthly;
    }
  }

  return undefined;
}

/**
 * Resolves infrastructure base price from a config snapshot (e.g. backorder requested config).
 */
export async function resolveConfigSnapshotBillingBaseOverride(
  configSnapshot: Record<string, unknown> | undefined,
  serviceType: SubscriptionItemBillingContext['serviceType'] | undefined,
  plan: PlanBasePriceSource,
  providerServerTypesService: ProviderServerTypesService,
): Promise<number | undefined> {
  if (ignoresInfrastructureBase(plan)) {
    return undefined;
  }

  const fromSnapshot = extractBillingBasePriceOverride(configSnapshot);

  if (fromSnapshot != null) {
    return fromSnapshot;
  }

  if (hasFixedBasePrice(plan)) {
    return undefined;
  }

  const serverType = configSnapshot?.['serverType'];

  if (typeof serverType !== 'string' || !serverType.trim()) {
    return undefined;
  }

  if (serviceType?.provider && providerServerTypesService.isRegionalCatalog?.(serviceType.provider)) {
    return undefined;
  }

  const priceMonthly = await resolveServerTypePriceMonthly(
    providerServerTypesService,
    serviceType?.provider,
    serverType,
    normalizeStoredProviderDefaults(serviceType?.providerDefaults),
  );

  return priceMonthly ?? undefined;
}

/**
 * Resolves gross total price for one billing period (incl. VAT), using plan margin
 * rules, server-type overrides, and the plan's tax category.
 */
export async function resolvePeriodTotalPrice(
  plan: ServicePlanEntity,
  pricingService: PricingService,
  taxCalculationService: TaxCalculationService,
  providerServerTypesService: ProviderServerTypesService,
  context: {
    items?: SubscriptionItemBillingContext[];
    configSnapshot?: Record<string, unknown>;
    serviceType?: SubscriptionItemBillingContext['serviceType'];
    computeOptions?: import('../services/tax-calculation.service').ComputeLinesOptions;
  },
): Promise<number> {
  let basePriceOverride: number | undefined;

  if (context.items?.length) {
    basePriceOverride = await resolveSubscriptionBillingBaseOverride(context.items, plan, providerServerTypesService);
  } else {
    basePriceOverride = await resolveConfigSnapshotBillingBaseOverride(
      context.configSnapshot,
      context.serviceType,
      plan,
      providerServerTypesService,
    );
  }

  const netPrice = pricingService.calculate(plan, basePriceOverride).totalPrice;
  const taxCategory = resolvePlanTaxCategory(plan);

  return taxCalculationService.computeLines(
    [
      {
        description: 'Subscription period',
        quantity: 1,
        unitPriceNet: netPrice,
        taxCategory,
      },
    ],
    context.computeOptions,
  ).totalGross;
}

export function extractBillingBasePriceOverride(
  configSnapshot: Record<string, unknown> | undefined,
): number | undefined {
  return priceOfConfig(configSnapshot, BILLING_BASE_PRICE_CONFIG_KEY);
}

export function extractFirstBillingBasePrice(configSnapshot: Record<string, unknown> | undefined): number | undefined {
  return priceOfConfig(configSnapshot, BILLING_FIRST_BASE_PRICE_CONFIG_KEY);
}

function priceOfConfig(configSnapshot: Record<string, unknown> | undefined, key: string): number | undefined {
  if (!configSnapshot) return undefined;

  const value = configSnapshot[key];

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}
