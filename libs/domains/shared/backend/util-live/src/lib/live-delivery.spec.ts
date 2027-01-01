import { deliver, type LiveWatcher } from './live-delivery';
import { LIVE_MAX_ENTRIES_PER_AREA } from './live.constants';
import type { LiveDefinition, LiveWatch } from './live.types';

const OWNERS = new Map([
  ['1', ['anna']],
  ['2', ['ben']],
]);
const readersOf = jest.fn(async (ids: readonly string[]) => new Map([...OWNERS].filter(([id]) => ids.includes(id))));
const find = () => ({
  definition: { area: 'invoices' } as LiveDefinition,
  access: { canReadAll: () => false, readersOf },
});
const watcher = (
  userId: string,
  watches: LiveWatch[] = [{ area: 'invoices' }],
  readsAll: string[] = [],
): LiveWatcher => ({
  viewer: { userId, scopeKey: 'acme', roles: [], usesToken: false, hasScope: () => true },
  watches,
  readsAll: new Set(readsAll),
});
const updated = (id?: string) => ({ area: 'invoices', ...(id ? { id } : {}), action: 'updated' as const });

describe('deliver', () => {
  beforeEach(() => readersOf.mockClear());

  it('tells customers only about their own entries and staff about all', async () => {
    const [anna, ben, staff] = [watcher('anna'), watcher('ben'), watcher('staff', undefined, ['invoices'])];
    const result = await deliver([updated('1'), updated('2'), updated('3')], [anna, ben, staff], find);

    expect(result.get(anna)).toEqual([updated('1')]);
    expect(result.get(ben)).toEqual([updated('2')]);
    expect(result.get(staff)).toEqual([updated('1'), updated('2'), updated('3')]);
    expect(readersOf).toHaveBeenCalledTimes(1);
  });

  it('does not tell customers that something unknown has changed', async () => {
    const anna = watcher('anna');

    expect((await deliver([updated()], [anna], find)).size).toBe(0);
  });

  it('only sends what the open page shows', async () => {
    const other = watcher('staff', [{ area: 'offers' }], ['offers']);
    const one = watcher('staff', [{ area: 'invoices', id: '1' }], ['invoices']);
    const result = await deliver([updated('1'), updated('2')], [other, one], find);

    expect([...result]).toEqual([[one, [updated('1')]]]);
    expect(readersOf).not.toHaveBeenCalled();
  });

  it('uses the given readers of a deleted entry and does not pass them on', async () => {
    const anna = watcher('anna');
    const deleted = { area: 'invoices', id: '9', action: 'deleted' as const };
    const result = await deliver([{ ...deleted, userIds: ['anna'] }], [anna, watcher('ben')], find);

    expect([...result]).toEqual([[anna, [deleted]]]);
  });

  it('turns a change of many entries into one notice', async () => {
    const staff = watcher('staff', undefined, ['invoices']);
    const many = Array.from({ length: LIVE_MAX_ENTRIES_PER_AREA + 1 }, (_, id) => updated(String(id)));

    expect((await deliver(many, [staff], find)).get(staff)).toEqual([updated()]);
  });
});
