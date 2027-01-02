import { FALLBACK_PROVISIONING_DEFAULTS } from './constants/provider-defaults.constants';
import type { ProviderProvisioningDefaults } from './provider-defaults.types';

const providerDefaults = new Map<string, ProviderProvisioningDefaults>();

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
  return providerDefaults.get(providerId?.trim() ?? '')?.region ?? FALLBACK_PROVISIONING_DEFAULTS.region;
}

/** Fallback server type; providers without one keep the historic Hetzner fallback. */
export function fallbackServerTypeOf(providerId: string | null | undefined): string {
  return providerDefaults.get(providerId?.trim() ?? '')?.serverType ?? FALLBACK_PROVISIONING_DEFAULTS.serverType;
}

/** Whether a region belongs to the provider (true when the provider's regions are unknown). */
export function isRegionOfProvider(providerId: string | null | undefined, region: string): boolean {
  const regions = providerDefaults.get(providerId?.trim() ?? '')?.regions;

  return !regions?.length || regions.includes(region);
}
