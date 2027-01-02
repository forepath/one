import { THROTTLER_LIMIT } from '@nestjs/throttler/dist/throttler.constants';

import { InAppNotificationsController } from './controllers/in-app-notifications.controller';
import { WebhookEndpointsController } from './controllers/webhook-endpoints.controller';
import { createNotificationDeliveryArea } from './notification-delivery.area';
import type { NotificationDeliveryOptions } from './types/notification-delivery-options.types';

const OPTIONS = {
  applicationId: 'test',
  scopeMode: 'instance',
  controllerPath: 'admin/webhooks',
  eventCatalog: ['user.created', 'ticket.comment.created'],
} as unknown as NotificationDeliveryOptions;

describe('createNotificationDeliveryArea', () => {
  it('brings the jobs under their names and the webhooks under the path of the application', () => {
    const { queueJobs } = createNotificationDeliveryArea({ ...OPTIONS, historyWritesPerMinute: 120 });

    expect(queueJobs?.map(({ name }) => name)).toEqual([
      'email-deliver',
      'webhook-deliver',
      'webhook-delivery-retention',
    ]);
    expect(Reflect.getMetadata('path', WebhookEndpointsController)).toBe('admin/webhooks');
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, InAppNotificationsController.prototype.clear)).toBe(120);
  });

  it('refuses wrong and double events', () => {
    const withEvents =
      (...eventCatalog: string[]) =>
      () =>
        createNotificationDeliveryArea({ ...OPTIONS, eventCatalog });

    expect(withEvents('payment.auto.retry.scheduled')).toThrow(/malformed/);
    expect(withEvents('user.created', 'user.created')).toThrow(/duplicate/);
  });
});
