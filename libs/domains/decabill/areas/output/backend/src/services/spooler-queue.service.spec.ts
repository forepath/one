import { spoolerJob } from '../jobs/spooler.job';

import { SpoolerQueueService } from './spooler-queue.service';

describe('SpoolerQueueService', () => {
  it('hands a job over to the queue', async () => {
    const jobs = { enqueue: jest.fn() };
    const payload = { spoolJobId: 'job-1', tenantId: 'acme' };

    await new SpoolerQueueService(jobs as never).enqueue(payload);

    expect(jobs.enqueue).toHaveBeenCalledWith(spoolerJob, payload);
  });
});
