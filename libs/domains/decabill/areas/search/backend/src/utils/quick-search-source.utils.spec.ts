import { QUICK_SEARCH_ORDER } from '../constants/quick-search.constants';

import { inQuickSearchOrder, toHits, visibleFields } from './quick-search-source.utils';

const source = (area: string, type: string, more = {}) =>
  ({ area, type, select: { id: 'x.id', title: 'x.name', subtitle: 'customer.name' }, ...more }) as never;

describe('sources of the quick search', () => {
  it('are in the order of the hits, unknown kinds at the end as registered', () => {
    const sorted = inQuickSearchOrder([
      source('admin', 'new'),
      source('customer', 'newer'),
      ...[...QUICK_SEARCH_ORDER].reverse().map((key) => source(...(key.split(' ') as [string, string]))),
    ]);

    expect(sorted.map(({ area, type }) => `${area} ${type}`)).toEqual([
      ...QUICK_SEARCH_ORDER,
      'admin new',
      'customer newer',
    ]);
  });

  it('leave names of related records out for a token without their scope', () => {
    const related = source('admin', 'invoices', { related: { scope: 'customers:admin', fields: ['subtitle'] } });
    const token = (scopes: string[]) => ({ isApiKeyAuth: false, amr: ['pat'], scopes });

    expect(visibleFields(related, token([])).subtitle).toBeUndefined();
    expect(visibleFields(related, token(['customers:admin'])).subtitle).toBe('customer.name');
    expect(visibleFields(source('admin', 'users'), token([])).subtitle).toBe('customer.name');
  });

  it('turn rows into hits with the display fields only', () => {
    const row = { id: 'i-1', title: ' Shop ', subtitle: ' ', number: 'SUB-1', hitRank: '0', secret: 1 } as never;

    expect(toHits(source('customer', 'services'), row)).toEqual([
      {
        rank: 0,
        hit: {
          type: 'services',
          area: 'customer',
          id: 'i-1',
          title: 'Shop',
          subtitle: null,
          number: 'SUB-1',
          parentId: null,
          itemId: null,
          swarmId: null,
          section: null,
        },
      },
    ]);
    expect(toHits(source('customer', 'services'), { id: 'i-2', title: null } as never)).toEqual([]);
  });

  it('show international domain names in their own letters', () => {
    const [{ hit }] = toHits(source('customer', 'domains', { domainNames: true }), {
      id: 'd-1',
      title: 'xn--mller-kva.de',
    } as never);

    expect(hit.title).toBe('müller.de');
  });
});
