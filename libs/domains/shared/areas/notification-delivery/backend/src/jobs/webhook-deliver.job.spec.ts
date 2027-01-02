import { type JobContext } from '@forepath/shared/backend/util-queue';

import type { WebhookDeliveryService } from '../services/webhook-delivery.service';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

import { webhookDeliverJob, WebhookDeliverRunner } from './webhook-deliver.job';

describe('WebhookDeliverRunner', () => {
  const payload = { endpointId: 'e1', scopeKey: 'tenant-a' };
  const context = { job: { data: payload, attemptsMade: 1, opts: { attempts: 3 } } } as unknown as JobContext;
  const deliver = jest.fn(async () => undefined);
  const run = (options: Partial<ResolvedDeliveryOptions>) =>
    new WebhookDeliverRunner(options as ResolvedDeliveryOptions, { deliver } as unknown as WebhookDeliveryService).run(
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

  it('keeps its name, queue and id', () => {
    expect(webhookDeliverJob).toMatchObject({ unitName: 'webhook-deliver', queue: 'webhooks' });
    expect(webhookDeliverJob.id?.({ eventId: 'e', endpointId: 'x' } as never)).toEqual(['webhook', 'e', 'x']);
  });
});
