import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import {
  defineDecabillContributorUi,
  pageTabUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorPageRoute } from '@forepath/shared/frontend/util-contributor-ui';

import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_CATALOG_PAGE_ID,
  APP_STORE_INSTALLATIONS_PAGE_ID,
  APP_STORE_REPOSITORIES_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
  APPLICATION_STORE_KEY,
} from './constants/application-store.constants';
import { APP_STORE_SETTING_LABELS } from './labels/application-store-settings.labels';
import { applicationStoreNotices } from './labels/application-store.notices';
import { applicationStoreQuickSearch } from './labels/application-store.quick-search';

type PageTexts = Required<Pick<ContributorPageRoute, 'label' | 'title'>>;

const ADMIN = { [APP_STORE_ADMIN_ROUTE_DATA_KEY]: true };

/** The same pages for both areas, told apart by route data. */
function catalogPage(area: ContributorPageRoute['area'], texts: PageTexts): ContributorPageRoute {
  return {
    id: APP_STORE_CATALOG_PAGE_ID,
    area,
    ...texts,
    load: async () => {
      const { AppStoreCatalogPageComponent } = await import(
        './pages/app-store-catalog-page/app-store-catalog-page.component'
      );

      return [{ path: '', component: AppStoreCatalogPageComponent, data: area === 'admin' ? ADMIN : {} }];
    },
  };
}

function installationsPage(area: ContributorPageRoute['area'], texts: PageTexts): ContributorPageRoute {
  return {
    id: APP_STORE_INSTALLATIONS_PAGE_ID,
    area,
    ...texts,
    load: async () => {
      const { AppStoreInstallationsPageComponent } = await import(
        './pages/app-store-installations-page/app-store-installations-page.component'
      );

      return [{ path: '', component: AppStoreInstallationsPageComponent, data: area === 'admin' ? ADMIN : {} }];
    },
  };
}

/** Ready-made applications on servers and in swarms: tabs for what is installed, and pages for the store itself. */
export default defineDecabillContributorUi({
  key: APPLICATION_STORE_KEY,
  displayName: () => $localize`:@@application-store-notice-source:Application Store`,
  state: () =>
    import('./constants/application-store-state.constants').then(
      ({ APPLICATION_STORE_STATE }) => APPLICATION_STORE_STATE,
    ),
  labels: { settings: APP_STORE_SETTING_LABELS },
  notices: applicationStoreNotices,
  quickSearch: applicationStoreQuickSearch,
  routes: [
    catalogPage('customer', {
      label: () => $localize`:@@application-store-navStore:Application Store`,
      title: () => $localize`:@@application-store-navStoreTitle:Ready-made applications for your services`,
    }),
    catalogPage('admin', {
      label: () => $localize`:@@application-store-navAdminStore:Application Store`,
      title: () =>
        $localize`:@@application-store-navAdminStoreTitle:Templates of the Application Store and their policy check`,
    }),
    installationsPage('customer', {
      label: () => $localize`:@@application-store-navApplications:Applications`,
      title: () => $localize`:@@application-store-navApplicationsTitle:Applications installed on your services`,
    }),
    installationsPage('admin', {
      label: () => $localize`:@@application-store-navAdminApplications:Applications`,
      title: () => $localize`:@@application-store-navAdminApplicationsTitle:Applications of all customers`,
    }),
    {
      id: APP_STORE_REPOSITORIES_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@application-store-navRepositories:Template repositories`,
      title: () =>
        $localize`:@@application-store-navRepositoriesTitle:Signed template repositories of the Application Store`,
      load: async () => {
        const { AppStoreRepositoriesPageComponent } = await import(
          './pages/app-store-repositories-page/app-store-repositories-page.component'
        );

        return [{ path: '', component: AppStoreRepositoriesPageComponent, data: ADMIN }];
      },
    },
  ],
  contributes: [
    serviceTabUi({
      id: APP_STORE_TAB_ID,
      load: () =>
        import('./components/app-store-tab/app-store-tab.component').then(
          (component) => component.AppStoreTabComponent,
        ),
    }),
    pageTabUi({
      pageId: CONTAINER_SWARMS_PAGE_ID,
      id: APP_STORE_SWARM_TAB_ID,
      label: () => $localize`:@@application-store-tabTitle:Applications`,
      load: () =>
        import('./components/app-store-swarm-tab/app-store-swarm-tab.component').then(
          (component) => component.AppStoreSwarmTabComponent,
        ),
    }),
  ],
});
