import type {
  ProviderDetail,
  ServiceKind,
  ServiceTypeResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';

export function isDomainPlan(plan: { serviceKind?: ServiceKind } | null | undefined): boolean {
  return plan?.serviceKind === 'domain';
}

/** Provider default of domain plans: the endings customers can order. */
export const DOMAIN_TLDS_CONFIG_KEY = 'domainTlds';

/** Service types of registrars (a service type never mixes registrars and server providers). */
export function isDomainServiceType(
  serviceTypeId: string | null | undefined,
  serviceTypes: readonly ServiceTypeResponse[],
  providers: readonly ProviderDetail[],
): boolean {
  const type = serviceTypes.find(({ id }) => id === serviceTypeId);
  const allowed = type?.allowedProviders?.length ? type.allowedProviders : type?.provider ? [type.provider] : [];

  return providers.some(({ id, serviceKind }) => serviceKind === 'domain' && allowed.includes(id));
}
