import { SubscriptionStatus } from '../entities/subscription.entity';

import { ServerTeardownService } from './server-teardown.service';

const MINUTE_MS = 60_000;

describe('ServerTeardownService', () => {
  const items = {
    completeServerTeardown: jest.fn(),
    recordServerTeardownFailure: jest.fn(),
    findDueServerTeardowns: jest.fn(),
    claimServerTeardown: jest.fn(),
    findByIdAndSubscriptionId: jest.fn(),
  };
  const subscriptions = { findByIdOrThrow: jest.fn() };
  const provisioning = { deprovision: jest.fn() };
  const notifications = { publish: jest.fn() };
  const auditLog = { log: jest.fn() };
  const subscription = { id: 'sub-1', number: 'SUB-1', userId: 'user-1', status: SubscriptionStatus.CANCELED };
  const item = (patch: Record<string, unknown> = {}) =>
    ({
      id: 'item-1',
      providerReference: 'srv-1',
      teardownAttempts: 0,
      serviceType: { provider: 'hetzner' },
      ...patch,
    }) as never;
  const events = () => notifications.publish.mock.calls.map(([type]) => type);
  let service: ServerTeardownService;

  beforeEach(() => {
    jest.resetAllMocks();
    items.completeServerTeardown.mockResolvedValue(true);
    items.recordServerTeardownFailure.mockResolvedValue(true);
    subscriptions.findByIdOrThrow.mockResolvedValue(subscription);
    service = new ServerTeardownService(
      items as never,
      subscriptions as never,
      provisioning as never,
      notifications as never,
      auditLog as never,
    );
  });

  it('deletes the server and clears its reference', async () => {
    await expect(service.deleteServer(subscription, item())).resolves.toBeNull();

    expect(provisioning.deprovision).toHaveBeenCalledWith('hetzner', 'srv-1', expect.anything());
    expect(items.completeServerTeardown).toHaveBeenCalledWith('item-1', 'srv-1');
    expect(events()).toEqual(['subscription.service.removed']);
  });

  it.each([
    [0, 1, 5],
    [1, 2, 15],
    [2, 3, 60],
    [3, 4, 360],
    [4, 5, 1440],
    [40, 41, 1440],
  ])('after %i failures schedules attempt following failure %i in %i minutes', async (before, attempts, minutes) => {
    const start = Date.now();

    provisioning.deprovision.mockRejectedValue(new Error('401'));

    await expect(service.deleteServer(subscription, item({ teardownAttempts: before }))).resolves.toBe('401');

    const [, reference, failure] = items.recordServerTeardownFailure.mock.calls[0];

    expect(reference).toBe('srv-1');
    expect(failure).toEqual(expect.objectContaining({ attempts, error: '401' }));
    expect(Math.round((failure.nextAt.getTime() - start) / MINUTE_MS)).toBe(minutes);
    expect(items.completeServerTeardown).not.toHaveBeenCalled();
  });

  it('keeps the time of the first failure', async () => {
    const teardownFailedAt = new Date('2026-01-01T00:00:00Z');

    provisioning.deprovision.mockRejectedValue(new Error('401'));
    await service.deleteServer(subscription, item({ teardownAttempts: 1, teardownFailedAt }));

    expect(items.recordServerTeardownFailure.mock.calls[0][2].failedAt).toBe(teardownFailedAt);
  });

  it('notifies once, when the first retry failed too, without the error text', async () => {
    provisioning.deprovision.mockRejectedValue(new Error('secret detail'));

    for (const teardownAttempts of [0, 1, 2, 3]) {
      await service.deleteServer(subscription, item({ teardownAttempts }));
    }

    expect(events()).toEqual(['subscription.service.deletion_failed']);
    expect(notifications.publish.mock.calls[0][1]).toEqual({
      subscriptionId: 'sub-1',
      subscriptionNumber: 'SUB-1',
      itemId: 'item-1',
      providerId: 'hetzner',
      providerReference: 'srv-1',
      attempts: 2,
    });
  });

  it('ends a notified problem when a later attempt succeeds', async () => {
    await service.deleteServer(subscription, item({ teardownAttempts: 2 }));

    expect(events()).toEqual(['subscription.service.removed', 'subscription.service.deletion_resolved']);
  });

  it('counts an attempt that lost against a successful one as deleted', async () => {
    provisioning.deprovision.mockRejectedValue(new Error('404'));
    items.recordServerTeardownFailure.mockResolvedValue(false);

    await expect(service.deleteServer(subscription, item({ teardownAttempts: 1 }))).resolves.toBeNull();
    expect(notifications.publish).not.toHaveBeenCalled();
  });

  it('records a server whose provider is unknown instead of ignoring it', async () => {
    await expect(service.deleteServer(subscription, item({ serviceType: {} }))).resolves.toContain('unknown');
    expect(items.recordServerTeardownFailure).toHaveBeenCalled();
  });

  describe('retryDue', () => {
    const due = (id: string) => ({ itemId: id, subscriptionId: 'sub-1', tenantId: 'tenant-a' });

    it('retries claimed servers only and goes on after an error', async () => {
      items.findDueServerTeardowns.mockResolvedValue([due('taken'), due('broken'), due('item-1')]);
      items.claimServerTeardown.mockImplementation(async (id: string) => id !== 'taken');
      items.findByIdAndSubscriptionId.mockImplementation(async (id: string) => (id === 'broken' ? null : item()));

      await service.retryDue();

      expect(provisioning.deprovision).toHaveBeenCalledTimes(1);
      expect(items.completeServerTeardown).toHaveBeenCalledWith('item-1', 'srv-1');
    });
  });

  describe('admin actions', () => {
    it('retries at once and reports the provider error', async () => {
      items.findByIdAndSubscriptionId.mockResolvedValue(item());
      await expect(service.retryNow('sub-1', 'item-1', 'admin-1')).resolves.toBeUndefined();

      provisioning.deprovision.mockRejectedValue(new Error('401'));
      await expect(service.retryNow('sub-1', 'item-1', 'admin-1')).rejects.toThrow('401');
      expect(auditLog.log).toHaveBeenCalledTimes(2);
    });

    it('marks a server as deleted without calling the provider', async () => {
      items.findByIdAndSubscriptionId.mockResolvedValue(item({ teardownAttempts: 3 }));
      await service.markDeleted('sub-1', 'item-1', 'admin-1');

      expect(provisioning.deprovision).not.toHaveBeenCalled();
      expect(items.completeServerTeardown).toHaveBeenCalledWith('item-1', 'srv-1');
      expect(notifications.publish).toHaveBeenLastCalledWith(
        'subscription.service.deletion_resolved',
        expect.objectContaining({ resolution: 'marked_deleted' }),
        'user-1',
      );
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          context: expect.objectContaining({ actorUserId: 'admin-1', providerReference: 'srv-1' }),
        }),
      );
    });

    it.each([
      ['the subscription is still live', { status: SubscriptionStatus.ACTIVE }, {}],
      ['the server is gone', {}, { providerReference: null }],
      ['the server runs in a customer cloud account', {}, { customerCloudAccountId: 'acc-1' }],
    ])('refuses both actions when %s', async (_case, subscriptionPatch, itemPatch) => {
      subscriptions.findByIdOrThrow.mockResolvedValue({ ...subscription, ...subscriptionPatch });
      items.findByIdAndSubscriptionId.mockResolvedValue(item(itemPatch));

      await expect(service.retryNow('sub-1', 'item-1', 'admin-1')).rejects.toThrow('no leftover server');
      await expect(service.markDeleted('sub-1', 'item-1', 'admin-1')).rejects.toThrow('no leftover server');
      expect(provisioning.deprovision).not.toHaveBeenCalled();
      expect(items.completeServerTeardown).not.toHaveBeenCalled();
    });
  });
});
