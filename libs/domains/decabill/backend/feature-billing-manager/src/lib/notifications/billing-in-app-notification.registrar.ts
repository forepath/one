import { InAppNotificationRelayService, inAppUserRoom, runWithTenantId } from '@forepath/shared/backend';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';

import { BillingInAppAudienceService } from './billing-in-app-audience.service';
import { BILLING_STAFF_ADMINS_ROOM } from './billing-in-app-notification.rooms';
import {
  type BillingInAppNotificationRule,
  resolveBillingInAppNotification,
  resolvedBillingConditionKey,
} from './billing-in-app-notification.rules';
import type { BillingNotificationEventType } from './billing-notification.events';
import { BillingNotificationPublisher } from './billing-notification.publisher';

/** Customer events per customer and event type: at most this many per minute. */
export const BILLING_CUSTOMER_EVENT_RATE_LIMIT = { events: 10, windowMs: 60_000 } as const;

/** Events after which the socket rooms of an account are recomputed (role, lock or customer profile changes). */
const REFRESH_EVENTS: ReadonlySet<BillingNotificationEventType> = new Set<BillingNotificationEventType>([
  'user.updated',
  'user.deleted',
  'customer_profile.created',
  'customer_profile.deleted',
]);
/** Publishers already wired in this process (the product module may be instantiated twice: app + queue module). */
const WIRED_PUBLISHERS = new WeakSet<BillingNotificationPublisher>();

/**
 * Wires Decabill into the in-app notifications: every published billing event of the catalog
 * (`BILLING_IN_APP_NOTIFICATION_RULES`) becomes a live notification for its audience, in every process (API, worker,
 * scheduler: the relay forwards over the bus to the API processes holding the sockets).
 */
@Injectable()
export class BillingInAppNotificationRegistrar implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingInAppNotificationRegistrar.name);
  private removeListener: (() => void) | null = null;

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly relay: InAppNotificationRelayService,
    private readonly audience: BillingInAppAudienceService,
    @Optional() private readonly registrations?: RegistrationSet,
  ) {}

  onModuleInit(): void {
    if (WIRED_PUBLISHERS.has(this.publisher)) {
      return;
    }

    WIRED_PUBLISHERS.add(this.publisher);
    const remove = this.publisher.addListener((type, scopeKey, data, clientId) => {
      void this.relayEvent(type, scopeKey, data, clientId).catch((error: unknown) =>
        this.logger.warn(`Live notification for ${type} failed: ${(error as Error)?.message ?? error}`),
      );
    });

    this.removeListener = () => {
      remove();
      WIRED_PUBLISHERS.delete(this.publisher);
    };
  }

  onModuleDestroy(): void {
    this.removeListener?.();
    this.removeListener = null;
  }

  /** Maps one published billing event to its live notification (no-op for webhook-only events). */
  async relayEvent(
    type: BillingNotificationEventType,
    scopeKey: string,
    data: Readonly<Record<string, unknown>>,
    clientId?: string,
  ): Promise<void> {
    if (REFRESH_EVENTS.has(type)) {
      const userId = typeof data['userId'] === 'string' ? data['userId'] : data['id'];

      if (typeof userId === 'string' && userId) {
        this.relay.refreshUser(scopeKey, userId);
      }

      return;
    }

    // "Back to normal" events end their condition first: the stored problem notifications turn resolved (and read) for
    // all recipients, then the event itself is published as usual.
    const declared = this.registrations?.event(type)?.notice as BillingInAppNotificationRule | undefined;
    const resolvedKey = resolvedBillingConditionKey(type, data, declared);

    if (resolvedKey) {
      await this.relay.resolve(scopeKey, resolvedKey);
    }

    const draft = resolveBillingInAppNotification(type, data, declared);

    if (!draft) {
      return;
    }

    let rooms: string[];

    if (draft.audience === 'staff') {
      rooms = [BILLING_STAFF_ADMINS_ROOM];
    } else if (draft.audience === 'signer') {
      const signerUserId = data['userId'];

      if (typeof signerUserId !== 'string' || !signerUserId) {
        return;
      }

      rooms = [inAppUserRoom(signerUserId)];
    } else {
      rooms = await runWithTenantId(scopeKey, () => this.audience.customerRooms(clientId));
    }

    const event = {
      type: draft.type,
      severity: draft.severity,
      params: draft.params,
      source: 'platform',
      ...(draft.resolveKey ? { resolveKey: draft.resolveKey } : {}),
    };

    if (draft.audience === 'customer') {
      // Customers can trigger some of these events themselves (firewall rules, network changes): a burst must not
      // flood the consoles of every admin / manager with customer events on.
      this.relay.publishLimited(
        `${scopeKey}:${clientId ?? 'none'}:${draft.type}`,
        { scopeKey, rooms },
        event,
        BILLING_CUSTOMER_EVENT_RATE_LIMIT,
      );

      return;
    }

    this.relay.publish({ scopeKey, rooms }, event);
  }
}
