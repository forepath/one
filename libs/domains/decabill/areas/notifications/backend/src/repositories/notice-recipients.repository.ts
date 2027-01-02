import { UserRole } from '@forepath/shared/backend/util-access';
import { Injectable } from '@nestjs/common';
import { DataSource, type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';

const STAFF_ROLES = [UserRole.ADMIN, UserRole.MANAGER];

/** Accounts that receive a stored notice, always bound to the tenant. */
@Injectable()
export class NoticeRecipientsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async listAccountIds(tenantId: string, ids: string[]): Promise<string[]> {
    const rows = await this.createAccountQuery()
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('u.id IN (:...ids)', { ids })
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  async listProfileOwnerIds(tenantId: string, profileIds: string[]): Promise<string[]> {
    const rows = await this.createAccountQuery()
      .innerJoin('billing_customer_profiles', 'profile', 'profile.user_id = u.id')
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('profile.id IN (:...profileIds)', { profileIds })
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  async listStaffIds(tenantId: string, customerEventsOnly: boolean): Promise<string[]> {
    const query = this.createAccountQuery()
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('u.role IN (:...roles)', { roles: STAFF_ROLES })
      .andWhere('u.locked_at IS NULL')
      .orderBy('u.id', 'ASC')
      .limit(MAX_NOTICE_RECIPIENTS);

    if (customerEventsOnly) {
      query
        .innerJoin(
          'billing_user_notification_preferences',
          'pref',
          'pref.tenant_id = u.tenant_id AND pref.user_id = u.id',
        )
        .andWhere('pref.customer_events = true');
    }

    const rows = await query.getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  private createAccountQuery(): SelectQueryBuilder<ObjectLiteral> {
    return this.dataSource.createQueryBuilder().select('u.id', 'id').from('users', 'u');
  }
}
