import { inAppUserRoom } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

import { BILLING_STAFF_CUSTOMER_EVENTS_ROOM, billingProfileRoom } from './billing-in-app-notification.rooms';

/**
 * Recipients of customer events: the owning customer's profile room (or the user room when the account has no
 * profile yet) plus staff with the "customer events" preference. Runs inside the tenant context of the event.
 */
@Injectable()
export class BillingInAppAudienceService {
  private readonly logger = new Logger(BillingInAppAudienceService.name);

  constructor(private readonly customerProfiles: CustomerProfilesRepository) {}

  async customerRooms(clientId: string | null | undefined): Promise<string[]> {
    const rooms = [BILLING_STAFF_CUSTOMER_EVENTS_ROOM];

    if (!clientId) {
      return rooms;
    }

    try {
      const profile = await this.customerProfiles.findByUserId(clientId);

      rooms.unshift(profile ? billingProfileRoom(profile.id) : inAppUserRoom(clientId));
    } catch (error) {
      this.logger.warn(`Customer profile lookup for a live notification failed: ${(error as Error)?.message ?? error}`);
      rooms.unshift(inAppUserRoom(clientId));
    }

    return rooms;
  }
}
