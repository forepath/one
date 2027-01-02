import { documentExpirationJob, DocumentExpirationJob } from './document-expiration.job';

describe('DocumentExpirationJob', () => {
  const documents = { listExpiredIds: jest.fn(async () => ['d1', 'd2']), expire: jest.fn(async () => true) };
  const job = new DocumentExpirationJob(documents as never);

  beforeEach(() => jest.clearAllMocks());

  it('makes one job per document', async () => {
    await expect(job.find()).resolves.toEqual([{ documentId: 'd1' }, { documentId: 'd2' }]);
    await job.run({ tenantId: 't1', documentId: 'd1' });
    expect(documents.expire).toHaveBeenCalledWith('d1', expect.any(Date));
  });

  it('fails with the document, so that it is tried again', async () => {
    documents.expire.mockRejectedValueOnce(new Error('db down'));
    await expect(job.run({ tenantId: 't1', documentId: 'd2' })).rejects.toThrow('db down');
  });

  it('keeps names and locks', () => {
    expect(documentExpirationJob.name).toBe('document-expiration');
    expect(documentExpirationJob.id?.({ tenantId: 't1', documentId: 'd1' })).toEqual([
      'document-expiration:document',
      't1',
      'd1',
    ]);
  });
});
