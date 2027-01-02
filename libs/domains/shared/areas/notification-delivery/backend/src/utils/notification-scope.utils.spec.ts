import { runInNotificationScope } from './notification-scope.utils';

describe('runInNotificationScope', () => {
  const work = async () => 'done';

  it('runs inside the tenant', async () => {
    const runInScope = jest.fn((_key: string, run: () => Promise<unknown>) => run());

    await expect(runInNotificationScope({ runInScope: runInScope as never }, 'tenant-a', work)).resolves.toBe('done');
    expect(runInScope).toHaveBeenCalledWith('tenant-a', work);
  });

  it('runs directly without tenants', async () => {
    await expect(runInNotificationScope({}, 'instance', work)).resolves.toBe('done');
  });
});
