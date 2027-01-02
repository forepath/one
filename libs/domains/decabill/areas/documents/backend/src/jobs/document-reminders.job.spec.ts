import { documentRemindersJob, DocumentRemindersJob } from './document-reminders.job';

describe('DocumentRemindersJob', () => {
  const documents = { listDueReminderIds: jest.fn(async () => ['d1', 'd2']), remind: jest.fn(async () => 1) };
  const job = new DocumentRemindersJob(documents as never);

  beforeEach(() => jest.clearAllMocks());

  it('makes one job per document', async () => {
    await expect(job.find()).resolves.toEqual([{ documentId: 'd1' }, { documentId: 'd2' }]);
    await job.run({ tenantId: 't1', documentId: 'd1' });
    expect(documents.remind).toHaveBeenCalledWith('d1', expect.any(Date));
  });

  it('fails with the document, so that it is tried again', async () => {
    documents.remind.mockRejectedValueOnce(new Error('db down'));
    await expect(job.run({ tenantId: 't1', documentId: 'd2' })).rejects.toThrow('db down');
  });

  it('keeps names and locks', () => {
    expect(documentRemindersJob.name).toBe('document-reminders');
    expect(documentRemindersJob.id?.({ tenantId: 't1', documentId: 'd1' })).toEqual([
      'document-reminders:document',
      't1',
      'd1',
    ]);
  });
});
