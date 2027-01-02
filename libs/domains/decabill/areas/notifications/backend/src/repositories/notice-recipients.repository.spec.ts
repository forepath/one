import { NoticeRecipientsRepository } from './notice-recipients.repository';

describe('NoticeRecipientsRepository', () => {
  const query: Record<string, jest.Mock> = {};
  const repository = new NoticeRecipientsRepository({ createQueryBuilder: () => query } as never);

  beforeEach(() => {
    for (const method of ['select', 'from', 'where', 'andWhere', 'innerJoin', 'orderBy', 'limit'])
      query[method] = jest.fn(() => query);

    query['getRawMany'] = jest.fn().mockResolvedValue([{ id: 'u1' }]);
  });

  it.each([
    ['accounts', () => repository.listAccountIds('t', ['u1'])],
    ['owners of profiles', () => repository.listProfileOwnerIds('t', ['p1'])],
    ['staff', () => repository.listStaffIds('t', false)],
  ])('lists %s only of the tenant', async (_name, list) => {
    await expect(list()).resolves.toEqual(['u1']);
    expect(query['where']).toHaveBeenCalledWith('u.tenant_id = :tenantId', { tenantId: 't' });
  });

  it('asks for the preference only for the events of customers', async () => {
    await repository.listStaffIds('t', false);
    expect(query['innerJoin']).not.toHaveBeenCalled();

    await repository.listStaffIds('t', true);
    expect(query['andWhere']).toHaveBeenCalledWith('pref.customer_events = true');
  });
});
