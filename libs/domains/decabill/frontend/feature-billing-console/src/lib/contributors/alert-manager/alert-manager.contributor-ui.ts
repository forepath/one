import type { ContributorUiModule } from '../contributor-ui.types';

import { AlertChannelsPageComponent } from './alert-channels-page/alert-channels-page.component';
import { ALERT_SETTING_LABELS } from './alert-manager-settings-labels';
import {
  ALERT_CHANNELS_PAGE_ID,
  ALERT_PRESETS_PAGE_ID,
  ALERTS_ADMIN_ROUTE_DATA_KEY,
  ALERTS_TAB_ID,
} from './alert-manager.constants';
import { alertNotificationPresenters } from './alert-manager.notifications';
import { alertQuickSearchKinds } from './alert-manager.quick-search';
import { alertTaskPresenters } from './alert-manager.tasks';
import { AlertPresetsPageComponent } from './alert-presets-page/alert-presets-page.component';
import { AlertsTabComponent } from './alerts-tab/alerts-tab.component';

const admin = { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true };

/**
 * Console side of the Alerts add-on: the service tab "Alerts", the pages with channels (and the history of all
 * services) and presets for customers and admins, setting labels and notifications.
 */
export const alertManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: alertQuickSearchKinds,
  tabComponents: { [ALERTS_TAB_ID]: AlertsTabComponent },
  tabLabels: () => ({ [ALERTS_TAB_ID]: $localize`:@@decabillNotifications-sourceAlerts:Alerts` }),
  pages: {
    [ALERT_CHANNELS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureAlerts-navChannels:Alert channels`,
        title: $localize`:@@featureAlerts-navChannelsTitle:Where alerts are sent, and their history`,
        routes: [{ path: '', component: AlertChannelsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureAlerts-navChannels:Alert channels`,
        title: $localize`:@@featureAlerts-navAdminChannelsTitle:Alert channels and history of all customers`,
        routes: [{ path: '', component: AlertChannelsPageComponent, data: admin }],
      },
    ],
    [ALERT_PRESETS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureAlerts-navPresets:Alert presets`,
        title: $localize`:@@featureAlerts-navPresetsTitle:Sets of alerts for several services`,
        routes: [{ path: '', component: AlertPresetsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureAlerts-navPresets:Alert presets`,
        title: $localize`:@@featureAlerts-navAdminPresetsTitle:Alert presets of customers, and presets for everyone`,
        routes: [{ path: '', component: AlertPresetsPageComponent, data: admin }],
      },
    ],
  },
  settingLabels: ALERT_SETTING_LABELS,
  customerTaskPresenters: () => alertTaskPresenters($localize.locale ?? 'en'),
  notificationPresenters: alertNotificationPresenters,
  notificationSources: () => ({ 'alert-manager': $localize`:@@decabillNotifications-sourceAlerts:Alerts` }),
};
