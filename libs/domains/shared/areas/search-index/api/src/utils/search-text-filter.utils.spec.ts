import { filterBySearchText } from './search-text-filter.utils';

describe('filterBySearchText', () => {
  const kind = {
    entityType: 'invoices',
    fields: ['number', 'userEmail', 'status', 'unknown'],
    columns: { number: (a: string) => `${a}.number`, status: (a: string) => `${a}.status::text` },
  };
  const query = { andWhere: jest.fn() };

  beforeEach(() => query.andWhere.mockClear());

  it('asks the columns in the order of the fields, joined ones first choice', () => {
    filterBySearchText(query, kind, 'inv', ' acme ', { userEmail: 'user.email', number: 'sub.number' });

    expect(query.andWhere).toHaveBeenCalledWith(
      '(sub.number ILIKE :searchText OR user.email ILIKE :searchText OR inv.status::text ILIKE :searchText)',
      { searchText: '%acme%' },
    );
  });

  it('adds nothing without a text or a column', () => {
    filterBySearchText(query, kind, 'inv', '  ');
    filterBySearchText(query, { entityType: 'users', fields: ['email'] }, 'user', 'acme');

    expect(query.andWhere).not.toHaveBeenCalled();
  });
});
