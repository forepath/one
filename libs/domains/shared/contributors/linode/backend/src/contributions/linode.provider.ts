import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { LinodeClient } from '../clients/linode.client';
import { LINODE_CREDENTIALS, LINODE_LOCATIONS } from '../constants/linode.constants';

export const LINODE_PROVIDER: CloudProvider = {
  client: LinodeClient,
  credentials: LINODE_CREDENTIALS,
  currency: 'USD',
  defaults: { location: 'eu-central', serverType: 'g6-nanode-1' },
  locations: LINODE_LOCATIONS,
};
