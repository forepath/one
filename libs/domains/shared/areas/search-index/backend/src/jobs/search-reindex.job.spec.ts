import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { SearchReindexJob, searchReindexJob } from './search-reindex.job';

describe('SearchReindexJob', () => {
  const index = { listEntityTypes: () => ['invoices', 'offers'], reindexPage: jest.fn() };
  const jobs = { enqueue: jest.fn() };
  const notices = { reindexStarted: jest.fn(), reindexCompleted: jest.fn(), reindexFailed: jest.fn() };
  const job = new SearchReindexJob(index as never, jobs as never, notices as never);
  const find = async () => await runWithTenantId('tenant-a', async () => await job.find());

  beforeEach(() => jest.resetAllMocks());

  it('starts every kind and announces start and end', async () => {
    await find();

    expect(jobs.enqueue.mock.calls).toEqual(
      ['invoices', 'offers'].map((entityType) => [searchReindexJob, { tenantId: 'tenant-a', entityType, offset: 0 }]),
    );
    expect(notices.reindexStarted).toHaveBeenCalledWith('tenant-a', ['invoices', 'offers']);
    expect(notices.reindexCompleted).toHaveBeenCalledWith('tenant-a', ['invoices', 'offers']);
  });

  it('announces a failure and passes it on', async () => {
    jobs.enqueue.mockRejectedValue(new Error('queue down'));

    await expect(find()).rejects.toThrow('queue down');
    expect(notices.reindexFailed).toHaveBeenCalledWith('tenant-a', 'queue down');
    expect(notices.reindexCompleted).not.toHaveBeenCalled();
  });

  it('continues with the next page while there is one', async () => {
    const payload = { tenantId: 'tenant-a', entityType: 'invoices' };

    index.reindexPage.mockResolvedValueOnce({ processed: 50, hasMore: true }).mockResolvedValueOnce({ processed: 3 });
    await job.run(payload);
    await job.run({ ...payload, offset: 50 });

    expect(jobs.enqueue.mock.calls).toEqual([[searchReindexJob, { ...payload, offset: 50 }]]);
  });

  it('keeps its name and its ids', () => {
    expect(searchReindexJob.name).toBe('search-reindex');
    expect(searchReindexJob.id?.({ tenantId: 't', entityType: 'offers' })).toEqual([
      'search-reindex',
      't',
      'offers',
      0,
    ]);
  });
});
