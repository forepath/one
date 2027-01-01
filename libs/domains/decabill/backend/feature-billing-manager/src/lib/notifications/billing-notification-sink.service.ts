import {
  IN_APP_NOTIFICATION_SEVERITIES,
  IN_APP_NOTIFICATION_TYPE_PATTERN,
  InAppNotificationRelayService,
  getTenantId,
  getTenantIdOrDefault,
  runWithTenantId,
  sanitizeInAppParams,
} from '@forepath/shared/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import type {
  BillingModuleNotice,
  BillingModuleNoticeResolution,
  BillingNotificationSink,
} from '../utils/billing-notification-sink.types';

import { BillingInAppAudienceService } from './billing-in-app-audience.service';
import { BILLING_STAFF_ADMINS_ROOM } from './billing-in-app-notification.rooms';
import { BillingNotificationPublisher } from './billing-notification.publisher';

/** Keys reserved for the core in `addon.notice` params (module params never override them). */
const RESERVED_PARAM_KEYS = ['moduleKey', 'code', 'subscriptionId', 'itemId'] as const;

/** Code namespace of a module key (`update-manager` → `update_manager`): codes are `<namespace>.<code>`. */
export function billingModuleNoticeNamespace(moduleKey: string): string {
  return moduleKey.trim().toLowerCase().replace(/-/g, '_');
}

/** A module reported a condition of a service (`raised`) or ended it (`resolved`). */
export interface BillingModuleConditionSignal {
  state: 'raised' | 'resolved';
  moduleKey: string;
  code: string;
  subscriptionId: string;
  itemId: string;
  /** What the module says about it (only `raised`). */
  message?: BillingModuleNotice['defaultMessage'];
}

/** Severities of notices that report a problem (stored with a resolve key until the module resolves them). */
const PROBLEM_SEVERITIES = new Set<BillingModuleNotice['severity']>(['warning', 'danger']);

/**
 * Resolve key of a module notice: `module:<moduleKey>:<code>:<itemId | subscriptionId | 'tenant'>`. The `module:` origin
 * keeps module keys apart from the core rules' keys (`<event type>:<id>`), the module key apart from other modules.
 */
export function billingModuleNoticeResolveKey(
  moduleKey: string,
  code: string,
  target: { subscriptionId?: string | null; itemId?: string | null },
): string {
  return `module:${moduleKey.trim().toLowerCase()}:${code}:${target.itemId || target.subscriptionId || 'tenant'}`;
}

/** Validated notice of a module, or `null` (wrong namespace / pattern / severity). */
export function validateBillingModuleNotice(
  moduleKey: string,
  notice: BillingModuleNotice | null | undefined,
): BillingModuleNotice | null {
  if (!notice || typeof notice !== 'object' || typeof notice.code !== 'string' || !moduleKey) {
    return null;
  }

  const code = notice.code.trim();

  if (
    code.length > 120 ||
    !IN_APP_NOTIFICATION_TYPE_PATTERN.test(code) ||
    !code.startsWith(`${billingModuleNoticeNamespace(moduleKey)}.`) ||
    !IN_APP_NOTIFICATION_SEVERITIES.includes(notice.severity)
  ) {
    return null;
  }

  return { ...notice, code };
}

/**
 * Module sink: lets add-on / provider / stack / script modules notify about a service without choosing recipients.
 * Each notice becomes the webhook `addon.notice` (`{ moduleKey, code, severity, subscriptionId, itemId, params }`)
 * and the live notification `addon.notice` (rate limited per `moduleKey:itemId`, default 20 per minute). Warning and
 * danger notices carry the resolve key `<code>:<target>`: `resolve` ends them (resolved entries in the consoles, optional
 * recovery notice `<code>.resolved`, webhook `addon.notice_resolved`).
 */
@Injectable()
export class BillingNotificationSinkService {
  private readonly logger = new Logger(BillingNotificationSinkService.name);
  /** Observers of module state changes (the action center registrar refreshes the to-dos of the tenant). */
  private readonly stateListeners = new Set<(scopeKey: string) => void>();
  /** Observers of raised and resolved conditions (the Alerts add-on follows them with its predefined rules). */
  private readonly conditionListeners = new Set<(signal: BillingModuleConditionSignal) => Promise<void>>();

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly audience: BillingInAppAudienceService,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
    @Optional() private readonly relay?: InAppNotificationRelayService,
  ) {}

  /**
   * Notifier bound to a module (and optionally to a service as target). A bound target always wins: a module running
   * for one service cannot address another customer's service. The tenant is captured when the sink is created, so
   * notices sent later from callbacks outside the request context still reach the right tenant.
   */
  forModule(moduleKey: string, defaults: { subscriptionId?: string; itemId?: string } = {}): BillingNotificationSink {
    const tenantId = getTenantId();
    const bound = Object.fromEntries(Object.entries(defaults).filter(([, value]) => !!value));
    const inTenant = (run: () => Promise<unknown>) => void (tenantId ? runWithTenantId(tenantId, run) : run());
    const sink: BillingNotificationSink = (notice) =>
      inTenant(() =>
        this.notify(moduleKey, { ...notice, ...bound }).catch((error: unknown) => {
          this.logger.warn(`Module notice of ${moduleKey} failed: ${(error as Error)?.message ?? error}`);

          return false;
        }),
      );

    sink.resolve = (resolution) =>
      inTenant(() =>
        this.resolve(moduleKey, { ...resolution, ...bound }).catch((error: unknown) => {
          this.logger.warn(`Module notice resolution of ${moduleKey} failed: ${(error as Error)?.message ?? error}`);

          return 0;
        }),
      );

    return sink;
  }

  /** Observes module state changes (see {@link signalStateChange}); returns the unsubscribe function. */
  onStateChange(listener: (scopeKey: string) => void): () => void {
    this.stateListeners.add(listener);

    return () => this.stateListeners.delete(listener);
  }

  /**
   * Observes conditions of services, in the tenant context of the notice: every warning or danger notice (also when the
   * notification itself is rate limited) and every resolution (also when no notification was open). Returns the
   * unsubscribe function.
   */
  onCondition(listener: (signal: BillingModuleConditionSignal) => Promise<void>): () => void {
    this.conditionListeners.add(listener);

    return () => this.conditionListeners.delete(listener);
  }

  /** Observers are best effort: they never delay or fail a notice. */
  private signalCondition(
    state: BillingModuleConditionSignal['state'],
    moduleKey: string,
    code: string,
    target: { subscriptionId?: string; itemId?: string },
    message?: BillingModuleNotice['defaultMessage'],
  ): void {
    const { subscriptionId, itemId } = target;

    if (!subscriptionId || !itemId) return;

    for (const listener of this.conditionListeners) {
      void listener({ state, moduleKey, code, subscriptionId, itemId, ...(message ? { message } : {}) }).catch(
        (error: unknown) => {
          this.logger.warn(`Observer of ${code} failed: ${(error as Error)?.message ?? error}`);
        },
      );
    }
  }

  /**
   * A stored module state that to-dos derive from changed (e.g. an Antivirus or Update Manager summary): connected
   * consoles of the tenant refresh their action center. The tenant is `scopeKey` or the current one (the same tenant
   * the module sinks of the collect publish in: collects run in the request or job of their service's tenant).
   */
  signalStateChange(scopeKey: string = getTenantIdOrDefault()): void {
    for (const listener of this.stateListeners) {
      try {
        listener(scopeKey);
      } catch {
        // Observers are best effort.
      }
    }
  }

  /** Publishes a module notice in the current tenant; `false` when it was dropped. */
  async notify(moduleKey: string, input: BillingModuleNotice): Promise<boolean> {
    const notice = validateBillingModuleNotice(moduleKey, input);

    if (!notice) {
      this.logger.warn(`Dropped invalid module notice of ${moduleKey}`);

      return false;
    }

    const target = await this.resolveTarget(notice);

    if (target === null) {
      return false;
    }

    if (PROBLEM_SEVERITIES.has(notice.severity)) {
      this.signalCondition('raised', moduleKey, notice.code, target, notice.defaultMessage);
    }

    const scopeKey = getTenantIdOrDefault();
    const moduleParams = sanitizeInAppParams(notice.params);

    for (const key of RESERVED_PARAM_KEYS) {
      delete moduleParams[key];
    }

    const core = {
      moduleKey,
      code: notice.code,
      subscriptionId: target.subscriptionId ?? null,
      itemId: target.itemId ?? null,
    };
    const rooms = target.ownerUserId
      ? await this.audience.customerRooms(target.ownerUserId)
      : [BILLING_STAFF_ADMINS_ROOM];

    if (this.relay) {
      const event = this.relay.publishLimited(
        `${scopeKey}:${moduleKey}:${target.itemId ?? target.subscriptionId ?? 'tenant'}`,
        { scopeKey, rooms },
        {
          type: 'addon.notice',
          severity: notice.severity,
          params: { ...moduleParams, ...core },
          source: moduleKey,
          defaultMessage: notice.defaultMessage,
          ...(PROBLEM_SEVERITIES.has(notice.severity)
            ? { resolveKey: billingModuleNoticeResolveKey(moduleKey, notice.code, target) }
            : {}),
        },
      );

      if (!event) {
        // Rate limited (or invalid): the webhook is dropped as well, so integrations see the same notices.
        return false;
      }
    }

    this.publisher.publish(
      'addon.notice',
      { ...core, severity: notice.severity, params: moduleParams },
      target.ownerUserId ?? undefined,
    );

    return true;
  }

  /**
   * Ends the condition of a module notice in the current tenant: open notices of the code and target turn resolved for
   * all recipients, the optional recovery notice (`<code>.resolved`, success) and the webhook `addon.notice_resolved`
   * go out only when something was open. Returns the number of resolved stored notifications.
   */
  async resolve(moduleKey: string, input: BillingModuleNoticeResolution): Promise<number> {
    const valid = validateBillingModuleNotice(moduleKey, { code: input?.code, severity: 'success' });

    if (!valid) {
      this.logger.warn(`Dropped invalid module notice resolution of ${moduleKey}`);

      return 0;
    }

    const target = await this.resolveTarget(input);

    if (target === null) {
      return 0;
    }

    this.signalCondition('resolved', moduleKey, valid.code, target);

    const resolved = await this.resolveCondition(
      moduleKey,
      billingModuleNoticeResolveKey(moduleKey, valid.code, target),
      target,
      {
        code: `${valid.code}.resolved`,
        recovery: input.recovery,
      },
    );

    if (resolved > 0) {
      this.publisher.publish(
        'addon.notice_resolved',
        {
          moduleKey,
          code: valid.code,
          subscriptionId: target.subscriptionId ?? null,
          itemId: target.itemId ?? null,
        },
        target.ownerUserId ?? undefined,
      );
    }

    return resolved;
  }

  /**
   * Resolves a condition key of a module's service (also keys of core events, e.g. `antivirus_threat:<itemId>`) with
   * an optional success notice `recoveryCode` to the same recipients as the module's notices. No webhook.
   */
  async resolveServiceCondition(
    moduleKey: string,
    resolveKey: string,
    input: {
      subscriptionId?: string;
      itemId?: string;
      recoveryCode: string;
      recovery?: BillingModuleNoticeResolution['recovery'];
    },
  ): Promise<number> {
    const target = await this.resolveTarget(input);

    return target === null
      ? 0
      : await this.resolveCondition(moduleKey, resolveKey, target, {
          code: input.recoveryCode,
          recovery: input.recovery,
        });
  }

  private async resolveCondition(
    moduleKey: string,
    resolveKey: string,
    target: { subscriptionId?: string; itemId?: string; ownerUserId?: string },
    recovery: { code: string; recovery?: BillingModuleNoticeResolution['recovery'] },
  ): Promise<number> {
    if (!this.relay) {
      return 0;
    }

    const scopeKey = getTenantIdOrDefault();
    let recoveryEvent: Parameters<InAppNotificationRelayService['resolve']>[2];

    if (recovery.recovery) {
      const params = sanitizeInAppParams(recovery.recovery.params);

      for (const key of RESERVED_PARAM_KEYS) {
        delete params[key];
      }

      const rooms = target.ownerUserId
        ? await this.audience.customerRooms(target.ownerUserId)
        : [BILLING_STAFF_ADMINS_ROOM];

      recoveryEvent = {
        audience: { scopeKey, rooms },
        draft: {
          type: 'addon.notice',
          severity: 'success',
          params: {
            ...params,
            moduleKey,
            code: recovery.code,
            subscriptionId: target.subscriptionId ?? null,
            itemId: target.itemId ?? null,
          },
          source: moduleKey,
          defaultMessage: recovery.recovery.defaultMessage,
        },
      };
    }

    return await this.relay.resolve(scopeKey, resolveKey, recoveryEvent);
  }

  /** Owner and ids of the target service; `{}` without target; `null` when the target does not exist. */
  private async resolveTarget(
    notice: Pick<BillingModuleNotice, 'subscriptionId' | 'itemId'>,
  ): Promise<{ subscriptionId?: string; itemId?: string; ownerUserId?: string } | null> {
    if (notice.itemId) {
      const item = notice.subscriptionId
        ? await this.items.findByIdAndSubscriptionId(notice.itemId, notice.subscriptionId)
        : await this.items.findByIdWithRelations(notice.itemId);

      if (!item) {
        return null;
      }

      const subscription = item.subscription ?? (await this.subscriptions.findById(item.subscriptionId));

      return subscription
        ? { subscriptionId: item.subscriptionId, itemId: item.id, ownerUserId: subscription.userId }
        : null;
    }

    if (notice.subscriptionId) {
      const subscription = await this.subscriptions.findById(notice.subscriptionId);

      return subscription ? { subscriptionId: subscription.id, ownerUserId: subscription.userId } : null;
    }

    return {};
  }
}
