import {
  collectContributorPages,
  collectContributorRoutes,
  collectContributorTabComponents,
} from './contributor-ui.registry';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from './first-party-contributor-ui.modules';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

const tabsOf = () => collectContributorTabComponents(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

describe('FIRST_PARTY_CONTRIBUTOR_UI_MODULES', () => {
  it('includes first-party stack UI modules without extra routes', () => {
    expect(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).toHaveLength(17);
    const routes = collectContributorRoutes(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(routes.customer).toEqual([]);
    expect(routes.admin).toEqual([]);
  });

  it('registers the pages of both areas', () => {
    const pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);

    expect(Object.keys(pages.customer)).toEqual([
      'application-store',
      'applications',
      'backups',
      'backup-targets',
      'alert-channels',
      'alert-presets',
    ]);
    expect(Object.keys(pages.admin)).toEqual([
      'application-store',
      'applications',
      'template-repositories',
      'backups',
      'backup-targets',
      'alert-channels',
      'alert-presets',
    ]);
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
