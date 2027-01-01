import { CONTAINER_MANAGER_TAB_ID } from './container-manager/container-manager.constants';
import { ContainerManagerFacade } from './container-manager/state/container-manager.facade';
import {
  collectContributorNgrx,
  collectContributorPages,
  collectContributorRoutes,
  collectContributorTabComponents,
} from './contributor-ui.registry';
import { DNS_MANAGER_TAB_ID } from './dns-manager/dns-manager.constants';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from './first-party-contributor-ui.modules';
import { INTERCONNECT_TAB_ID } from './interconnect/interconnect.constants';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

const tabsOf = () => collectContributorTabComponents(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

describe('FIRST_PARTY_CONTRIBUTOR_UI_MODULES', () => {
  it('registers Container Manager tab, NgRx, and empty extra routes/nav', () => {
    const tabs = collectContributorTabComponents(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);
    const ngrx = collectContributorNgrx(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);
    const routes = collectContributorRoutes(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(tabs[CONTAINER_MANAGER_TAB_ID]).toBeDefined();
    expect(tabs[DNS_MANAGER_TAB_ID]).toBeDefined();
    expect(ngrx.facades).toContain(ContainerManagerFacade);
    expect(ngrx.states.map((state) => state.name)).toContain('containerManager');
    expect(ngrx.states.map((state) => state.name)).toEqual(
      expect.arrayContaining(['antivirus', 'updateManager', 'networkManager', 'interconnect']),
    );
    expect(routes.customer).toEqual([]);
    expect(routes.admin).toEqual([]);
  });

  it('includes empty first-party stack UI modules without extra routes', () => {
    expect(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).toHaveLength(24);
    const routes = collectContributorRoutes(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(routes.customer).toEqual([]);
    expect(routes.admin).toEqual([]);
  });

  it('registers the Interconnect "networks" pages in both areas', () => {
    const pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(Object.keys(pages.customer)).toEqual([
      'swarms',
      'domains',
      'registered-domains',
      'domain-contacts',
      'firewall-presets',
      'ips-presets',
      'networks',
      'application-store',
      'applications',
      'backups',
      'backup-targets',
      'alert-channels',
      'alert-presets',
    ]);
    expect(Object.keys(pages.admin)).toEqual([
      'swarms',
      'domains',
      'registered-domains',
      'domain-contacts',
      'firewall-presets',
      'ips-presets',
      'networks',
      'application-store',
      'applications',
      'template-repositories',
      'backups',
      'backup-targets',
      'alert-channels',
      'alert-presets',
    ]);
    // The admin list of the DNS zones is a tab of Providers.
    expect(pages.admin['domains'].routes).toEqual([
      expect.objectContaining({ path: '', redirectTo: '/administration/dns-zones' }),
    ]);
    expect(pages.customer['networks'].routes.map((route) => route.path)).toEqual(['', ':networkId']);
    expect(pages.admin['networks'].routes.every((route) => route.data?.['interconnectAdmin'] === true)).toBe(true);
    expect(tabsOf()[INTERCONNECT_TAB_ID]).toBeDefined();
  });

  it('registers the Backups tab and pages (admin pages flagged by route data)', () => {
    const pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(tabsOf()['backups']).toBeDefined();

    for (const id of ['backups', 'backup-targets']) {
      expect(pages.admin[id].routes.every((route) => route.data?.['backupsAdmin'] === true)).toBe(true);
      expect(pages.customer[id].routes.every((route) => route.data?.['backupsAdmin'] !== true)).toBe(true);
    }
  });

  it('registers the Application Store tab and pages (admin pages flagged by route data)', () => {
    const pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(tabsOf()['application-store']).toBeDefined();
    expect(pages.admin['template-repositories'].routes.every((route) => route.data?.['appStoreAdmin'] === true)).toBe(
      true,
    );
    expect(pages.admin['application-store'].routes.every((route) => route.data?.['appStoreAdmin'] === true)).toBe(true);
    expect(pages.customer['application-store'].routes.every((route) => route.data?.['appStoreAdmin'] !== true)).toBe(
      true,
    );
  });
});
