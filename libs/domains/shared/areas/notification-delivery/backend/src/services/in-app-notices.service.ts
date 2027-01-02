import {
  type InAppNotices,
  type InAppNotificationAudience,
  type PublishedEvent,
} from '@forepath/notification-delivery-api';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IN_APP_NOTICES } from '../constants/notification-delivery.tokens';

import { InAppNotificationRelayService } from './in-app-notification-relay.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';

/** Turns events into notices of the consoles, by the rules of the application. Runs in every process. */
@Injectable()
export class InAppNoticesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InAppNoticesService.name);
  private removeListener: (() => void) | null = null;

  constructor(
    private readonly events: NotificationDispatcherService,
    private readonly relay: InAppNotificationRelayService,
    @Inject(IN_APP_NOTICES) private readonly notices: InAppNotices,
  ) {}

  onModuleInit(): void {
    this.removeListener = this.events.addListener((event) => {
      void this.announce(event).catch((error: Error) =>
        this.logger.warn(`Live notification for ${event.type} failed: ${error?.message ?? error}`),
      );
    });
  }

  onModuleDestroy(): void {
    this.removeListener?.();
    this.removeListener = null;
  }

  async announce(event: PublishedEvent): Promise<void> {
    const { scopeKey } = event;
    const notice = await this.notices.find(event);

    if (!notice) return;

    if (notice.refreshUserId) {
      this.relay.refreshUser(scopeKey, notice.refreshUserId);

      return;
    }

    const { resolves, message } = notice;
    const audience: InAppNotificationAudience = { scopeKey, rooms: message?.rooms ?? [] };

    if (message?.recoveryOnly) {
      if (resolves) await this.relay.resolve(scopeKey, resolves, { audience, draft: message.draft });

      return;
    }

    if (resolves) await this.resolve(scopeKey, resolves);

    if (!message) return;

    const { draft, limit } = message;

    if (limit)
      this.relay.publishLimited(limit.key, audience, draft, { events: limit.events, windowMs: limit.windowMs });
    else this.relay.publish(audience, draft);
  }

  /** The event itself is still announced when this fails. */
  private async resolve(scopeKey: string, key: string): Promise<void> {
    try {
      await this.relay.resolve(scopeKey, key);
    } catch (error) {
      this.logger.warn(`Resolving ${key} failed: ${(error as Error)?.message ?? error}`);
    }
  }
}
