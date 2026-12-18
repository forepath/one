import { Logger } from '@nestjs/common';

import { SubscriptionRenewalReminderJobHandler } from './subscription-renewal-reminder.job-handler';

describe('SubscriptionRenewalReminderJobHandler', () => {
  function createHandler(publishRenewalReminder: jest.Mock) {
    return new SubscriptionRenewalReminderJobHandler(
      {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          nextBillingAt: new Date('2026-12-10T00:00:00Z'),
        }),
      } as never,
      { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Cloud', billInAdvance: false }) } as never,
      { isEnabled: jest.fn().mockReturnValue(true) } as never,
      { publishRenewalReminder } as never,
    );
  }

  it('lets the publisher resolve the (routed) recipient and logs the user id only', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const publishRenewalReminder = jest.fn().mockResolvedValue(true);

    await createHandler(publishRenewalReminder).processReminder({ subscriptionId: 'sub-1', periodKey: 'sub-1:1' });

    expect(publishRenewalReminder).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      'Cloud',
      expect.any(String),
      expect.objectContaining({ billInAdvance: false }),
    );

    const messages = log.mock.calls.map((call) => String(call[0]));

    expect(messages.some((message) => message.includes('user-1'))).toBe(true);
    log.mockRestore();
  });

  it('does not log an enqueued reminder when no recipient exists', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const publishRenewalReminder = jest.fn().mockResolvedValue(false);

    await createHandler(publishRenewalReminder).processReminder({ subscriptionId: 'sub-1', periodKey: 'sub-1:1' });

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
