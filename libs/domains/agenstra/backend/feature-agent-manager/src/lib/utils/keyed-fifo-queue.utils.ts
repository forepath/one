interface QueueEntry {
  /** When those who still wait have joined, oldest first. */
  waitingSince: number[];
  tail: Promise<void>;
  waiting: number;
}

/**
 * FIFO of operations per key: each `acquire` waits until every earlier holder of the same key released its slot.
 * Keys are independent. A waiter that times out rejects with the error from `createTimeoutError` and gives up its
 * place without breaking the order of the others.
 */
export class KeyedFifoQueue {
  private readonly queues = new Map<string, QueueEntry>();

  constructor(private readonly createTimeoutError: () => Error) {}

  /**
   * Waits until all earlier holders of `key` finished and returns the release function of this slot. Rejects after
   * `timeoutMs` (the operation must not run then; its slot is released in order).
   */
  async acquire(key: string, timeoutMs: number): Promise<() => void> {
    let entry = this.queues.get(key);

    if (!entry) {
      entry = { tail: Promise.resolve(), waiting: 0, waitingSince: [] };
      this.queues.set(key, entry);
    }

    const current = entry;
    const previous = current.tail;
    let releaseSlot!: () => void;
    const slot = new Promise<void>((resolve) => (releaseSlot = resolve));
    const joinedAt = Date.now();

    current.tail = slot;
    current.waiting++;
    current.waitingSince.push(joinedAt);

    let released = false;
    const release = () => {
      if (released) {
        return;
      }

      released = true;
      current.waiting--;

      if (current.waiting === 0 && this.queues.get(key) === current) {
        this.queues.delete(key);
      }

      releaseSlot();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
      timer.unref?.();
    });
    const outcome = await Promise.race([previous.then(() => 'ready' as const), timedOut]);

    clearTimeout(timer);
    current.waitingSince.splice(current.waitingSince.indexOf(joinedAt), 1);

    if (outcome === 'timeout') {
      // Keep FIFO order: this slot frees as soon as the holders before it finished.
      void previous.then(release);

      throw this.createTimeoutError();
    }

    return release;
  }

  /** Runs `operation` while holding the slot of `key`; the slot is released however the operation ends. */
  async run<T>(key: string, timeoutMs: number, operation: () => Promise<T>): Promise<T> {
    const release = await this.acquire(key, timeoutMs);

    try {
      return await operation();
    } finally {
      release();
    }
  }

  /** How many wait for their turn in all lines together, and since when the oldest one does. */
  overview(): { waiting: number; oldestWaitingSince: string | null } {
    const since = [...this.queues.values()].flatMap(({ waitingSince }) => waitingSince);

    return {
      waiting: since.length,
      oldestWaitingSince: since.length > 0 ? new Date(Math.min(...since)).toISOString() : null,
    };
  }

  /** Holders of `key` running or waiting (diagnostics / tests). */
  size(key: string): number {
    return this.queues.get(key)?.waiting ?? 0;
  }
}
