import { Injectable, Logger } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import type { OpencodeEventListener, OpencodeEventTap, WorkerSubscription } from '../types/opencode-events.types';
import type { Event } from '../types/opencode-sdk.types';
import { eventSessionIdOf } from '../utils/opencode-event-session.utils';
import { createWakeUp } from '../utils/wake-up.utils';

/**
 * Shares one SSE `event.subscribe()` stream per worker container and fans out events.
 */
@Injectable()
export class OpenCodeEventsService {
  private readonly logger = new Logger(OpenCodeEventsService.name);
  private readonly subscriptions = new Map<string, WorkerSubscription>();
  /** Observers of every event of a worker (all sessions), e.g. tool-call tracking incl. subagent sessions. */
  private readonly taps = new Set<OpencodeEventTap>();

  constructor(private readonly server: OpenCodeServerClient) {}

  addTap(tap: OpencodeEventTap): void {
    this.taps.add(tap);
  }

  async *subscribe(
    agentId: string,
    containerId: string,
    sessionId: string,
    signal?: AbortSignal,
  ): AsyncIterable<Event> {
    const queue: Event[] = [];
    let done = false;
    const notify = createWakeUp();
    const listener: OpencodeEventListener = (event) => {
      if (event.type === 'server.connected') {
        return;
      }

      const eventSessionId = eventSessionIdOf(event);

      // Correlate chat turns by session when the event carries a session id.
      if (!eventSessionId || eventSessionId !== sessionId) {
        return;
      }

      queue.push(event);
      notify.wake();
    };
    const workerKey = this.workerKey(agentId, containerId);
    const subscription = await this.ensureWorkerSubscription(agentId, containerId, workerKey);

    subscription.listeners.add(listener);

    const onAbort = (): void => {
      done = true;
      notify.wake();
    };

    signal?.addEventListener('abort', onAbort);

    try {
      while (!done || queue.length > 0) {
        const item = queue.shift();

        if (item) {
          yield item;
          continue;
        }

        if (done || signal?.aborted) {
          break;
        }

        await notify.wait();
      }
    } finally {
      signal?.removeEventListener('abort', onAbort);
      subscription.listeners.delete(listener);

      if (subscription.listeners.size === 0) {
        subscription.abort.abort();
        this.subscriptions.delete(workerKey);
      }
    }
  }

  closeForAgent(agentId: string): void {
    const prefix = `${agentId}:`;

    for (const [key, subscription] of this.subscriptions.entries()) {
      if (!key.startsWith(prefix)) {
        continue;
      }

      subscription.abort.abort();
      this.subscriptions.delete(key);
    }
  }

  private async ensureWorkerSubscription(
    agentId: string,
    containerId: string,
    workerKey: string,
  ): Promise<WorkerSubscription> {
    const existing = this.subscriptions.get(workerKey);

    if (existing) {
      await existing.started;

      return existing;
    }

    const abort = new AbortController();
    const listeners = new Set<OpencodeEventListener>();
    let resolveStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      resolveStarted = resolve;
    });
    const subscription: WorkerSubscription = { listeners, abort, started };

    this.subscriptions.set(workerKey, subscription);

    void this.runWorkerStream(agentId, containerId, workerKey, subscription)
      .catch((error: unknown) => {
        const err = error as { message?: string };

        this.logger.warn(`OpenCode event stream ended for ${workerKey}: ${err.message ?? 'unknown error'}`);
      })
      .finally(() => {
        if (this.subscriptions.get(workerKey) === subscription) {
          this.subscriptions.delete(workerKey);
        }
      });

    // Allow first connection attempt to settle briefly before consumers attach.
    resolveStarted();
    await started;

    return subscription;
  }

  private async runWorkerStream(
    agentId: string,
    containerId: string,
    workerKey: string,
    subscription: WorkerSubscription,
  ): Promise<void> {
    const client = await this.server.getClient(agentId, containerId);
    const result = await client.event.subscribe({
      signal: subscription.abort.signal,
    });

    for await (const event of result.stream) {
      if (subscription.abort.signal.aborted) {
        break;
      }

      const typedEvent = event as Event;

      for (const tap of this.taps) {
        try {
          tap(agentId, typedEvent);
        } catch (error) {
          const err = error as { message?: string };

          this.logger.debug(`OpenCode event tap failed for ${workerKey}: ${err.message}`);
        }
      }

      for (const listener of subscription.listeners) {
        try {
          listener(typedEvent);
        } catch (error) {
          const err = error as { message?: string };

          this.logger.debug(`OpenCode event listener failed for ${workerKey}: ${err.message}`);
        }
      }
    }
  }

  private workerKey(agentId: string, containerId: string): string {
    return `${agentId}:${containerId}`;
  }
}
