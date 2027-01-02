import type { QuickSearchRecord } from '@decabill/search-api';

import { QUICK_SEARCH_KIND_ORDER } from '../constants/quick-search.constants';

import { inKindOrder, toPageGroup, toRecordGroups } from './quick-search-groups.utils';

const kind = (label: string) => ({
  label,
  icon: 'box',
  link: ({ id }: { id: string }) => ({ commands: ['/x', id] }),
});
const hit = (extra: Partial<QuickSearchRecord>): QuickSearchRecord =>
  ({
    type: 'projects',
    area: 'customer',
    id: '1',
    title: 'Acme shop',
    subtitle: null,
    number: null,
    ...extra,
  }) as never;

describe('groups of the quick search', () => {
  it('are in a fixed order, kinds of add-ons at the end as they are registered', () => {
    const kinds = Object.fromEntries(
      ['b.kind', 'a.kind', ...[...QUICK_SEARCH_KIND_ORDER].reverse()].map((type) => [type, kind(type)]),
    );

    expect(inKindOrder(kinds).map(([type]) => type)).toEqual([...QUICK_SEARCH_KIND_ORDER, 'b.kind', 'a.kind']);
  });

  it('show kinds with an exact hit first, and the own area first within a kind', () => {
    const groups = toRecordGroups(
      [
        ['services', kind('Services')],
        ['projects', kind('Projects')],
      ],
      [
        hit({ type: 'services', id: 's' }),
        hit({ type: 'unknown', id: 'u' }),
        hit({ id: 'a', area: 'admin' }),
        hit({ id: 'b' }),
        hit({ id: 'c', area: 'admin', number: 'ÁCME' }),
      ],
      'acme',
      'customer',
      (area) => area,
    );

    expect(groups.map(({ id, items }) => [id, items.map((item) => item.id)])).toEqual([
      ['projects', ['admin-c', 'customer-b', 'admin-a']],
      ['services', ['customer-s']],
    ]);
    expect(groups[0].items[0]).toMatchObject({ hint: 'ÁCME', badge: 'admin', data: { commands: ['/x', 'c'] } });
  });

  it('do not repeat the title as a hint', () => {
    const [{ items }] = toRecordGroups(
      [['projects', kind('Projects')]],
      [hit({ number: 'Acme shop' })],
      'acme',
      'customer',
      () => null,
    );

    expect(items[0].hint).toBeNull();
  });

  it('open pages by their path', () => {
    const page = { path: '/orders', label: 'Orders', hint: null, icon: 'cart', area: 'user' as const, terms: [] };

    expect(toPageGroup([page], 'Pages', () => null)).toEqual({
      id: 'pages',
      label: 'Pages',
      items: [
        { id: '/orders', label: 'Orders', hint: null, icon: 'cart', badge: null, data: { commands: ['/orders'] } },
      ],
    });
  });
});
