import { forEachWithLimit } from './update-manager-concurrency.utils';

describe('forEachWithLimit', () => {
  it('runs the worker for all items, never more than allowed at once', async () => {
    const done: number[] = [];
    let active = 0;
    let most = 0;

    await forEachWithLimit([1, 2, 3, 4, 5], 2, async (item) => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((resolve) => setImmediate(resolve));
      active -= 1;
      done.push(item);
    });

    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });
});
