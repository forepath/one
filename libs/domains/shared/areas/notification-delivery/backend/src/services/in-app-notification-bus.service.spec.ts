import type { InAppNotificationBusMessage } from '@forepath/notification-delivery-api';

import { InAppNotificationBusService } from './in-app-notification-bus.service';

describe('InAppNotificationBusService (in-process)', () => {
  const previous = process.env['VALKEY_CACHE_ENABLED'];

  beforeAll(() => (process.env['VALKEY_CACHE_ENABLED'] = 'false'));
  afterAll(() => (process.env['VALKEY_CACHE_ENABLED'] = previous));

  it('delivers to subscribers asynchronously', async () => {
    const bus = new InAppNotificationBusService({ applicationId: 'test' });
    const received: InAppNotificationBusMessage[] = [];
    const stop = bus.subscribe((message) => received.push(message));

    bus.publish({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
    expect(received).toHaveLength(0);
    await new Promise((resolve) => setImmediate(resolve));
    expect(received).toEqual([{ kind: 'refresh', scopeKey: 't1', userId: 'u1' }]);
    stop();
    await bus.onModuleDestroy();
  });
});
