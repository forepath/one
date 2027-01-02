import type { DataSource } from 'typeorm';

import { EntryLockService } from './entry-lock.service';

describe('EntryLockService', () => {
  const held = new Map<string, object>();
  const open = new Set<object>();

  /** Several processes share `held`, as they share the database. */
  const createLocks = () => {
    const createQueryRunner = jest.fn(() => {
      const connection = {
        connect: jest.fn(async () => open.add(connection)),
        query: jest.fn(async (sql: string, [key]: string[]) => {
          const isMine = held.get(key) === connection;

          if (sql.includes('unlock')) return [{ isDone: isMine && held.delete(key) }];
          if (held.has(key) && !isMine) return [{ isDone: false }];

          held.set(key, connection);

          return [{ isDone: true }];
        }),
        release: jest.fn(async () => open.delete(connection)),
      };

      return connection;
    });

    return { locks: new EntryLockService({ createQueryRunner } as unknown as DataSource), createQueryRunner };
  };
  const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

  beforeEach(() => {
    held.clear();
    open.clear();
  });

  it('lets one change finish before the next one starts, also from another process', async () => {
    const steps: string[] = [];
    const change = (name: string) => async () => {
      steps.push(`${name} starts`);
      await pause();
      steps.push(`${name} ends`);
    };
    const [first, second] = [createLocks().locks, createLocks().locks];

    await Promise.all([first.run('a', change('1')), first.run('a', change('2')), second.run('a', change('3'))]);

    expect(steps).toHaveLength(6);
    for (let index = 0; index < steps.length; index += 2) {
      expect(steps[index + 1]).toBe(steps[index].replace('starts', 'ends'));
    }
  });

  it('does not make other entries wait, needs one connection for all, and gives it back', async () => {
    const { locks, createQueryRunner } = createLocks();
    let running = 0;
    let most = 0;
    const change = async () => {
      most = Math.max(most, (running += 1));
      await pause();
      running -= 1;
    };

    await Promise.all(['a', 'b', 'c'].map((key) => locks.run(key, change)));

    expect(most).toBe(3);
    expect(createQueryRunner).toHaveBeenCalledTimes(1);
    expect(held.size).toBe(0);
    expect(open.size).toBe(0);
  });

  it('releases the entry when the change fails', async () => {
    const { locks } = createLocks();

    await expect(locks.run('a', () => Promise.reject(new Error('invalid')))).rejects.toThrow('invalid');
    await expect(locks.run('a', async () => 'saved')).resolves.toBe('saved');
  });

  it('gives up after a while, in the same and in another process', async () => {
    const [{ locks }, other] = [createLocks(), createLocks()];
    const slow = locks.run('a', () => pause(150));

    await pause();
    await expect(locks.run('a', pause, 20)).rejects.toMatchObject({ response: { code: 'ENTRY_BUSY' } });
    await expect(other.locks.run('a', pause, 20)).rejects.toMatchObject({ response: { code: 'ENTRY_BUSY' } });
    await slow;
  });

  it('saves nothing without the lock, and opens a new connection after an error', async () => {
    const { locks, createQueryRunner } = createLocks();
    const change = jest.fn(async () => undefined);
    const release = jest.fn();
    const error = new Error('connection lost');

    createQueryRunner.mockReturnValueOnce({
      connect: jest.fn(),
      query: jest.fn().mockRejectedValue(error),
      release,
    } as never);

    await expect(locks.run('a', change)).rejects.toThrow('connection lost');
    expect(change).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith(error);
    await locks.run('a', change);
    expect(change).toHaveBeenCalledTimes(1);
  });
});
