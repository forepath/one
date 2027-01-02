import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { CloudAccountsEventType } from './cloud-accounts-events.types';

@Injectable()
export class CloudAccountsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: CloudAccountsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }
}
