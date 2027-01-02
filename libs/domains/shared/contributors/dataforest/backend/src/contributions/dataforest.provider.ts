import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { DataforestClient } from '../clients/dataforest.client';
import { DATAFOREST_CREDENTIALS, DATAFOREST_LOCATIONS } from '../constants/dataforest.constants';

export const DATAFOREST_PROVIDER: CloudProvider = {
  client: DataforestClient,
  credentials: DATAFOREST_CREDENTIALS,
  currency: 'EUR',
  defaults: {
    location: 'fra01',
    serverType: 'entry-c1-m2-s20',
    // The image dataforest names in its documentation.
    image: 'debian-13',
  },
  locations: DATAFOREST_LOCATIONS,
  assignsPublicIpLate: true,
  // Disks only grow: dataforest offers no smaller plans for an existing server.
  growsOnly: true,
};
