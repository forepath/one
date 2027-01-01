import { CONTAINER_SWARMS_PAGE_ID } from '../container-manager/container-manager.constants';
import type { ContributorUiModule } from '../contributor-ui.types';

import { AppStoreCatalogPageComponent } from './app-store-catalog-page/app-store-catalog-page.component';
import { AppStoreInstallationsPageComponent } from './app-store-installations-page/app-store-installations-page.component';
import { AppStoreRepositoriesPageComponent } from './app-store-repositories-page/app-store-repositories-page.component';
import { AppStoreSwarmTabComponent } from './app-store-swarm-tab/app-store-swarm-tab.component';
import { AppStoreTabComponent } from './app-store-tab/app-store-tab.component';
import { APP_STORE_SETTING_LABELS } from './application-store-settings-labels';
import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_CATALOG_PAGE_ID,
  APP_STORE_INSTALLATIONS_PAGE_ID,
  APP_STORE_REPOSITORIES_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from './application-store.constants';
import { appStoreNotificationPresenters, appStoreNotificationSources } from './application-store.notifications';
import { appStoreQuickSearchKinds } from './application-store.quick-search';

const admin = { [APP_STORE_ADMIN_ROUTE_DATA_KEY]: true };

/**
 * Console side of the Application Store add-on: the service tab "Applications", the store and "My applications"
 * pages for customers, the catalog with policy findings, all installations and the template repositories for admins,
 * setting labels and notifications. The "Applications" tab of a swarm is added to the Containers add-on's page
 * through `pageTabs`. Nothing outside this folder knows about the store; the Container Manager only receives drafts
 * through the neutral compose draft handoff.
 */
export const applicationStoreContributorUi: ContributorUiModule = {
  quickSearchKinds: appStoreQuickSearchKinds,
  tabComponents: {
    [APP_STORE_TAB_ID]: AppStoreTabComponent,
  },
  pages: {
    [APP_STORE_CATALOG_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureAppStore-navStore:Application Store`,
        title: $localize`:@@featureAppStore-navStoreTitle:Ready-made applications for your services`,
        routes: [{ path: '', component: AppStoreCatalogPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureAppStore-navAdminStore:Application Store`,
        title: $localize`:@@featureAppStore-navAdminStoreTitle:Templates of the Application Store and their policy check`,
        routes: [{ path: '', component: AppStoreCatalogPageComponent, data: admin }],
      },
    ],
    [APP_STORE_INSTALLATIONS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureAppStore-navApplications:Applications`,
        title: $localize`:@@featureAppStore-navApplicationsTitle:Applications installed on your services`,
        routes: [{ path: '', component: AppStoreInstallationsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureAppStore-navAdminApplications:Applications`,
        title: $localize`:@@featureAppStore-navAdminApplicationsTitle:Applications of all customers`,
        routes: [{ path: '', component: AppStoreInstallationsPageComponent, data: admin }],
      },
    ],
    [APP_STORE_REPOSITORIES_PAGE_ID]: [
      {
        area: 'admin',
        label: $localize`:@@featureAppStore-navRepositories:Template repositories`,
        title: $localize`:@@featureAppStore-navRepositoriesTitle:Signed template repositories of the Application Store`,
        routes: [{ path: '', component: AppStoreRepositoriesPageComponent, data: admin }],
      },
    ],
  },
  pageTabs: {
    [CONTAINER_SWARMS_PAGE_ID]: [
      {
        id: APP_STORE_SWARM_TAB_ID,
        label: $localize`:@@featureAppStore-tabTitle:Applications`,
        component: AppStoreSwarmTabComponent,
      },
    ],
  },
  settingLabels: APP_STORE_SETTING_LABELS,
  notificationPresenters: appStoreNotificationPresenters,
  notificationSources: appStoreNotificationSources,
};
