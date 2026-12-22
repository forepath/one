import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY, UserRole } from '@forepath/identity/backend';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { validateContributorNestModule } from '../../../utils/contributor-nest.types';
import { InterconnectLinkUpdateDto } from '../dto/interconnect.dto';
import { InterconnectContributorModule } from '../interconnect.contributor.module';

import { AdminInterconnectServiceController } from './admin-interconnect-service.controller';
import { AdminInterconnectController } from './admin-interconnect.controller';
import { InterconnectServiceController } from './interconnect-service.controller';
import { InterconnectController } from './interconnect.controller';

type Controller = { prototype: object; name: string };

function routes(controller: Controller) {
  const prototype = controller.prototype as Record<string, object>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => ({
      name,
      route: `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, prototype[name]) as RequestMethod]} ${Reflect.getMetadata(PATH_METADATA, prototype[name]) as string}`,
      scopes: (Reflect.getMetadata(REQUIRE_SCOPES_KEY, prototype[name]) as string[] | undefined) ?? [],
      throttled: Reflect.getMetadataKeys(prototype[name]).some((key) => String(key).includes('THROTTLER')),
    }));
}

describe('Interconnect controllers', () => {
  it('passes the contributor path allowlist and the PAT scope catalog', () => {
    expect(() =>
      validateContributorNestModule({
        source: 'addon',
        sourceKey: 'interconnect',
        nestModule: InterconnectContributorModule,
      }),
    ).not.toThrow();
  });

  it.each([InterconnectController, InterconnectServiceController])(
    '%p: interconnect:read on reads, interconnect:write and throttling on writes',
    (controller) => {
      for (const route of routes(controller)) {
        const read = route.route.startsWith('GET ');

        expect(route.scopes).toEqual([read ? 'interconnect:read' : 'interconnect:write']);
        expect(route.throttled).toBe(!read);
      }
    },
  );

  it.each([AdminInterconnectController, AdminInterconnectServiceController])(
    '%p: admins and managers only, interconnect:admin',
    (controller) => {
      expect(Reflect.getMetadata(USERS_ROLES_KEY, controller)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);

      for (const route of routes(controller)) expect(route.scopes).toEqual(['interconnect:admin']);
    },
  );

  it('exposes the customer API (networks, members, links, subnets, policy, routing, peerings, history)', () => {
    const list = routes(InterconnectController).map((route) => route.route);

    expect(list).toEqual(
      expect.arrayContaining([
        'GET networks',
        'GET services',
        'POST networks',
        'POST networks/:networkId/members/servers',
        'POST networks/:networkId/members/external',
        'GET networks/:networkId/external-members/:memberId/config',
        'POST networks/:networkId/links/:linkId/psk/rotate',
        'GET networks/:networkId/links/:linkId/endpoint-candidates',
        'PUT networks/:networkId/policy',
        'POST networks/:networkId/routing/bgp-peers',
        'POST networks/:networkId/peerings',
        'POST peerings/accept',
        'POST networks/:networkId/peerings/:peeringId/confirm-prefixes',
        'POST networks/:networkId/peerings/:peeringId/reject-prefixes',
        'GET networks/:networkId/history',
      ]),
    );
    expect(list).toHaveLength(35);
    // Admins manage existing networks but never create them for customers or accept invitations.
    expect(routes(AdminInterconnectController).map((route) => route.route)).not.toEqual(
      expect.arrayContaining(['POST networks']),
    );
    expect(routes(AdminInterconnectController)).toHaveLength(33);
    expect(routes(AdminInterconnectController).map((route) => route.route)).toEqual(
      expect.arrayContaining([
        'GET services',
        'POST networks/:networkId/members/servers',
        'GET networks/:networkId/links/:linkId/endpoint-candidates',
      ]),
    );
  });

  it('accepts IP addresses, null and empty strings as link endpoint pins', () => {
    const errors = (body: Record<string, unknown>) =>
      validateSync(plainToInstance(InterconnectLinkUpdateDto, body)).map((error) => error.property);

    expect(errors({ endpointA: '10.0.0.2', endpointB: '2001:db8::1' })).toEqual([]);
    expect(errors({ endpointA: null, endpointB: '' })).toEqual([]);
    expect(errors({ endpointA: 'host.example.com', endpointB: '10.0.0.2; rm -rf /' })).toEqual([
      'endpointA',
      'endpointB',
    ]);
  });
});
