import { UserRole } from '@forepath/shared/backend/util-access';

import { adminActor, customerActor, leaveOptions } from './container-requests.utils';

const request = (role: UserRole) => ({ user: { id: 'person', roles: [role] } }) as never;

describe('container-requests.utils', () => {
  it('knows who asks', () => {
    expect(customerActor(request(UserRole.USER))).toEqual({ userId: 'person', actorUserId: 'person' });
    expect(adminActor(request(UserRole.ADMIN))).toEqual({ asAdmin: true, actorUserId: 'person' });
  });

  it('refuses requests without a user, and customers as administrators', () => {
    expect(() => customerActor()).toThrow('User not authenticated');
    expect(() => adminActor()).toThrow();
    expect(() => adminActor(request(UserRole.USER))).toThrow();
  });

  it('reads how a server leaves; only "true" forces something', () => {
    expect(leaveOptions('true', 'abc', 'true')).toEqual({ force: true, confirm: 'abc', formerManager: true });
    expect(leaveOptions('1')).toEqual({ force: false, confirm: undefined, formerManager: false });
  });
});
