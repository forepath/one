import { delay, mapWithConcurrency } from './concurrency.utils';

describe('mapWithConcurrency', () => {
  it('works on everything, but only on a few at a time', async () => {
    const done: number[] = [];
    let running = 0;
    let most = 0;

    await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (item) => {
      running += 1;
      most = Math.max(most, running);
      await delay(1);
      running -= 1;
      done.push(item);
    });

    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });

  it('has nothing to do without items', async () => {
    const worker = jest.fn();

    await mapWithConcurrency([], 3, worker);

    expect(worker).not.toHaveBeenCalled();
  });
});
