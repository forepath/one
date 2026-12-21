import type { IIdentityUserDeletionGuard } from '@forepath/identity/backend';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Blocks deleting an account that billing records still reference (most billing tables keep `user_id` without a
 * foreign key, so a deletion would orphan them). Same rule as deleting the customer profile: no invoices and no
 * subscriptions.
 */
@Injectable()
export class BillingUserDeletionGuard implements IIdentityUserDeletionGuard {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async assertCanDeleteUser(userId: string): Promise<void> {
    const rows: Array<{ invoices: string | number; subscriptions: string | number }> = await this.dataSource.query(
      `SELECT
         (SELECT COUNT(*) FROM billing_invoices WHERE user_id = $1) AS invoices,
         (SELECT COUNT(*) FROM billing_subscriptions WHERE user_id = $1) AS subscriptions`,
      [userId],
    );
    const invoices = Number(rows?.[0]?.invoices ?? 0);
    const subscriptions = Number(rows?.[0]?.subscriptions ?? 0);

    if (invoices > 0 || subscriptions > 0) {
      throw new ConflictException({
        message: 'The account cannot be deleted while invoices or subscriptions reference it.',
        blockers: { invoices, subscriptions },
      });
    }
  }
}
