import {
  limitActionCenterSql,
  taskGroup,
  toCount,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterSource,
  type ActionCenterSqlRunner,
  type ActionCenterTaskDefinition,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T, PROFILE_DISPLAY_NAME_SQL } from './decabill-action-center.types';

interface DomainRow {
  id: string;
  subscription_id: string;
  number: string | null;
  label: string;
  customer: string | null;
  error: string | null;
  at: Date | null;
  total: string;
}

interface RegistrarRow {
  id: string;
  provider_id: string;
  balance: string | null;
  currency: string | null;
  error_code: string | null;
  checked_at: Date;
}

/** Domains and registrar accounts staff has to look at; entries disappear once the condition is over. */
@Injectable()
export class BillingDomainsActionSource implements ActionCenterSource {
  readonly key = 'decabill.domains';
  readonly types = [
    T.domainsOrderFailed,
    T.domainsRenewalFailed,
    T.domainsOrderBlocked,
    T.domainsZoneBlocked,
    T.domainsOwnerUnverified,
    T.domainsRegistrarProblem,
    T.domainsRegistrarBalanceLow,
  ];

  /** At most a few concurrent queries per source (see `limitActionCenterSql`). */
  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const groups = await Promise.all([
      this.domains(
        { type: T.domainsOrderFailed, category: 'subscriptions', severity: 'danger' },
        context,
        `d.status = 'failed'`,
      ),
      this.domains(
        { type: T.domainsRenewalFailed, category: 'subscriptions', severity: 'danger' },
        context,
        `d.activated_at IS NOT NULL AND d.error_code IS NOT NULL`,
      ),
      // Waits for the operator's account (credentials, balance, allowed addresses) and goes on by itself. Nameservers
      // are changed by the customer.
      this.domains(
        { type: T.domainsOrderBlocked, category: 'subscriptions', severity: 'danger' },
        context,
        `d.activated_at IS NULL AND d.status IN ('ordered', 'pending') AND d.error_code IS NOT NULL
          AND d.error_code <> 'nameservers_required'
          AND d.customer_cloud_account_id IS NULL`,
      ),
      this.domains(
        { type: T.domainsZoneBlocked, category: 'subscriptions', severity: 'warning' },
        context,
        `d.activated_at IS NOT NULL AND d.zone_state = 'blocked'`,
      ),
      this.domains(
        { type: T.domainsOwnerUnverified, category: 'subscriptions', severity: 'warning' },
        context,
        `d.activated_at IS NOT NULL AND d.owner_verification_pending = true`,
      ),
      this.registrars(
        { type: T.domainsRegistrarProblem, category: 'subscriptions', severity: 'danger' },
        context,
        `r.error_code IS NOT NULL`,
      ),
      this.registrars(
        { type: T.domainsRegistrarBalanceLow, category: 'subscriptions', severity: 'warning' },
        context,
        `r.balance_low = true`,
      ),
    ]);

    return groups.flat();
  }

  private async domains(
    definition: ActionCenterTaskDefinition,
    context: ActionCenterCollectContext,
    condition: string,
  ): Promise<ActionCenterGroupDraft[]> {
    const rows: DomainRow[] = await this.sql.query(
      `SELECT d.id, d.subscription_id, s.number, d.name AS label, ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer,
              d.error_code AS error, d.updated_at AS at, COUNT(*) OVER () AS total
         FROM billing_domains d
         JOIN billing_subscriptions s ON s.id = d.subscription_id
         LEFT JOIN billing_customer_profiles cp ON cp.user_id = d.user_id
        WHERE d.tenant_id = $1 AND d.status <> 'ended' AND d.contract_ended_at IS NULL AND ${condition}
        ORDER BY d.updated_at DESC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      definition,
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.at),
        params: {
          domainId: row.id,
          subscriptionId: row.subscription_id,
          number: row.number,
          label: row.label,
          customer: row.customer,
          ...(row.error ? { error: row.error } : {}),
        },
      })),
    );
  }

  private async registrars(
    definition: ActionCenterTaskDefinition,
    context: ActionCenterCollectContext,
    condition: string,
  ): Promise<ActionCenterGroupDraft[]> {
    const rows: RegistrarRow[] = await this.sql.query(
      `SELECT r.id, r.provider_id, r.balance, r.currency, r.error_code, r.checked_at
         FROM billing_domain_registrar_states r
        WHERE r.tenant_id = $1 AND ${condition}
        ORDER BY r.provider_id
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      definition,
      rows.length,
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.checked_at),
        params: {
          providerId: row.provider_id,
          ...(row.balance === null ? {} : { amount: Number(row.balance), currency: row.currency }),
          ...(row.error_code ? { error: row.error_code } : {}),
        },
      })),
    );
  }
}
