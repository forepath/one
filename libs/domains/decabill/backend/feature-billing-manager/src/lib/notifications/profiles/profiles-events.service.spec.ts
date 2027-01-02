import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { ProfilesEventsService } from './profiles-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('ProfilesEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes customer profile lifecycle events with identifiers only', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new ProfilesEventsService(createEvents(dispatcher));

    publisher.publishCustomerProfile('customer_profile.updated', {
      id: 'profile-1',
      userId: 'user-1',
      customerNumber: 'C-1001',
      email: 'jane@example.com',
      addressLine1: 'Main Street 1',
    } as never);

    const call = (dispatcher.publish as jest.Mock).mock.calls[0][0];

    expect(call).toEqual(
      expect.objectContaining({
        type: 'customer_profile.updated',
        clientId: 'user-1',
        data: { profileId: 'profile-1', userId: 'user-1', customerNumber: 'C-1001', language: null },
      }),
    );
    expect(JSON.stringify(call)).not.toContain('jane@example.com');
    expect(JSON.stringify(call)).not.toContain('Main Street');
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: ProfilesEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new ProfilesEventsService(createEvents(dispatcher));
    });

    it('marks customer profile updates with the changed aspect', () => {
      publisher.publishCustomerProfile(
        'customer_profile.updated',
        { id: 'profile-1', userId: 'user-1', customerNumber: 'C-1', billingCurrency: 'USD' } as never,
        ['currency'],
      );

      expect(last().data).toEqual({
        profileId: 'profile-1',
        userId: 'user-1',
        customerNumber: 'C-1',
        language: null,
        changed: ['currency'],
      });
    });
  });
});
