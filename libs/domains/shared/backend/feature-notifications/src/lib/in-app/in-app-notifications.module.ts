import { DynamicModule, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InAppNotificationBusService } from './in-app-notification-bus.service';
import { InAppNotificationRelayService } from './in-app-notification-relay.service';
import { InAppNotificationStoreService } from './in-app-notification-store.service';
import { IN_APP_NOTIFICATIONS_MODULE_OPTIONS } from './in-app-notification.constants';
import { InAppNotificationEntity, InAppNotificationRecipientEntity } from './in-app-notification.entities';
import type { InAppNotificationsModuleOptions } from './in-app-notification.types';

/**
 * Shared engine of the in-app notifications: the cross-process bus and the relay. Products import the registered
 * module, map their business events to audiences (rules on their notification publisher), provide an
 * `IN_APP_NOTIFICATION_RECIPIENT_RESOLVER` (rooms → users, for the stored history) and declare an
 * `InAppNotificationGatewayBase` subclass plus a history controller in their own module, where their auth lives.
 */
@Module({})
export class InAppNotificationsModule {
  static register(options: InAppNotificationsModuleOptions): DynamicModule {
    return {
      module: InAppNotificationsModule,
      global: true,
      imports: [TypeOrmModule.forFeature([InAppNotificationEntity, InAppNotificationRecipientEntity])],
      providers: [
        { provide: IN_APP_NOTIFICATIONS_MODULE_OPTIONS, useValue: options },
        InAppNotificationBusService,
        InAppNotificationRelayService,
        InAppNotificationStoreService,
      ],
      exports: [
        IN_APP_NOTIFICATIONS_MODULE_OPTIONS,
        InAppNotificationBusService,
        InAppNotificationRelayService,
        InAppNotificationStoreService,
      ],
    };
  }
}
