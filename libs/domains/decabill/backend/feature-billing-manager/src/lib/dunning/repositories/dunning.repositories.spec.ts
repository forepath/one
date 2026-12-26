import { DunningStatus } from '../constants/dunning.constants';

import {
  CollectionCasesRepository,
  DunningCasesRepository,
  DunningLevelsRepository,
  DunningNoticesRepository,
  DunningNumberSequencesRepository,
} from './dunning.repositories';

const tenantId = 'default';
const table = () => {
  const conditions: string[] = [];
  const qb: any = { affected: 1, rows: [] as any[] };

  for (const method of [
    'leftJoin',
    'leftJoinAndSelect',
    'select',
    'addSelect',
    'setParameter',
    'groupBy',
    'orderBy',
    'addOrderBy',
    'take',
    'skip',
    'update',
    'set',
    'setLock',
  ]) {
    qb[method] = jest.fn(() => qb);
  }

  qb.where = qb.andWhere = jest.fn((sql: string) => (conditions.push(sql), qb));
  qb.getOne = jest.fn(async () => null);
  qb.getCount = jest.fn(async () => 0);
  qb.getManyAndCount = jest.fn(async () => [[], 0]);
  qb.getRawMany = jest.fn(async () => qb.rows);
  qb.execute = jest.fn(async () => ({ affected: qb.affected }));

  const rows: any = {
    qb,
    conditions,
    createQueryBuilder: jest.fn(() => qb),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(async () => 0),
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
  };

  rows.manager = {
    transaction: async (work: any) => await work({ getRepository: () => rows }),
    getRepository: () => rows,
  };

  return rows;
};

describe('dunning repositories', () => {
  it('every read and write stays inside the tenant', async () => {
    const rows = table();
    const cases = new DunningCasesRepository(rows);
    const notices = new DunningNoticesRepository(rows);
    const collections = new CollectionCasesRepository(rows, rows);
    const levels = new DunningLevelsRepository(rows);
    const page = { limit: 10, offset: 0, today: '2027-03-01' };

    await cases.findById('c');
    await cases.findByInvoiceId('i');
    await cases.findOpenByUserId('u');
    await notices.findById('n');
    await notices.findByInvoiceId('i');
    await notices.findByCaseId('c');
    await collections.findById('c');
    await collections.findByInvoiceId('i');
    await collections.listEvents('c');
    await collections.findEventByRef('c', 'ref');
    await levels.findForTenant();

    for (const [{ where }] of [...rows.find.mock.calls, ...rows.findOne.mock.calls]) {
      expect(where).toMatchObject({ tenantId });
    }

    await cases.lockById('c', rows.manager);
    await cases.lockByInvoiceId('i', rows.manager);
    await cases.findPage(page);
    await cases.countByStatus('2027-03-01');
    await notices.claimDelivery('n', new Date(), 'email');
    await notices.releaseDelivery('n', new Date());
    await collections.lockById('c', rows.manager);
    await collections.findOpenByInvoiceId('i');
    await collections.findPage(page);
    await collections.countByStatus();
    await collections.existsByStorageKey('key');
    // One query each; every one names the tenant.
    expect(rows.conditions.filter((sql: string) => sql.includes('tenant_id = :tenantId'))).toHaveLength(11);
    expect(rows.qb.setLock).toHaveBeenCalledTimes(3);

    await expect(notices.existsByPdfStorageKey('key')).resolves.toBe(false);
    expect(rows.count).toHaveBeenCalledWith({ where: { pdfStorageKey: 'key', tenantId } });
    await notices.update('n', { sentVia: null });
    expect(rows.update).toHaveBeenCalledWith({ id: 'n', tenantId }, { sentVia: null });

    for (const row of [cases.create({}), notices.create({}), collections.create({}), await collections.addEvent({})]) {
      expect(row).toEqual({ tenantId });
    }

    await expect(levels.replaceForTenant([{ level: 1 } as never])).resolves.toEqual([{ level: 1, tenantId }]);
    await levels.deleteForTenant();
    expect(rows.delete.mock.calls).toEqual([[{ tenantId }], [{ tenantId }]]);
  });

  it('narrows the lists', async () => {
    const rows = table();

    await new DunningCasesRepository(rows).findPage({
      statuses: [DunningStatus.ACTIVE],
      dueOnly: true,
      userId: 'u',
      search: ' Müller ',
      today: '2027-03-01',
      limit: 5,
      offset: 10,
    });
    expect(rows.conditions).toHaveLength(5);
    expect(rows.qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('invoice.invoice_number ILIKE'), {
      caseSearch: '%Müller%',
    });
    expect(rows.qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('next_action_on <= :today'), {
      today: '2027-03-01',
    });
    expect(rows.qb.skip).toHaveBeenCalledWith(10);
  });

  it('counts only active cases as due', async () => {
    const rows = table();

    rows.qb.rows = [
      { status: 'active', due: '2', total: '5' },
      { status: 'paused', due: '3', total: '4' },
    ];
    await expect(new DunningCasesRepository(rows).countByStatus('2027-03-01')).resolves.toEqual({
      due: 2,
      active: 5,
      paused: 4,
    });
  });

  it('a notice is sent once', async () => {
    const rows = table();
    const notices = new DunningNoticesRepository(rows);

    await expect(notices.claimDelivery('n', new Date(), 'email')).resolves.toBe(true);
    expect(rows.conditions[0]).toContain('sent_at IS NULL');
    rows.qb.affected = 0;
    await expect(notices.claimDelivery('n', new Date(), 'letter')).resolves.toBe(false);
    await expect(notices.releaseDelivery('n', new Date())).resolves.toBe(false);
  });

  it('numbers notices and collection cases one after the other', async () => {
    const query = jest.fn(async (): Promise<unknown[]> => [{ last_value: '7' }]);
    const numbers = new DunningNumberSequencesRepository();

    await expect(numbers.next('DUN', 2027, { query } as never)).resolves.toMatchObject({ number: 'DUN-2027-00007' });
    query.mockResolvedValue([]);
    await expect(numbers.next('COL', 2027, { query } as never)).rejects.toThrow('Failed to allocate');
  });
});
