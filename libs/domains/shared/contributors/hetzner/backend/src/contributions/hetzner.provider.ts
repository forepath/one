import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { HetznerClient } from '../clients/hetzner.client';
import {
  HETZNER_CREDENTIALS,
  HETZNER_DEFAULT_LOCATION,
  HETZNER_FALLBACK_IMAGES,
  HETZNER_LOCATIONS,
} from '../constants/hetzner.constants';

export const HETZNER_PROVIDER: CloudProvider = {
  client: HetznerClient,
  credentials: HETZNER_CREDENTIALS,
  currency: 'EUR',
  defaults: { location: HETZNER_DEFAULT_LOCATION, serverType: 'cx11', image: 'ubuntu-22.04' },
  locations: HETZNER_LOCATIONS,
  fallbackImages: { ids: HETZNER_FALLBACK_IMAGES, architectures: ['x86', 'arm'] },
  locationSetting: 'location',
  hasOneCatalog: true,
  sharesPrivateNetwork: true,
  planSettings: {
    firewallId: {
      input: 'securityGroupId',
      type: 'number',
      description: 'Optional firewall ID to attach to server',
      perAccount: true,
    },
  },
};
