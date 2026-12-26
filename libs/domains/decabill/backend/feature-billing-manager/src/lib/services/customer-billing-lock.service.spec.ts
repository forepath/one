import { ServiceUnavailableException } from '@nestjs/common';

import { CustomerBillingLockService } from './customer-billing-lock.service';

describe('CustomerBillingLockService', () => {
  /** Advisory locks as PostgreSQL keeps them. */
  const setup = () => {
    const held = new Set<string>();
    let open = 0;
    let mostOpen = 0;
    const service = new CustomerBillingLockService({
      createQueryRunner: () => ({
        connect: async () => {
          open += 1;
          mostOpen = Math.max(mostOpen, open);
        },
        release: async () => {
          open -= 1;
        },
        query: async (sql: string, [key]: [string]) => {
          if (sql.includes('unlock')) {
            held.delete(key);

            return [];
          }

          const locked = !held.has(key);

          held.add(key);

          return [{ locked }];
        },
      }),
    } as never);

    return { service, held, connections: () => ({ open, mostOpen }) };
  };
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('runs the changes of one customer one after the other', async () => {
    const { service, held, connections } = setup();
    const steps: string[] = [];
    const change = (name: string) => async () => {
      steps.push(`${name} starts`);
      await pause(20);
      steps.push(`${name} ends`);
    };

    await Promise.all([service.run('user-1', change('first')), service.run('user-1', change('second'))]);

    expect(steps).toEqual(['first starts', 'first ends', 'second starts', 'second ends']);
    expect(held.size).toBe(0);
    expect(connections().open).toBe(0);
  });

  it('does not make other customers wait', async () => {
    const { service } = setup();
    const steps: string[] = [];

    await Promise.all([
      service.run('user-1', async () => {
        await pause(40);
        steps.push('user-1');
      }),
      service.run('user-2', async () => steps.push('user-2')),
    ]);

    expect(steps).toEqual(['user-2', 'user-1']);
  });

  it('leaves connections free for the work itself', async () => {
    const { service, connections } = setup();
    const users = Array.from({ length: 8 }, (_, index) => `user-${index}`);

    await expect(
      Promise.all(
        users.map(
          async (user) =>
            await service.run(user, async () => {
              await pause(10);

              return user;
            }),
        ),
      ),
    ).resolves.toEqual(users);
    expect(connections()).toEqual({ open: 0, mostOpen: 3 });
  });

  it('releases the lock when the change fails', async () => {
    const { service, held, connections } = setup();

    await expect(service.run('user-1', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(held.size).toBe(0);
    expect(connections().open).toBe(0);
    await expect(service.run('user-1', async () => 'done')).resolves.toBe('done');
  });

  it('gives up after a while without running the change', async () => {
    const { service } = setup();
    const change = jest.fn();
    let now = 0;

    jest.spyOn(Date, 'now').mockImplementation(() => (now += 40_000));
    void service.run('user-1', () => new Promise(() => undefined));
    await pause(1);

    await expect(service.run('user-1', change)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(change).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
