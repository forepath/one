import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { InterconnectServiceController } from './interconnect-service.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('InterconnectServiceController', () => {
  const overview = serviceMock(['getOverview', 'refresh', 'retry']);
  const controller = new InterconnectServiceController(overview as never);

  it('has these routes', () => {
    expect(routesOf(InterconnectServiceController).map(({ route }) => route)).toEqual([
      'GET /',
      'POST refresh',
      'POST retry',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const route of routesOf(InterconnectServiceController)) {
      const reads = route.route.startsWith('GET ');

      expect(route.scopes).toEqual([reads ? 'interconnect:read' : 'interconnect:write']);
      expect(route.throttled).toBe(!reads);
    }
  });

  it('getOverview asks the service on behalf of the customer', async () => {
    await controller.getOverview('sub-1', 'item-1', REQUEST);

    expect(overview.getOverview).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });

  it('refresh asks the service on behalf of the customer', async () => {
    await controller.refresh('sub-1', 'item-1', REQUEST);

    expect(overview.refresh).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });

  it('retry asks the service on behalf of the customer', async () => {
    await controller.retry('sub-1', 'item-1', REQUEST);

    expect(overview.retry).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });
});
