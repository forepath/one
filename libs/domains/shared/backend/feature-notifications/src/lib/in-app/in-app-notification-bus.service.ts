import { EventEmitter } from 'node:events';

import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import { isKeyValueStoreEnabled, readKeyValueKeyPrefix } from '@forepath/shared/backend/util-redis-cache';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

import { IN_APP_NOTIFICATIONS_MODULE_OPTIONS } from './in-app-notification.constants';
import type { InAppNotificationBusMessage, InAppNotificationsModuleOptions } from './in-app-notification.types';

const LOCAL_CHANNEL = 'message';

/**
 * Carries in-app notifications from the process that published them (API replica, queue worker, scheduler) to every
 * API process holding console sockets. Valkey/Redis pub/sub when the key-value store is enabled, otherwise an
 * in-process emitter (single process). Nothing is stored: a message without a connected receiver is simply dropped.
 */
@Injectable()
export class InAppNotificationBusService implements OnModuleDestroy {
  private readonly logger = new Logger(InAppNotificationBusService.name);
  private readonly local = new EventEmitter();
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private connecting: Promise<void> | null = null;
  private subscribed = false;
  private readonly channel: string;
  private lastFailureLogAt = 0;

  constructor(@Inject(IN_APP_NOTIFICATIONS_MODULE_OPTIONS) options: InAppNotificationsModuleOptions) {
    this.local.setMaxListeners(0);
    this.channel = `${readKeyValueKeyPrefix()}:${options.applicationId}:in-app-notifications`;
  }

  publish(message: InAppNotificationBusMessage): void {
    if (!this.distributed) {
      setImmediate(() => this.local.emit(LOCAL_CHANNEL, message));

      return;
    }

    void this.ensurePublisher()
      .then(() => this.publisher?.publish(this.channel, JSON.stringify(message)))
      .catch((error: unknown) => this.logFailure('publish', error));
  }

  /** Receives every message (API processes with a gateway subscribe once). */
  subscribe(handler: (message: InAppNotificationBusMessage) => void): () => void {
    const wrapped = (message: InAppNotificationBusMessage) => {
      try {
        handler(message);
      } catch (error) {
        this.logger.warn(`In-app notification handler failed: ${(error as Error).message}`);
      }
    };

    this.local.on(LOCAL_CHANNEL, wrapped);

    if (this.distributed) {
      void this.ensureSubscriber().catch((error: unknown) => this.logFailure('subscribe', error));
    }

    return () => this.local.off(LOCAL_CHANNEL, wrapped);
  }

  async onModuleDestroy(): Promise<void> {
    this.local.removeAllListeners();
    await Promise.allSettled([this.publisher?.quit(), this.subscriber?.quit()]);
    this.publisher = null;
    this.subscriber = null;
  }

  private get distributed(): boolean {
    return isKeyValueStoreEnabled();
  }

  private connectionOptions(name: string) {
    const config = readRedisConnectionConfig();

    return {
      host: config.host,
      port: config.port,
      db: config.db,
      ...(config.password ? { password: config.password } : {}),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectionName: name,
    };
  }

  private ensurePublisher(): Promise<void> {
    if (!this.connecting) {
      this.publisher = new Redis(this.connectionOptions('forepath-in-app-notifications-pub'));
      this.connecting = this.publisher.connect().catch((error: unknown) => {
        this.connecting = null;
        this.publisher?.disconnect();
        this.publisher = null;
        throw error;
      });
    }

    return this.connecting;
  }

  private async ensureSubscriber(): Promise<void> {
    if (this.subscribed) {
      return;
    }

    this.subscribed = true;

    try {
      const subscriber = new Redis(this.connectionOptions('forepath-in-app-notifications-sub'));

      this.subscriber = subscriber;
      await subscriber.connect();
      subscriber.on('message', (channel: string, raw: string) => {
        if (channel !== this.channel) {
          return;
        }

        // Events are small (ids, names, counts); anything far larger is not ours.
        if (raw.length > 65_536) {
          return;
        }

        try {
          this.local.emit(LOCAL_CHANNEL, JSON.parse(raw) as InAppNotificationBusMessage);
        } catch {
          // Ignore malformed messages.
        }
      });
      await subscriber.subscribe(this.channel);
    } catch (error) {
      this.subscribed = false;
      this.subscriber?.disconnect();
      this.subscriber = null;
      throw error;
    }
  }

  /** At most one warning per minute. */
  private logFailure(operation: string, error: unknown): void {
    const now = Date.now();

    if (now - this.lastFailureLogAt < 60_000) {
      return;
    }

    this.lastFailureLogAt = now;
    this.logger.warn(`In-app notification bus ${operation} failed: ${(error as Error)?.message ?? error}`);
  }
}
