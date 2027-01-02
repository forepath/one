import type { JobContext } from './job-definition';
import type { JobHistoryService } from './job-history.service';
import { queueHistoryCleanupJob, QueueHistoryCleanupRunner } from './queue-history-cleanup.job';

describe('queue-history-cleanup', () => {
  it('runs every hour directly in the given queue', () => {
    expect(queueHistoryCleanupJob('maintenance')).toMatchObject({
      queue: 'maintenance',
      handsOut: false,
      per: 'application',
    });
  });

  it('trims the history until its time limit', async () => {
    const trim = jest.fn(async () => 0);
    const { signal } = new AbortController();

    await new QueueHistoryCleanupRunner({ trim } as unknown as JobHistoryService).run({}, { signal } as JobContext);
    expect(trim).toHaveBeenCalledWith(expect.any(Number), signal);
  });
});
