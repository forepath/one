import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { HETZNER_PROVIDER } from './contributions/hetzner.provider';

export default defineContributor({
  key: 'hetzner',
  family: 'provider',
  displayName: 'Hetzner',
  apiVersion: 1,
  contributes: [cloudProvider(HETZNER_PROVIDER)],
});
