import type { InAppNotice, PublishedEvent } from '@forepath/notification-delivery-api';

import { InAppNoticesService } from './in-app-notices.service';

const EVENT: PublishedEvent = { type: 'server.failed', scopeKey: 't1', data: {} };
const DRAFT = { type: 'server.failed', severity: 'danger' } as const;
const AUDIENCE = { scopeKey: 't1', rooms: ['staff'] };

describe('InAppNoticesService', () => {
  const relay = { publish: jest.fn(), publishLimited: jest.fn(), resolve: jest.fn(), refreshUser: jest.fn() };
  const announce = async (notice: InAppNotice | null) => {
    await new InAppNoticesService({} as never, relay as never, { find: async () => notice }).announce(EVENT);
  };

  beforeEach(() => jest.resetAllMocks());

  it('says nothing about other events', async () => {
    await announce(null);
    expect(relay.publish).not.toHaveBeenCalled();
  });

  it('only checks the connections after a change of a user', async () => {
    await announce({ refreshUserId: 'u1', message: { rooms: ['staff'], draft: DRAFT } });
    expect(relay.refreshUser).toHaveBeenCalledWith('t1', 'u1');
    expect(relay.publish).not.toHaveBeenCalled();
  });

  it('ends the problem first, and goes on when that fails', async () => {
    relay.resolve.mockRejectedValue(new Error('no database'));
    await announce({ resolves: 'server:1', message: { rooms: ['staff'], draft: DRAFT } });
    expect(relay.resolve).toHaveBeenCalledWith('t1', 'server:1');
    expect(relay.publish).toHaveBeenCalledWith(AUDIENCE, DRAFT);
  });

  it('sends a recovery only together with its problem', async () => {
    await announce({ resolves: 'server:1', message: { rooms: ['staff'], draft: DRAFT, recoveryOnly: true } });
    await announce({ message: { rooms: ['staff'], draft: DRAFT, recoveryOnly: true } });
    expect(relay.resolve.mock.calls).toEqual([['t1', 'server:1', { audience: AUDIENCE, draft: DRAFT }]]);
    expect(relay.publish).not.toHaveBeenCalled();
  });

  it('keeps the limit', async () => {
    const limit = { key: 'k', events: 3, windowMs: 1_000 };

    await announce({ message: { rooms: ['staff'], draft: DRAFT, limit } });
    expect(relay.publishLimited).toHaveBeenCalledWith('k', AUDIENCE, DRAFT, { events: 3, windowMs: 1_000 });
  });

  it('listens as long as the application runs, and never throws', async () => {
    const stop = jest.fn();
    const addListener = jest.fn().mockReturnValue(stop);
    const service = new InAppNoticesService({ addListener } as never, relay as never, {
      find: async () => {
        throw new Error('broken');
      },
    });

    service.onModuleInit();
    expect(() => addListener.mock.calls[0][0](EVENT)).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
    service.onModuleDestroy();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
