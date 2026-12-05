import { BackorderEntity, BackorderStatus } from '../entities/backorder.entity';

import { BackordersRepository } from './backorders.repository';

describe('BackordersRepository fulfilment claim', () => {
  const updateBuilder = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    returning: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  const repository = new BackordersRepository({ createQueryBuilder: jest.fn(() => updateBuilder) } as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('claims only pending or retrying backorders in one conditional UPDATE', async () => {
    updateBuilder.execute.mockResolvedValue({ affected: 1, raw: [{ id: 'bo-1' }] });

    await expect(repository.claimForFulfilment('bo-1')).resolves.toBe(true);

    expect(updateBuilder.update).toHaveBeenCalledWith(BackorderEntity);
    expect(updateBuilder.set).toHaveBeenCalledWith({ status: BackorderStatus.FULFILLING });
    expect(updateBuilder.where).toHaveBeenCalledWith('id = :id', { id: 'bo-1' });
    expect(updateBuilder.andWhere).toHaveBeenCalledWith('status IN (:...statuses)', {
      statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING],
    });
    expect(updateBuilder.returning).toHaveBeenCalledWith(['id']);
  });

  it('reports a lost race when no row was updated', async () => {
    updateBuilder.execute.mockResolvedValue({ affected: 0, raw: [] });

    await expect(repository.claimForFulfilment('bo-1')).resolves.toBe(false);
  });

  it('releases only a still-held claim', async () => {
    updateBuilder.execute.mockResolvedValue({ affected: 1, raw: [] });

    await repository.releaseFulfilmentClaim('bo-1', BackorderStatus.RETRYING);

    expect(updateBuilder.set).toHaveBeenCalledWith({ status: BackorderStatus.RETRYING });
    expect(updateBuilder.andWhere).toHaveBeenCalledWith('status = :claimed', { claimed: BackorderStatus.FULFILLING });
  });

  it('queues a customer retry only from pending or retrying', async () => {
    updateBuilder.execute.mockResolvedValue({ affected: 0, raw: [] });

    await expect(repository.markQueuedForRetry('bo-1')).resolves.toBe(false);
    expect(updateBuilder.set).toHaveBeenCalledWith({ status: BackorderStatus.RETRYING });
  });
});
