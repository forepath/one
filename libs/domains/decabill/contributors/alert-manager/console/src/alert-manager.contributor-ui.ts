import {
  customerTaskUi,
  defineDecabillContributorUi,
  serviceChartLinesUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorPageRoute } from '@forepath/shared/frontend/util-contributor-ui';

import {
  ALERT_CHANNELS_PAGE_ID,
  ALERT_MANAGER_KEY,
  ALERT_PRESETS_PAGE_ID,
  ALERTS_ADMIN_ROUTE_DATA_KEY,
  ALERTS_TAB_ID,
} from './constants/alert-manager.constants';
import { ALERT_SETTING_LABELS } from './labels/alert-manager-settings.labels';
import { alertNotices } from './labels/alert-manager.notices';
import { alertQuickSearch } from './labels/alert-manager.quick-search';
import { alertTaskPresenters } from './labels/alert-manager.tasks';

const admin = { data: { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true } };
const alertsName = (): string => $localize`:@@alert-manager-displayName:Alerts`;
/** The same page for both areas, told apart by route data. */
const loadChannelsPage =
  (options = {}): ContributorPageRoute['load'] =>
  async () => {
    const { AlertChannelsPageComponent } = await import('./pages/alert-channels-page/alert-channels-page.component');

    return [{ path: '', component: AlertChannelsPageComponent, ...options }];
  };
const loadPresetsPage =
  (options = {}): ContributorPageRoute['load'] =>
  async () => {
    const { AlertPresetsPageComponent } = await import('./pages/alert-presets-page/alert-presets-page.component');

    return [{ path: '', component: AlertPresetsPageComponent, ...options }];
  };

/** Alerts: a tab of the service, pages with channels (and the history of all services) and presets. */
export default defineDecabillContributorUi({
  key: ALERT_MANAGER_KEY,
  displayName: alertsName,
  state: () =>
    import('./constants/alert-manager-state.constants').then(({ ALERT_MANAGER_STATE }) => ALERT_MANAGER_STATE),
  labels: { settings: ALERT_SETTING_LABELS },
  notices: alertNotices,
  quickSearch: alertQuickSearch,
  routes: [
    {
      id: ALERT_CHANNELS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@alert-manager-navChannels:Alert channels`,
      title: () => $localize`:@@alert-manager-navChannelsTitle:Where alerts are sent, and their history`,
      load: loadChannelsPage(),
    },
    {
      id: ALERT_CHANNELS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@alert-manager-navChannels:Alert channels`,
      title: () => $localize`:@@alert-manager-navAdminChannelsTitle:Alert channels and history of all customers`,
      load: loadChannelsPage(admin),
    },
    {
      id: ALERT_PRESETS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@alert-manager-navPresets:Alert presets`,
      title: () => $localize`:@@alert-manager-navPresetsTitle:Sets of alerts for several services`,
      load: loadPresetsPage(),
    },
    {
      id: ALERT_PRESETS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@alert-manager-navPresets:Alert presets`,
      title: () =>
        $localize`:@@alert-manager-navAdminPresetsTitle:Alert presets of customers, and presets for everyone`,
      load: loadPresetsPage(admin),
    },
  ],
  contributes: [
    serviceTabUi({
      id: ALERTS_TAB_ID,
      label: alertsName,
      load: () =>
        import('./components/alerts-tab/alerts-tab.component').then(({ AlertsTabComponent }) => AlertsTabComponent),
    }),
    serviceChartLinesUi({
      load: () =>
        import('./services/alert-chart-lines.service').then(({ AlertChartLinesService }) => AlertChartLinesService),
    }),
    customerTaskUi(() => alertTaskPresenters()),
  ],
});
