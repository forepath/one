import {
  EMAIL_DELIVERY,
  EVENT_DELIVERY,
  IN_APP_DELIVERY,
  NOTIFICATION_DELIVERY_AREA,
} from '@forepath/notification-delivery-api';
import { defineArea, provideApi, type Registration, RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { EmailService, EmailTemplateRendererService } from '@forepath/shared/backend/util-email';
import {
  assertWebhookEventCatalog,
  WebhookHttpClient,
  WebhookSignatureService,
} from '@forepath/shared/backend/util-webhook';
import { Controller } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { NOTIFICATION_DELIVERY_SETTINGS } from './constants/notification-delivery.settings';
import {
  EMAIL_ATTACHMENTS,
  IN_APP_NOTICES,
  IN_APP_RECIPIENTS,
  IN_APP_VIEWERS,
  NOTIFICATION_DELIVERY_OPTIONS,
} from './constants/notification-delivery.tokens';
import { WEBHOOKS_LIVE } from './constants/webhooks-live.constants';
import { InAppNotificationsController } from './controllers/in-app-notifications.controller';
import { WebhookEndpointsController } from './controllers/webhook-endpoints.controller';
import { EmailDeliveryEntity } from './entities/email-delivery.entity';
import { InAppNotificationRecipientEntity } from './entities/in-app-notification-recipient.entity';
import { InAppNotificationEntity } from './entities/in-app-notification.entity';
import { WebhookDeliveryEntity } from './entities/webhook-delivery.entity';
import { WebhookEndpointEntity } from './entities/webhook-endpoint.entity';
import { emailDeliverJob } from './jobs/email-deliver.job';
import { webhookDeliverJob } from './jobs/webhook-deliver.job';
import { webhookDeliveryRetentionJob } from './jobs/webhook-delivery-retention.job';
import { EmailDeliveriesRepository } from './repositories/email-deliveries.repository';
import { InAppNotificationsRepository } from './repositories/in-app-notifications.repository';
import { WebhookDeliveriesRepository } from './repositories/webhook-deliveries.repository';
import { WebhookEndpointsRepository } from './repositories/webhook-endpoints.repository';
import { EmailDeliveryService } from './services/email-delivery.service';
import { EmailNotificationDispatcherService } from './services/email-notification-dispatcher.service';
import { InAppNoticesService } from './services/in-app-notices.service';
import { InAppNotificationBusService } from './services/in-app-notification-bus.service';
import { InAppNotificationRelayService } from './services/in-app-notification-relay.service';
import { InAppNotificationStoreService } from './services/in-app-notification-store.service';
import { NotificationDispatcherService } from './services/notification-dispatcher.service';
import { WebhookDeliveryRetentionService } from './services/webhook-delivery-retention.service';
import { WebhookDeliveryService } from './services/webhook-delivery.service';
import { WebhookEndpointService } from './services/webhook-endpoint.service';
import { InAppNotificationsGateway } from './sockets/in-app-notifications.gateway';
import type { NotificationDeliveryOptions } from './types/notification-delivery-options.types';
import { withDeclaredEvents } from './utils/declared-events.utils';
import { withIdentityEmails } from './utils/delivery-options.utils';

/** How events leave an application: webhooks, emails and the notices of the consoles. */
export function createNotificationDeliveryArea(options: NotificationDeliveryOptions): Registration {
  // Endpoints subscribe to these names, so a wrong one has to show at the start
  assertWebhookEventCatalog(options.eventCatalog);
  Controller(options.controllerPath)(WebhookEndpointsController);

  if (options.historyWritesPerMinute) {
    const limited = Throttle({ default: { limit: options.historyWritesPerMinute, ttl: 60_000 } });
    const { prototype } = InAppNotificationsController;

    for (const method of ['markRead', 'remove', 'clear'] as const)
      limited(prototype, method, Object.getOwnPropertyDescriptor(prototype, method) as PropertyDescriptor);
  }

  return defineArea({
    key: NOTIFICATION_DELIVERY_AREA,
    settings: NOTIFICATION_DELIVERY_SETTINGS,
    entities: [
      EmailDeliveryEntity,
      InAppNotificationEntity,
      InAppNotificationRecipientEntity,
      WebhookDeliveryEntity,
      WebhookEndpointEntity,
    ],
    live: [WEBHOOKS_LIVE],
    controllers: [WebhookEndpointsController, InAppNotificationsController],
    queueJobs: [emailDeliverJob, webhookDeliverJob, webhookDeliveryRetentionJob],
    provides: [
      provideApi(EVENT_DELIVERY, NotificationDispatcherService),
      provideApi(EMAIL_DELIVERY, EmailNotificationDispatcherService),
      provideApi(IN_APP_DELIVERY, InAppNotificationRelayService),
    ],
    providers: [
      {
        provide: NOTIFICATION_DELIVERY_OPTIONS,
        inject: [RegistrationSet],
        useFactory: ({ events }: RegistrationSet) => withDeclaredEvents(withIdentityEmails(options), events),
      },
      { provide: IN_APP_NOTICES, useExisting: options.notices },
      { provide: IN_APP_RECIPIENTS, useExisting: options.recipients },
      { provide: IN_APP_VIEWERS, useExisting: options.viewers },
      ...(options.attachments ? [{ provide: EMAIL_ATTACHMENTS, useExisting: options.attachments }] : []),
      EmailService,
      EmailTemplateRendererService,
      WebhookHttpClient,
      WebhookSignatureService,
      EmailDeliveriesRepository,
      InAppNotificationsRepository,
      WebhookDeliveriesRepository,
      WebhookEndpointsRepository,
      EmailDeliveryService,
      InAppNoticesService,
      InAppNotificationBusService,
      InAppNotificationStoreService,
      WebhookDeliveryRetentionService,
      WebhookDeliveryService,
      WebhookEndpointService,
      InAppNotificationsGateway,
    ],
  });
}
