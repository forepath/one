import { NetworkManagerPresetsRepository } from './network-manager-presets.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerPresetsRepository', () => {
  const query = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const table = { createQueryBuilder: jest.fn(() => query), update: jest.fn().mockResolvedValue({ affected: 1 }) };
  const repository = new NetworkManagerPresetsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('shows customers their own presets and the provided ones', async () => {
    await repository.listUsable('firewall', 'user-1');
    await repository.listUsable('firewall', null);

    expect(query.where).toHaveBeenCalledWith(expect.any(String), { tenantId: 'tenant-a', kind: 'firewall' });
    expect(query.andWhere.mock.calls).toEqual([
      ['(preset.user_id = :userId OR preset.user_id IS NULL)', { userId: 'user-1' }],
      ['preset.user_id IS NULL', {}],
    ]);
  });

  it('raises the version only with new content, and refuses an old version', async () => {
    const preset = { id: 'p1', version: 2 };
    const names = { name: 'Web', description: '' };

    await expect(repository.update(preset, { ...names, spec: { rules: [] } })).resolves.toBe(true);
    expect(query.set).toHaveBeenLastCalledWith({ ...names, spec: { rules: [] }, version: 3 });

    query.execute.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.update(preset, names)).resolves.toBe(false);
    expect(query.set).toHaveBeenLastCalledWith(names);
  });

  it('has a lease for one process, which others neither extend nor give back', async () => {
    const held = new Date();

    await expect(repository.claimRollout('p1', 1000)).resolves.toBeInstanceOf(Date);
    query.execute.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.claimRollout('p1', 1000)).resolves.toBeNull();

    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.extendRollout('p1', held, 1000)).resolves.toBeNull();
    await repository.releaseRollout('p1', held);
    expect(table.update.mock.calls[1][0]).toEqual({ id: 'p1', tenantId: 'tenant-a', rolloutLeaseUntil: held });
  });
});
