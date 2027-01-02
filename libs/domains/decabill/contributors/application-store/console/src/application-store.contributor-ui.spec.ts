import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { pageTabUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import applicationStore from './application-store.contributor-ui';
import { AppStoreSwarmTabComponent } from './components/app-store-swarm-tab/app-store-swarm-tab.component';
import { AppStoreTabComponent } from './components/app-store-tab/app-store-tab.component';
import { AppStoreCatalogPageComponent } from './pages/app-store-catalog-page/app-store-catalog-page.component';
import { AppStoreInstallationsPageComponent } from './pages/app-store-installations-page/app-store-installations-page.component';
import { AppStoreRepositoriesPageComponent } from './pages/app-store-repositories-page/app-store-repositories-page.component';

describe('application store contributor', () => {
  const pages = applicationStore.routes ?? [];

  it('has pages for customers and staff, told apart by route data', async () => {
    const admin = { appStoreAdmin: true };

    expect(pages.map(({ id, area, label }) => [id, area, label?.()])).toEqual([
      ['application-store', 'customer', 'Application Store'],
      ['application-store', 'admin', 'Application Store'],
      ['applications', 'customer', 'Applications'],
      ['applications', 'admin', 'Applications'],
      ['template-repositories', 'admin', 'Template repositories'],
    ]);
    await expect(Promise.all(pages.map(({ load }) => load()))).resolves.toEqual([
      [{ path: '', component: AppStoreCatalogPageComponent, data: {} }],
      [{ path: '', component: AppStoreCatalogPageComponent, data: admin }],
      [{ path: '', component: AppStoreInstallationsPageComponent, data: {} }],
      [{ path: '', component: AppStoreInstallationsPageComponent, data: admin }],
      [{ path: '', component: AppStoreRepositoriesPageComponent, data: admin }],
    ]);
  });

  it('adds a tab to services and one to swarms', async () => {
    const [tab] = listContributions(applicationStore, serviceTabUi);
    const [pageTab] = listContributions(applicationStore, pageTabUi);

    expect(tab.id).toBe('application-store');
    await expect(tab.load()).resolves.toBe(AppStoreTabComponent);
    expect([pageTab.pageId, pageTab.id, pageTab.label()]).toEqual([
      CONTAINER_SWARMS_PAGE_ID,
      'applications',
      'Applications',
    ]);
    await expect(pageTab.load()).resolves.toBe(AppStoreSwarmTabComponent);
  });

  it('names itself and its settings', () => {
    expect(applicationStore.displayName()).toBe('Application Store');
    expect(Object.keys(applicationStore.labels?.settings ?? {})).toHaveLength(8);
  });

  it('loads its state with the first tab or page', async () => {
    await expect(applicationStore.state?.()).resolves.toHaveLength(4);
  });
});
