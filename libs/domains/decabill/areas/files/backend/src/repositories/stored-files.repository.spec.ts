import { In, IsNull, Like, Not } from 'typeorm';

import { StoredFilesRepository } from './stored-files.repository';

describe('StoredFilesRepository', () => {
  const table = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(3),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
  };
  const repository = new StoredFilesRepository(table as never);
  const order = { createdAt: 'ASC' };

  beforeEach(() => jest.clearAllMocks());

  it('finds a file by its place', async () => {
    await expect(repository.findByScopeKey('customerInvoices', 'a.pdf')).resolves.toBeNull();
    expect(table.findOne).toHaveBeenCalledWith({ where: { scope: 'customerInvoices', storageKey: 'a.pdf' } });
  });

  it('finds a file by id, with and without a tenant', async () => {
    await repository.findById('f1', { scopes: ['a', 'b'], tenantId: 't1' });
    await repository.findById('f1', { scopes: ['a'] });

    expect(table.findOne).toHaveBeenNthCalledWith(1, { where: { id: 'f1', scope: In(['a', 'b']), tenantId: 't1' } });
    expect(table.findOne).toHaveBeenNthCalledWith(2, { where: { id: 'f1', scope: In(['a']) } });
  });

  it('lists files by their content and by both forms of the document id', async () => {
    await repository.listByContentSha256('abc');
    await repository.listByLongSha('f'.repeat(40));
    await repository.listByShortSha('abcdef1');

    expect(table.find.mock.calls).toEqual([
      [{ where: { contentSha256: 'abc' }, order }],
      [{ where: { longSha: 'f'.repeat(40) }, order }],
      [{ where: { longSha: Like('abcdef1%') }, order }],
    ]);
  });

  it('lists files by key and by scope', async () => {
    await repository.listByKeys(['a'], ['k1', 'k2']);
    await repository.listByScope('a');

    expect(table.find).toHaveBeenCalledWith({ where: { scope: In(['a']), storageKey: In(['k1', 'k2']) } });
    expect(table.find).toHaveBeenCalledWith({ where: { scope: 'a' } });
  });

  it('leaves out reserved files of a tenant unless they are wanted', async () => {
    await repository.listOfTenant('t1', 'a');
    await repository.listOfTenant('t1', 'a', { includeReserved: true });

    expect(table.find.mock.calls.map(([{ where }]) => where)).toEqual([
      { tenantId: 't1', scope: 'a', byteSize: Not(IsNull()) },
      { tenantId: 't1', scope: 'a' },
    ]);
  });

  it('lists and counts files without hashes or signature', async () => {
    const where = [{ contentSha256: IsNull() }, { signature: IsNull() }];

    await repository.listPending(25, 50);

    expect(table.find).toHaveBeenCalledWith({ where, order, take: 25, skip: 50 });
    await expect(repository.countPending()).resolves.toBe(3);
    expect(table.count).toHaveBeenCalledWith({ where });
  });

  it('creates an entry without its long id', async () => {
    const row = { tenantId: 't1', scope: 'a', storageKey: 'k' };

    await expect(repository.create(row)).resolves.toEqual({ ...row, longSha: '' });
    await expect(repository.save(row as never)).resolves.toBe(row);
  });

  it.each([
    [1, true],
    [0, false],
  ])('changes the scope only from the old one (%i changed)', async (affected, expected) => {
    table.update.mockResolvedValue({ affected });

    await expect(repository.changeScope('f1', 'old', { scope: 'new' })).resolves.toBe(expected);
    expect(table.update).toHaveBeenCalledWith({ id: 'f1', scope: 'old' }, { scope: 'new' });
  });
});
