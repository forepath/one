import { DocumentExpirationJobHandler } from './document-expiration.job-handler';
import { DocumentRemindersJobHandler } from './document-reminders.job-handler';

describe('document signing jobs', () => {
  const signing = {
    findDueReminderDocumentIds: jest.fn(async () => ['d1', 'd2']),
    findExpiredDocumentIds: jest.fn(async () => ['d3']),
    remind: jest.fn(async () => 1),
    expire: jest.fn(async () => true),
  };

  beforeEach(() => jest.clearAllMocks());

  it('lists due reminders and reminds one document per unit', async () => {
    const handler = new DocumentRemindersJobHandler(signing as never);

    await expect(handler.findDueDocumentIds()).resolves.toEqual(['d1', 'd2']);
    await handler.remindDocument('d1');
    expect(signing.remind).toHaveBeenCalledWith('d1', expect.any(Date));

    signing.remind.mockRejectedValueOnce(new Error('db down'));
    await expect(handler.remindDocument('d2')).rejects.toThrow('db down');
  });

  it('lists expired documents and expires one document per unit', async () => {
    const handler = new DocumentExpirationJobHandler(signing as never);

    await expect(handler.findExpiredDocumentIds()).resolves.toEqual(['d3']);
    await handler.expireDocument('d3');
    expect(signing.expire).toHaveBeenCalledWith('d3', expect.any(Date));

    signing.expire.mockRejectedValueOnce(new Error('db down'));
    await expect(handler.expireDocument('d3')).rejects.toThrow('db down');
  });
});
