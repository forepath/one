import { getMetadataArgsStorage, type Repository } from 'typeorm';

import { ALERT_ENTITIES } from '../entities/alert-manager.entities';

import { AlertChannelsRepository, AlertCountersRepository } from './alert-channels.repository';
import { AlertDeliveriesRepository, AlertIncidentsRepository } from './alert-incidents.repository';
import { AlertPresetsRepository } from './alert-presets.repository';
import { AlertRulesRepository } from './alert-rules.repository';
import { AlertServicesRepository } from './alert-services.repository';

const TENANT = 'default';
const NOW = new Date('2026-12-31T10:00:00.000Z');

/** Records every condition and every written row. */
function table(affected = 1) {
  const wheres: unknown[] = [];
  const written: Array<Record<string, unknown>> = [];
  const sql: string[] = [];
  const query = {
    ...Object.fromEntries(
      [
        'innerJoinAndSelect',
        'leftJoinAndSelect',
        'innerJoin',
        'update',
        'set',
        'orderBy',
        'select',
        'addSelect',
        'groupBy',
      ].map((name) => [name, () => query]),
    ),
    where: (text: string, params?: unknown) => (sql.push(text), wheres.push(params), query),
    andWhere: (text: string, params?: unknown) => (sql.push(text), params && wheres.push(params), query),
    getMany: async () => [],
    getRawMany: async () => [{ itemId: 'i', at: NOW }],
    execute: async () => ({ affected }),
  } as Record<string, (...args: never[]) => unknown>;
  const find = (result: unknown) => async (options: { where: unknown }) => {
    wheres.push(...[options.where].flat());

    return result;
  };
  const manager = {
    findOne: async (_entity: unknown, options: { where: unknown }) => (wheres.push(options.where), { name: 'Plan' }),
    update: async (_entity: unknown, where: unknown) => void wheres.push(where),
    transaction: async (run: (m: unknown) => Promise<void>) => run(manager),
  };
  const repository = {
    find: find([]),
    findOne: find(null),
    findAndCount: find([[], 0]),
    count: find(0),
    update: async (where: unknown) => (wheres.push(where), { affected }),
    delete: async (where: unknown) => void wheres.push(where),
    insert: async (row: Record<string, unknown>) => void written.push(row),
    create: (row: Record<string, unknown>) => row,
    save: async (row: Record<string, unknown>) => (written.push(row), row),
    createQueryBuilder: () => query,
    query: async (text: string, params: unknown[]) => (
      sql.push(text),
      wheres.push({ tenantId: params[0], key: params[1], max: params[4] }),
      affected ? [{ count: 1 }] : []
    ),
    manager,
  };

  return { repository: repository as unknown as Repository<never>, wheres, written, sql };
}

describe('alert entities and repositories', () => {
  it('maps every table of the migration, all with a tenant', () => {
    const storage = getMetadataArgsStorage();
    const isAlert = (target: unknown) => (ALERT_ENTITIES as unknown[]).includes(target);
    const tables = storage.tables.filter((entry) => isAlert(entry.target)).map((entry) => entry.name);

    expect(tables).toHaveLength(ALERT_ENTITIES.length);
    expect(tables.every((name) => name?.startsWith('billing_alert_'))).toBe(true);
    expect(
      storage.columns.filter((column) => isAlert(column.target) && column.options.name === 'tenant_id'),
    ).toHaveLength(ALERT_ENTITIES.length);
  });

  type Calls = (repository: Repository<never>) => Array<() => Promise<unknown>>;
  const cases: Array<[string, Calls]> = [
    [
      'channels',
      (repository) => {
        const channels = new AlertChannelsRepository(repository);

        return [
          () => channels.findByUser('u'),
          () => channels.findAll(),
          () => channels.findById('c'),
          () => channels.findOfUser('u', ['c']),
          () => channels.create({}),
          () => channels.update('c', {}),
          () => channels.takeConfirmationAttempt('c', 5),
          () => channels.countFailure('c', 3, NOW),
          () => channels.updateConfirmation({ id: 'c', confirmedAt: null, confirmationSentAt: NOW } as never, {}),
          () => channels.setDefault('u', 'c'),
          () => channels.delete('c'),
        ];
      },
    ],
    [
      'rules',
      (repository) => {
        const rules = new AlertRulesRepository(repository);

        return [
          () => rules.findByItem('i'),
          () => rules.findByItems(['i']),
          () => rules.findByUser('u'),
          () => rules.findById('r'),
          () => rules.countConfigurable('i'),
          () => rules.findLastChecks(),
          () => rules.create({}),
          () => rules.update('r', {}),
          () => rules.transition({ id: 'r', state: 'ok' } as never, {}),
          () => rules.delete('r'),
        ];
      },
    ],
    [
      'presets',
      (repository) => {
        const presets = new AlertPresetsRepository(repository, repository);

        return [
          () => presets.findVisibleTo('u'),
          () => presets.findAll(),
          () => presets.findOwnedBy('u'),
          () => presets.findById('p'),
          () => presets.findByIds(['p']),
          () => presets.create({}),
          () => presets.delete('p'),
          () => presets.findAssignments({ presetId: 'p' }),
          () => presets.findAssignment('p', 'i'),
          () => presets.createAssignment({}),
          () => presets.updateAssignment('a', 2),
          () => presets.deleteAssignment('a'),
        ];
      },
    ],
    [
      'history and messages',
      (repository) => {
        const incidents = new AlertIncidentsRepository(repository);
        const deliveries = new AlertDeliveriesRepository(repository);

        return [
          () => incidents.findPage({ userId: 'u' }, 10, 0),
          () => incidents.findById('x'),
          () => incidents.findFiringByItem('i'),
          () => incidents.findFiringOfUser('u', ['i']),
          () => incidents.create({}),
          () => incidents.update('x', {}),
          () => incidents.end('x', { resolvedAt: NOW, endReason: 'recovered' }),
          () => incidents.deleteResolvedBefore(NOW),
          () => deliveries.findById('d'),
          () => deliveries.findByIncidents(['x']),
          () => deliveries.countSince('c', NOW),
          () => deliveries.create({}),
          () => deliveries.updateQueued('d', {}),
          () => deliveries.findStale(NOW),
          () => deliveries.deleteFinishedBefore(NOW),
        ];
      },
    ],
    [
      'counters',
      (repository) => {
        const counters = new AlertCountersRepository(repository);

        return [() => counters.take('k', 3, 1000, NOW), () => counters.deleteExpired(NOW)];
      },
    ],
    [
      'server values and plan names',
      (repository) => {
        const services = new AlertServicesRepository(repository, repository);

        return [
          () => services.findPlanName('plan'),
          () => services.addSample('i', NOW, {} as never),
          () => services.findSamples('i', NOW, NOW),
          () => services.deleteSamplesBefore(NOW),
        ];
      },
    ],
  ];

  it.each(cases)('keeps %s within the tenant', async (_name, calls) => {
    const { repository, wheres, written } = table();

    for (const call of calls(repository)) {
      const before = wheres.length + written.length;

      await call();
      expect(wheres.length + written.length).toBeGreaterThan(before);
    }

    for (const entry of [...wheres, ...written]) expect(entry).toMatchObject({ tenantId: TENANT });
  });

  it('checks only running services of the tenant with the active add-on', async () => {
    const { repository, wheres, sql } = table();

    await new AlertServicesRepository(repository, repository).findRunning();

    expect(sql.join(' ')).toContain('item.suspended_at IS NULL');
    expect(sql.join(' ')).toContain("sa.status = 'active'");
    expect(sql).toContain('user.tenant_id = :tenantId');
    expect(wheres).toEqual(expect.arrayContaining([{ tenantId: TENANT }, { moduleKey: 'alert-manager' }]));
  });

  it('finds suspended services within the tenant', async () => {
    const { repository, sql, wheres } = table();

    await new AlertServicesRepository(repository, repository).findSuspendedIds(['i']);
    expect(sql).toEqual(expect.arrayContaining(['item.suspended_at IS NOT NULL', 'user.tenant_id = :tenantId']));
    expect(wheres).toEqual(expect.arrayContaining([{ ids: ['i'] }, { tenantId: TENANT }]));
  });

  it('writes a confirmation only for the code that was read', async () => {
    const { repository, wheres } = table();

    await new AlertChannelsRepository(repository).updateConfirmation(
      { id: 'c', confirmedAt: null, confirmationSentAt: NOW } as never,
      {},
    );
    expect(wheres).toMatchObject([
      { id: 'c', tenantId: TENANT, confirmationSentAt: NOW, confirmedAt: expect.anything() },
    ]);
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = table();

    await new AlertChannelsRepository(repository).findOfUser('u', []);
    await new AlertRulesRepository(repository).findByItems([]);
    await new AlertServicesRepository(repository, repository).findSuspendedIds([]);
    await new AlertPresetsRepository(repository, repository).findByIds([]);
    await new AlertDeliveriesRepository(repository).findByIncidents([]);
    await new AlertIncidentsRepository(repository).findFiringOfUser('u', []);
    expect(wheres).toEqual([]);
  });

  it('tells the loser of a race', async () => {
    const { repository } = table(0);

    await expect(new AlertRulesRepository(repository).transition({ id: 'r', state: 'ok' } as never, {})).resolves.toBe(
      false,
    );
    await expect(
      new AlertIncidentsRepository(repository).end('x', { resolvedAt: NOW, endReason: 'recovered' }),
    ).resolves.toBe(false);
    await expect(new AlertDeliveriesRepository(repository).updateQueued('d', {})).resolves.toBe(false);
    await expect(new AlertChannelsRepository(repository).takeConfirmationAttempt('c', 5)).resolves.toBe(false);
    await expect(new AlertChannelsRepository(repository).updateConfirmation({ id: 'c' } as never, {})).resolves.toBe(
      false,
    );
    await expect(new AlertCountersRepository(repository).take('k', 3, 1000, NOW)).resolves.toBe(false);
  });
});
