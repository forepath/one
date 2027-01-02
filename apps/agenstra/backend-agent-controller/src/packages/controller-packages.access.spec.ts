import type { UsersRepository } from '@forepath/identity/backend';
import type { Request } from 'express';

import { ControllerPackagesAccess } from './controller-packages.access';

describe('ControllerPackagesAccess', () => {
  it('knows who confirms a package', () => {
    const access = new ControllerPackagesAccess({} as UsersRepository);

    expect(access.isAllowed()).toBe(true);
    expect(access.userIdOf({ user: { id: 'user-1', roles: ['admin'] } } as unknown as Request)).toBe('user-1');
  });
});
