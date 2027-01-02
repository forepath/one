import { QueryFailedError } from 'typeorm';

import { AntivirusScansRepository } from './antivirus-scans.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-1' }));

describe('AntivirusScansRepository', () => {
  const table = { insert: jest.fn(), create: jest.fn((row: object) => row), update: jest.fn() };
  const repository = new AntivirusScansRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('stores a scan for the current tenant', async () => {
    await expect(repository.create({ id: 'scan-1' } as never)).resolves.toEqual({ id: 'scan-1', tenantId: 'tenant-1' });
  });

  it('answers null if the service already has a running scan, and passes on other errors', async () => {
    table.insert.mockRejectedValueOnce(new QueryFailedError('', [], { code: '23505' } as never));
    await expect(repository.create({ id: 'scan-2' } as never)).resolves.toBeNull();

    table.insert.mockRejectedValueOnce(new Error('no connection'));
    await expect(repository.create({ id: 'scan-3' } as never)).rejects.toThrow('no connection');
  });

  it('lets only one caller claim the result of a scan', async () => {
    table.update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

    await expect(repository.claimResult('scan-1', {} as never)).resolves.toBe(true);
    await expect(repository.claimResult('scan-1', {} as never)).resolves.toBe(false);
    expect(table.update).toHaveBeenCalledWith({ id: 'scan-1', tenantId: 'tenant-1', status: 'running' }, {});
  });
});
