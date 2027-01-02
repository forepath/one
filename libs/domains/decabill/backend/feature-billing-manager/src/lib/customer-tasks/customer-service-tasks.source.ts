import {
  type BillingAddonModule,
  type CustomerTask,
  type CustomerTaskContext,
  type CustomerTaskService,
} from '@forepath/decabill/backend/util-contributor-host';
import { limitActionCenterSql, toCount, toIsoString, type ActionCenterSqlRunner } from '@forepath/shared/backend';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { type AddonServiceCondition, listServiceConditions } from '../service-conditions/service-conditions';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';

import { ADDON_TASKS_TIMEOUT_MS, CUSTOMER_TASK_TYPE_PATTERN } from './customer-tasks.constants';

/** Bounds the work for customers with very many services. */
const MAX_SERVICES = 1_000;

interface ServiceRow {
  item_id: string;
  subscription_id: string;
  name: string | null;
  module_keys: string[];
}

interface ConditionRow {
  item_id: string;
  count: string | number | null;
  at: Date | null;
}

/**
 * Tasks of the customer's own services. The first query decides which services belong to the user; everything after it,
 * add-ons included, only gets these.
 */
@Injectable()
export class CustomerServiceTasksSource {
  private readonly logger = new Logger(CustomerServiceTasksSource.name);
  private readonly sql: ActionCenterSqlRunner;
  private readonly conditions: readonly AddonServiceCondition[];

  constructor(
    @InjectDataSource() dataSource: DataSource,
    private readonly modules: AddonModuleRegistryService,
    @Optional() registrations?: RegistrationSet,
  ) {
    this.sql = limitActionCenterSql(dataSource);
    this.conditions = listServiceConditions(registrations).filter(({ staffOnly }) => !staffOnly);
  }

  async collect(context: CustomerTaskContext): Promise<CustomerTask[]> {
    if (!context.mayRead('subscriptions:read')) return [];

    const byModule = await this.servicesByModule(context);
    const reporting = this.modules.list().filter((module) => module.getCustomerTasks && byModule.has(module.key));
    const tasks = await Promise.all([
      ...this.conditions
        .filter((condition) => context.mayRead(condition.scope))
        .map((condition) => this.fromCondition(condition, byModule.get(condition.moduleKey) ?? [], context)),
      ...reporting.map((module) => this.fromAddon(module, byModule.get(module.key) ?? [], context)),
    ]);

    return tasks.flat();
  }

  /** The user's live services by active add-on. Suspended ones are left out: customers cannot act on them. */
  private async servicesByModule({
    tenantId,
    userId,
  }: CustomerTaskContext): Promise<ReadonlyMap<string, CustomerTaskService[]>> {
    const rows: ServiceRow[] = await this.sql.query(
      `SELECT it.id AS item_id, s.id AS subscription_id, ARRAY_AGG(DISTINCT ad.module_key) AS module_keys,
              COALESCE(NULLIF(TRIM(it.display_name), ''), it.hostname, s.number) AS name
         FROM billing_subscriptions s
         JOIN users u ON u.id = s.user_id AND u.tenant_id = $1
         JOIN billing_subscription_items it ON it.subscription_id = s.id
         JOIN billing_subscription_addons sa ON sa.subscription_id = s.id AND sa.status = 'active'
         JOIN billing_addons ad ON ad.id = sa.addon_id AND ad.module_key IS NOT NULL
        WHERE s.user_id = $2 AND s.status <> 'canceled'
          AND it.provisioning_status = 'active' AND it.suspended_at IS NULL
        GROUP BY it.id, s.id
        ORDER BY it.id
        LIMIT ${MAX_SERVICES}`,
      [tenantId, userId],
    );
    const byModule = new Map<string, CustomerTaskService[]>();

    for (const row of rows) {
      const service = { itemId: row.item_id, subscriptionId: row.subscription_id, name: row.name ?? '' };

      for (const key of row.module_keys) byModule.set(key, [...(byModule.get(key) ?? []), service]);
    }

    return byModule;
  }

  private async fromCondition(
    condition: AddonServiceCondition,
    services: readonly CustomerTaskService[],
    { tenantId, limit }: CustomerTaskContext,
  ): Promise<CustomerTask[]> {
    if (services.length === 0) return [];

    const byId = new Map(services.map((service) => [service.itemId, service]));
    const rows: ConditionRow[] = await this.sql.query(
      `SELECT x.* FROM (${condition.select}) x
        WHERE x.item_id = ANY($2::uuid[])
        ORDER BY x.at ASC NULLS LAST LIMIT $3`,
      [tenantId, [...byId.keys()], limit],
    );

    return rows.flatMap((row) => {
      const service = byId.get(row.item_id);

      return service
        ? {
            type: `service.${condition.name}`,
            itemId: row.item_id,
            severity: condition.severity,
            occurredAt: toIsoString(row.at),
            params: { ...serviceParams(service), ...(row.count === null ? {} : { count: toCount(row.count) }) },
          }
        : [];
    });
  }

  /** Tasks of an add-on; a failing or slow add-on only loses its own tasks. */
  private async fromAddon(
    module: BillingAddonModule,
    services: readonly CustomerTaskService[],
    { tenantId, userId, now, limit, mayRead }: CustomerTaskContext,
  ): Promise<CustomerTask[]> {
    const byId = new Map(services.map((service) => [service.itemId, service]));
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const reported = await Promise.race([
        module.getCustomerTasks?.({ tenantId, userId, now, limit, services }) ?? [],
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timed out')), ADDON_TASKS_TIMEOUT_MS);
        }),
      ]);

      return reported.slice(0, limit).flatMap(({ serviceItemId, scope, params, ...task }) => {
        if (!mayRead(scope)) return [];

        const service = byId.get(serviceItemId);

        if (!service || !task.type.startsWith(`${module.key}.`) || !CUSTOMER_TASK_TYPE_PATTERN.test(task.type)) {
          this.logger.warn(`Add-on ${module.key} reported a task of a foreign service or type: ${task.type}`);

          return [];
        }

        return { ...task, params: { ...params, ...serviceParams(service) } };
      });
    } catch (error) {
      this.logger.warn(`Tasks of add-on ${module.key} left out: ${(error as Error)?.message ?? error}`);

      return [];
    } finally {
      clearTimeout(timer);
    }
  }
}

function serviceParams(service: CustomerTaskService) {
  return { subscriptionId: service.subscriptionId, serviceItemId: service.itemId, name: service.name };
}
