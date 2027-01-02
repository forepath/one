import type { BillingModuleConditionSignal } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import {
  ALERT_MODULE_KEY,
  ALERT_OWN_ACCOUNT_CALLS,
  ALERT_PROVIDER_INTERVAL_MS,
  ALERT_PROVIDER_MAX_BACKOFF_MS,
} from '../constants/alert-manager.constants';
import { alertConcurrency, alertProviderCalls } from '../constants/alert-manager.settings';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import { AlertServicesRepository } from '../repositories/alert-services.repository';
import { nextAlertState } from '../utils/alert-state.utils';

import { AlertAccessService, alertServiceName, type AlertServiceContext } from './alert-access.service';
import { AlertDatasetsService, type AlertRuleQuery, type AlertRuleReading } from './alert-datasets.service';
import { AlertIncidentsService } from './alert-incidents.service';
import { AlertRulesService } from './alert-rules.service';

/** Unchanged rules are written only now and then: the values are for display. */
const WRITE_INTERVAL_MS = ALERT_PROVIDER_INTERVAL_MS - 30_000;

/**
 * Checks the rules of every running service of the tenant. Suspended and ended services are left out, their rules keep
 * the state they had. Rules that follow notices of add-ons change with the notice, not here.
 */
@Injectable()
export class AlertEvaluatorService implements OnModuleInit {
  private readonly logger = new Logger(AlertEvaluatorService.name);

  constructor(
    private readonly services: AlertServicesRepository,
    private readonly ruleRows: AlertRulesRepository,
    private readonly access: AlertAccessService,
    private readonly rules: AlertRulesService,
    private readonly datasets: AlertDatasetsService,
    private readonly incidents: AlertIncidentsService,
    private readonly sink: BillingNotificationSinkService,
  ) {}

  onModuleInit(): void {
    this.sink.onCondition((signal) => this.followNotice(signal));
  }

  async evaluateTenant(now: Date): Promise<void> {
    const items = fairOrder(await this.services.findRunning(), await this.ruleRows.findLastChecks());
    const shared = requests(alertProviderCalls());
    const own = new Map<string, () => boolean>();
    // Requests to a customer's own cloud account use that account's limits, not the ones of everybody.
    const takeRemoteOf = (item: SubscriptionItemEntity): (() => boolean) => {
      if (!item.customerCloudAccountId) return shared;

      const owner = item.subscription?.userId ?? '';
      const take = own.get(owner) ?? requests(ALERT_OWN_ACCOUNT_CALLS);

      own.set(owner, take);

      return take;
    };

    await forEachParallel(items, alertConcurrency(), async (item) => {
      try {
        await this.evaluateService(await this.contextOf(item), now, takeRemoteOf(item));
      } catch (error) {
        this.logger.warn(`Checking alerts of ${item.id} failed: ${(error as Error).message}`);
      }
    });
  }

  async evaluateService(context: AlertServiceContext, now: Date, takeRemote: () => boolean): Promise<void> {
    const enabled = (await this.rules.sync(context)).rows.filter((rule) => rule.enabled);
    const queries = enabled.flatMap((rule): AlertRuleQuery[] =>
      rule.condition.type === 'metric'
        ? [
            {
              id: rule.id,
              condition: rule.condition,
              remoteDue: isRemoteDue(rule, now),
              waitingSince: Math.max(rule.lastEvaluatedAt?.getTime() ?? 0, rule.sourceFailedAt?.getTime() ?? 0),
            },
          ]
        : [],
    );
    const readings = await this.datasets.read(context, queries, now, takeRemote);

    for (const rule of enabled) {
      const reading = readings.get(rule.id);

      if (reading === 'failed') {
        await this.ruleRows.update(rule.id, { sourceFailedAt: now, sourceFailures: (rule.sourceFailures ?? 0) + 1 });
      } else if (reading && reading !== 'deferred') {
        await this.applyReading(rule, reading, context.serviceName, now);
      }

      if (rule.state === 'firing') await this.incidents.keepUp(rule, now);
    }
  }

  /** A notice of an add-on was raised or resolved: its predefined rules fire and end with it. */
  async followNotice(signal: BillingModuleConditionSignal, now = new Date()): Promise<void> {
    if (signal.moduleKey === ALERT_MODULE_KEY) return;

    const context = await this.access.find(signal.subscriptionId, signal.itemId);

    if (!context || context.item.suspendedAt) return;

    for (const rule of (await this.rules.sync(context)).rows) {
      if (!rule.enabled || rule.condition.type !== 'notice' || rule.condition.code !== signal.code) continue;

      const wanted = signal.state === 'raised' ? 'firing' : 'ok';

      if (rule.state === wanted) continue;

      if (!(await this.ruleRows.transition(rule, { state: wanted, pendingSince: null, lastEvaluatedAt: now }))) {
        continue;
      }

      rule.state = wanted;

      if (wanted === 'firing') {
        await this.incidents.start(
          rule,
          { value: null, unit: null, message: signal.message },
          context.serviceName,
          now,
        );
      } else {
        await this.incidents.end(rule, 'recovered', now);
      }
    }
  }

  private async applyReading(
    rule: AlertRuleEntity,
    reading: Exclude<AlertRuleReading, string>,
    serviceName: string,
    now: Date,
  ): Promise<void> {
    if (rule.condition.type !== 'metric') return;

    const next = nextAlertState(rule, rule.condition, reading.value, now);
    // A reset rule shows its first value at once.
    const due =
      !rule.lastEvaluatedAt ||
      (rule.lastValue === null && reading.value !== null) ||
      now.getTime() - rule.lastEvaluatedAt.getTime() >= WRITE_INTERVAL_MS;

    if (next.state !== rule.state || due || rule.sourceFailures > 0) {
      const data = {
        state: next.state,
        pendingSince: next.pendingSince,
        lastValue: reading.value,
        unit: reading.unit,
        lastEvaluatedAt: now,
        sourceFailedAt: null,
        sourceFailures: 0,
      };

      // Changed or checked by someone else meanwhile: the next check sees the new state.
      if (!(await this.ruleRows.transition(rule, data))) return;

      Object.assign(rule, data);
    }

    // `incidentId` missing while firing: an earlier check stopped in between.
    if (next.state === 'firing' && !rule.incidentId) {
      await this.incidents.start(rule, reading, serviceName, now);
    } else if (next.transition === 'resolve') {
      await this.incidents.end(rule, 'recovered', now);
    }
  }

  private async contextOf(item: SubscriptionItemEntity): Promise<AlertServiceContext> {
    if (!item.subscription) throw new Error('Subscription not loaded');

    return {
      subscription: item.subscription,
      item,
      ownerUserId: item.subscription.userId,
      serviceName: alertServiceName(item),
      addons: await this.access.activeAddons(item.subscriptionId),
    };
  }
}

/** Every five minutes; a source that does not answer twice as late each time. */
function isRemoteDue(rule: AlertRuleEntity, now: Date): boolean {
  const failures = Math.min(rule.sourceFailures ?? 0, 10);
  const backoff = Math.min(ALERT_PROVIDER_INTERVAL_MS * 2 ** (failures - 1), ALERT_PROVIDER_MAX_BACKOFF_MS) - 30_000;

  return (
    (!rule.lastEvaluatedAt || now.getTime() - rule.lastEvaluatedAt.getTime() >= WRITE_INTERVAL_MS) &&
    (failures === 0 || !rule.sourceFailedAt || now.getTime() - rule.sourceFailedAt.getTime() >= backoff)
  );
}

function requests(limit: number): () => boolean {
  let left = limit;

  return () => left-- > 0;
}

/**
 * Longest-waiting services first, but the customers in turns: the second service of a customer comes after the first one
 * of everybody else. Whatever the number of services, nobody gets more than an equal share while others wait.
 */
export function fairOrder(
  items: readonly SubscriptionItemEntity[],
  lastChecks: ReadonlyMap<string, Date | null>,
): SubscriptionItemEntity[] {
  const waitingSince = (item: SubscriptionItemEntity): number => lastChecks.get(item.id)?.getTime() ?? 0;
  const seen = new Map<string, number>();

  return [...items]
    .sort((a, b) => waitingSince(a) - waitingSince(b))
    .map((item) => {
      const owner = item.subscription?.userId ?? '';
      const turn = seen.get(owner) ?? 0;

      seen.set(owner, turn + 1);

      return { item, turn };
    })
    .sort((a, b) => a.turn - b.turn)
    .map(({ item }) => item);
}

export async function forEachParallel<T>(
  items: readonly T[],
  concurrency: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next] as T;

        next += 1;
        await run(item);
      }
    }),
  );
}
