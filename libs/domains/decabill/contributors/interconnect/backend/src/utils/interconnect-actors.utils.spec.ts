import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf } from '../testing/interconnect-controllers.testing';

import { adminActor, customerActor } from './interconnect-actors.utils';

describe('interconnect-actors.utils', () => {
  it('acts for the signed-in customer', () => {
    expect(customerActor(requestOf('u1', UserRole.USER))).toEqual({ userId: 'u1', actorUserId: 'u1' });
    expect(() => customerActor(undefined)).toThrow('User not authenticated');
  });

  it('acts as an administrator only for administrators', () => {
    expect(adminActor(requestOf('a1', UserRole.ADMIN))).toEqual({ asAdmin: true, actorUserId: 'a1' });
    expect(() => adminActor(requestOf('u1', UserRole.USER))).toThrow();
  });
});
