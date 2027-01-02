import { inParallel, withinTime } from './background-work.utils';

describe('background-work.utils', () => {
  it('works on a few at a time and never on two with the same key', async () => {
    const running = new Set<string>();
    let most = 0;

    await inParallel(
      ['a1', 'a2', 'b1', 'c1'],
      (item) => item[0] as string,
      async (item) => {
        expect(running.has(item[0] as string)).toBe(false);
        running.add(item[0] as string);
        most = Math.max(most, running.size);
        await new Promise((resolve) => setImmediate(resolve));
        running.delete(item[0] as string);
      },
      2,
    );

    expect(most).toBe(2);
  });

  it('finishes the others before it throws the first error', async () => {
    const done: number[] = [];

    await expect(
      inParallel([1, 2, 3], String, async (item) => {
        if (item === 1) throw new Error('first');

        done.push(item);
      }),
    ).rejects.toThrow('first');
    expect(done).toEqual([2, 3]);
  });

  it('does not wait longer than the time', async () => {
    await expect(withinTime(Promise.resolve(), 1_000)).resolves.toBe(true);
    await expect(withinTime(new Promise(() => undefined), 1)).resolves.toBe(false);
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
