import type { ProfileKind } from '@decabill/profiles-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { LiveService } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { CUSTOMERS_LIVE } from '../constants/profiles-live.constants';

type Change = 'created' | 'updated' | 'deleted';
type CustomDataChange = 'added' | 'updated' | 'deleted';

/** Announces changes. Only ids and numbers: addresses and other personal data are read through the API. */
@Injectable()
export class ProfileEventsService {
  constructor(
    @Inject(EVENTS) private readonly events: EventsApi,
    private readonly live: LiveService,
  ) {}

  /** `changed` names what changed when it was not the form, for example `currency`. */
  publishCustomer(
    change: Change,
    profile: { id: string; userId: string; customerNumber?: string | null; language?: string | null },
    changed: readonly string[] = [],
  ): void {
    this.events.publish(
      `customer_profile.${change}`,
      {
        profileId: profile.id,
        userId: profile.userId,
        customerNumber: profile.customerNumber ?? null,
        language: profile.language ?? null,
        ...(changed.length > 0 ? { changed: [...changed] } : {}),
      },
      profile.userId,
    );

    // Afterwards nobody can look up whose profile it was.
    if (change === 'deleted') {
      this.live.changed(CUSTOMERS_LIVE, { id: profile.id, action: change, userIds: [profile.userId] });
    }
  }

  publishSupplier(change: Change, profile: { id: string; supplierNumber: string }): void {
    this.events.publish(`supplier_profile.${change}`, {
      profileId: profile.id,
      supplierNumber: profile.supplierNumber,
    });
  }

  /** Without an owner, so that webhooks of the account itself never get it. */
  publishEmployee(
    change: Change,
    profile: { id: string; userId: string; employeeNumber: string; language?: string | null },
    changed: readonly string[] = [],
  ): void {
    this.events.publish(`employee_profile.${change}`, {
      profileId: profile.id,
      userId: profile.userId,
      employeeNumber: profile.employeeNumber,
      language: profile.language ?? null,
      ...(changed.length > 0 ? { changed: [...changed] } : {}),
    });
  }

  publishCustomData(
    kind: ProfileKind,
    change: CustomDataChange,
    profile: { id: string; userId?: string },
    key: string,
  ): void {
    this.events.publish(
      `${kind}_profile.custom_data_${change}`,
      { profileId: profile.id, ...(kind === 'supplier' ? {} : { userId: profile.userId }), key },
      kind === 'customer' ? profile.userId : undefined,
    );
  }
}
