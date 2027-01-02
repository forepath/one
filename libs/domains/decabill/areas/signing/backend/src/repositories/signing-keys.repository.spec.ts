import { SigningKeyKind, SigningKeyOwnerType } from '@decabill/signing-api';
import { IsNull } from 'typeorm';

import { SigningKeysRepository } from './signing-keys.repository';

describe('SigningKeysRepository', () => {
  const query = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[{ id: 'k1' }], 1]),
  };
  const table = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => query),
  };
  const repository = new SigningKeysRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('finds the active key of an owner', async () => {
    await repository.findActive({
      tenantId: 't1',
      kind: SigningKeyKind.SIGNER,
      ownerType: SigningKeyOwnerType.USER,
      ownerId: 'u1',
    });

    expect(table.findOne).toHaveBeenCalledWith({
      where: { tenantId: 't1', kind: 'signer', ownerType: 'user', ownerId: 'u1', retiredAt: IsNull() },
    });
  });

  it('finds the active key of the tenant itself', async () => {
    await repository.findActive({
      tenantId: 't1',
      kind: SigningKeyKind.TENANT_CA,
      ownerType: SigningKeyOwnerType.TENANT,
      ownerId: null,
    });

    expect(table.findOne).toHaveBeenCalledWith({
      where: { tenantId: 't1', kind: 'tenant_ca', ownerType: 'tenant', ownerId: IsNull(), retiredAt: IsNull() },
    });
  });

  it('only finds keys and certificates of the tenant', async () => {
    await repository.findById('t1', 'k1');
    await repository.findByFingerprint('t1', 'sha256:ab');
    await repository.listTenantCas('t1');

    expect(table.findOne).toHaveBeenNthCalledWith(1, { where: { tenantId: 't1', id: 'k1' } });
    expect(table.findOne).toHaveBeenNthCalledWith(2, { where: { tenantId: 't1', fingerprint: 'sha256:ab' } });
    expect(table.find).toHaveBeenCalledWith({
      where: { tenantId: 't1', kind: 'tenant_ca' },
      order: { createdAt: 'DESC' },
    });
  });

  it('lists all keys of the tenant without filters', async () => {
    await expect(repository.list('t1', { search: '  ' }, 50, 0)).resolves.toEqual({ items: [{ id: 'k1' }], total: 1 });

    expect(query.where).toHaveBeenCalledWith('key.tenant_id = :tenantId', { tenantId: 't1' });
    expect(query.andWhere).not.toHaveBeenCalled();
  });

  it('filters by kind, owner and a literal search text', async () => {
    await repository.list(
      't1',
      { kind: SigningKeyKind.SIGNER, ownerType: SigningKeyOwnerType.USER, ownerId: 'u1', search: ' 5%_\\ ' },
      20,
      40,
    );

    const where = { where: jest.fn().mockReturnThis(), orWhere: jest.fn().mockReturnThis() };

    query.andWhere.mock.calls[3][0].whereFactory(where);

    expect(query.andWhere).toHaveBeenCalledWith('key.kind = :kind', { kind: 'signer' });
    expect(query.andWhere).toHaveBeenCalledWith('key.owner_type = :ownerType', { ownerType: 'user' });
    expect(query.andWhere).toHaveBeenCalledWith('key.owner_id = :ownerId', { ownerId: 'u1' });
    expect(where.where).toHaveBeenCalledWith('key.subject_name ILIKE :pattern', { pattern: '%5\\%\\_\\\\%' });
    expect(where.orWhere).toHaveBeenCalledTimes(2);
    expect(query.take).toHaveBeenCalledWith(20);
    expect(query.skip).toHaveBeenCalledWith(40);
  });

  it('creates an active key and retires only active ones', async () => {
    const at = new Date('2026-01-01T00:00:00Z');

    await expect(repository.create({ tenantId: 't1' } as never)).resolves.toEqual({ tenantId: 't1', retiredAt: null });
    await repository.retire('k1', at);

    expect(table.update).toHaveBeenCalledWith({ id: 'k1', retiredAt: IsNull() }, { retiredAt: at });
  });
});
