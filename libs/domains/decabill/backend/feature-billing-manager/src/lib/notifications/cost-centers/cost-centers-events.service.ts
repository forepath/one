import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { CostCentersEventType } from './cost-centers-events.types';

@Injectable()
export class CostCentersEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: CostCentersEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }
}
