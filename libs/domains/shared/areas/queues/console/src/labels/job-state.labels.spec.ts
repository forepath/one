import { JOB_STATES, jobStateLabel } from './job-state.labels';

describe('jobStateLabel', () => {
  it('has an own name for every state of a job', () => {
    expect(new Set(JOB_STATES.map((state) => jobStateLabel(state).label)).size).toBe(5);
    expect(jobStateLabel('failed').tone).toBe('danger');
  });
});
