import { PubSubBus } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { IN_APP_NOTIFICATIONS_MODULE_OPTIONS } from './in-app-notification.constants';
import type { InAppNotificationBusMessage, InAppNotificationsModuleOptions } from './in-app-notification.types';

/** Carries in-app notifications from the process that published them to every process with connected consoles. */
@Injectable()
export class InAppNotificationBusService extends PubSubBus<InAppNotificationBusMessage> {
  constructor(@Inject(IN_APP_NOTIFICATIONS_MODULE_OPTIONS) { applicationId }: InAppNotificationsModuleOptions) {
    super(applicationId, 'in-app-notifications');
  }
}
