import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectLinksController } from './admin-interconnect-links.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectLinksController', () => {
  const links = serviceMock(['listLinks', 'updateLink', 'rotatePsk']);
  const linkEndpoints = serviceMock(['listEndpointCandidates']);
  const controller = new AdminInterconnectLinksController(links as never, linkEndpoints as never);

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectLinksController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/links',
      'GET networks/:networkId/links/:linkId/endpoint-candidates',
      'PATCH networks/:networkId/links/:linkId',
      'POST networks/:networkId/links/:linkId/psk/rotate',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectLinksController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectLinksController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('listLinks asks the service on behalf of the administrator', async () => {
    await controller.listLinks('network-1', REQUEST);

    expect(links.listLinks).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('listEndpointCandidates asks the service on behalf of the administrator', async () => {
    await controller.listEndpointCandidates('network-1', 'link-1', REQUEST);

    expect(linkEndpoints.listEndpointCandidates).toHaveBeenCalledWith('network-1', 'link-1', ACTOR);
  });

  it('updateLink asks the service on behalf of the administrator', async () => {
    await controller.updateLink('network-1', 'link-1', {} as never, REQUEST);

    expect(links.updateLink).toHaveBeenCalledWith('network-1', 'link-1', {}, ACTOR);
  });

  it('rotatePsk asks the service on behalf of the administrator', async () => {
    await controller.rotatePsk('network-1', 'link-1', {} as never, REQUEST);

    expect(links.rotatePsk).toHaveBeenCalledWith('network-1', 'link-1', {}, ACTOR);
  });
});
