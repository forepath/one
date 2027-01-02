import { resolveNetworkManagerConfig } from './network-manager-config.utils';

it('resolves the catalog config with clamps', () => {
  expect(resolveNetworkManagerConfig(null)).toEqual({
    customerAccess: 'write',
    rollbackSeconds: 120,
    uninstallOnDeactivation: false,
  });
  expect(
    resolveNetworkManagerConfig({
      NETWORK_CUSTOMER_ACCESS: 'READ',
      NETWORK_ROLLBACK_SECONDS: '5',
      NETWORK_UNINSTALL_ON_DEACTIVATION: 'true',
    }),
  ).toEqual({ customerAccess: 'read', rollbackSeconds: 60, uninstallOnDeactivation: true });
  expect(resolveNetworkManagerConfig({ NETWORK_ROLLBACK_SECONDS: '9999' }).rollbackSeconds).toBe(600);
});
