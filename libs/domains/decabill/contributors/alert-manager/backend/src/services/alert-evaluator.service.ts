import {
  type BillingModuleConditionSignal,
  NOTICES,
  type NoticesApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import {
  ALERT_MODULE_KEY,
  ALERT_OWN_ACCOUNT_CALLS,
  ALERT_WRITE_INTERVAL_MS,
} from '../constants/alert-manager.constants';
import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import type { AlertServiceContext } from '../types/alert-access.types';
import type { AlertRuleQuery, AlertRuleReading } from '../types/alert-readings.types';
import { fairOrder, isAlertSourceDue, requestBudget } from '../utils/alert-evaluation.utils';
import { alertServiceName } from '../utils/alert-service-name.utils';
import { nextAlertState } from '../utils/alert-state.utils';
import { forEachParallel } from '../utils/for-each-parallel.utils';

import { AlertAccessService } from './alert-access.service';
import { AlertIncidentsService } from './alert-incidents.service';
import { AlertReadingsService } from './alert-readings.service';
import { AlertRulesService } from './alert-rules.service';

/**
 * Checks the rules of every running service of the tenant. Suspended and ended services are left out, their rules keep
 * the state they had. Rules that follow notices of add-ons change with the notice, not here.
 */
@Injectable()
export class AlertEvaluatorService implements OnModuleInit {
  private readonly logger = new Logger(AlertEvaluatorService.name);

  constructor(
    private readonly ruleRows: AlertRulesRepository,
    private readonly access: AlertAccessService,
    private readonly rules: AlertRulesService,
    private readonly readings: AlertReadingsService,
    private readonly incidents: AlertIncidentsService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  onModuleInit(): void {
    this.notices.onCondition((signal) => this.followNotice(signal));
  }

  async evaluateTenant(now: Date): Promise<void> {
    const items = fairOrder(await this.access.runningServices(), await this.ruleRows.findLastChecks());
    const shared = requestBudget(this.settings.providerCalls);
    const own = new Map<string, () => boolean>();
    // Requests to a customer's own cloud account use that account's limits, not the ones of everybody.
    const takeRemoteOf = (item: ServiceRecord): (() => boolean) => {
      if (!item.customerCloudAccountId) return shared;

      const owner = item.subscription?.userId ?? '';
      const take = own.get(owner) ?? requestBudget(ALERT_OWN_ACCOUNT_CALLS);

      own.set(owner, take);

      return take;
    };

    await forEachParallel(items, this.settings.concurrency, async (item) => {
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
              remoteDue: isAlertSourceDue(rule, now),
              waitingSince: Math.max(rule.lastEvaluatedAt?.getTime() ?? 0, rule.sourceFailedAt?.getTime() ?? 0),
            },
          ]
        : [],
    );
    const readings = await this.readings.read(context, queries, now, takeRemote);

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
      now.getTime() - rule.lastEvaluatedAt.getTime() >= ALERT_WRITE_INTERVAL_MS;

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

  private async contextOf(item: ServiceRecord): Promise<AlertServiceContext> {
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
