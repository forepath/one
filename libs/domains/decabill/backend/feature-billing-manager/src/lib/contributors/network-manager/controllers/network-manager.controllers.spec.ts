import { REQUIRE_SCOPES_KEY } from '@forepath/identity/backend';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { AdminNetworkManagerController } from './admin-network-manager.controller';
import { AdminNetworkPresetsController } from './admin-network-presets.controller';
import { NetworkManagerController } from './network-manager.controller';
import { NetworkPresetsController } from './network-presets.controller';

function routes(controller: { prototype: object }): string[] {
  return Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => {
      const handler = (controller.prototype as Record<string, unknown>)[name] as object;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string;

      return `${RequestMethod[method]} ${path}`;
    });
}

describe('Network Manager controllers', () => {
  it.each([NetworkManagerController, AdminNetworkManagerController])(
    '%p installs the tooling but never removes it (only the add-on teardown does)',
    (controller) => {
      const list = routes(controller);

      expect(list).toContain('POST tooling/install');
      expect(list.some((route) => route.includes('uninstall'))).toBe(false);
      expect(list).toHaveLength(31);
      expect(list).toEqual(
        expect.arrayContaining([
          'POST bonds',
          'PATCH bonds/:entryId',
          'DELETE bonds/:entryId',
          'POST vlans',
          'PATCH vlans/:entryId',
          'DELETE vlans/:entryId',
        ]),
      );
    },
  );

  it('guards the bond and VLAN writes like every other write (customer: network:write + throttle, admin: network:admin)', () => {
    for (const name of ['createBond', 'updateBond', 'deleteBond', 'createVlan', 'updateVlan', 'deleteVlan']) {
      const customer = (NetworkManagerController.prototype as unknown as Record<string, object>)[name];
      const admin = (AdminNetworkManagerController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, customer)).toEqual(['network:write']);
      expect(Reflect.getMetadataKeys(customer).some((key) => String(key).startsWith('THROTTLER'))).toBe(true);
      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, admin)).toEqual(['network:admin']);
    }
  });

  it.each([
    [NetworkManagerController, AdminNetworkManagerController, 31],
    [NetworkPresetsController, AdminNetworkPresetsController, 8],
  ])('%p has an admin twin; every route has a scope, every write a limit', (customer, admin, count) => {
    expect(routes(customer)).toHaveLength(count);
    expect(routes(admin)).toEqual(routes(customer));

    for (const name of Object.getOwnPropertyNames(customer.prototype).filter((key) => key !== 'constructor')) {
      const handler = (customer.prototype as unknown as Record<string, object>)[name];
      const twin = (admin.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, twin)).toEqual(['network:admin']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });

  it('passes the caller on: customers with their id, admins only as admins', async () => {
    const presets = { list: jest.fn(), services: jest.fn() };
    const customer = new NetworkPresetsController(presets as never);
    const admin = new AdminNetworkPresetsController(presets as never);

    await customer.list({ kind: 'ips' }, { user: { id: 'user-1', roles: ['user'] } } as never);
    expect(presets.list).toHaveBeenLastCalledWith('ips', { userId: 'user-1', actorUserId: 'user-1' });
    await expect(customer.list({ kind: 'ips' }, {} as never)).rejects.toThrow();
    await expect(admin.list({ kind: 'ips' }, { user: { id: 'user-1', roles: ['user'] } } as never)).rejects.toThrow();
  });
});
