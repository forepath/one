import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import { ANTIVIRUS_SETTING_LABELS } from './antivirus-settings-labels';
import { AntivirusTabComponent } from './antivirus-tab/antivirus-tab.component';
import { ANTIVIRUS_FEATURE_KEY, ANTIVIRUS_TAB_ID } from './antivirus.constants';
import {
  antivirusNoticePresenters,
  antivirusNotificationPresenters,
  antivirusNotificationSources,
} from './antivirus.notifications';
import {
  loadAntivirusOnEnter$,
  loadAntivirusOverview$,
  loadAntivirusQuarantine$,
  loadAntivirusScan$,
  loadAntivirusSectionOnSelect$,
  pollAntivirusRunningScan$,
  pollAntivirusWhileBusy$,
  reloadAntivirusAfterRequest$,
  runAntivirusRequest$,
} from './state/antivirus.effects';
import { AntivirusFacade } from './state/antivirus.facade';
import { antivirusReducer } from './state/antivirus.reducer';

/**
 * Console side of the Antivirus add-on (ClamAV): the service tab with status, scans, quarantine and schedule, its store
 * and the labels of its settings. Nothing outside this folder knows about the Antivirus.
 */
export const antivirusContributorUi: ContributorUiModule = {
  tabComponents: {
    [ANTIVIRUS_TAB_ID]: AntivirusTabComponent,
  },
  ngrx: {
    facades: [AntivirusFacade],
    states: [{ name: ANTIVIRUS_FEATURE_KEY, reducer: antivirusReducer as ActionReducer<unknown> }],
    effects: {
      loadAntivirusOnEnter$,
      loadAntivirusOverview$,
      loadAntivirusSectionOnSelect$,
      loadAntivirusScan$,
      loadAntivirusQuarantine$,
      pollAntivirusWhileBusy$,
      pollAntivirusRunningScan$,
      runAntivirusRequest$,
      reloadAntivirusAfterRequest$,
    },
  },
  settingLabels: ANTIVIRUS_SETTING_LABELS,
  notificationPresenters: antivirusNotificationPresenters,
  noticePresenters: antivirusNoticePresenters,
  notificationSources: antivirusNotificationSources,
  routes: {
    customer: [],
    admin: [],
  },
  navItems: {
    customer: [],
    admin: [],
  },
};
