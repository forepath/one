import { LessThan } from 'typeorm';

import { WebhookDeliveriesRepository } from './webhook-deliveries.repository';

describe('WebhookDeliveriesRepository', () => {
  const builder = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    getQuery: jest.fn(() => 'SELECT oldest'),
    getParameters: jest.fn(() => ({ endpointId: 'w1' })),
    execute: jest.fn(async () => ({ affected: 4 })),
  };
  const table = {
    create: jest.fn((data) => data),
    save: jest.fn(async (data) => data),
    findAndCount: jest.fn(async () => [[{ id: 'd1' }], 12]),
    findOne: jest.fn(async () => ({ id: 'd1' })),
    count: jest.fn(async () => 12),
    delete: jest.fn(async () => ({ affected: undefined as number | undefined })),
    createQueryBuilder: jest.fn(() => builder),
  };
  const repository = new WebhookDeliveriesRepository(table as never);

  it('stores a delivery', async () => {
    await expect(repository.create({ endpointId: 'w1' })).resolves.toEqual({ endpointId: 'w1' });
  });

  it('reads one page of a webhook, newest first', async () => {
    await expect(repository.listByEndpointId('w1', 10, 20)).resolves.toEqual({ items: [{ id: 'd1' }], total: 12 });
    expect(table.findAndCount).toHaveBeenCalledWith({
      where: { endpointId: 'w1' },
      order: { createdAt: 'DESC' },
      take: 10,
      skip: 20,
    });
    await expect(repository.findLatestByEndpointId('w1')).resolves.toEqual({ id: 'd1' });
    await expect(repository.countByEndpointId('w1')).resolves.toBe(12);
  });

  it('deletes by webhook and by age', async () => {
    const cutoff = new Date('2027-01-01');

    await expect(repository.deleteAllByEndpointId('w1')).resolves.toBe(0);
    table.delete.mockResolvedValueOnce({ affected: 3 });
    await expect(repository.deleteOlderThan('w1', cutoff)).resolves.toBe(3);
    expect(table.delete).toHaveBeenLastCalledWith({ endpointId: 'w1', createdAt: LessThan(cutoff) });
  });

  it('keeps the newest deliveries and deletes the others', async () => {
    await expect(repository.deleteOldestExcess('w1', 100)).resolves.toBe(4);
    expect(builder.offset).toHaveBeenCalledWith(100);
    expect(builder.where).toHaveBeenLastCalledWith('id IN (SELECT oldest)');
  });
});
