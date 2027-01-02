import {
  normalizeNotificationRoute,
  type NotificationRoute,
  type RecipientDirectory,
  type RecipientProfile,
  type ReferenceCarrier,
} from '@decabill/notifications-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { customerReferenceEntries } from '../utils/customer-reference.utils';

/** Customers and their addresses, until the profiles are an area of their own. */
@Injectable()
export class RecipientDirectoryService implements RecipientDirectory {
  private readonly logger = new Logger(RecipientDirectoryService.name);

  constructor(
    private readonly profiles: CustomerProfilesRepository,
    private readonly users: UsersRepository,
    @InjectRepository(CustomerReferenceEntity) private readonly references: Repository<CustomerReferenceEntity>,
  ) {}

  async findProfile(userId: string): Promise<RecipientProfile | null> {
    return await this.profiles.findByUserId(userId);
  }

  async findAccountEmail(userId: string): Promise<string | undefined> {
    return (await this.users.findByIdForTenant(userId))?.email?.trim() || undefined;
  }

  /** Looked up when the email goes out, so a corrected address also counts for older documents. Errors are skipped. */
  async findReferenceRoute(userId: string, document: ReferenceCarrier): Promise<NotificationRoute | null> {
    const entries = customerReferenceEntries(document);

    if (entries.length === 0) return null;

    try {
      const rows = await this.references
        .createQueryBuilder('ref')
        .where('ref.tenant_id = :tenantId AND ref.user_id = :userId', { tenantId: getRequiredTenantId(), userId })
        .andWhere('ref.notification_route IS NOT NULL')
        .andWhere(
          `(${entries.map((_, index) => `(ref.kind = :kind${index} AND lower(ref.value) = lower(:value${index}))`).join(' OR ')})`,
          Object.fromEntries(
            entries.flatMap(({ kind, value }, index) => [
              [`kind${index}`, kind],
              [`value${index}`, value],
            ]),
          ),
        )
        .getMany();

      for (const entry of entries) {
        const row = rows.find(
          ({ kind, value }) => kind === entry.kind && value.toLowerCase() === entry.value.toLowerCase(),
        );
        const route = normalizeNotificationRoute(row?.notificationRoute);

        if (route) return route;
      }
    } catch (error) {
      this.logger.warn(
        `Reference routing lookup failed for user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return null;
  }
}
