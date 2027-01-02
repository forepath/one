import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { DigitalOceanClient } from '../clients/digital-ocean.client';
import {
  DIGITAL_OCEAN_CREDENTIALS,
  DIGITAL_OCEAN_FALLBACK_IMAGES,
  DIGITAL_OCEAN_LOCATIONS,
} from '../constants/digital-ocean.constants';

export const DIGITAL_OCEAN_PROVIDER: CloudProvider = {
  client: DigitalOceanClient,
  credentials: DIGITAL_OCEAN_CREDENTIALS,
  currency: 'USD',
  defaults: { location: 'fra1', serverType: 's-1vcpu-1gb', image: 'ubuntu-22.04' },
  locations: DIGITAL_OCEAN_LOCATIONS,
  fallbackImages: { ids: DIGITAL_OCEAN_FALLBACK_IMAGES, architectures: ['x86'] },
  assignsPublicIpLate: true,
  hasOneCatalog: true,
  sharesPrivateNetwork: true,
};
