import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { VULTR_PROVIDER } from './contributions/vultr.provider';

export default defineContributor({
  key: 'vultr',
  family: 'provider',
  displayName: 'Vultr',
  apiVersion: 1,
  contributes: [cloudProvider(VULTR_PROVIDER)],
});
