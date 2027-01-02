import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { ShippingEventType } from './shipping-events.types';

@Injectable()
export class ShippingEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: ShippingEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }
}
