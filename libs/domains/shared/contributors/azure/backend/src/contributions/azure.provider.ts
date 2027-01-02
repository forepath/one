import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { AzureClient } from '../clients/azure.client';
import { AZURE_CREDENTIALS, AZURE_LOCATIONS } from '../constants/azure.constants';

export const AZURE_PROVIDER: CloudProvider = {
  client: AzureClient,
  credentials: AZURE_CREDENTIALS,
  currency: 'EUR',
  defaults: { location: 'germanywestcentral', serverType: 'Standard_B2ats_v2' },
  locations: AZURE_LOCATIONS,
  planSettings: {
    diskSizeGb: {
      input: 'diskSizeGb',
      type: 'number',
      default: 32,
      description: 'System disk size in GB, included in the base price (default 32)',
    },
    // Its own name, so that one plan can offer AWS and Azure with a group each.
    networkSecurityGroupId: {
      input: 'securityGroupId',
      type: 'string',
      description:
        'Optional resource ID of a network security group (a group that allows all inbound traffic is created when empty)',
      perAccount: true,
    },
  },
};
