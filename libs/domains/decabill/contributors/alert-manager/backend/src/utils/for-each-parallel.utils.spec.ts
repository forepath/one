import { forEachParallel } from './for-each-parallel.utils';

describe('forEachParallel', () => {
  it('runs all, but only as many at once as allowed', async () => {
    const done: number[] = [];
    let running = 0;
    let most = 0;

    await forEachParallel([1, 2, 3, 4, 5], 2, async (item) => {
      most = Math.max(most, (running += 1));
      await new Promise(setImmediate);
      done.push(item);
      running -= 1;
    });
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
    await expect(forEachParallel([], 2, async () => undefined)).resolves.toBeUndefined();
  });
});
