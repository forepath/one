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

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: PlatformEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new PlatformEventsService(createEvents(dispatcher));
    });

    it('publishes setting changes without the value', () => {
      publisher.publishSetting('setting.updated', {
        key: 'BILLING_SMTP_PASSWORD',
        level: 'tenant',
        tenantId: 'tenant-b',
        isSecret: true,
        value: 'secret',
      } as never);

      expect(last().type).toBe('setting.updated');
      expect(last().data).toEqual({
        tenantId: 'tenant-b',
        key: 'BILLING_SMTP_PASSWORD',
        level: 'tenant',
        isSecret: true,
      });
      expect(JSON.stringify(last())).not.toContain('secret');
    });
  });
});
