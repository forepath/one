import type { ProviderDetail, ServicePlanResponse } from '@forepath/decabill/frontend/data-access-billing-console';

/** Whether the plan's server types or prices depend on the region, so a region change reloads them. */
export function serverTypesDependOnRegion(
  plan: Pick<ServicePlanResponse, 'autoRecalculatePriceDaily'> | null | undefined,
  provider: Pick<ProviderDetail, 'hasRegionalCatalog'> | null | undefined,
): boolean {
  return plan?.autoRecalculatePriceDaily === true || provider?.hasRegionalCatalog === true;
}

/**
 * Providers a customer can choose: those the platform has credentials for, plus the provider of the chosen own cloud
 * account. Plans that require an own cloud account offer all their providers. Responses without `orderableProviders`
 * (older API) keep the plan's list.
 */
export function selectableOrderProviders(
  plan: Pick<ServicePlanResponse, 'orderableProviders' | 'customerCloudAccountMode'>,
  allowedProviders: readonly string[],
  cloudAccountProviderId?: string | null,
): string[] {
  const orderable = plan.orderableProviders;

  if (!orderable || plan.customerCloudAccountMode === 'required') {
    return [...allowedProviders];
  }

  return allowedProviders.filter(
    (providerId) => orderable.includes(providerId) || providerId === cloudAccountProviderId,
  );
}

/**
 * Regions the platform's provider account offers (AWS regions, for example, must be enabled first). Keeps every option
 * while the account's regions are unknown.
 */
export function offeredRegions(options: readonly string[], accountRegions: Iterable<string>): string[] {
  const known = new Set(accountRegions);
  const offered = options.filter((region) => known.has(region));

  return offered.length > 0 ? offered : [...options];
}
