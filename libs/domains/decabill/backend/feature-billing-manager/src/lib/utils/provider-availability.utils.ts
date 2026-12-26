import {
  CustomerCloudAccountMode,
  normalizeCustomerCloudAccountMode,
} from '../cloud-accounts/constants/customer-cloud.constants';

import { hasCompleteProviderCredentials } from './provider-env-defaults.utils';
import { resolveEffectiveProvider, resolvePlanAllowedProviders } from './provider-selection.utils';

type PlanProviders = Parameters<typeof resolvePlanAllowedProviders>[0];
type ServiceTypeProviders = Parameters<typeof resolvePlanAllowedProviders>[1] & {
  providerDefaults?: Record<string, string> | null;
};

/** Whether the platform can run servers of a provider: a complete credential set on the service type or the tenant. */
export function isProviderUsable(providerId: string, serviceType: ServiceTypeProviders): boolean {
  return hasCompleteProviderCredentials(providerId, serviceType.providerDefaults);
}

/** Providers of a plan the platform has credentials for. */
export function usablePlanProviders(plan: PlanProviders, serviceType: ServiceTypeProviders): string[] {
  const allowed = resolvePlanAllowedProviders(plan, serviceType);

  return (plan.allowCustomerProviderSelection === true ? allowed : allowed.slice(0, 1)).filter((providerId) =>
    isProviderUsable(providerId, serviceType),
  );
}

/**
 * Provider of an order. Without a requested one, plans with provider selection preselect the first provider that has
 * credentials; plans without selection keep their provider.
 */
export function resolveOrderProvider(
  serviceType: ServiceTypeProviders,
  plan: PlanProviders,
  requestedConfig?: Record<string, unknown>,
): string | null {
  const requested = typeof requestedConfig?.['provider'] === 'string' && requestedConfig['provider'].trim() !== '';

  if (plan.allowCustomerProviderSelection === true && !requested) {
    return usablePlanProviders(plan, serviceType)[0] ?? resolveEffectiveProvider(serviceType, plan);
  }

  return resolveEffectiveProvider(serviceType, plan, requestedConfig);
}

/**
 * Whether a plan can be ordered at all: it deploys nothing, has a provider with credentials, or runs in the customer's
 * own cloud account.
 */
export function isPlanOrderable(
  plan: PlanProviders & { customerCloudAccountMode?: string | null },
  serviceType: ServiceTypeProviders | null | undefined,
): boolean {
  return (
    !serviceType ||
    resolvePlanAllowedProviders(plan, serviceType).length === 0 ||
    usablePlanProviders(plan, serviceType).length > 0 ||
    normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode) !== CustomerCloudAccountMode.PROHIBITED
  );
}
