import { EventEmitter } from 'node:events';

import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import { isKeyValueStoreEnabled, readKeyValueKeyPrefix } from '@forepath/shared/backend/util-redis-cache';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export interface NodeAgentDispatchEvent {
  tenantId: string;
  nodeAgentId: string;
  actionId: string;
}

export interface NodeAgentResultEvent {
  tenantId: string;
  actionId: string;
}

/** Ask the process that holds an agent's socket to revoke / disconnect it. */
export interface NodeAgentControlEvent {
  tenantId: string;
  nodeAgentId: string;
  command: 'revoke' | 'disconnect';
}

type Channel = 'dispatch' | 'result' | 'control';

/**
 * Routes node agent events between the billing processes (API with the agent sockets, worker and scheduler that queue
 * actions and wait for results). Messages only carry ids: payloads and results stay in the database (encrypted).
 * Uses Valkey/Redis pub/sub when the key-value store is enabled, otherwise an in-process emitter (single process).
 */
@Injectable()
export class NodeAgentBusService implements OnModuleDestroy {
  private readonly logger = new Logger(NodeAgentBusService.name);
  private readonly local = new EventEmitter();
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private readonly prefix = `${readKeyValueKeyPrefix()}:decabill:node-agents`;
  private subscribed: Promise<void> | null = null;
  /** Insertion-ordered nonce → expiry (ms); expired entries are dropped from the front. */
  private readonly localNonces = new Map<string, number>();

  constructor() {
    this.local.setMaxListeners(0);
  }

  publishDispatch(event: NodeAgentDispatchEvent): void {
    this.publish('dispatch', event);
  }

  publishResult(event: NodeAgentResultEvent): void {
    this.publish('result', event);
  }

  publishControl(event: NodeAgentControlEvent): void {
    this.publish('control', event);
  }

  onDispatch(handler: (event: NodeAgentDispatchEvent) => void): () => void {
    return this.listen('dispatch', handler);
  }

  onResult(handler: (event: NodeAgentResultEvent) => void): () => void {
    return this.listen('result', handler);
  }

  onControl(handler: (event: NodeAgentControlEvent) => void): () => void {
    return this.listen('control', handler);
  }

  /**
   * Claims a handshake nonce once across all processes (SET NX with expiry); in-process only without a key-value
   * store. False when the nonce was used before (replayed connect).
   */
  async claimNonce(scope: string, nonce: string, ttlSeconds: number): Promise<boolean> {
    const key = `${scope}:${nonce}`;
    const now = Date.now();

    for (const [entry, expiresAt] of this.localNonces) {
      if (expiresAt > now) break;

      this.localNonces.delete(entry);
    }

    if (this.localNonces.has(key)) return false;

    this.localNonces.set(key, now + ttlSeconds * 1000);

    if (!this.distributed) return true;

    try {
      await this.ensureClients();
      const result = await this.publisher?.set(`${this.prefix}:nonce:${key}`, '1', 'EX', ttlSeconds, 'NX');

      return result === 'OK';
    } catch (error) {
      // Store unavailable: the in-process check above still applies; signatures and freshness are verified anyway.
      this.logger.warn(`Nonce store unavailable: ${(error as Error).message}`);

      return true;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.local.removeAllListeners();
    await Promise.allSettled([this.publisher?.quit(), this.subscriber?.quit()]);
  }

  private get distributed(): boolean {
    return isKeyValueStoreEnabled();
  }

  private publish(channel: Channel, event: object): void {
    if (!this.distributed) {
      setImmediate(() => this.local.emit(channel, event));

      return;
    }

    void this.ensureClients()
      .then(() => this.publisher?.publish(`${this.prefix}:${channel}`, JSON.stringify(event)))
      .catch((error: unknown) => {
        // Pub/sub is a latency optimization: the database state is polled as a fallback.
        this.logger.warn(`Node agent bus publish failed: ${(error as Error).message}`);
      });
  }

  private listen<T>(channel: Channel, handler: (event: T) => void): () => void {
    const wrapped = (event: T) => {
      try {
        handler(event);
      } catch (error) {
        this.logger.warn(`Node agent bus handler failed: ${(error as Error).message}`);
      }
    };

    this.local.on(channel, wrapped);

    if (this.distributed) {
      void this.ensureClients().catch((error: unknown) =>
        this.logger.warn(`Node agent bus subscription failed: ${(error as Error).message}`),
      );
    }

    return () => this.local.off(channel, wrapped);
  }

  private ensureClients(): Promise<void> {
    if (!this.subscribed) {
      this.subscribed = this.connect().catch((error: unknown) => {
        this.subscribed = null;
        throw error;
      });
    }

    return this.subscribed;
  }

  private async connect(): Promise<void> {
    const config = readRedisConnectionConfig();
    const options = {
      host: config.host,
      port: config.port,
      db: config.db,
      ...(config.password ? { password: config.password } : {}),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    };

    this.publisher = new Redis({ ...options, connectionName: 'decabill-node-agents-pub' });
    this.subscriber = new Redis({ ...options, connectionName: 'decabill-node-agents-sub' });
    await Promise.all([this.publisher.connect(), this.subscriber.connect()]);
    this.subscriber.on('message', (channel: string, message: string) => {
      const name = channel.slice(this.prefix.length + 1) as Channel;

      try {
        this.local.emit(name, JSON.parse(message));
      } catch {
        // Ignore malformed messages.
      }
    });
    await this.subscriber.subscribe(`${this.prefix}:dispatch`, `${this.prefix}:result`, `${this.prefix}:control`);
  }
}
