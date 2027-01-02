import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

import { ANTIVIRUS_TAB_ID } from './constants/antivirus.constants';
import { ANTIVIRUS_SETTING_LABELS } from './labels/antivirus-settings.labels';
import { antivirusNotices } from './labels/antivirus.notices';

/** Virus scans of a server (ClamAV): a service tab with status, scans, quarantine and schedule. */
export default defineDecabillContributorUi({
  key: 'antivirus',
  displayName: () => $localize`:@@antivirus-name:Antivirus`,
  state: () => import('./constants/antivirus-state.constants').then(({ ANTIVIRUS_STATE }) => ANTIVIRUS_STATE),
  labels: { settings: ANTIVIRUS_SETTING_LABELS },
  notices: antivirusNotices,
  contributes: [
    serviceTabUi({
      id: ANTIVIRUS_TAB_ID,
      load: () =>
        import('./components/antivirus-tab/antivirus-tab.component').then(
          (component) => component.AntivirusTabComponent,
        ),
    }),
  ],
});
