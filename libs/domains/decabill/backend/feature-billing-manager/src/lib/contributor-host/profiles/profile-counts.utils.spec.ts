import { countOf, listUsedReferencesOf, plural, queryOf, toAmounts, toDate, toNumber } from './profile-counts.utils';
import { inTenant } from './testing/records.testing';

describe('counts for profiles', () => {
  const query = jest.fn();
  const runner = { query } as never;

  beforeEach(() => jest.resetAllMocks());

  it('read numbers, dates and amounts of the database', () => {
    expect([toNumber('3'), toNumber(null), toNumber('x')]).toEqual([3, 0, 0]);
    expect(toDate(null)).toBeNull();
    expect(toDate('2026-10-01T00:00:00Z')).toEqual(new Date('2026-10-01T00:00:00Z'));
    expect(
      toAmounts([{ currency: 'EUR', amount: '1.239' }, { currency: 'USD', amount: '0' }, { amount: '5' }]),
    ).toEqual([{ currency: 'EUR', amount: 1.24 }]);
    expect([plural(1, 'month'), plural(2, 'month')]).toEqual(['1 month', '2 months']);
  });

  it('ask for the subject first and the tenant second', async () => {
    query.mockResolvedValue([{ count: '4' }]);

    await inTenant(() => queryOf(runner, 'u1', 'SELECT 1', 'more'));
    await expect(countOf(runner, 'SELECT 2', 'u1')).resolves.toBe(4);
    expect(query.mock.calls).toEqual([
      ['SELECT 1', ['u1', 'acme', 'more']],
      ['SELECT 2', ['u1']],
    ]);
  });

  it('look for the references of all kinds with one statement', async () => {
    const table = { table: 'billing_offers', condition: 'TRUE' };

    query.mockResolvedValue([]);
    await expect(listUsedReferencesOf(runner, table, 'u1', [])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();

    await listUsedReferencesOf(runner, table, 'u1', [
      { kind: 'order', value: 'PO-1' },
      { kind: 'contract', value: 'C-1' },
      { kind: 'order', value: 'PO-2' },
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('UNION ALL'), ['u1', ['po-1', 'po-2'], ['c-1']]);
  });
});
