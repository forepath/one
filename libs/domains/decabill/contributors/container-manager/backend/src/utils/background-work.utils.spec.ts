import { inBackground, inParallel, onRequest } from './background-work.utils';
import { ServerReachability } from './server-reachability.utils';

describe('background-work.utils: servers that do not answer', () => {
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

  it('are always asked when somebody waits, and by jobs at once after any answer', async () => {
    await expect(job()).rejects.toThrow('Timed out');
    await expect(ask(off)).rejects.toThrow('Timed out');
    expect(asked).toBe(2);
    await expect(inBackground(() => onRequest(() => ask(async () => 'yes')))).resolves.toBe('yes');
    await expect(job(async () => 'yes')).resolves.toBe('yes');
  });
});

describe('background-work.utils: work of jobs', () => {
  const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
});
