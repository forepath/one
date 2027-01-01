import { hashForJobId, type JobContext } from '@forepath/shared/backend/util-queue';

import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';
import type { EmailDeliveryService } from '../services/email-delivery.service';
import type { WebhookDeliveryRetentionService } from '../services/webhook-delivery-retention.service';
import type { WebhookDeliveryService } from '../services/webhook-delivery.service';

import { emailDeliverJob, EmailDeliverRunner } from './email-deliver.job';
import { webhookDeliverJob, WebhookDeliverRunner } from './webhook-deliver.job';
import { webhookDeliveryRetentionJob, WebhookDeliveryRetentionRunner } from './webhook-delivery-retention.job';

describe('notification jobs', () => {
  const context = (data: object) =>
    ({ job: { data, attemptsMade: 1, opts: { attempts: 3 } } }) as unknown as JobContext;
  const scoped = () => {
    const runInScope = jest.fn((_key: string, work: () => Promise<unknown>) => work());

    return { runInScope, options: { runInScope } as unknown as NotificationsModuleOptions };
  };

  it.each([
    ['email', EmailDeliverRunner, { to: 'a@example.com', scopeKey: 'tenant-a' }],
    ['webhook', WebhookDeliverRunner, { endpointId: 'e1', scopeKey: 'tenant-a' }],
  ] as const)('delivers an %s inside its tenant and with the number of the attempt', async (_kind, Runner, payload) => {
    const { runInScope, options } = scoped();
    const deliver = jest.fn(async () => undefined);

    await new Runner(options, { deliver } as unknown as EmailDeliveryService & WebhookDeliveryService).run(
      payload as never,
      context(payload),
    );
    expect(runInScope).toHaveBeenCalledWith('tenant-a', expect.any(Function));
    expect(deliver).toHaveBeenCalledWith({ ...payload, attempt: 2, maxAttempts: 3 });
  });

  it('delivers directly in an application without tenants', async () => {
    const deliver = jest.fn(async () => undefined);

    await new WebhookDeliverRunner(
      {} as NotificationsModuleOptions,
      { deliver } as unknown as WebhookDeliveryService,
    ).run({} as never, context({ scopeKey: 'instance' }));
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it('applies the retention of the webhook logs', async () => {
    const applyRetentionForAllEndpoints = jest.fn(async () => undefined);

    await new WebhookDeliveryRetentionRunner({
      applyRetentionForAllEndpoints,
    } as unknown as WebhookDeliveryRetentionService).run();
    expect(applyRetentionForAllEndpoints).toHaveBeenCalledTimes(1);
  });

  it('keeps names, queues and ids', () => {
    expect(emailDeliverJob).toMatchObject({ unitName: 'email-deliver', queue: 'emails', completedAgeMs: 3_600_000 });
    expect(emailDeliverJob.id?.({ eventId: 'e', templateKey: 't', to: 'x' } as never)).toEqual([
      'email',
      'e',
      't',
      hashForJobId('x'),
    ]);
    expect(emailDeliverJob.visible).not.toContain('to');
    expect(webhookDeliverJob).toMatchObject({ unitName: 'webhook-deliver', queue: 'webhooks' });
    expect(webhookDeliverJob.id?.({ eventId: 'e', endpointId: 'x' } as never)).toEqual(['webhook', 'e', 'x']);
    expect(webhookDeliveryRetentionJob).toMatchObject({
      unitName: 'webhook-delivery-retention.coordinator',
      queue: 'maintenance',
      handsOut: false,
    });
  });
});
