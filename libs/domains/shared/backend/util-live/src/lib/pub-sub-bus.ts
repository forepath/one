import { EventEmitter } from 'node:events';

import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import { isKeyValueStoreEnabled, readKeyValueKeyPrefix } from '@forepath/shared/backend/util-redis-cache';
import { Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

const LOCAL_CHANNEL = 'message';
const LOG_PAUSE_MS = 60_000;

/**
 * Carries small messages from any process (API, worker, scheduler) to all API processes, which hold the connections of
 * the consoles. Uses the key-value store if there is one, otherwise it stays inside the process. Nothing is stored: a
 * message that nobody listens to is gone.
 */
export abstract class PubSubBus<T> implements OnModuleDestroy {
  private readonly logger = new Logger(this.constructor.name);
  private readonly local = new EventEmitter().setMaxListeners(0);
  private readonly channel: string;
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private connecting: Promise<void> | null = null;
  private subscribed = false;
  private lastFailureLogAt = 0;

  protected constructor(
    applicationId: string,
    private readonly topic: string,
    /** Our messages are ids and names. Anything far larger is not ours. */
    private readonly maxLength = 65_536,
  ) {
    this.channel = `${readKeyValueKeyPrefix()}:${applicationId}:${topic}`;
  }

  publish(message: T): void {
    if (!isKeyValueStoreEnabled()) {
      setImmediate(() => this.local.emit(LOCAL_CHANNEL, message));

      return;
    }

    void this.ensurePublisher()
      .then(() => this.publisher?.publish(this.channel, JSON.stringify(message)))
      .catch((error: unknown) => this.logFailure('publish', error));
  }

  subscribe(handler: (message: T) => void): () => void {
    const wrapped = (message: T): void => {
      try {
        handler(message);
      } catch (error) {
        this.logger.warn(`Handler of ${this.topic} failed: ${(error as Error).message}`);
      }
    };

    this.local.on(LOCAL_CHANNEL, wrapped);

    if (isKeyValueStoreEnabled()) {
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

  private connect(role: string): Redis {
    const { host, port, db, password } = readRedisConnectionConfig();

    return new Redis({
      host,
      port,
      db,
      ...(password ? { password } : {}),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectionName: `forepath-${this.topic}-${role}`,
    });
  }

  private ensurePublisher(): Promise<void> {
    if (!this.connecting) {
      this.publisher = this.connect('pub');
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
    if (this.subscribed) return;

    this.subscribed = true;

    try {
      this.subscriber = this.connect('sub');
      await this.subscriber.connect();
      this.subscriber.on('message', (channel: string, raw: string) => this.receive(channel, raw));
      await this.subscriber.subscribe(this.channel);
    } catch (error) {
      this.subscribed = false;
      this.subscriber?.disconnect();
      this.subscriber = null;
      throw error;
    }
  }

  private receive(channel: string, raw: string): void {
    if (channel !== this.channel || raw.length > this.maxLength) return;

    try {
      this.local.emit(LOCAL_CHANNEL, JSON.parse(raw) as T);
    } catch {
      // Not one of our messages
    }
  }

  private logFailure(operation: string, error: unknown): void {
    const now = Date.now();

    if (now - this.lastFailureLogAt < LOG_PAUSE_MS) return;

    this.lastFailureLogAt = now;
    this.logger.warn(`${this.topic}: ${operation} failed: ${(error as Error)?.message ?? error}`);
  }
}
