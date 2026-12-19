import { WebhookEndpointsRepository } from './webhook-endpoints.repository';

describe('WebhookEndpointsRepository.findAllByScope', () => {
  function setup() {
    const qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    const typeormRepository = { createQueryBuilder: jest.fn(() => qb) };
    const repository = new WebhookEndpointsRepository(typeormRepository as never);

    return { qb, repository };
  }

  it('loads one page of the scope, newest first, without a search filter', async () => {
    const { qb, repository } = setup();

    await repository.findAllByScope('tenant-a', 26, 25);

    expect(qb.where).toHaveBeenCalledWith('endpoint.scope_key = :scopeKey', { scopeKey: 'tenant-a' });
    expect(qb.orderBy).toHaveBeenCalledWith('endpoint.createdAt', 'DESC');
    expect(qb.take).toHaveBeenCalledWith(26);
    expect(qb.skip).toHaveBeenCalledWith(25);
    expect(qb.andWhere).not.toHaveBeenCalled();
  });

  it('matches the trimmed search term against name, URL and subscribed events', async () => {
    const { qb, repository } = setup();

    await repository.findAllByScope('tenant-a', 10, 0, '  invoice ');

    expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('endpoint.name ILIKE :term'), {
      term: '%invoice%',
    });
    expect(qb.andWhere.mock.calls[0][0]).toContain('endpoint.url ILIKE :term');
    expect(qb.andWhere.mock.calls[0][0]).toContain('CAST(endpoint.subscribed_events AS text) ILIKE :term');
  });

  it('ignores a blank search term', async () => {
    const { qb, repository } = setup();

    await repository.findAllByScope('tenant-a', 10, 0, '   ');

    expect(qb.andWhere).not.toHaveBeenCalled();
  });
});
