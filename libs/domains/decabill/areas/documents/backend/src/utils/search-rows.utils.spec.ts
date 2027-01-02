import { tenantIndexSource } from './search-rows.utils';

describe('tenantIndexSource', () => {
  it('reads a page of the tenant, oldest first', async () => {
    const find = jest.fn().mockResolvedValue([{ id: 'a' }]);
    const source = tenantIndexSource<{ id: string }>(
      { getRepository: () => ({ find }) } as never,
      { entityType: 'documents' } as never,
      'documents',
      ({ id }) => ({ id }) as never,
    );

    await expect(source.listDocuments({ tenantId: 't1', offset: 100, limit: 50 })).resolves.toEqual([{ id: 'a' }]);
    expect(find).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      order: { createdAt: 'ASC' },
      skip: 100,
      take: 50,
    });
  });
});
