import type {
  AddonCustomerTask,
  AddonCustomerTasksContext,
  AlertSeverity,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ALERT_CUSTOMER_TASK_TYPE } from '../constants/alert-manager.constants';
import { AlertIncidentsRepository } from '../repositories/alert-incidents.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';

const SEVERITY_ORDER: readonly AlertSeverity[] = ['danger', 'warning', 'info'];

/** Running alerts on the dashboard of the customer. */
@Injectable()
export class AlertManagerCustomerTasks {
  constructor(
    private readonly incidents: AlertIncidentsRepository,
    private readonly ruleRows: AlertRulesRepository,
  ) {}

  /**
   * Running alerts as tasks on the customer's dashboard, most severe first. Without muted ones (the customer knows) and
   * without those that follow a notice of an add-on: that add-on's own condition is a task already.
   */
  async getCustomerTasks({ userId, services, limit, now }: AddonCustomerTasksContext): Promise<AddonCustomerTask[]> {
    const itemIds = services.map((service) => service.itemId);
    const incidents = await this.incidents.listFiringOfUser(userId, itemIds);

    if (incidents.length === 0) return [];

    const rules = new Map((await this.ruleRows.listByItems(itemIds)).map((rule) => [rule.id, rule]));

    return incidents
      .filter((incident) => {
        const rule = incident.ruleId ? rules.get(incident.ruleId) : undefined;

        return rule?.condition.type === 'metric' && !(rule.mutedUntil && rule.mutedUntil > now);
      })
      .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
      .slice(0, limit)
      .map((incident) => ({
        type: ALERT_CUSTOMER_TASK_TYPE,
        itemId: incident.id,
        serviceItemId: incident.subscriptionItemId,
        severity: incident.severity,
        scope: 'alerts:read',
        occurredAt: incident.startedAt.toISOString(),
        params: {
          ruleName: incident.ruleName,
          ruleNameDe: incident.ruleNameDe ?? null,
          value: incident.value ?? null,
          unit: incident.unit ?? null,
        },
      }));
  }
}
