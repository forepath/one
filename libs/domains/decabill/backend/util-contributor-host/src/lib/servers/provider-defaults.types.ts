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
