import type { ConsoleNavItem, NavigationViewer } from '@forepath/decabill/frontend/util-contributor-host';

import {
  buildAccountEntries,
  buildAdminEntries,
  buildCustomerItems,
  isNavItemActive,
  toSearchEntries,
} from './sidebar-navigation.utils';

const item = (path: string, label = path): ConsoleNavItem => ({
  routerLink: [path],
  activePaths: [path],
  icon: 'bi-star',
  label,
  title: label,
});
const viewer = (values: Partial<NavigationViewer> = {}): NavigationViewer => ({
  isFullAdmin: false,
  areGlobalViewsAllowed: false,
  isDatevExportEnabled: false,
  isAccountingEnabled: false,
  hasPassword: false,
  isPerson: false,
  ...values,
});
const groups = [
  { key: 'sales' as const, icon: 'bi-bag', label: 'Sales', title: 'Sales' },
  { key: 'hr' as const, icon: 'bi-person', label: 'HR', title: 'HR', keepGroup: true },
  { key: 'extensions' as const, icon: 'bi-plugin', label: 'Extensions', title: 'Extensions' },
];

describe('sidebar navigation', () => {
  it('sorts the pages of all areas and leaves out hidden ones', () => {
    const parts = [
      { customer: [{ position: 20, item: item('/offers') }], account: [{ position: 20, item: item('/cloud') }] },
      {
        customer: [{ position: 10, item: item('/dashboard') }],
        account: [
          { position: 10, item: item('/security'), isVisible: (person: NavigationViewer) => person.hasPassword },
        ],
      },
    ];
    const paths = (items: { routerLink: string[] }[]) => items.map(({ routerLink }) => routerLink[0]);

    expect(paths(buildCustomerItems(parts, viewer()))).toEqual(['/dashboard', '/offers']);
    expect(paths(buildAccountEntries(parts, viewer()).map((entry) => entry.item))).toEqual(['/cloud']);
    expect(paths(buildAccountEntries(parts, viewer({ hasPassword: true })).map((entry) => entry.item))).toEqual([
      '/security',
      '/cloud',
    ]);
  });

  it('groups the administration', () => {
    const parts = [
      {
        admin: [
          { group: 'sales' as const, position: 20, item: item('/offers') },
          { group: 'sales' as const, position: 10, item: item('/customers') },
          {
            group: 'hr' as const,
            position: 10,
            item: item('/employees'),
            isVisible: ({ isFullAdmin }: NavigationViewer) => isFullAdmin,
          },
        ],
      },
    ];
    const entries = buildAdminEntries(groups, parts, [], viewer({ isFullAdmin: true }));

    expect(entries.map(({ kind, key }) => `${kind} ${key}`)).toEqual(['group sales', 'group hr']);
    expect(toSearchEntries(entries).map(({ item: page, group }) => [group, page.label])).toEqual([
      ['Sales', '/customers'],
      ['Sales', '/offers'],
      ['HR', '/employees'],
    ]);
    expect(buildAdminEntries(groups, parts, [], viewer()).map(({ key }) => key)).toEqual(['sales']);
  });

  it('shows the pages of contributors once', () => {
    const one = buildAdminEntries(groups, [], [item('/a', 'first'), item('/a', 'second')], viewer());

    expect(one).toEqual([{ kind: 'item', key: 'extensions', item: item('/a', 'first') }]);
    expect(toSearchEntries(one)).toEqual([{ item: item('/a', 'first') }]);
    expect(buildAdminEntries(groups, [], [item('/a'), item('/b')], viewer())).toMatchObject([
      { kind: 'group', key: 'extensions' },
    ]);
  });

  it('marks the item of the open page', () => {
    const documents = { ...item('/documents'), inactivePaths: ['/documents/templates'] };

    expect(isNavItemActive(documents, '/documents')).toBe(true);
    expect(isNavItemActive(documents, '/documents/d1?new=1')).toBe(true);
    expect(isNavItemActive(documents, '/documents/templates/t1')).toBe(false);
    expect(isNavItemActive(item('/documents/templates'), '/documents/templates/t1')).toBe(true);
    expect(isNavItemActive(item('/documents/templates'), '/documents')).toBe(false);
  });
});
