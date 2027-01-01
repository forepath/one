import {
  inBackground,
  inParallel,
  JobRuns,
  onRequest,
  ServerNotAskedError,
  ServerReachability,
  withinTime,
} from './background-work.utils';

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('servers that do not answer', () => {
  let servers: ServerReachability;
  let now: number;
  let asked: number;
  const ask = (answer: () => Promise<unknown>, id = 'a') =>
    servers.ask(
      id,
      async () => {
        asked += 1;

        return await answer();
      },
      () => now,
    );
  const off = async () => {
    throw new Error('Timed out waiting for SSH');
  };
  const job = (answer: () => Promise<unknown> = off, id = 'a') => inBackground(() => ask(answer, id));

  beforeEach(() => {
    servers = new ServerReachability();
    now = 0;
    asked = 0;
  });

  it('are asked once per run by jobs', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(job()).rejects.toBeInstanceOf(ServerNotAskedError);
    await expect(job()).rejects.toBeInstanceOf(ServerNotAskedError);
    expect(asked).toBe(1);
  });

  it('are asked later the longer they are away', async () => {
    const times: number[] = [];

    for (now = 0; now <= 14 * 60_000; now += 30_000) {
      await job().catch((error: unknown) => {
        if (!(error instanceof ServerNotAskedError)) times.push(now / 60_000);
      });
    }

    expect(times).toEqual([0, 1, 3, 8, 13]);
  });

  it('are always asked when somebody waits, and by jobs at once after any answer', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(ask(off)).rejects.toThrow('Timed out');
    expect(asked).toBe(2);
    await expect(inBackground(() => onRequest(() => ask(async () => 'yes')))).resolves.toBe('yes');
    await expect(job(async () => 'yes')).resolves.toBe('yes');
  });

  it('a command that took too long is an answer, and another sign of life counts as well', async () => {
    await expect(job(async () => Promise.reject(new Error('SSH command timed out after 1ms')))).rejects.toThrow();
    await expect(job(async () => 'yes')).resolves.toBe('yes');
    await expect(job()).rejects.toThrow('Timed out');
    servers.isBack('a');
    await expect(job(async () => 'yes')).resolves.toBe('yes');
  });

  it('do not concern others', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(job(async () => 'yes', 'b')).resolves.toBe('yes');
  });
});

describe('work of jobs', () => {
  it('goes on beside each other for different servers, in order for the same', async () => {
    const log: string[] = [];
    let most = 0;
    let open = 0;

    await inParallel(
      ['a1', 'a2', 'b1', 'c1', 'd1'],
      ([server = '']) => server,
      async (item) => {
        open += 1;
        most = Math.max(most, open);
        await later(item === 'a1' ? 20 : 5);
        open -= 1;
        log.push(item);
      },
      3,
    );

    expect(most).toBe(3);
    expect(log.indexOf('a1')).toBeLessThan(log.indexOf('a2'));
    expect(log).toHaveLength(5);
    expect(log[0]).not.toBe('a1');
  });

  it('one that fails keeps none of the others from working, and is reported', async () => {
    const done: number[] = [];

    await expect(
      inParallel([1, 2, 3], String, async (item) => {
        if (item === 1) throw new Error('one');

        done.push(item);
      }),
    ).rejects.toThrow('one');
    expect(done).toEqual([2, 3]);
  });

  it('is waited for only for a while, and not started again meanwhile', async () => {
    const jobs = new JobRuns();
    let runs = 0;
    const work = async () => {
      runs += 1;
      await later(40);
    };

    await jobs.run('a', work, 5);
    await jobs.run('a', work, 5);
    expect(runs).toBe(1);
    await jobs.run('b', work, 5);
    expect(runs).toBe(2);
    await later(60);
    await jobs.run('a', work, 5);
    expect(runs).toBe(3);
    await later(50);
    expect(await withinTime(Promise.resolve(), 5)).toBe(true);
    await expect(withinTime(Promise.reject(new Error('no')), 5)).rejects.toThrow('no');
  });
});
