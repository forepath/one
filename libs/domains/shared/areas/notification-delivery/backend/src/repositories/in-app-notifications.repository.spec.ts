import { InAppNotificationsRepository } from './in-app-notifications.repository';

describe('InAppNotificationsRepository', () => {
  const notifications = { query: jest.fn() };
  const recipients = { query: jest.fn(), update: jest.fn(), delete: jest.fn(), count: jest.fn(), find: jest.fn() };
  const repository = new InAppNotificationsRepository(notifications as never, recipients as never);

  beforeEach(() => jest.clearAllMocks());

  it('returns the ids of the notices that it resolved', async () => {
    const at = new Date('2027-01-01T00:00:00Z');

    notifications.query.mockResolvedValue([[{ id: 'n1' }], 1]);

    await expect(repository.resolveOpen('t', 'key', at)).resolves.toEqual(['n1']);
    expect(notifications.query).toHaveBeenCalledWith(expect.stringContaining('resolved_at IS NULL'), ['t', 'key', at]);
    await expect(repository.applyResolution('t', 'key', 'n1', at)).resolves.toEqual(['n1']);
  });

  it('changes only the rows of this user', async () => {
    await repository.clear('t', 'u');
    await repository.markAllRead('t', 'u');
    await repository.trim('t', 'u', 500);

    expect(recipients.delete).toHaveBeenCalledWith({ scopeKey: 't', userId: 'u' });
    expect(recipients.update.mock.calls[0][0]).toMatchObject({ scopeKey: 't', userId: 'u' });
    expect(recipients.query).toHaveBeenCalledWith(expect.stringContaining('SKIP LOCKED'), ['t', 'u', 500]);
  });

  it('tells who received the notices that are read for everyone', async () => {
    recipients.find.mockResolvedValue([{ userId: 'u', notificationId: 'n1' }]);

    await expect(repository.markReadForAll('t', ['n1'])).resolves.toEqual([{ userId: 'u', notificationId: 'n1' }]);
    expect(recipients.update.mock.calls[0][1]).toEqual({ readAt: expect.any(Date) });
  });
});
