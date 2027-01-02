import {
  ServerTeardownRetryFinder,
  serverTeardownRetryJob,
  ServerTeardownRetryRunner,
} from './server-teardown-retry.job';

describe('serverTeardownRetryJob', () => {
  const due = { tenantId: 'acme', itemId: 'item-1', subscriptionId: 'sub-1' } as never;

  it('keeps the names and times that are stored in the queue', () => {
    expect(serverTeardownRetryJob).toMatchObject({
      name: 'server-teardown-retry',
      queue: 'services',
      schedule: { every: '60s', setting: 'SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL' },
    });
  });

  it('looks for servers that are due and deletes each of them again', async () => {
    const teardown = { findDue: jest.fn().mockResolvedValue([due]), retry: jest.fn() };

    await expect(new ServerTeardownRetryFinder(teardown as never).find()).resolves.toEqual([due]);
    await new ServerTeardownRetryRunner(teardown as never).run(due);

    expect(teardown.retry).toHaveBeenCalledWith(due);
  });
});
