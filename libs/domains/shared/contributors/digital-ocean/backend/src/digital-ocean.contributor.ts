import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { DIGITAL_OCEAN_PROVIDER } from './contributions/digital-ocean.provider';

export default defineContributor({
  key: 'digital-ocean',
  family: 'provider',
  displayName: 'DigitalOcean',
  apiVersion: 1,
  contributes: [cloudProvider(DIGITAL_OCEAN_PROVIDER)],
});
