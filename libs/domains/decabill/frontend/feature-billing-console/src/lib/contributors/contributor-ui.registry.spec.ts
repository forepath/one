import {
  buildContributorPageRoutes,
  collectContributorNavItems,
  collectContributorNgrx,
  collectContributorPages,
  collectContributorPageTabs,
  collectContributorRoutes,
  collectContributorTabComponents,
  contributorPageLink,
  contributorAreaRows,
  contributorPageNavItems,
  collectDnsAccountSections,
  collectDnsZoneRoutes,
  collectServiceChartLines,
} from './contributor-ui.registry';
import type { ContributorUiModule } from './contributor-ui.types';

describe('contributor UI registry merge', () => {
  const extraTab = class ExtraTab {
    subscriptionId = '';
    itemId = '';
    adminMode = false;
  };
  const extra: ContributorUiModule = {
    tabComponents: { 'extra-tab': extraTab },
    ngrx: {
      facades: [class ExtraFacade {}],
      states: [{ name: 'extra', reducer: ((state: unknown) => state) as never }],
      effects: { extraEffect$: {} },
    },
    routes: {
      customer: [{ path: 'extra-customer' }],
      admin: [{ path: 'extra-admin' }],
    },
    navItems: {
      customer: [
        {
          routerLink: ['/extra'],
          activePaths: ['/extra'],
          icon: 'bi-star',
          title: 'Extra',
          label: 'Extra',
        },
      ],
      admin: [
        {
          routerLink: ['/administration/extra'],
          activePaths: ['/administration/extra'],
          icon: 'bi-star',
          title: 'Extra admin',
          label: 'Extra admin',
        },
      ],
    },
  };

  it('merges tab components without overwriting the first id', () => {
    const first = class FirstTab {
      subscriptionId = '';
      itemId = '';
      adminMode = false;
    };
    const registry = collectContributorTabComponents([
      { tabComponents: { shared: first } },
      { tabComponents: { shared: extraTab, other: extraTab } },
    ]);

    expect(registry.shared).toBe(first);
    expect(registry.other).toBe(extraTab);
  });

  it('spreads ngrx facades, states, and effects', () => {
    const ngrx = collectContributorNgrx([extra]);

    expect(ngrx.facades).toHaveLength(1);
    expect(ngrx.states).toEqual([expect.objectContaining({ name: 'extra' })]);
    expect(ngrx.effects).toEqual({ extraEffect$: {} });
  });

  it('spreads customer and admin routes and nav items', () => {
    const routes = collectContributorRoutes([extra]);
    const nav = collectContributorNavItems([extra]);

    expect(routes.customer).toEqual([{ path: 'extra-customer' }]);
    expect(routes.admin).toEqual([{ path: 'extra-admin' }]);
    expect(nav.customer).toHaveLength(1);
    expect(nav.admin).toHaveLength(1);
  });

  describe('add-on pages (navigation entries)', () => {
    const page = class NetworksPage {};
    const adminPage = class AdminNetworksPage {};
    const mesh: ContributorUiModule = {
      pages: {
        networks: { area: 'customer', label: 'Networks (localized)', routes: [{ path: '', component: page }] },
        'mesh-admin': { area: 'admin', routes: [{ path: '', component: adminPage }] },
        'Bad Id': { area: 'customer', routes: [] },
      },
    };
    const later: ContributorUiModule = {
      pages: { networks: { area: 'customer', label: 'Other', routes: [] } },
    };
    const guard = () => true;

    it('collects pages per area (first wins, invalid ids skipped)', () => {
      const pages = collectContributorPages([mesh, later, extra]);

      expect(Object.keys(pages.customer)).toEqual(['networks']);
      expect(pages.customer['networks'].label).toBe('Networks (localized)');
      expect(Object.keys(pages.admin)).toEqual(['mesh-admin']);
    });

    it('collects one page per area under the same entry id', () => {
      const both: ContributorUiModule = {
        pages: {
          networks: [
            { area: 'customer', label: 'Customer', routes: [{ path: '', component: page }] },
            { area: 'admin', label: 'Admin', routes: [{ path: '', component: adminPage }] },
            { area: 'admin', label: 'Second admin page (ignored)', routes: [] },
          ],
        },
      };
      const pages = collectContributorPages([both]);

      expect(pages.customer['networks'].label).toBe('Customer');
      expect(pages.admin['networks'].label).toBe('Admin');
    });

    it('builds guarded addons/<id> (customer) and extensions/<id> (admin) routes carrying the entry id and area', () => {
      const pages = collectContributorPages([mesh]);
      const title = jest.fn(() => 'Title');
      const customer = buildContributorPageRoutes(pages.customer, 'customer', [guard], title);
      const admin = buildContributorPageRoutes(pages.admin, 'admin', [guard]);

      expect(customer).toEqual([
        {
          path: 'addons/networks',
          canActivate: [guard],
          data: { contributorPageId: 'networks', contributorPageArea: 'customer' },
          title: 'Title',
          children: [{ path: '', component: page }],
        },
      ]);
      expect(admin).toEqual([
        {
          path: 'extensions/mesh-admin',
          canActivate: [guard],
          data: { contributorPageId: 'mesh-admin', contributorPageArea: 'admin' },
          children: [{ path: '', component: adminPage }],
        },
      ]);
      expect(contributorPageLink('customer', 'networks')).toEqual(['/addons', 'networks']);
      expect(contributorPageLink('admin', 'mesh-admin')).toEqual(['/administration', 'extensions', 'mesh-admin']);
    });

    it('renders only entries the backend lists AND the console has a page for (page label wins)', () => {
      const pages = collectContributorPages([mesh]);
      const entries = [
        { id: 'networks', label: 'Networks', icon: 'diagram-3', order: 10, moduleKey: 'mesh', moduleName: 'Mesh' },
        { id: 'no-page', label: 'No page', icon: 'x', order: 20, moduleKey: 'mesh', moduleName: 'Mesh' },
      ];

      expect(contributorPageNavItems(entries, pages.customer, 'customer')).toEqual([
        {
          routerLink: ['/addons', 'networks'],
          activePaths: ['/addons/networks'],
          icon: 'bi-diagram-3',
          navKey: 'addon-networks',
          label: 'Networks (localized)',
          title: 'Networks (localized)',
        },
      ]);
      expect(contributorPageNavItems([], pages.customer, 'customer')).toEqual([]);
    });

    it('builds dashboard rows (label, icon, add-on name, link) only for areas with a page', () => {
      const pages = collectContributorPages([mesh]);
      const entries = [
        { id: 'no-page', label: 'No page', icon: 'x', order: 5, moduleKey: 'other', moduleName: 'Other' },
        { id: 'networks', label: 'Networks', icon: 'diagram-3', order: 10, moduleKey: 'mesh', moduleName: 'Mesh' },
      ];

      expect(contributorAreaRows(entries, pages.customer, 'customer')).toEqual([
        {
          id: 'networks',
          label: 'Networks (localized)',
          description: '',
          icon: 'bi-diagram-3',
          moduleName: 'Mesh',
          link: '/addons/networks',
        },
      ]);
    });

    it('falls back to the backend label and a default icon for unsafe icon names', () => {
      const pages = collectContributorPages([mesh]);
      const items = contributorPageNavItems(
        [{ id: 'mesh-admin', label: 'Mesh', icon: 'x" onclick="', order: 1, moduleKey: 'mesh', moduleName: 'mesh' }],
        pages.admin,
        'admin',
      );

      expect(items).toEqual([
        {
          routerLink: ['/administration', 'extensions', 'mesh-admin'],
          activePaths: ['/administration/extensions/mesh-admin'],
          icon: 'bi-puzzle',
          navKey: 'addon-mesh-admin',
          label: 'Mesh',
          title: 'Mesh',
        },
      ]);
    });

    it('ignores entries named like inherited object keys', () => {
      const pages = collectContributorPages([mesh]);

      expect(
        contributorPageNavItems(
          [{ id: 'constructor', label: 'X', icon: 'x', order: 1, moduleKey: 'mesh', moduleName: 'mesh' }],
          pages.customer,
          'customer',
        ),
      ).toEqual([]);
    });
  });

  it('collects the sections for DNS accounts, and only the first page for DNS zones', () => {
    const section = { ui: { key: 'x' }, load: jest.fn() };
    const modules: ContributorUiModule[] = [
      { key: 'none' },
      { key: 'x', dnsAccountSections: [section], dnsZoneRoutes: [{ path: 'first' }] },
      { key: 'y', dnsZoneRoutes: [{ path: 'second' }] },
    ];

    expect(collectDnsAccountSections(modules)).toEqual([section]);
    expect(collectDnsZoneRoutes(modules)).toEqual([{ path: 'first' }]);
  });

  it('collects what modules draw into the charts of a service', () => {
    const lines = { ui: { key: 'x' }, load: jest.fn() };

    expect(collectServiceChartLines([{}, { serviceChartLines: [lines] }])).toEqual([lines]);
  });

  it('collects the tabs modules add to pages of others (first wins per id)', () => {
    const tab = (id: string, label: string) => ({ id, label, component: class {} as never });
    const tabs = collectContributorPageTabs([
      { pageTabs: { swarms: [tab('apps', 'first')] } },
      {},
      { pageTabs: { swarms: [tab('apps', 'second'), tab('more', 'More')], other: [tab('apps', 'Other')] } },
    ]);

    expect(tabs['swarms'].map(({ label }) => label)).toEqual(['first', 'More']);
    expect(tabs['other']).toHaveLength(1);
  });
});
