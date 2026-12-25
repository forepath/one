import { buildCloudProviderMetadata } from '../shared/cloud-provider.metadata';

export const VULTR_PROVIDER_ID = 'vultr';

/** Currency of the catalog prices. */
export const VULTR_CATALOG_CURRENCY = 'USD';

export const VULTR_PROVIDER_METADATA = buildCloudProviderMetadata({
  providerId: VULTR_PROVIDER_ID,
  displayName: 'Vultr',
  // Disks only grow: Vultr offers no smaller plans for an existing server.
  supportsServerTypeDowngrade: false,
});
