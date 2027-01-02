import { QueryFailedError } from 'typeorm';

import { UpdateManagerRunsRepository } from './update-manager-runs.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('UpdateManagerRunsRepository', () => {
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
  };
  const repository = new UpdateManagerRunsRepository(table as never);

  it('stores a running task for the current tenant', async () => {
    await expect(repository.create({ action: 'upgrade' } as never)).resolves.toMatchObject({
      action: 'upgrade',
      status: 'running',
      tenantId: 'tenant-a',
    });
  });

  it('answers null if the service already has a running task, and passes on other errors', async () => {
    table.save.mockRejectedValueOnce(new QueryFailedError('', [], { code: '23505' } as never));
    await expect(repository.create({} as never)).resolves.toBeNull();

    table.save.mockRejectedValueOnce(new Error('no connection'));
    await expect(repository.create({} as never)).rejects.toThrow('no connection');
  });

  it('never deletes running tasks', async () => {
    await repository.deleteFinishedBefore(new Date());

    expect(table.delete.mock.calls.map(([where]) => [where.tenantId, where.status])).toEqual([
      ['tenant-a', 'completed'],
      ['tenant-a', 'failed'],
    ]);
  });
});
