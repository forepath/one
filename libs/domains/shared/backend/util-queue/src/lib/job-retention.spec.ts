import { defaultRemoveOnComplete, defaultRemoveOnFail } from './job-retention';

describe('job retention', () => {
  it('leaves the removal of finished jobs to the history cleanup', () => {
    expect(defaultRemoveOnComplete).toBe(false);
    expect(defaultRemoveOnFail).toBe(false);
  });
});
