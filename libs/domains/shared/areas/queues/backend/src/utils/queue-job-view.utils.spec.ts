import { createTestJob, testRegistry } from '../testing/queues.testing';

import { toQueueJob } from './queue-job-view.utils';

describe('toQueueJob', () => {
  it('shows the named fields only and cleans the error', () => {
    const job = createTestJob({
      failedReason: 'No answer for jane@example.com',
      processedOn: 1_000,
      finishedOn: 4_000,
    });
    const view = toQueueJob(job, 'failed', testRegistry().find('dunning.unit'));

    expect(view).toMatchObject({
      name: 'dunning',
      kind: 'run',
      state: 'failed',
      fields: { invoiceId: 'i1' },
      error: 'No answer for [EMAIL_REDACTED]',
      durationMs: 3_000,
      dueAt: null,
    });
    expect(JSON.stringify(view)).not.toContain('jane');
  });

  it('shows nothing of a job it does not know', () => {
    expect(toQueueJob(createTestJob({ name: 'old.unit' }), 'waiting')).toMatchObject({ name: 'old.unit', fields: {} });
  });

  it('says when a delayed job is due, and leaves out the end of an earlier attempt', () => {
    const job = createTestJob({ delay: 60_000, processedOn: 1_000, finishedOn: 2_000 });

    expect(toQueueJob(job, 'delayed')).toMatchObject({ dueAt: '2027-01-01T10:01:00.000Z', finishedAt: null });
  });
});
