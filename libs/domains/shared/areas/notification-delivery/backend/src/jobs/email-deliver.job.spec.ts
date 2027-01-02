import { hashForJobId, type JobContext } from '@forepath/shared/backend/util-queue';

import type { EmailDeliveryService } from '../services/email-delivery.service';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

import { emailDeliverJob, EmailDeliverRunner } from './email-deliver.job';

describe('EmailDeliverRunner', () => {
  const payload = { to: 'a@example.com', scopeKey: 'tenant-a' };
  const context = { job: { data: payload, attemptsMade: 1, opts: { attempts: 3 } } } as unknown as JobContext;
  const deliver = jest.fn(async () => undefined);
  const run = (options: Partial<ResolvedDeliveryOptions>) =>
    new EmailDeliverRunner(options as ResolvedDeliveryOptions, { deliver } as unknown as EmailDeliveryService).run(
      payload as never,
      context,
    );

  beforeEach(() => deliver.mockClear());

  it('delivers inside the tenant and with the number of the attempt', async () => {
    const runInScope = jest.fn((_key: string, work: () => Promise<unknown>) => work());

    await run({ runInScope: runInScope as never });

    expect(runInScope).toHaveBeenCalledWith('tenant-a', expect.any(Function));
    expect(deliver).toHaveBeenCalledWith({ ...payload, attempt: 2, maxAttempts: 3 });
  });

  it('delivers directly in an application without tenants', async () => {
    await run({});

    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it('keeps its name, queue and id, and never shows the address', () => {
    expect(emailDeliverJob).toMatchObject({ unitName: 'email-deliver', queue: 'emails', completedAgeMs: 3_600_000 });
    expect(emailDeliverJob.id?.({ eventId: 'e', templateKey: 't', to: 'x' } as never)).toEqual([
      'email',
      'e',
      't',
      hashForJobId('x'),
    ]);
    expect(emailDeliverJob.visible).not.toContain('to');
  });
});
