import type { OpencodeClient, OpencodeGlobalEvent } from '../types/opencode-sdk.types';

import { type OpencodeGlobalDisposedWatch, watchOpencodeGlobalDisposed } from './opencode-global-reload.utils';

/** Fake `client.global.event()` stream fed by the test; ends when the subscription is aborted. */
function fakeGlobalClient() {
  const queue: OpencodeGlobalEvent[] = [];
  let wake: (() => void) | undefined;
  let signal: AbortSignal | undefined;
  const push = (type: string) => {
    queue.push({ directory: 'global', payload: { type, properties: {} } });
    wake?.();
  };
  const client = {
    global: {
      event: jest.fn(async (options?: { signal?: AbortSignal }) => {
        signal = options?.signal;
        signal?.addEventListener('abort', () => wake?.());

        async function* stream(): AsyncGenerator<OpencodeGlobalEvent> {
          while (!signal?.aborted) {
            const next = queue.shift();

            if (next) {
              yield next;
              continue;
            }

            await new Promise<void>((resolve) => (wake = resolve));
          }
        }

        return { stream: stream() };
      }),
    },
  } as unknown as OpencodeClient;

  return { client, push, aborted: () => signal?.aborted === true };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function connectedWatch(client: OpencodeClient): Promise<OpencodeGlobalDisposedWatch> {
  const watch = await watchOpencodeGlobalDisposed(client, 1000);

  if (!watch) {
    throw new Error('expected the global event stream to connect');
  }

  return watch;
}

describe('watchOpencodeGlobalDisposed', () => {
  it('resolves once OpenCode reports global.disposed after the subscription connected', async () => {
    const fake = fakeGlobalClient();

    fake.push('server.connected');
    const watch = await connectedWatch(fake.client);
    const disposed = watch.waitForDisposed(1000);

    fake.push('server.heartbeat');
    fake.push('global.disposed');
    await expect(disposed).resolves.toBe(true);
    watch.close();
    await tick();
    expect(fake.aborted()).toBe(true);
  });

  it('remembers a disposal that arrived before waiting', async () => {
    const fake = fakeGlobalClient();

    fake.push('server.connected');
    const watch = await connectedWatch(fake.client);

    fake.push('global.disposed');
    await tick();
    await expect(watch.waitForDisposed(10)).resolves.toBe(true);
    watch.close();
  });

  it('gives up after the timeout when no disposal comes', async () => {
    const fake = fakeGlobalClient();

    fake.push('server.connected');
    const watch = await connectedWatch(fake.client);

    await expect(watch.waitForDisposed(20)).resolves.toBe(false);
    watch.close();
  });

  it('returns null when the stream never connects and stops subscribing', async () => {
    const fake = fakeGlobalClient();

    await expect(watchOpencodeGlobalDisposed(fake.client, 20)).resolves.toBeNull();
    await tick();
    expect(fake.aborted()).toBe(true);
  });

  it('returns null when the client has no global event API', async () => {
    await expect(watchOpencodeGlobalDisposed({} as OpencodeClient, 20)).resolves.toBeNull();
  });

  it('returns null when subscribing fails', async () => {
    const client = {
      global: { event: jest.fn().mockRejectedValue(new Error('offline')) },
    } as unknown as OpencodeClient;

    await expect(watchOpencodeGlobalDisposed(client, 50)).resolves.toBeNull();
  });
});
