import type { Job } from 'bullmq';

import { EMAIL_DELIVER_MAX_ATTEMPTS } from '../constants/notification-delivery.constants';
import type { EmailDeliverJobPayload } from '../types/delivery.types';

import { resolveEmailDeliverJobPayload } from './email-job-payload.utils';

describe('resolveEmailDeliverJobPayload', () => {
  it('maps BullMQ attemptsMade to 1-based attempt', () => {
    const payload = resolveEmailDeliverJobPayload({
      data: {
        eventId: 'e1',
        eventType: 'invoice.issued',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: {},
        attempt: 1,
      },
      attemptsMade: 1,
      opts: { attempts: 3 },
    } as Job<EmailDeliverJobPayload>);

    expect(payload.attempt).toBe(2);
    expect(payload.maxAttempts).toBe(3);
  });

  it('falls back to EMAIL_DELIVER_MAX_ATTEMPTS', () => {
    const payload = resolveEmailDeliverJobPayload({
      data: {
        eventId: 'e1',
        eventType: 'invoice.issued',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: {},
        attempt: 1,
      },
      attemptsMade: 0,
      opts: {},
    } as Job<EmailDeliverJobPayload>);

    expect(payload.maxAttempts).toBe(EMAIL_DELIVER_MAX_ATTEMPTS);
  });
});
