import { adminActor, customerActor } from './alert-actor.utils';

describe('who calls', () => {
  const request = (roles: string[], id = 'u1'): never => ({ user: { id, roles } }) as never;

  it('is the signed-in customer', () => {
    expect(customerActor(request(['user']))).toEqual({ userId: 'u1', actorUserId: 'u1' });
    expect(() => customerActor()).toThrow('User not authenticated');
  });

  it('is staff only with the role', () => {
    expect(adminActor(request(['admin']))).toEqual({ asAdmin: true, actorUserId: 'u1' });
    expect(() => adminActor(request(['user']))).toThrow();
  });
});
