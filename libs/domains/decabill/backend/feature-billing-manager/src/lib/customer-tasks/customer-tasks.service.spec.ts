import type { CustomerTask } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';

import { CustomerTaskChecksRepository } from './customer-task-checks.repository';
import { CustomerTasksController } from './customer-tasks.controller';
import { CustomerTasksService } from './customer-tasks.service';
import { customerTaskScopeKey } from './customer-tasks.utils';

const now = new Date('2026-12-31T12:00:00Z');
const caller = { userId: 'user-1', mayRead: () => true };
const task = (itemId: string, severity: CustomerTask['severity'], occurredAt: string | null = null): CustomerTask => ({
  type: 'invoice.due',
  itemId,
  severity,
  occurredAt,
  params: {},
});

describe('CustomerTasksService', () => {
  const account = { collect: jest.fn() };
  const services = { collect: jest.fn() };
  const checks = { findActive: jest.fn(), check: jest.fn(), uncheck: jest.fn() };
  const service = new CustomerTasksService(account as never, services as never, checks as never);
  const run = <T>(fn: () => Promise<T>) => runWithTenantId('acme', fn);

  beforeEach(() => {
    jest.resetAllMocks();
    account.collect.mockResolvedValue([task('a', 'info'), task('b', 'danger')]);
    services.collect.mockResolvedValue([task('c', 'danger', '2026-12-01T00:00:00Z')]);
    checks.findActive.mockResolvedValue(new Map([['invoice.due|a', new Date('2026-12-31T23:00:00Z')]]));
  });

  it('lists the most urgent tasks first, with the own checks', async () => {
    const list = await run(() => service.list(caller, now));

    expect(list.map((entry) => entry.itemId)).toEqual(['c', 'b', 'a']);
    expect(list.map((entry) => entry.checkedUntil)).toEqual([null, null, '2026-12-31T23:00:00.000Z']);
    expect(checks.findActive).toHaveBeenCalledWith('acme', 'user-1', now);
    expect(account.collect).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'acme', userId: 'user-1' }));
  });

  it('goes on without one source, but does not hide a complete failure', async () => {
    services.collect.mockRejectedValue(new Error('broken'));
    expect(await run(() => service.list(caller, now))).toHaveLength(2);
    account.collect.mockRejectedValue(new Error('broken'));
    await expect(run(() => service.list(caller, now))).rejects.toThrow('broken');
  });

  it('checks only tasks the caller has, for at most a day and a half', async () => {
    await expect(
      run(() => service.check(caller, { type: 'invoice.due', itemId: 'x' }, undefined, now)),
    ).rejects.toThrow('Task not found');

    for (const until of ['2026-12-31T11:00:00Z', '2027-01-02T01:00:00Z', 'nonsense']) {
      await expect(run(() => service.check(caller, task('b', 'danger'), until, now))).rejects.toThrow('36 hours');
    }

    expect(checks.check).not.toHaveBeenCalled();

    const checked = await run(() => service.check(caller, { type: 'invoice.due', itemId: 'b' }, undefined, now));

    expect(checked.checkedUntil).toBe('2027-01-01T12:00:00.000Z');
    expect(checks.check).toHaveBeenCalledWith(
      'acme',
      'user-1',
      { type: 'invoice.due', itemId: 'b' },
      new Date('2027-01-01T12:00:00Z'),
      now,
    );
  });
});

describe('CustomerTaskChecksRepository', () => {
  const repository = { find: jest.fn(), delete: jest.fn(), update: jest.fn() };
  const checks = new CustomerTaskChecksRepository({ getRepository: () => repository, query: jest.fn() } as never);

  it('never shares a scope with the staff action center', async () => {
    repository.find.mockResolvedValue([{ itemType: 'invoice.due', itemId: 'a', until: now }]);
    expect(await checks.findActive('acme', 'user-1', now)).toEqual(new Map([['invoice.due|a', now]]));
    expect(repository.find.mock.calls[0][0].where).toMatchObject({ scopeKey: 'customer:acme', userId: 'user-1' });

    await checks.uncheck('acme', 'user-1', { type: 'invoice.due', itemId: 'a' });
    expect(repository.delete).toHaveBeenCalledWith({
      scopeKey: 'customer:acme',
      userId: 'user-1',
      itemType: 'invoice.due',
      itemId: 'a',
    });
  });

  it('fits the column for the longest tenant ids', () => {
    const key = customerTaskScopeKey('t'.repeat(64));

    expect(key.length).toBeLessThanOrEqual(64);
    expect(key).not.toBe(customerTaskScopeKey(`${'t'.repeat(63)}u`));
  });
});

describe('CustomerTasksController', () => {
  const tasks = { list: jest.fn(), check: jest.fn(), uncheck: jest.fn() };
  const controller = new CustomerTasksController(tasks as never);
  const callerFor = async (user: object) => {
    tasks.list.mockResolvedValue([]);
    await controller.list({ user } as never);

    return tasks.list.mock.lastCall?.[0];
  };

  it('uses the own account whatever the role is', async () => {
    const admin = await callerFor({ id: 'admin-1', roles: ['admin'], amr: ['pwd'] });

    expect(Object.keys(admin).sort()).toEqual(['mayRead', 'userId']);
    expect(admin.userId).toBe('admin-1');
    expect(admin.mayRead('invoices:read')).toBe(true);
  });

  it('limits access tokens to their scopes and refuses callers without an account', async () => {
    const token = await callerFor({ id: 'user-1', amr: ['pat'], scopes: ['offers:read'] });

    expect([token.mayRead('offers:read'), token.mayRead('invoices:read')]).toEqual([true, false]);
    await expect(controller.list({ apiKeyAuthenticated: true } as never)).rejects.toThrow('User not authenticated');
  });
});
