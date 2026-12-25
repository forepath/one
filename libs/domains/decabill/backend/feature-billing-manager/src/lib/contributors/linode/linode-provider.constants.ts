import { buildCloudProviderMetadata } from '../shared/cloud-provider.metadata';

export const LINODE_PROVIDER_ID = 'linode';

/** Currency of the catalog prices. */
export const LINODE_CATALOG_CURRENCY = 'USD';

export const LINODE_PROVIDER_METADATA = buildCloudProviderMetadata({
  providerId: LINODE_PROVIDER_ID,
  displayName: 'Akamai (Linode)',
});
