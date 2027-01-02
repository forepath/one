import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';

import type { ProfilesEventType } from './profiles-events.types';

@Injectable()
export class ProfilesEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: ProfilesEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  /**
   * Customer profile lifecycle. Identifiers only (same as `customer_profile.custom_data_*`): address, contact and tax
   * fields are PII and never part of the payload; consumers fetch the profile via the API (`customer_profile:*`).
   */
  /** `changed` names the updated aspect when it is not a profile form save (e.g. `currency`, `vat_id_validated`). */
  publishCustomerProfile(
    type: 'customer_profile.created' | 'customer_profile.updated' | 'customer_profile.deleted',
    profile: Pick<CustomerProfileEntity, 'id' | 'userId'> & {
      customerNumber?: string | null;
      language?: string | null;
    },
    changed?: string[],
  ): void {
    this.events.publish(
      type,
      {
        profileId: profile.id,
        userId: profile.userId,
        customerNumber: profile.customerNumber ?? null,
        language: profile.language ?? null,
        ...(changed?.length ? { changed: [...changed] } : {}),
      },
      profile.userId,
    );
  }

  /**
   * Employee profile events: thin payload (ids and the employee number). No client id: employee data is
   * administrative and never routed to the account's own client-scoped deliveries.
   */
  publishEmployeeProfile(
    type: 'employee_profile.created' | 'employee_profile.updated' | 'employee_profile.deleted',
    profile: { id: string; userId: string; employeeNumber: string; language?: string | null },
    changed?: string[],
  ): void {
    this.events.publish(type, {
      profileId: profile.id,
      userId: profile.userId,
      employeeNumber: profile.employeeNumber,
      language: profile.language ?? null,
      ...(changed?.length ? { changed: [...changed] } : {}),
    });
  }
}
