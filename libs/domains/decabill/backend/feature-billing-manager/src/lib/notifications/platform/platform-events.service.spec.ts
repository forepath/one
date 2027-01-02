import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { PlatformEventsService } from './platform-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('PlatformEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes identity user lifecycle events with tenant scope', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new PlatformEventsService(createEvents(dispatcher));
    const payload = {
      id: 'user-1',
      email: 'user@example.com',
      role: 'user',
    };

    publisher.publishUserCreated(payload);
    publisher.publishUserUpdated(payload);
    publisher.publishUserDeleted(payload);

    expect(dispatcher.publish).toHaveBeenNthCalledWith(1, {
      type: 'user.created',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
    expect(dispatcher.publish).toHaveBeenNthCalledWith(2, {
      type: 'user.updated',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
    expect(dispatcher.publish).toHaveBeenNthCalledWith(3, {
      type: 'user.deleted',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: payload,
    });
  });
});
