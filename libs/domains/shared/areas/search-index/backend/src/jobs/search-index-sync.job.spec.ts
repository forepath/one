import { SearchIndexSyncJob, searchIndexSyncJob } from './search-index-sync.job';

describe('SearchIndexSyncJob', () => {
  const index = { upsert: jest.fn(), delete: jest.fn() };
  const notices = { documentSyncFailed: jest.fn() };
  const job = new SearchIndexSyncJob(index as never, notices as never);
  const unit = { tenantId: 'tenant-a', entityType: 'invoices', id: 'i-1' };

  beforeEach(() => jest.resetAllMocks());

  it('writes the document with its tenant and kind', async () => {
    await job.run({ ...unit, action: 'upsert', document: { id: 'other', name: 'x' } });

    expect(index.upsert).toHaveBeenCalledWith('invoices', { ...unit, name: 'x' });
    expect(notices.documentSyncFailed).not.toHaveBeenCalled();
  });

  it('leaves out a change without a document', async () => {
    jest.spyOn(job['logger'], 'warn').mockImplementation();
    await job.run({ ...unit, action: 'upsert' });

    expect(index.upsert).not.toHaveBeenCalled();
  });

  it('announces a failure and passes it on', async () => {
    const payload = { ...unit, action: 'delete' } as const;

    index.delete.mockRejectedValue(new Error('down'));

    await expect(job.run(payload)).rejects.toThrow('down');
    expect(notices.documentSyncFailed).toHaveBeenCalledWith(payload, 'down');
  });

  it('keeps its name and its ids', () => {
    expect(searchIndexSyncJob.name).toBe('search-index-sync');
    expect(searchIndexSyncJob.id?.({ ...unit, action: 'delete' })).toEqual([
      'search-index-sync',
      'tenant-a',
      'invoices',
      'i-1',
      'delete',
    ]);
  });
});
