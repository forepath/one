import { ForbiddenException } from '@nestjs/common';

import { InAppNotificationsController } from './in-app-notifications.controller';

const ID = '33333333-3333-4333-8333-333333333333';

describe('InAppNotificationsController', () => {
  const store = { list: jest.fn(), markRead: jest.fn(), remove: jest.fn(), clear: jest.fn() };
  const userIdOf = jest.fn();
  const controller = new InAppNotificationsController(
    store as never,
    { resolveScopeKey: () => 't1', userIdOf } as never,
  );
  const request = {} as never;

  beforeEach(() => {
    jest.clearAllMocks();
    userIdOf.mockReturnValue('u1');
  });

  it('reads and changes only the own notices', async () => {
    await controller.list(request, { limit: 20 });
    await controller.markRead(request, { ids: [ID] });
    await controller.markRead(request, { ids: [ID], all: true });
    await controller.remove(request, ID);
    await controller.clear(request);
    expect(store.list).toHaveBeenCalledWith('t1', 'u1', { limit: 20, before: null });
    expect(store.markRead.mock.calls).toEqual([
      ['t1', 'u1', { ids: [ID] }],
      ['t1', 'u1', { all: true }],
    ]);
    expect(store.remove).toHaveBeenCalledWith('t1', 'u1', [ID]);
    expect(store.clear).toHaveBeenCalledWith('t1', 'u1');
  });

  it('refuses callers without an account', async () => {
    userIdOf.mockReturnValue(undefined);
    await expect(controller.list(request, {})).rejects.toBeInstanceOf(ForbiddenException);
    expect(store.list).not.toHaveBeenCalled();
  });
});
