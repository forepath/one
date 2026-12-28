import { buildCloudProviderMetadata } from '../shared/cloud-provider.metadata';

export const DATAFOREST_PROVIDER_ID = 'dataforest';

/** Currency of the catalog prices. */
export const DATAFOREST_CATALOG_CURRENCY = 'EUR';

export const DATAFOREST_PROVIDER_METADATA = buildCloudProviderMetadata({
  providerId: DATAFOREST_PROVIDER_ID,
  displayName: 'dataforest',
  // Disks only grow: dataforest offers no smaller plans for an existing server.
  supportsServerTypeDowngrade: false,
});
