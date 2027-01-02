import { type FakeResponse, fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';
import type { AxiosRequestConfig } from 'axios';

import type { AzureSku } from '../types/azure.types';

export const AZURE_TEST_ID = '11111111-2222-3333-4444-555555555555';
export const AZURE_TEST_CREDENTIALS = {
  tenantId: AZURE_TEST_ID,
  clientId: AZURE_TEST_ID,
  clientSecret: 'azure-secret-value',
  subscriptionId: AZURE_TEST_ID,
};

export function azureSku(name: string, extra: Partial<AzureSku> = {}, architecture = 'x64'): AzureSku {
  return {
    name,
    resourceType: 'virtualMachines',
    capabilities: [
      { name: 'vCPUs', value: '2' },
      { name: 'MemoryGB', value: '4' },
      { name: 'CpuArchitectureType', value: architecture },
      { name: 'HyperVGenerations', value: 'V1,V2' },
    ],
    ...extra,
  };
}

/** Answers the sign-in and the sizes; everything else goes to the handler. */
export function fakeAzure(
  handler: (method: string, url: string, config: AxiosRequestConfig) => FakeResponse = () => ({}),
): ReturnType<typeof fakeHttp> {
  return fakeHttp((method, url, config) => {
    if (url.startsWith('https://login.microsoftonline.com/')) {
      return { data: { access_token: 't', expires_in: 3600 } };
    }

    if (url.endsWith('/skus')) {
      return { data: { value: [azureSku('Standard_B2s'), azureSku('Standard_B2ps_v2', {}, 'Arm64')] } };
    }

    return handler(method, url, config);
  });
}
