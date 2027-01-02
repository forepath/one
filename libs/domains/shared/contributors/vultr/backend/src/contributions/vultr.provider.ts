import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { VultrClient } from '../clients/vultr.client';
import { VULTR_CREDENTIALS, VULTR_LOCATIONS } from '../constants/vultr.constants';

export const VULTR_PROVIDER: CloudProvider = {
  client: VultrClient,
  credentials: VULTR_CREDENTIALS,
  currency: 'USD',
  defaults: { location: 'fra', serverType: 'vc2-1c-1gb' },
  locations: VULTR_LOCATIONS,
  // Disks only grow: Vultr offers no smaller plans for an existing server.
  growsOnly: true,
};
