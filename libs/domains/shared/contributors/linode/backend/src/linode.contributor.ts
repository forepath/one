import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { LINODE_PROVIDER } from './contributions/linode.provider';

export default defineContributor({
  key: 'linode',
  family: 'provider',
  displayName: 'Akamai (Linode)',
  apiVersion: 1,
  contributes: [cloudProvider(LINODE_PROVIDER)],
});
