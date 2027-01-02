import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { AwsClient } from '../clients/aws.client';
import { AWS_CREDENTIALS, AWS_LOCATIONS } from '../constants/aws.constants';

export const AWS_PROVIDER: CloudProvider = {
  client: AwsClient,
  credentials: AWS_CREDENTIALS,
  currency: 'USD',
  defaults: { location: 'eu-central-1', serverType: 't3.micro' },
  locations: AWS_LOCATIONS,
  planSettings: {
    diskSizeGb: {
      input: 'diskSizeGb',
      type: 'number',
      default: 32,
      description: 'System disk size in GB, included in the base price (default 32)',
    },
    subnetId: {
      input: 'subnetId',
      type: 'string',
      description: 'Optional subnet ID (default VPC when empty)',
      perAccount: true,
    },
    securityGroupId: {
      input: 'securityGroupId',
      type: 'string',
      description: 'Optional security group ID (a group that allows all inbound traffic is created when empty)',
      perAccount: true,
    },
  },
};
