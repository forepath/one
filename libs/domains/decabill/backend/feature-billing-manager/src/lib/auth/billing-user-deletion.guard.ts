import type { IIdentityUserDeletionGuard } from '@forepath/identity/backend';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Blocks deleting an account that billing records still reference (most billing tables keep `user_id` without a
 * foreign key, so a deletion would orphan them): no invoices, no subscriptions and no DNS domains.
 */
@Injectable()
export class BillingUserDeletionGuard implements IIdentityUserDeletionGuard {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async assertCanDeleteUser(userId: string): Promise<void> {
    const rows: Array<{ invoices: string | number; subscriptions: string | number; domains: string | number }> =
      await this.dataSource.query(
        `SELECT
         (SELECT COUNT(*) FROM billing_invoices WHERE user_id = $1) AS invoices,
         (SELECT COUNT(*) FROM billing_subscriptions WHERE user_id = $1) AS subscriptions,
         (SELECT COUNT(*) FROM billing_dns_zones WHERE owner_user_id = $1) AS domains`,
        [userId],
      );
    const invoices = Number(rows?.[0]?.invoices ?? 0);
    const subscriptions = Number(rows?.[0]?.subscriptions ?? 0);
    const domains = Number(rows?.[0]?.domains ?? 0);

    if (invoices > 0 || subscriptions > 0 || domains > 0) {
      throw new ConflictException({
        message: 'The account cannot be deleted while invoices, subscriptions or domains reference it.',
        blockers: { invoices, subscriptions, domains },
      });
    }
  }
}
