import { inParallel, JobRuns, withinTime } from './background-work.utils';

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

  it('starts work that outlives its run only once', async () => {
    const runs = new JobRuns();
    let finish = (): void => undefined;
    const work = jest.fn(async () => await new Promise<void>((resolve) => (finish = resolve)));

    await runs.run('a', work, 1);
    await runs.run('a', work, 1);
    expect(work).toHaveBeenCalledTimes(1);

    finish();
    await new Promise((resolve) => setImmediate(resolve));
    await runs.run('a', work, 1);
    expect(work).toHaveBeenCalledTimes(2);
    finish();
  });
});
