import { normalizeNotificationRoute, type NotificationRoute } from '@decabill/notifications-api';
import {
  customerReferenceEntries,
  type CustomerReferenceSnapshot,
  type ReferenceLookupApi,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { CustomerReferencesRepository } from '../../repositories/customer-references.repository';

/** Looks up references for emails. Without other services, because those send emails themselves. */
@Injectable()
export class ReferenceLookupService implements ReferenceLookupApi<EntityManager> {
  constructor(private readonly references: CustomerReferencesRepository) {}

  async findReference(id: string, manager?: EntityManager): Promise<CustomerReferenceEntity | null> {
    return await this.references.findById(id, manager);
  }

  async findRoute(
    userId: string,
    document: CustomerReferenceSnapshot,
    manager?: EntityManager,
  ): Promise<NotificationRoute | null> {
    const entries = customerReferenceEntries(document);
    const rows = await this.references.listByValues(userId, entries, manager);

    for (const { kind, value } of entries) {
      const row = rows.find((found) => found.kind === kind && found.value.toLowerCase() === value.toLowerCase());
      const route = normalizeNotificationRoute(row?.notificationRoute);

      if (route) return route;
    }

    return null;
  }
}
