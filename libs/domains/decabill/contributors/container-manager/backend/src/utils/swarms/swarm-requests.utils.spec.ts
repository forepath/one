import { checkedName, limitReached, recovering, requireUser, serviceTaken } from './swarm-requests.utils';

describe('swarm-requests.utils', () => {
  it('needs a customer', () => {
    expect(requireUser({ userId: 'user-1' })).toBe('user-1');
    expect(() => requireUser({ asAdmin: true })).toThrow('User not authenticated');
  });

  it('checks the name of a swarm', () => {
    expect(checkedName(' Shop (prod) ')).toBe('Shop (prod)');

    for (const name of [' ', 'a'.repeat(65), 'shop;']) expect(() => checkedName(name)).toThrow('The name may use');
  });

  it('answers with codes that the console translates', () => {
    expect([recovering(), limitReached('Too many'), serviceTaken()].map((error) => error.getResponse())).toEqual([
      expect.objectContaining({ code: 'CONTAINER_SWARM_RECOVERING' }),
      { message: 'Too many', code: 'CONTAINER_SWARM_LIMIT_REACHED' },
      expect.objectContaining({ code: 'CONTAINER_SWARM_SERVICE_TAKEN' }),
    ]);
  });
});
