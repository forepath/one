import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { AWS_PROVIDER } from './contributions/aws.provider';

export default defineContributor({
  key: 'aws',
  family: 'provider',
  displayName: 'AWS',
  apiVersion: 1,
  contributes: [cloudProvider(AWS_PROVIDER)],
});
