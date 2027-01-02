import { documentCompletionJob, DocumentCompletionJob } from './document-completion.job';

describe('DocumentCompletionJob', () => {
  const documents = { listStuckIds: jest.fn(async () => ['d1', 'd2']), complete: jest.fn(async () => undefined) };
  const job = new DocumentCompletionJob(documents as never);

  beforeEach(() => jest.clearAllMocks());

  it('makes one job per document', async () => {
    await expect(job.find()).resolves.toEqual([{ documentId: 'd1' }, { documentId: 'd2' }]);
    await job.run({ tenantId: 't1', documentId: 'd1' });
    expect(documents.complete).toHaveBeenCalledWith('d1');
  });

  it('fails with the document, so that it is tried again', async () => {
    documents.complete.mockRejectedValueOnce(new Error('db down'));
    await expect(job.run({ tenantId: 't1', documentId: 'd2' })).rejects.toThrow('db down');
  });

  it('keeps names and locks', () => {
    expect(documentCompletionJob.name).toBe('document-completion');
    expect(documentCompletionJob.id?.({ tenantId: 't1', documentId: 'd1' })).toEqual([
      'document-completion:document',
      't1',
      'd1',
    ]);
  });
});
