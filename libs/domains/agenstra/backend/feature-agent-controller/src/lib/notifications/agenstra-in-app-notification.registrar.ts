import { ClientEntity } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY, InAppNotificationRelayService } from '@forepath/shared/backend';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  providerNoticeRecovery,
  resolveAgenstraInAppNotification,
  type AgenstraInAppNotification,
} from './agenstra-in-app-notification.rules';
import type { AgenstraNotificationEventType } from './agenstra-notification.events';
import { AgenstraNotificationPublisher, type ProviderNoticeResolvePayload } from './agenstra-notification.publisher';

/** Publishers already wired in this process (the product module may be instantiated twice: app + queue module). */
const WIRED_PUBLISHERS = new WeakSet<AgenstraNotificationPublisher>();
const NAME_CACHE_TTL_MS = 60_000;
const NAME_CACHE_MAX = 500;
/** Events after which a user's notification rooms must be recomputed (membership, role or lock changes). */
const MEMBERSHIP_EVENTS: Partial<Record<AgenstraNotificationEventType, string>> = {
  'client_user.created': 'userId',
  'client_user.deleted': 'userId',
  'user.updated': 'id',
  'user.deleted': 'id',
};

/**
 * Relays published Agenstra events to the consoles (in-app notifications: toasts + notification center) by the rule
 * catalog in `agenstra-in-app-notification.rules.ts`. Runs in every process that publishes (API, worker, scheduler);
 * the relay's bus delivers to the API processes holding the sockets.
 */
@Injectable()
export class AgenstraInAppNotificationRegistrar implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgenstraInAppNotificationRegistrar.name);
  private readonly clientNames = new Map<string, { name: string | null; at: number }>();
  private removeListener: (() => void) | null = null;

  constructor(
    private readonly publisher: AgenstraNotificationPublisher,
    private readonly relay: InAppNotificationRelayService,
    @InjectRepository(ClientEntity) private readonly clients: Repository<ClientEntity>,
  ) {}

  onModuleInit(): void {
    if (WIRED_PUBLISHERS.has(this.publisher)) {
      return;
    }

    WIRED_PUBLISHERS.add(this.publisher);

    const remove = this.publisher.addListener((type, clientId, data) => this.onEvent(type, clientId, data));
    const removeResolver = this.publisher.setProviderNoticeResolver((payload) => this.resolveProviderNotice(payload));

    this.removeListener = () => {
      remove();
      removeResolver();
      WIRED_PUBLISHERS.delete(this.publisher);
    };
  }

  onModuleDestroy(): void {
    this.removeListener?.();
    this.removeListener = null;
  }

  private onEvent(
    type: AgenstraNotificationEventType,
    clientId: string | undefined,
    data: Readonly<Record<string, unknown>>,
  ): void {
    const userField = MEMBERSHIP_EVENTS[type];

    if (userField && typeof data?.[userField] === 'string') {
      this.relay.refreshUser(INSTANCE_SCOPE_KEY, data[userField] as string);

      return;
    }

    const notification = resolveAgenstraInAppNotification(type, clientId, data);

    if (!notification) {
      return;
    }

    void this.deliver(notification).catch((error) =>
      this.logger.warn(`In-app notification of ${type} failed: ${(error as Error)?.message ?? error}`),
    );
  }

  /**
   * A provider resolved one of its notices: resolves the stored notices with that key (and sends the recovery, if any).
   * Returns the number of resolved notifications (the publisher sends `provider.notice_resolved` when it is > 0).
   */
  private resolveProviderNotice(payload: ProviderNoticeResolvePayload): Promise<number> {
    if (!payload.recovery) {
      return this.relay.resolve(INSTANCE_SCOPE_KEY, payload.resolveKey);
    }

    const recovery = providerNoticeRecovery({ ...payload, defaultMessage: payload.recovery.defaultMessage });

    return this.relay.resolve(INSTANCE_SCOPE_KEY, payload.resolveKey, {
      audience: { scopeKey: INSTANCE_SCOPE_KEY, rooms: recovery.rooms },
      draft: recovery.draft,
    });
  }

  /**
   * Adds the workspace name (when the payload has none), resolves the condition the event clears and publishes (a
   * recovery only when the condition was open).
   */
  private async deliver(notification: AgenstraInAppNotification): Promise<void> {
    const params = notification.draft.params ?? {};
    const clientId = typeof params['clientId'] === 'string' ? params['clientId'] : null;

    if (clientId && typeof params['clientName'] !== 'string') {
      const name = await this.clientName(clientId);

      if (name) {
        notification.draft.params = { ...params, clientName: name };
      }
    }

    const audience = { scopeKey: INSTANCE_SCOPE_KEY, rooms: notification.rooms };

    if (notification.resolves) {
      if (notification.recoveryOnly) {
        await this.relay.resolve(INSTANCE_SCOPE_KEY, notification.resolves, { audience, draft: notification.draft });

        return;
      }

      // The event itself is still published when the resolution fails.
      await this.relay
        .resolve(INSTANCE_SCOPE_KEY, notification.resolves)
        .catch((error) =>
          this.logger.warn(`Resolving ${notification.resolves} failed: ${(error as Error)?.message ?? error}`),
        );
    } else if (notification.recoveryOnly) {
      return;
    }

    if (notification.limit) {
      const { key, events, windowMs } = notification.limit;

      this.relay.publishLimited(key, audience, notification.draft, { events, windowMs });
    } else {
      this.relay.publish(audience, notification.draft);
    }
  }

  private async clientName(clientId: string): Promise<string | null> {
    const cached = this.clientNames.get(clientId);

    if (cached && Date.now() - cached.at < NAME_CACHE_TTL_MS) {
      return cached.name;
    }

    let name: string | null = null;

    try {
      const client = await this.clients.findOne({ where: { id: clientId }, select: { id: true, name: true } });

      name = client?.name ?? null;
    } catch {
      // The name is optional.
    }

    if (this.clientNames.size >= NAME_CACHE_MAX) {
      this.clientNames.delete(this.clientNames.keys().next().value as string);
    }

    this.clientNames.set(clientId, { name, at: Date.now() });

    return name;
  }
}
