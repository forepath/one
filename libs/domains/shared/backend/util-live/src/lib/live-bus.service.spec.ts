import { LiveBusService } from './live-bus.service';
import type { LiveBusMessage, LiveModuleOptions } from './live.types';

describe('LiveBusService', () => {
  const before = process.env.VALKEY_CACHE_ENABLED;

  beforeAll(() => {
    process.env.VALKEY_CACHE_ENABLED = 'false';
  });

  afterAll(() => {
    if (before === undefined) delete process.env.VALKEY_CACHE_ENABLED;
    else process.env.VALKEY_CACHE_ENABLED = before;
  });

  it('reaches the listeners of the same process without a key-value store', async () => {
    const bus = new LiveBusService({ applicationId: 'test' } as LiveModuleOptions);
    const received: LiveBusMessage[] = [];
    const message: LiveBusMessage = { kind: 'recheck', scopeKey: 't', userId: 'u' };

    bus.subscribe((next) => received.push(next));
    bus.publish(message);
    await new Promise((resolve) => setImmediate(resolve));

    expect(received).toEqual([message]);
    bus.onModuleDestroy();
  });
});
