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
    expect(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).toHaveLength(11);
    const routes = collectContributorRoutes(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(routes.customer).toEqual([]);
    expect(routes.admin).toEqual([]);
  });

  it('registers the Interconnect "networks" pages in both areas (the only add-on pages so far)', () => {
    const pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(Object.keys(pages.customer)).toEqual(['networks']);
    expect(Object.keys(pages.admin)).toEqual(['networks']);
    expect(pages.customer['networks'].routes.map((route) => route.path)).toEqual(['', ':networkId']);
    expect(pages.admin['networks'].routes.every((route) => route.data?.['interconnectAdmin'] === true)).toBe(true);
    expect(tabsOf()[INTERCONNECT_TAB_ID]).toBeDefined();
  });
});
