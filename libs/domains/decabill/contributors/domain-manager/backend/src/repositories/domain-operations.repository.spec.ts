import { QueryFailedError } from 'typeorm';

import type { DomainEntity } from '../entities/domain.entity';

import { DomainOperationsRepository } from './domain-operations.repository';

describe('DomainOperationsRepository', () => {
  const table = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    create: (row: object) => row,
    save: jest.fn(async (row: object) => row),
  };
  const repository = new DomainOperationsRepository(table as never);
  const domain = { id: 'd1', tenantId: 'tenant-a' } as DomainEntity;

  beforeEach(() => jest.resetAllMocks());

  it('books an operation before it is sent', async () => {
    table.findOne.mockResolvedValue(null);
    table.save.mockImplementation(async (row) => row);

    await expect(repository.begin(domain, 'renew', 'renew:2028', 'u1')).resolves.toEqual({
      tenantId: 'tenant-a',
      domainId: 'd1',
      kind: 'renew',
      dedupeKey: 'renew:2028',
      status: 'sending',
      actorUserId: 'u1',
      attempts: 1,
    });
  });

  it('sends the same one again only after it was refused', async () => {
    table.findOne.mockResolvedValue({ id: 'o1', status: 'failed', attempts: 1 });
    table.update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

    await expect(repository.begin(domain, 'renew', 'renew:2028', null)).resolves.toMatchObject({
      id: 'o1',
      status: 'sending',
      attempts: 2,
    });
    expect(table.update).toHaveBeenCalledWith({ id: 'o1', status: 'failed' }, expect.objectContaining({ attempts: 2 }));
    await expect(repository.begin(domain, 'renew', 'renew:2028', null)).resolves.toBeNull();
  });

  it('gives way to another process that booked it at the same time', async () => {
    table.findOne.mockResolvedValue(null);
    table.save.mockRejectedValueOnce(
      new QueryFailedError('', [], Object.assign(new Error('duplicate'), { code: '23505' })),
    );
    await expect(repository.begin(domain, 'renew', 'renew:2028', null)).resolves.toBeNull();

    table.save.mockRejectedValueOnce(new Error('down'));
    await expect(repository.begin(domain, 'renew', 'renew:2028', null)).rejects.toThrow('down');
  });

  it('knows operations without a result', async () => {
    table.find.mockResolvedValueOnce([{ id: 'o1' }]).mockResolvedValueOnce([]);

    await expect(repository.hasOpen('d1')).resolves.toBe(true);
    await expect(repository.hasOpen('d1')).resolves.toBe(false);
    await repository.finish('o1', 'succeeded');
    expect(table.update).toHaveBeenCalledWith({ id: 'o1' }, { status: 'succeeded', errorCode: null });
  });

  it('lists the last operations of a domain', async () => {
    await repository.listByDomain('d1');

    expect(table.find).toHaveBeenCalledWith({ where: { domainId: 'd1' }, order: { createdAt: 'DESC' }, take: 50 });
  });
});
