import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { MeteringEventType } from './metering-events.types';

@Injectable()
export class MeteringEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: MeteringEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }
}
