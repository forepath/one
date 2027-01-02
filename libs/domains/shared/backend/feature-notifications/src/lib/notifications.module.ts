import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { EmailService, EmailTemplateRendererService } from '@forepath/shared/backend/util-email';
import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import {
  WebhookHttpClient,
  WebhookSignatureService,
  assertWebhookEventCatalog,
} from '@forepath/shared/backend/util-webhook';
import { DynamicModule, Module, Provider } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { NOTIFICATIONS_MODULE_OPTIONS } from './constants/notification.constants';
import { createWebhookEndpointsController } from './controllers/webhook-endpoints.controller';
import { EmailDeliveryEntity } from './entities/email-delivery.entity';
import { WebhookDeliveryEntity } from './entities/webhook-delivery.entity';
import { WebhookEndpointEntity } from './entities/webhook-endpoint.entity';
import type { NotificationsModuleOptions } from './interfaces/notifications-module.options';
import { EmailDeliveriesRepository } from './repositories/email-deliveries.repository';
import { WebhookDeliveriesRepository } from './repositories/webhook-deliveries.repository';
import { WebhookEndpointsRepository } from './repositories/webhook-endpoints.repository';
import { EmailDeliveryService } from './services/email-delivery.service';
import { EmailNotificationDispatcherService } from './services/email-notification-dispatcher.service';
import { NotificationDispatcherService } from './services/notification-dispatcher.service';
import { WebhookDeliveryRetentionService } from './services/webhook-delivery-retention.service';
import { WebhookDeliveryService } from './services/webhook-delivery.service';
import { WebhookEndpointService } from './services/webhook-endpoint.service';
import { withDeclaredEvents } from './utils/declared-events.utils';

@Module({})
export class NotificationsModule {
  static register(options: NotificationsModuleOptions): DynamicModule {
    // Endpoint subscriptions are validated against this catalog; reject malformed / duplicate names up front.
    assertWebhookEventCatalog(options.eventCatalog);

    const optionsProvider: Provider = {
      provide: NOTIFICATIONS_MODULE_OPTIONS,
      useFactory: (registrations?: RegistrationSet) => withDeclaredEvents(options, registrations?.events ?? []),
      inject: [{ token: RegistrationSet, optional: true }],
    };
    const emailProviders: Provider[] = options.email
      ? [
          EmailService,
          EmailTemplateRendererService,
          EmailDeliveriesRepository,
          EmailDeliveryService,
          {
            provide: EmailNotificationDispatcherService,
            useFactory: (moduleOptions: NotificationsModuleOptions, jobs: JobEnqueuer, emailService: EmailService) =>
              new EmailNotificationDispatcherService(moduleOptions, jobs, emailService),
            inject: [NOTIFICATIONS_MODULE_OPTIONS, JobEnqueuer, EmailService],
          },
        ]
      : [];

    return {
      module: NotificationsModule,
      imports: [TypeOrmModule.forFeature([WebhookEndpointEntity, WebhookDeliveryEntity, EmailDeliveryEntity])],
      controllers: [createWebhookEndpointsController(options.controllerPath)],
      providers: [
        optionsProvider,
        WebhookEndpointsRepository,
        WebhookDeliveriesRepository,
        WebhookDeliveryRetentionService,
        WebhookEndpointService,
        WebhookDeliveryService,
        WebhookHttpClient,
        WebhookSignatureService,
        {
          provide: NotificationDispatcherService,
          useFactory: (
            endpointsRepository: WebhookEndpointsRepository,
            moduleOptions: NotificationsModuleOptions,
            jobs: JobEnqueuer,
          ) => new NotificationDispatcherService(endpointsRepository, moduleOptions, jobs),
          inject: [WebhookEndpointsRepository, NOTIFICATIONS_MODULE_OPTIONS, JobEnqueuer],
        },
        ...emailProviders,
      ],
      exports: [
        NotificationDispatcherService,
        WebhookEndpointService,
        WebhookDeliveryService,
        WebhookDeliveryRetentionService,
        NOTIFICATIONS_MODULE_OPTIONS,
        ...(options.email
          ? [
              EmailNotificationDispatcherService,
              EmailDeliveryService,
              EmailService,
              EmailTemplateRendererService,
              EmailDeliveriesRepository,
            ]
          : []),
      ],
    };
  }
}
