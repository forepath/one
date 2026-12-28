/**
 * Fallback region and server type per provider, used when neither the plan nor the order names one. Built-in values
 * live here; plugin providers contribute theirs through their metadata (see `ProviderRegistryService.register`).
 */
export interface ProviderProvisioningDefaults {
  region?: string;
  serverType?: string;
  /** Regions the provider's config schema knows; plan-wide defaults of another provider are not applied to it. */
  regions?: readonly string[];
}

export const BUILT_IN_PROVIDER_DEFAULTS = {
  hetzner: { region: 'fsn1', serverType: 'cx11' },
  'digital-ocean': { region: 'fra1', serverType: 's-1vcpu-1gb' },
  vultr: { region: 'fra', serverType: 'vc2-1c-1gb' },
  linode: { region: 'eu-central', serverType: 'g6-nanode-1' },
  aws: { region: 'eu-central-1', serverType: 't3.micro' },
  azure: { region: 'germanywestcentral', serverType: 'Standard_B2ats_v2' },
  dataforest: { region: 'fra01', serverType: 'entry-c1-m2-s20' },
} as const satisfies Record<string, ProviderProvisioningDefaults>;

const providerDefaults = new Map<string, ProviderProvisioningDefaults>(Object.entries(BUILT_IN_PROVIDER_DEFAULTS));

/** Adds the values of a registered provider (undefined entries keep what is known). */
export function registerProviderProvisioningDefaults(providerId: string, defaults: ProviderProvisioningDefaults): void {
  const current = providerDefaults.get(providerId) ?? {};

  providerDefaults.set(providerId, {
    region: defaults.region ?? current.region,
    serverType: defaults.serverType ?? current.serverType,
    regions: defaults.regions?.length ? defaults.regions : current.regions,
  });
}

/** Fallback region; providers without one keep the historic Hetzner fallback. */
export function fallbackRegionOf(providerId: string | null | undefined): string {
  return providerDefaults.get(providerId?.trim() ?? '')?.region ?? BUILT_IN_PROVIDER_DEFAULTS.hetzner.region;
}

/** Fallback server type; providers without one keep the historic Hetzner fallback. */
export function fallbackServerTypeOf(providerId: string | null | undefined): string {
  return providerDefaults.get(providerId?.trim() ?? '')?.serverType ?? BUILT_IN_PROVIDER_DEFAULTS.hetzner.serverType;
}

/** Whether a region belongs to the provider (true when the provider's regions are unknown). */
export function isRegionOfProvider(providerId: string | null | undefined, region: string): boolean {
  const regions = providerDefaults.get(providerId?.trim() ?? '')?.regions;

  return !regions?.length || regions.includes(region);
}
