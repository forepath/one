/** What a provider delivers. Service types never mix kinds. */
export const SERVICE_KINDS = ['server', 'domain'] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

const providerKinds = new Map<string, ServiceKind>();
const addonModuleKinds = new Map<string, readonly ServiceKind[]>();

/** Filled by the provider registry; providers without a kind deliver servers. */
export function registerProviderKind(providerId: string, kind: ServiceKind | undefined): void {
  providerKinds.set(providerId, kind ?? 'server');
}

export function providerKindOf(providerId: string | null | undefined): ServiceKind {
  return providerKinds.get(providerId?.trim() ?? '') ?? 'server';
}

export function isDomainProvider(providerId: string | null | undefined): boolean {
  return providerKindOf(providerId) === 'domain';
}

/** Filled by the add-on module registry; modules without kinds, and scripts, need a server. */
export function registerAddonModuleKinds(moduleKey: string, kinds: readonly ServiceKind[] | undefined): void {
  addonModuleKinds.set(moduleKey, kinds?.length ? kinds : ['server']);
}

export function addonModuleKindsOf(moduleKey: string | null | undefined): readonly ServiceKind[] {
  return addonModuleKinds.get(moduleKey?.trim() ?? '') ?? ['server'];
}

/** Kind of the services of a plan or service type, from its first provider. */
export function serviceKindOf(
  serviceType:
    | {
        provider?: string | null;
        allowedProviders?: string[] | null;
      }
    | null
    | undefined,
): ServiceKind {
  return providerKindOf(serviceType?.allowedProviders?.find((id) => id?.trim()) ?? serviceType?.provider);
}
