import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf } from '../testing/backup-controllers.testing';

import { adminActor, customerActor } from './backup-actors.utils';

describe('who asks', () => {
  it('customers need an account', () => {
    expect(customerActor(requestOf('user-1', UserRole.USER))).toEqual({ userId: 'user-1', actorUserId: 'user-1' });
    expect(() => customerActor()).toThrow();
  });

  it('only administrators act for everybody', () => {
    expect(adminActor(requestOf('admin-1', UserRole.ADMIN))).toEqual({ asAdmin: true, actorUserId: 'admin-1' });
    expect(() => adminActor(requestOf('user-1', UserRole.USER))).toThrow();
  });
});
