import { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';

import { WaitingLinesService } from './waiting-lines.service';

describe('WaitingLinesService', () => {
  it('reports how many wait in each line, and for how long', async () => {
    const lines = new WaitingLinesService();
    const chats = new KeyedFifoQueue(() => new Error('timeout'));

    lines.register('chats', chats);
    lines.register('opencode', new KeyedFifoQueue(() => new Error('timeout')));

    const release = await chats.acquire('a', 1_000);
    const second = chats.acquire('a', 1_000);
    const started = Date.now();

    expect(lines.overview()).toEqual([
      { name: 'chats', waiting: 1, oldestWaitingSince: expect.any(String) },
      { name: 'opencode', waiting: 0, oldestWaitingSince: null },
    ]);
    expect(Math.abs(Date.parse(lines.overview()[0].oldestWaitingSince ?? '') - started)).toBeLessThan(500);

    release();
    (await second)();
    expect(lines.overview()[0]).toEqual({ name: 'chats', waiting: 0, oldestWaitingSince: null });
  });
});
