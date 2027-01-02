import { adminActor, customerActor } from './network-actors.utils';

const requestOf = (role: string) => ({ user: { id: 'user-1', roles: [role] } }) as never;

describe('actors', () => {
  it('act for themselves as customers', () => {
    expect(customerActor(requestOf('user'))).toEqual({ userId: 'user-1', actorUserId: 'user-1' });
    expect(() => customerActor()).toThrow('User not authenticated');
  });

  it('act for everyone only as administrators', () => {
    expect(adminActor(requestOf('admin'))).toEqual({ asAdmin: true, actorUserId: 'user-1' });
    expect(() => adminActor(requestOf('user'))).toThrow();
  });
});
