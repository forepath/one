import type { InAppNotificationBusMessage } from '@forepath/notification-delivery-api';
import { PubSubBus } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

/** Carries in-app notifications from the process that published them to every process with connected consoles. */
@Injectable()
export class InAppNotificationBusService extends PubSubBus<InAppNotificationBusMessage> {
  constructor(
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) { applicationId }: Pick<ResolvedDeliveryOptions, 'applicationId'>,
  ) {
    super(applicationId, 'in-app-notifications');
  }
}
