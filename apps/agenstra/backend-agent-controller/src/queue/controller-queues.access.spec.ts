import type { UsersRepository } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import type { Request } from 'express';

import { ControllerQueuesAccess } from './controller-queues.access';

describe('ControllerQueuesAccess', () => {
  const access = new ControllerQueuesAccess({
    findById: async () => ({ email: 'jane@example.com' }),
  } as unknown as UsersRepository);

  it('lets administrators watch, and nobody else', () => {
    expect(access.canWatch({ roles: ['admin'] } as unknown as LiveViewer)).toBe(true);
    expect(access.canWatch({ roles: ['user'] } as unknown as LiveViewer)).toBe(false);
    expect(access.liveScopes()).toEqual([INSTANCE_SCOPE_KEY]);
  });

  it('names whoever is signed in', async () => {
    const request = { user: { id: 'u1', roles: ['admin'] } } as unknown as Request;

    await expect(access.nameOf(request)).resolves.toBe('jane@example.com');
  });
});
