import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

import { UPDATE_MANAGER_TAB_ID } from './constants/update-manager.constants';
import { UPDATE_MANAGER_SETTING_LABELS } from './labels/update-manager-settings.labels';
import { updateManagerNotices } from './labels/update-manager.notices';

/** Updates of a server: a service tab with package managers, pending updates, automatic updates and tasks. */
export default defineDecabillContributorUi({
  key: 'update-manager',
  displayName: () => $localize`:@@update-manager-name:Updates`,
  state: () =>
    import('./constants/update-manager-state.constants').then(({ UPDATE_MANAGER_STATE }) => UPDATE_MANAGER_STATE),
  labels: { settings: UPDATE_MANAGER_SETTING_LABELS },
  notices: updateManagerNotices,
  contributes: [
    serviceTabUi({
      id: UPDATE_MANAGER_TAB_ID,
      load: () =>
        import('./components/update-manager-tab/update-manager-tab.component').then(
          (component) => component.UpdateManagerTabComponent,
        ),
    }),
  ],
});
