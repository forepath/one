import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { AZURE_PROVIDER } from './contributions/azure.provider';

export default defineContributor({
  key: 'azure',
  family: 'provider',
  displayName: 'Azure',
  apiVersion: 1,
  contributes: [cloudProvider(AZURE_PROVIDER)],
});
