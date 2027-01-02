import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { DunningEventsService } from './dunning-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('DunningEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: DunningEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new DunningEventsService(createEvents(dispatcher));
    });

    it('tells about customers that are excluded from dunning', () => {
      publisher.publishCustomerBlocked('user-1', true);

      expect(last()).toEqual(expect.objectContaining({ type: 'customer_profile.updated', clientId: 'user-1' }));
      expect(last().data).toEqual(expect.objectContaining({ userId: 'user-1', dunningBlocked: true }));
    });

    it('publishes dunning levels without names or texts', () => {
      publisher.publishDunningLevelsUpdated({
        reset: false,
        defaults: false,
        levels: [
          {
            level: 1,
            name: 'Reminder',
            daysAfterPrevious: 7,
            paymentDeadlineDays: 10,
            costReimbursement: 0,
            introText: 'Dear customer',
          } as never,
        ],
      });

      expect(last().data).toEqual({
        reset: false,
        defaults: false,
        levels: [{ level: 1, daysAfterPrevious: 7, paymentDeadlineDays: 10, costReimbursement: 0 }],
      });
    });
  });
});
