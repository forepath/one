import type { BillingAddonModule } from '../services/addon-module-registry.service';

import { CustomerAccountTasksSource } from './customer-account-tasks.source';
import { CustomerServiceTasksSource } from './customer-service-tasks.source';
import { ADDON_TASKS_TIMEOUT_MS } from './customer-tasks.constants';
import type { CustomerTaskContext } from './customer-tasks.types';
import { SERVICE_TASK_CONDITIONS } from './service-task-conditions';

const now = new Date('2026-12-31T12:00:00Z');
const context = (extra: Partial<CustomerTaskContext> = {}): CustomerTaskContext => ({
  tenantId: 'acme',
  userId: 'user-1',
  now,
  limit: 20,
  mayRead: () => true,
  ...extra,
});

describe('CustomerAccountTasksSource', () => {
  const query = jest.fn();
  const source = new CustomerAccountTasksSource({ query } as never);
  const answer = (table: string, rows: unknown[]) =>
    query.mockImplementation(async (sql: string) => (sql.includes(`FROM ${table}`) ? rows : []));

  beforeEach(() => query.mockReset().mockResolvedValue([]));

  it('limits every query to the tenant and the user', async () => {
    await source.collect(context());
    expect(query).toHaveBeenCalledTimes(5);

    for (const [sql, params] of query.mock.calls) {
      expect(params.slice(0, 2)).toEqual(['acme', 'user-1']);
      expect(sql).toMatch(/user_id = \$2/);
      expect(sql).toMatch(/tenant_id = \$1/);
    }
  });

  it('asks only for what an access token may read', async () => {
    await source.collect(context({ mayRead: (scope) => scope === 'offers:read' }));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('billing_offers');
  });

  it('tells overdue from due invoices', async () => {
    const row = { invoice_number: 'R-1', balance_due: '12.5000', currency: 'EUR', due_date: '2026-12-30' };

    answer('billing_invoices', [
      { ...row, id: 'a', overdue: true },
      { ...row, id: 'b', overdue: false },
    ]);

    const tasks = await source.collect(context());

    expect(tasks.map((task) => [task.type, task.severity])).toEqual([
      ['invoice.overdue', 'danger'],
      ['invoice.due', 'warning'],
    ]);
    expect(tasks[0].params).toMatchObject({ amount: 12.5, dueDate: '2026-12-30' });
  });

  it('marks offers that expire soon and only takes customer signatures', async () => {
    const soon = new Date('2027-01-01T00:00:00Z');

    answer('billing_offers', [
      { id: 'a', number: 'O-1', at: null, expires_at: soon },
      { id: 'b', number: 'O-2', at: null, expires_at: null },
    ]);
    expect((await source.collect(context())).map((task) => task.severity)).toEqual(['warning', 'info']);
    expect(query.mock.calls.find(([sql]) => sql.includes('billing_document_parties'))?.[0]).toContain(
      `p.kind = 'customer'`,
    );
  });
});

describe('CustomerServiceTasksSource', () => {
  const query = jest.fn();
  const modules = { list: jest.fn() };
  const create = () => new CustomerServiceTasksSource({ query } as never, modules as never);
  const services = (...keys: string[]) => [
    { item_id: 'item-1', subscription_id: 'sub-1', name: 'web', module_keys: keys },
  ];
  const addon = (getCustomerTasks: BillingAddonModule['getCustomerTasks'], key = 'alert-manager') =>
    modules.list.mockReturnValue([{ key, getCustomerTasks }]);
  const reported = (extra: object = {}) => ({
    type: 'alert-manager.firing',
    itemId: 'incident-1',
    serviceItemId: 'item-1',
    scope: 'alerts:read',
    severity: 'danger' as const,
    occurredAt: null,
    ...extra,
  });

  beforeEach(() => {
    query.mockReset().mockResolvedValue([]);
    modules.list.mockReset().mockReturnValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it('looks at nothing else without own services', async () => {
    const report = jest.fn();

    addon(report);
    await create().collect(context());
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(['acme', 'user-1']);
    expect(query.mock.calls[0][0]).toContain('s.user_id = $2');
    expect(query.mock.calls[0][0]).toContain('it.suspended_at IS NULL');
    expect(report).not.toHaveBeenCalled();
  });

  it('checks only conditions of active add-ons, for own services only', async () => {
    query.mockResolvedValueOnce(services('update-manager')).mockImplementation(async (sql: string) =>
      sql.includes('reboot_required = true')
        ? [
            { item_id: 'item-1', count: null, at: now },
            { item_id: 'foreign', count: null, at: now },
          ]
        : [],
    );

    expect(await create().collect(context())).toEqual([
      {
        type: 'service.reboot_required',
        itemId: 'item-1',
        severity: 'warning',
        occurredAt: now.toISOString(),
        params: { subscriptionId: 'sub-1', serviceItemId: 'item-1', name: 'web' },
      },
    ]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[1][1]).toEqual(['acme', ['item-1'], 20]);
  });

  it('limits every condition to the tenant and the given services', () => {
    for (const { select } of SERVICE_TASK_CONDITIONS) {
      expect(select).toMatch(/tenant_id = \$1/);
      expect(select).toMatch(/item_id = ANY\(\$2::uuid\[\]\)/);
    }
  });

  it('takes tasks of add-ons for the services it handed out', async () => {
    query.mockResolvedValueOnce(services('alert-manager'));

    const report = jest
      .fn()
      .mockResolvedValue([
        reported({ params: { rule: 'CPU', subscriptionId: 'spoofed' } }),
        reported({ serviceItemId: 'foreign' }),
        reported({ type: 'invoice.overdue' }),
      ]);

    addon(report);
    expect(await create().collect(context())).toEqual([
      {
        type: 'alert-manager.firing',
        itemId: 'incident-1',
        severity: 'danger',
        occurredAt: null,
        params: { rule: 'CPU', subscriptionId: 'sub-1', serviceItemId: 'item-1', name: 'web' },
      },
    ]);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        services: [{ itemId: 'item-1', subscriptionId: 'sub-1', name: 'web' }],
      }),
    );
  });

  const byScope = {
    'antivirus:read': [
      'service.antivirus_threats',
      'service.antivirus_scanner_down',
      'service.antivirus_signatures_outdated',
    ],
    'system_updates:read': ['service.reboot_required', 'service.security_updates_pending'],
    'interconnect:read': ['service.interconnect_link_down'],
    'applications:read': ['service.app_installations_failing'],
    'backups:read': ['service.backups_failed', 'service.backups_overdue', 'service.backups_no_target'],
    'alerts:read': ['alert-manager.firing'],
  };
  const moduleKeys = [...new Set(SERVICE_TASK_CONDITIONS.map((condition) => condition.moduleKey)), 'alert-manager'];
  const typesFor = async (mayRead: CustomerTaskContext['mayRead']) => {
    query.mockImplementation(async (sql: string) =>
      sql.includes('AS module_keys') ? services(...moduleKeys) : [{ item_id: 'item-1', count: null, at: now }],
    );
    addon(jest.fn().mockResolvedValue([reported()]));

    return (await create().collect(context({ mayRead }))).map((task) => task.type);
  };

  it.each(Object.entries(byScope))('shows tokens with %s only the tasks of that add-on', async (scope, types) => {
    const granted = ['subscriptions:read', scope];

    expect(await typesFor((wanted) => granted.includes(wanted))).toEqual(types);
  });

  it('needs the add-on scope besides the one of subscriptions, and shows sessions everything', async () => {
    expect(await typesFor((scope) => scope === 'subscriptions:read')).toEqual([]);
    expect(await typesFor((scope) => scope !== 'subscriptions:read')).toEqual([]);
    expect(await typesFor(() => true)).toEqual(Object.values(byScope).flat());
  });

  it('goes on without an add-on that fails or hangs', async () => {
    query.mockResolvedValueOnce(services('alert-manager'));
    addon(jest.fn().mockRejectedValue(new Error('broken')));
    expect(await create().collect(context())).toEqual([]);

    jest.useFakeTimers();
    query.mockResolvedValueOnce(services('alert-manager'));
    addon(() => new Promise(() => undefined));

    const pending = create().collect(context());

    await jest.advanceTimersByTimeAsync(ADDON_TASKS_TIMEOUT_MS);
    expect(await pending).toEqual([]);
  });
});
