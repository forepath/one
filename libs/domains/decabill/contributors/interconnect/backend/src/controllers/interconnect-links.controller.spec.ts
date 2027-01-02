import { UserRole } from '@forepath/shared/backend/util-access';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { InterconnectLinkUpdateDto } from '../dto/interconnect-links.dto';
import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { InterconnectLinksController } from './interconnect-links.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('InterconnectLinksController', () => {
  const links = serviceMock(['listLinks', 'updateLink', 'rotatePsk']);
  const linkEndpoints = serviceMock(['listEndpointCandidates']);
  const controller = new InterconnectLinksController(links as never, linkEndpoints as never);

  it('has these routes', () => {
    expect(routesOf(InterconnectLinksController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/links',
      'GET networks/:networkId/links/:linkId/endpoint-candidates',
      'PATCH networks/:networkId/links/:linkId',
      'POST networks/:networkId/links/:linkId/psk/rotate',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const route of routesOf(InterconnectLinksController)) {
      const reads = route.route.startsWith('GET ');

      expect(route.scopes).toEqual([reads ? 'interconnect:read' : 'interconnect:write']);
      expect(route.throttled).toBe(!reads);
    }
  });

  it('listLinks asks the service on behalf of the customer', async () => {
    await controller.listLinks('network-1', REQUEST);

    expect(links.listLinks).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('listEndpointCandidates asks the service on behalf of the customer', async () => {
    await controller.listEndpointCandidates('network-1', 'link-1', REQUEST);

    expect(linkEndpoints.listEndpointCandidates).toHaveBeenCalledWith('network-1', 'link-1', ACTOR);
  });

  it('updateLink asks the service on behalf of the customer', async () => {
    await controller.updateLink('network-1', 'link-1', {} as never, REQUEST);

    expect(links.updateLink).toHaveBeenCalledWith('network-1', 'link-1', {}, ACTOR);
  });

  it('rotatePsk asks the service on behalf of the customer', async () => {
    await controller.rotatePsk('network-1', 'link-1', {} as never, REQUEST);

    expect(links.rotatePsk).toHaveBeenCalledWith('network-1', 'link-1', {}, ACTOR);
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
