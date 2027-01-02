import type { LiveViewer } from '@forepath/shared/backend/util-live';

import type { QueuesAccess } from '../types/queues-area.types';

import { QueuesLiveAccess } from './queues-live.access';

describe('QueuesLiveAccess', () => {
  it('follows the rule of the product and gives nobody else a part', async () => {
    const canWatch = jest.fn(({ userId }: LiveViewer) => userId === 'admin');
    const access = new QueuesLiveAccess({ canWatch } as unknown as QueuesAccess);

    expect(access.canReadAll({ userId: 'admin' } as LiveViewer)).toBe(true);
    expect(access.canReadAll({ userId: 'customer' } as LiveViewer)).toBe(false);
    expect((await access.readersOf()).size).toBe(0);
  });
});
