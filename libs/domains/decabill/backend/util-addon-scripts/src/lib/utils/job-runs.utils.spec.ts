import { withinTime } from './background-work.utils';
import { JobRuns } from './job-runs.utils';

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('job-runs.utils', () => {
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
