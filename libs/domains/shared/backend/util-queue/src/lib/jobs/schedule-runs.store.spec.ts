import { createKeyValueClient } from '@forepath/shared/backend/util-redis-cache';

import { type ScheduleRun, ScheduleRunsStore } from './schedule-runs.store';

jest.mock('@forepath/shared/backend/util-redis-cache', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-redis-cache'),
  createKeyValueClient: jest.fn(),
}));

describe('ScheduleRunsStore', () => {
  const values = new Map<string, string>();
  const client = {
    connect: jest.fn(async () => undefined),
    close: jest.fn(async () => undefined),
    set: jest.fn(async (key: string, value: string) => void values.set(key, value)),
    mget: jest.fn(async (keys: string[]) => keys.map((key) => values.get(key) ?? null)),
  };
  const run: ScheduleRun = {
    startedAt: '2027-01-01T00:00:00.000Z',
    finishedAt: '2027-01-01T00:00:01.000Z',
    result: 'completed',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    values.clear();
    (createKeyValueClient as jest.Mock).mockReturnValue(client);
  });

  it('keeps the last run of every schedule', async () => {
    const store = new ScheduleRunsStore();

    await store.record('coordinator.a', { ...run, result: 'failed', error: 'x'.repeat(2_000) });
    const runs = await store.read(['coordinator.a', 'coordinator.b']);

    expect([...runs.keys()]).toEqual(['coordinator.a']);
    expect(runs.get('coordinator.a')).toMatchObject({ result: 'failed', error: 'x'.repeat(1_000) });
    expect(createKeyValueClient).toHaveBeenCalledTimes(1);

    await store.onModuleDestroy();
    expect(client.close).toHaveBeenCalled();
  });

  it('neither fails without the store nor stays broken afterwards', async () => {
    const store = new ScheduleRunsStore();

    client.connect.mockRejectedValueOnce(new Error('refused'));
    await expect(store.record('coordinator.a', run)).resolves.toBeUndefined();
    await store.record('coordinator.a', run);

    expect((await store.read(['coordinator.a'])).get('coordinator.a')).toEqual(run);
    expect((await store.read([])).size).toBe(0);
  });
});
