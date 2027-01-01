import { AdminBackordersService } from './admin-backorders.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-1' }));

describe('AdminBackordersService', () => {
  const query = jest.fn();
  const service = new AdminBackordersService({ query } as never);

  beforeEach(() => jest.clearAllMocks());

  it('lists both kinds of the tenant, oldest first, with filters as bind parameters', async () => {
    query.mockResolvedValueOnce([
      {
        kind: 'article',
        id: 'o1',
        number: 'ORD-2026-00001',
        user_id: 'u1',
        customer_email: 'jane@example.com',
        customer_name: ' ',
        title: 'Router',
        item_count: 3,
        status: 'backordered',
        reason: 'Not enough stock: Router',
        plan_id: null,
        created_at: new Date('2026-12-01T10:00:00Z'),
        updated_at: '2026-12-02T10:00:00.000Z',
        total: '7',
      },
    ]);

    const page = await service.list({ kind: 'article', status: 'backordered', search: "50%_x' OR 1=1", limit: 10 });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];

    expect(params).toEqual(['tenant-1', 'article', 'backordered', "%50\\%\\_x' OR 1=1%", 10, 0]);
    expect(sql).toContain('kind = $2 AND status = $3');
    expect(sql).toContain('ILIKE $4');
    expect(sql).toContain('ORDER BY created_at ASC');
    expect(sql).not.toContain('OR 1=1');
    expect(page).toEqual({
      total: 7,
      items: [
        expect.objectContaining({
          kind: 'article',
          number: 'ORD-2026-00001',
          customerName: null,
          itemCount: 3,
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-02T10:00:00.000Z',
        }),
      ],
    });
  });

  it('lists everything without filters and answers an empty page', async () => {
    query.mockResolvedValueOnce([]);

    await expect(service.list({})).resolves.toEqual({ items: [], total: 0 });
    expect(query.mock.calls[0]?.[1]).toEqual(['tenant-1', 25, 0]);
    expect(query.mock.calls[0]?.[0]).not.toContain('WHERE kind');
  });

  it('narrows the list to one customer as a bind parameter, combined with the other filters', async () => {
    query.mockResolvedValueOnce([]);

    await service.list({ status: 'failed', userId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b' });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];

    expect(params).toEqual(['tenant-1', 'failed', '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b', 25, 0]);
    expect(sql).toContain('status = $2 AND user_id = $3');
  });

  it('still reports the total past the last page', async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: '3' }]);

    await expect(service.list({ kind: 'plan', offset: 50 })).resolves.toEqual({ items: [], total: 3 });
    expect(query.mock.calls[1]?.[1]).toEqual(['tenant-1', 'plan']);
    expect(query.mock.calls[1]?.[0]).toContain('kind = $2');
  });

  it('sums the counts per kind and status', async () => {
    query.mockResolvedValueOnce([
      { kind: 'plan', status: 'pending', count: '2' },
      { kind: 'plan', status: 'fulfilling', count: '1' },
      { kind: 'plan', status: 'retrying', count: '4' },
      { kind: 'plan', status: 'failed', count: '1' },
      { kind: 'article', status: 'backordered', count: '5' },
    ]);

    await expect(service.summary()).resolves.toEqual({
      planWaiting: 3,
      planRetrying: 4,
      planFailed: 1,
      articleBackordered: 5,
    });
  });
});
