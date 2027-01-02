import type { DataSource } from 'typeorm';

import { JobLockService } from './job-lock.service';

const fakeDataSource = (taken: string[] = []) => {
  const runner = {
    connect: jest.fn(async () => undefined),
    release: jest.fn(async () => undefined),
    query: jest.fn(async (sql: string, [key]: [string]) => [
      { locked: sql.includes('unlock') || !taken.includes(key) },
    ]),
  };
  const dataSource = { createQueryRunner: jest.fn(() => runner) };

  return { runner, dataSource: dataSource as unknown as DataSource, createQueryRunner: dataSource.createQueryRunner };
};

describe('JobLockService', () => {
  it('locks in the database and returns the connection at the end', async () => {
    const { runner, dataSource, createQueryRunner } = fakeDataSource();
    const locks = new JobLockService(dataSource);
    const first = await locks.acquire(['b', 'a', 'a']);
    const second = await locks.acquire(['c']);

    expect(runner.query.mock.calls.map(([, [key]]) => key)).toEqual(['a', 'b', 'c']);
    expect(createQueryRunner).toHaveBeenCalledTimes(1);

    await first?.();
    expect(runner.release).not.toHaveBeenCalled();
    await second?.();
    expect(runner.release).toHaveBeenCalledTimes(1);
  });

  it('refuses a key another job of this process holds', async () => {
    const locks = new JobLockService(fakeDataSource().dataSource);
    const release = await locks.acquire(['a']);

    expect(await locks.acquire(['b', 'a'])).toBeUndefined();
    await release?.();
    expect(await locks.acquire(['a'])).toBeDefined();
  });

  it('gives everything back when another worker holds one of the keys', async () => {
    const { runner, dataSource } = fakeDataSource(['b']);
    const locks = new JobLockService(dataSource);

    expect(await locks.acquire(['a', 'b'])).toBeUndefined();
    expect(runner.query).toHaveBeenCalledWith(expect.stringContaining('unlock'), ['a']);
    expect(await locks.acquire(['a'])).toBeDefined();
  });

  it('starts with a new connection after a database error', async () => {
    const { runner, dataSource, createQueryRunner } = fakeDataSource();
    const locks = new JobLockService(dataSource);

    runner.query.mockRejectedValueOnce(new Error('connection lost'));
    await expect(locks.acquire(['a'])).rejects.toThrow('connection lost');
    expect(await locks.acquire(['a'])).toBeDefined();
    expect(createQueryRunner).toHaveBeenCalledTimes(2);
  });

  it('works without a database, for this process only', async () => {
    const locks = new JobLockService();

    expect(await locks.acquire(['a'])).toBeDefined();
    expect(await locks.acquire(['a'])).toBeUndefined();
  });
});
