import type { UpdatesRedisStore } from '@forepath/shared/backend/feature-updates';
import type { LiveService } from '@forepath/shared/backend/util-live';
import { JobActivity } from '@forepath/shared/backend/util-queue';

import type { QueuesAccess } from '../types/queues-area.types';

import { QueueNoticesService } from './queue-notices.service';

describe('QueueNoticesService', () => {
  const live = { changed: jest.fn() };
  const store = { listInstances: jest.fn() };
  const activity = new JobActivity();
  let service: QueueNoticesService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    store.listInstances.mockResolvedValue([{ instanceId: 'a', state: 'online' }]);
    service = new QueueNoticesService(
      activity,
      live as unknown as LiveService,
      store as unknown as UpdatesRedisStore,
      { liveScopes: () => ['t1', 't2'] } as unknown as QueuesAccess,
    );
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('sends one notice per queue and second, to everyone who may look', () => {
    for (let count = 0; count < 100; count++) activity.changed('billing');

    activity.changed('emails');
    expect(live.changed).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1_000);
    expect(live.changed.mock.calls.map(([, { id }, scope]) => `${id} ${scope}`)).toEqual([
      'billing t1',
      'billing t2',
      'emails t1',
      'emails t2',
    ]);
  });

  it('notices a service that stops, although it does not say so', async () => {
    await jest.advanceTimersByTimeAsync(30_000);
    expect(live.changed).not.toHaveBeenCalled();

    store.listInstances.mockRejectedValueOnce(new Error('no store'));
    await jest.advanceTimersByTimeAsync(15_000);
    store.listInstances.mockResolvedValue([{ instanceId: 'a', state: 'unreachable' }]);
    await jest.advanceTimersByTimeAsync(15_000);
    expect(live.changed.mock.calls.map(([, change, scope]) => [change, scope])).toEqual([
      [{ action: 'updated' }, 't1'],
      [{ action: 'updated' }, 't2'],
    ]);
  });

  it('is silent once the application stops', () => {
    activity.changed('billing');
    service.onModuleDestroy();
    jest.advanceTimersByTime(60_000);

    expect(live.changed).not.toHaveBeenCalled();
  });
});
