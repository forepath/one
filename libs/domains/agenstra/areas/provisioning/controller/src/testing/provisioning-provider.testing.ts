import type { ProvisioningProvider } from '../types/provisioning-provider.types';

export const SERVER = {
  serverId: 's1',
  name: 'server',
  publicIp: '192.0.2.4',
  privateIp: '10.0.0.4',
  endpoint: 'https://192.0.2.4:3000',
  status: 'running',
  metadata: { region: 'x1' },
};

/** A cloud that always works. */
export function createProvider({
  type = 'acme',
  ...others
}: Partial<ProvisioningProvider> & { type?: string } = {}): jest.Mocked<ProvisioningProvider> {
  return {
    getType: jest.fn(() => type),
    getDisplayName: jest.fn(() => type.toUpperCase()),
    getServerTypes: jest.fn(async () => []),
    getLocations: jest.fn(async () => []),
    provisionServer: jest.fn(async () => SERVER),
    deleteServer: jest.fn(async () => undefined),
    getServerInfo: jest.fn(async () => SERVER),
    ...others,
  } as jest.Mocked<ProvisioningProvider>;
}
