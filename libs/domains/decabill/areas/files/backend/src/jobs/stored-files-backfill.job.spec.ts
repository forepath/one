import { StoredFilesBackfillJob, storedFilesBackfillJob } from './stored-files-backfill.job';

describe('the job for older files', () => {
  const backfill = { hasPendingFiles: jest.fn(), completePage: jest.fn() };
  const jobs = { enqueue: jest.fn() };
  const job = new StoredFilesBackfillJob(backfill as never, jobs as never);

  it('registers older files page by page while there are some', async () => {
    backfill.hasPendingFiles.mockResolvedValue(true);
    backfill.completePage
      .mockResolvedValueOnce({ hasMore: true, nextOffset: 25 })
      .mockResolvedValue({ hasMore: false, nextOffset: 30 });

    const [first] = await job.find();

    await job.run(first);
    await job.run({} as never);

    expect(first).toEqual({ tenantId: 'default', offset: 0, limit: 25 });
    expect(backfill.completePage.mock.calls).toEqual([
      [0, 25],
      [0, 25],
    ]);
    expect(jobs.enqueue.mock.calls).toEqual([[storedFilesBackfillJob, { ...first, offset: 25 }]]);
  });

  it('has nothing to do once all files are registered', async () => {
    backfill.hasPendingFiles.mockResolvedValue(false);

    await expect(job.find()).resolves.toEqual([]);
  });
});
