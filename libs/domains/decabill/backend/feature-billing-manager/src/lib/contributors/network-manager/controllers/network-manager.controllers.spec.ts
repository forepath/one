import { REQUIRE_SCOPES_KEY } from '@forepath/identity/backend';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { AdminNetworkManagerController } from './admin-network-manager.controller';
import { NetworkManagerController } from './network-manager.controller';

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
      expect(list).toHaveLength(20);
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
});
