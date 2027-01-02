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
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { type AddonServiceCondition, listServiceConditions } from '../service-conditions/service-conditions';

import { PROFILE_DISPLAY_NAME_SQL } from './decabill-action-center.types';

interface ServiceRow {
  id: string;
  subscription_id: string;
  number: string | null;
  label: string | null;
  customer: string | null;
  count: string | number | null;
  at: Date | null;
  total: string;
}

const typeOf = ({ name }: AddonServiceCondition): string => `decabill.services.${name}`;
/**
 * Services of live subscriptions whose add-on `moduleKey` is active (`it` = item, `s` = subscription, `cp` = customer
 * profile; `$1` = tenant). Removed add-ons keep their summaries until cleanup: they never count.
 */
const SERVICE_JOINS = (moduleKey: string) => `
  JOIN billing_subscription_items it ON it.id = x.item_id
  JOIN billing_subscriptions s ON s.id = it.subscription_id AND s.status <> 'canceled'
  JOIN users u ON u.id = s.user_id AND u.tenant_id = $1
  LEFT JOIN billing_customer_profiles cp ON cp.user_id = s.user_id
 WHERE EXISTS (
   SELECT 1 FROM billing_subscription_addons sa
     JOIN billing_addons ad ON ad.id = sa.addon_id
    WHERE sa.subscription_id = s.id AND sa.status = 'active' AND ad.module_key = '${moduleKey}'
 )`;

/**
 * Services that need attention while a condition lasts. The conditions come from the add-ons and read the stored state
 * of the servers, so entries disappear on their own once the condition is over.
 */
@Injectable()
export class BillingServicesActionSource implements ActionCenterSource {
  readonly key = 'decabill.services';
  readonly types: readonly string[];

  private readonly conditions: readonly AddonServiceCondition[];
  /** At most a few concurrent queries per source (see `limitActionCenterSql`). */
  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource, @Optional() registrations?: RegistrationSet) {
    this.sql = limitActionCenterSql(dataSource);
    this.conditions = listServiceConditions(registrations);
    this.types = this.conditions.map(typeOf);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const groups = await Promise.all(
      this.conditions.map((condition) =>
        this.services(
          { type: typeOf(condition), category: 'subscriptions', severity: condition.severity },
          context,
          condition.select,
          condition.moduleKey,
        ),
      ),
    );

    return groups.flat();
  }

  /** One group of services; `select` yields `item_id`, `count` (or NULL) and `at` per service. */
  private async services(
    definition: ActionCenterTaskDefinition,
    context: ActionCenterCollectContext,
    select: string,
    moduleKey: string,
  ): Promise<ActionCenterGroupDraft[]> {
    const rows: ServiceRow[] = await this.sql.query(
      `SELECT it.id, s.id AS subscription_id, s.number, COALESCE(NULLIF(it.display_name, ''), it.hostname) AS label,
              ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer, x.count, x.at, COUNT(*) OVER () AS total
         FROM (${select}) x
         ${SERVICE_JOINS(moduleKey)}
        ORDER BY x.at DESC NULLS LAST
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
          subscriptionId: row.subscription_id,
          itemId: row.id,
          number: row.number,
          label: row.label,
          customer: row.customer,
          ...(row.count !== null && row.count !== undefined ? { count: Number(row.count) } : {}),
        },
      })),
    );
  }
}
