import { In, IsNull } from 'typeorm';

import { OPEN_OPERATION_STATUSES } from '../constants/app-store-operations.constants';
import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { asTable, queryMock, tableMock } from '../testing/table-mock.testing';
import type { AppStoreSwarmOperation } from '../types/app-store-swarm-operation.types';
import { LostLeaseError } from '../utils/lost-lease-error.utils';

import { AppStoreOperationsRepository } from './app-store-operations.repository';

const tenantId = 'default';
const operation = (more: object = {}) =>
  ({ id: 'op', installationId: 'app', status: 'running', leaseToken: 'mine', progress: {}, ...more }) as never;

describe('AppStoreOperationsRepository', () => {
  const setup = (table = tableMock(), manager = tableMock()) => ({
    table,
    manager,
    rows: new AppStoreOperationsRepository(asTable(table, manager)),
  });

  it('reads only inside the tenant', async () => {
    const { table, rows } = setup();

    await rows.findOpenByInstallation('app');
    await rows.findRunningByItem('item');
    await rows.listRecentByInstallation('app');
    await rows.listQueued(5);
    await rows.listOpenInSwarms();

    expect(table.findOne.mock.calls[0][0].where).toEqual({
      installationId: 'app',
      status: In(OPEN_OPERATION_STATUSES),
      tenantId,
    });
    expect(table.find.mock.calls[1][0]).toMatchObject({
      where: { status: 'queued', swarmId: IsNull(), tenantId },
      take: 5,
    });

    for (const [query] of [...table.find.mock.calls, ...table.findOne.mock.calls])
      expect(query.where.tenantId).toBe(tenantId);
  });

  it('claims a queued operation for one process', async () => {
    const { table, rows } = setup();

    await expect(rows.claim('op')).resolves.toBe(true);
    expect(table.update.mock.calls[0][0]).toEqual({ id: 'op', status: 'queued', tenantId });

    table.update.mockResolvedValue({ affected: 0 });
    await expect(rows.claim('op')).resolves.toBe(false);
  });

  it('finishes operations, also those a stopped process left on a server', async () => {
    const { table, rows } = setup();

    await rows.finish('op', { status: 'succeeded' });
    await expect(rows.failStale(new Date())).resolves.toBe(1);

    expect(table.update.mock.calls[0][1]).toMatchObject({ status: 'succeeded', error: null, log: null });
    expect(table.update.mock.calls[1][0]).toMatchObject({ status: 'running', swarmId: IsNull(), tenantId });
    expect(table.update.mock.calls[1][1]).toMatchObject({ status: 'failed' });
  });

  it('gives an operation of a swarm to one process only', async () => {
    const query = queryMock();
    const row = { id: 'op' };
    const { rows } = setup(tableMock({ createQueryBuilder: jest.fn(() => query), findOne: jest.fn(async () => row) }));

    await expect(rows.lease('op', 'token', 30)).resolves.toBe(row);
    expect(query.where.mock.calls[0][1]).toEqual({ id: 'op', tenantId });
    expect(query.andWhere.mock.calls[1][0]).toBe('(leased_until IS NULL OR leased_until < now())');

    query.execute.mockResolvedValue({ affected: 0 });
    await expect(rows.lease('op', 'token', 30)).resolves.toBeNull();
  });

  it('saves the progress together with the installation', async () => {
    const { rows, manager } = setup();
    const leased = operation() as AppStoreSwarmOperation;

    await rows.saveLeased(leased, 30, { status: 'succeeded' }, { status: 'running' });

    expect(manager.update.mock.calls[0][1]).toMatchObject({ id: 'op', leaseToken: 'mine', tenantId });
    expect(manager.update.mock.calls[0][2]).toMatchObject({ status: 'succeeded', leasedUntil: null, leaseToken: null });
    expect(manager.update.mock.calls[1]).toEqual([
      AppStoreInstallationEntity,
      { id: 'app', tenantId },
      { status: 'running' },
    ]);
    expect(leased.status).toBe('succeeded');
  });

  it('saves nothing once another process has the operation', async () => {
    const { rows, manager } = setup(tableMock(), tableMock({ update: jest.fn(async () => ({ affected: 0 })) }));
    const leased = operation() as AppStoreSwarmOperation;

    await expect(rows.saveLeased(leased, 30, { status: 'failed' }, { status: 'failed' })).rejects.toThrow(
      LostLeaseError,
    );
    expect(manager.update).toHaveBeenCalledTimes(1);
    expect(leased.status).toBe('running');
  });

  it('releases only its own operation and keeps a finished status', async () => {
    const { table, rows } = setup();

    await rows.beat('op', 'mine', 30);
    await rows.release(operation(), 'log');
    await rows.release(operation({ status: 'failed' }), 'log');

    for (const [where] of table.update.mock.calls) expect(where).toEqual({ id: 'op', tenantId, leaseToken: 'mine' });

    expect(table.update.mock.calls[1][1]).toEqual({
      log: 'log',
      leaseToken: null,
      leasedUntil: null,
      status: 'running',
    });
    expect(table.update.mock.calls[2][1]).not.toHaveProperty('status');
  });
});
