import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { ServersEventType } from './servers-events.types';

@Injectable()
export class ServersEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: ServersEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }
}
