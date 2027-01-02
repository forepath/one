import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { DATAFOREST_PROVIDER } from './contributions/dataforest.provider';

export default defineContributor({
  key: 'dataforest',
  family: 'provider',
  displayName: 'dataforest',
  apiVersion: 1,
  contributes: [cloudProvider(DATAFOREST_PROVIDER)],
});
