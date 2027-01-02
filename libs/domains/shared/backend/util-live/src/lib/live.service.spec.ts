import type { LiveBusService } from './live-bus.service';
import { LIVE_COLLECT_MS, LIVE_MAX_CHANGES_PER_MESSAGE } from './live.constants';
import { LiveService } from './live.service';
import type { LiveBusMessage, LiveDefinition } from './live.types';

const INVOICES = { area: 'invoices' } as LiveDefinition;

describe('LiveService', () => {
  const publish = jest.fn<void, [LiveBusMessage]>();
  let scopeKey: string | undefined;
  let live: LiveService;

  beforeEach(() => {
    jest.useFakeTimers();
    publish.mockClear();
    scopeKey = 'acme';
    live = new LiveService({ publish } as unknown as LiveBusService, {
      applicationId: 'test',
      scopeOfConnection: () => ({ scopeKey: 'acme' }),
      currentScope: () => scopeKey,
      runInScope: (_scope, task) => task(),
    });
  });

  afterEach(() => jest.useRealTimers());

  it('collects changes and sends each entry once', () => {
    live.changed(INVOICES, { id: '1', action: 'created' });
    live.changed(INVOICES, { id: '1', action: 'updated' });
    live.changed(INVOICES, { id: '2', action: 'updated' });
    live.changed(INVOICES, { id: '2', action: 'deleted', userIds: ['u1'] });
    expect(publish).not.toHaveBeenCalled();

    jest.advanceTimersByTime(LIVE_COLLECT_MS);

    expect(publish.mock.calls).toEqual([
      [
        {
          kind: 'changes',
          scopeKey: 'acme',
          changes: [
            { area: 'invoices', id: '1', action: 'created' },
            { area: 'invoices', id: '2', action: 'deleted', userIds: ['u1'] },
          ],
        },
      ],
    ]);
  });

  it('keeps tenants apart and stays silent without one', () => {
    live.changed(INVOICES, { id: '1', action: 'updated' });
    scopeKey = 'other';
    live.changed(INVOICES, { id: '1', action: 'updated' });
    scopeKey = undefined;
    live.changed(INVOICES, { id: '3', action: 'updated' });
    jest.runAllTimers();

    expect(publish.mock.calls.map(([message]) => message.scopeKey)).toEqual(['acme', 'other']);
  });

  it('splits very large changes and sends the rest before the process ends', () => {
    for (let id = 0; id <= LIVE_MAX_CHANGES_PER_MESSAGE; id++) {
      live.changed(INVOICES, { id: String(id), action: 'updated' });
    }

    live.onModuleDestroy();

    expect(publish).toHaveBeenCalledTimes(2);
    jest.runAllTimers();
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
