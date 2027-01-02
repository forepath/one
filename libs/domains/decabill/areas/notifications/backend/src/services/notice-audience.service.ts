import { RECIPIENT_DIRECTORY, type RecipientDirectory } from '@decabill/notifications-api';
import { inAppUserRoom } from '@forepath/notification-delivery-api';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { STAFF_CUSTOMER_EVENTS_ROOM } from '../constants/notice-rooms.constants';
import { profileRoom } from '../utils/notice-rooms.utils';

/**
 * Recipients of customer events: the owning customer's profile room (or the user room when the account has no
 * profile yet) plus staff with the "customer events" preference. Runs inside the tenant context of the event.
 */
@Injectable()
export class NoticeAudienceService {
  private readonly logger = new Logger(NoticeAudienceService.name);

  constructor(@Inject(RECIPIENT_DIRECTORY) private readonly directory: RecipientDirectory) {}

  async customerRooms(clientId: string | null | undefined): Promise<string[]> {
    const rooms = [STAFF_CUSTOMER_EVENTS_ROOM];

    if (!clientId) {
      return rooms;
    }

    try {
      const profile = await this.directory.findProfile(clientId);

      rooms.unshift(profile ? profileRoom(profile.id) : inAppUserRoom(clientId));
    } catch (error) {
      this.logger.warn(`Customer profile lookup for a live notification failed: ${(error as Error)?.message ?? error}`);
      rooms.unshift(inAppUserRoom(clientId));
    }

    return rooms;
  }
}
