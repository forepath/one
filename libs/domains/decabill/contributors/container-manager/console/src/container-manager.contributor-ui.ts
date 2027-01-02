import {
  CONTAINER_MANAGER_CONSOLE,
  CONTAINER_MANAGER_MODULE_KEY,
  CONTAINER_SWARMS_PAGE_ID,
  SWARM_VOLUMES_DIALOG,
} from '@decabill/container-manager-api';
import {
  defineDecabillContributorUi,
  offeredDialogUi,
  offeredServiceUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorPageRoute } from '@forepath/shared/frontend/util-contributor-ui';

import {
  CONTAINER_MANAGER_TAB_ID,
  CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY,
} from './constants/container-manager.constants';
import { CONTAINER_MANAGER_SETTING_LABELS } from './labels/container-manager-settings.labels';
import { containerManagerNotices } from './labels/container-manager.notices';
import { containerManagerQuickSearch } from './labels/container-manager.quick-search';

/** The same pages for both areas, told apart by route data. */
function swarmsPage(area: ContributorPageRoute['area'], title: () => string): ContributorPageRoute {
  const data = area === 'admin' ? { [CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY]: true } : {};

  return {
    id: CONTAINER_SWARMS_PAGE_ID,
    area,
    label: () => $localize`:@@container-manager-swarm-pageTitle:Swarms`,
    title,
    load: async () => {
      const [{ SwarmsPageComponent }, { SwarmDetailPageComponent }] = await Promise.all([
        import('./pages/swarms-page/swarms-page.component'),
        import('./pages/swarm-detail-page/swarm-detail-page.component'),
      ]);

      return [
        { path: '', component: SwarmsPageComponent, data },
        { path: ':swarmId', component: SwarmDetailPageComponent, data },
      ];
    },
  };
}

/** Docker on the servers: a service tab with all resources, and pages for the swarms across several servers. */
export default defineDecabillContributorUi({
  key: CONTAINER_MANAGER_MODULE_KEY,
  displayName: () => $localize`:@@container-manager-notice-source:Containers`,
  state: () =>
    import('./constants/container-manager-state.constants').then(
      ({ CONTAINER_MANAGER_STATE }) => CONTAINER_MANAGER_STATE,
    ),
  labels: { settings: CONTAINER_MANAGER_SETTING_LABELS },
  notices: containerManagerNotices,
  quickSearch: containerManagerQuickSearch,
  routes: [
    swarmsPage('customer', () => $localize`:@@container-manager-swarm-navTitle:Docker swarms across your servers`),
    swarmsPage(
      'admin',
      () => $localize`:@@container-manager-swarm-navAdminTitle:Docker swarms of all customers (Containers)`,
    ),
  ],
  contributes: [
    serviceTabUi({
      id: CONTAINER_MANAGER_TAB_ID,
      label: () => $localize`:@@container-manager-notice-source:Containers`,
      load: () =>
        import('./components/container-manager-tab/container-manager-tab.component').then(
          (component) => component.ContainerManagerTabComponent,
        ),
    }),
    offeredServiceUi(CONTAINER_MANAGER_CONSOLE, () =>
      import('./services/container-manager-console.service').then((service) => service.ContainerManagerConsoleService),
    ),
    offeredDialogUi(SWARM_VOLUMES_DIALOG, () =>
      import('./components/swarm-volumes-dialog/swarm-volumes-dialog.component').then(
        (component) => component.SwarmVolumesDialogComponent,
      ),
    ),
  ],
});
