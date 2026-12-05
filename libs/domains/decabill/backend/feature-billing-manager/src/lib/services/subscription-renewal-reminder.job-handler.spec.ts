import { Logger } from '@nestjs/common';

import { SubscriptionRenewalReminderJobHandler } from './subscription-renewal-reminder.job-handler';

describe('SubscriptionRenewalReminderJobHandler', () => {
  it('logs the user id, never the recipient email', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const publishRenewalReminder = jest.fn().mockResolvedValue(undefined);
    const handler = new SubscriptionRenewalReminderJobHandler(
      {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'sub-1',
          userId: 'user-1',
          planId: 'plan-1',
          nextBillingAt: new Date('2026-12-10T00:00:00Z'),
        }),
      } as never,
      { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1', name: 'Cloud', billInAdvance: false }) } as never,
      { findByUserId: jest.fn().mockResolvedValue({ email: 'jane@example.com', firstName: 'Jane' }) } as never,
      { isEnabled: jest.fn().mockReturnValue(true) } as never,
      { publishRenewalReminder } as never,
    );

    await handler.processReminder({ subscriptionId: 'sub-1', periodKey: 'sub-1:1' });

    expect(publishRenewalReminder).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      'Cloud',
      'jane@example.com',
      'Jane',
      expect.any(String),
      expect.any(Object),
    );

    const messages = log.mock.calls.map((call) => String(call[0]));

    expect(messages.some((message) => message.includes('user-1'))).toBe(true);
    expect(messages.some((message) => message.includes('jane@example.com'))).toBe(false);
    log.mockRestore();
  });
});
