import type { OpencodeClient } from './opencode-sdk.types';

/** OpenCode emits this on the global event stream once a config change disposed every directory instance. */
export const OPENCODE_GLOBAL_DISPOSED_EVENT = 'global.disposed';

/** First event of every global event stream subscription. */
export const OPENCODE_SERVER_CONNECTED_EVENT = 'server.connected';

/** How long to wait for the global event stream to answer before giving up on watching it. */
export const OPENCODE_GLOBAL_EVENT_CONNECT_TIMEOUT_MS = 5_000;

export interface OpencodeGlobalDisposedWatch {
  /** `true` once OpenCode reported `global.disposed` (also if it came before this call); `false` on timeout. */
  waitForDisposed(timeoutMs: number): Promise<boolean>;
  close(): void;
}

/**
 * Watches OpenCode's global event stream for the instance disposal a config change causes.
 *
 * `PATCH /global/config` answers before OpenCode disposes the directory instances (it forks the disposal), and
 * requests that arrive meanwhile are still served by the old instance with the old config. Subscribe before the
 * PATCH, then wait for {@link OPENCODE_GLOBAL_DISPOSED_EVENT}: afterwards every request bootstraps a fresh instance.
 *
 * Resolves `null` when the stream is unavailable (older OpenCode, no `server.connected` in time).
 */
export async function watchOpencodeGlobalDisposed(
  client: OpencodeClient,
  connectTimeoutMs = OPENCODE_GLOBAL_EVENT_CONNECT_TIMEOUT_MS,
): Promise<OpencodeGlobalDisposedWatch | null> {
  const subscribe = client.global?.event;

  if (!subscribe) {
    return null;
  }

  const abort = new AbortController();
  const waiters = new Set<(disposed: boolean) => void>();
  let disposed = false;
  let ended = false;
  let markConnected!: () => void;
  const connected = new Promise<void>((resolve) => (markConnected = resolve));
  const notify = (value: boolean) => {
    for (const waiter of [...waiters]) {
      waiter(value);
    }

    waiters.clear();
  };

  void (async () => {
    try {
      const { stream } = await subscribe.call(client.global, { signal: abort.signal });

      for await (const event of stream) {
        if (abort.signal.aborted) {
          break;
        }

        const type = event?.payload?.type;

        if (type === OPENCODE_SERVER_CONNECTED_EVENT) {
          markConnected();
        } else if (type === OPENCODE_GLOBAL_DISPOSED_EVENT) {
          disposed = true;
          notify(true);
        }
      }
    } catch {
      // Aborted or the stream failed: waiters fall back to their timeout result below.
    } finally {
      ended = true;
      notify(disposed);
    }
  })();

  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  const isConnected = await Promise.race([
    connected.then(() => true),
    new Promise<boolean>((resolve) => {
      connectTimer = setTimeout(() => resolve(false), connectTimeoutMs);
      connectTimer.unref?.();
    }),
  ]);

  clearTimeout(connectTimer);

  if (!isConnected) {
    abort.abort();

    return null;
  }

  return {
    waitForDisposed(timeoutMs: number): Promise<boolean> {
      if (disposed || ended) {
        return Promise.resolve(disposed);
      }

      return new Promise<boolean>((resolve) => {
        const done = (value: boolean) => {
          clearTimeout(timer);
          waiters.delete(done);
          resolve(value);
        };
        const timer = setTimeout(() => done(false), timeoutMs);

        timer.unref?.();
        waiters.add(done);
      });
    },
    close(): void {
      abort.abort();
    },
  };
}
