import type { QuickSearchedRecord } from '@forepath/decabill/frontend/util-contributor-host';

import { list, openInArea, page, textOf } from './quick-search-links.utils';

const record = (area: 'customer' | 'admin', number: string | null = 'NO-1') =>
  ({ area, number, title: 'Title' }) as QuickSearchedRecord;

describe('links of the quick search', () => {
  it('finds a record in its list by its number, otherwise by its title', () => {
    expect(textOf(record('admin'))).toBe('NO-1');
    expect(list('/lists', 'q')(record('admin', null))).toEqual({ commands: ['/lists'], queryParams: { q: 'Title' } });
  });

  it('opens a page with its parts', () => {
    expect(page('/records', 'id-1')).toEqual({ commands: ['/records', 'id-1'] });
  });

  it('stays in the area of the record', () => {
    const open = openInArea({ admin: () => page('/administration') });

    expect(open(record('admin'))).toEqual(page('/administration'));
    expect(open(record('customer'))).toEqual({
      commands: ['/orders/subscriptions'],
      queryParams: { 'sub-q': 'NO-1' },
    });
    expect(
      openInArea({ customer: () => page('/own'), admin: () => page('/administration') })(record('customer')),
    ).toEqual(page('/own'));
  });
});
