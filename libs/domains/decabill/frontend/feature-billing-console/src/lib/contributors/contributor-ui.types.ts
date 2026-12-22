import type { Type } from '@angular/core';
import type { Route } from '@angular/router';
import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';
import type { ActionReducer } from '@ngrx/store';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../notifications/decabill-notification.types';

/** Component contract for any contributor-registered service-detail tab. */
export type ServiceDetailTabComponent = Type<{
  subscriptionId: string;
  itemId: string;
  adminMode: boolean;
}>;

export interface ContributorNavItem {
  activePaths: string[];
  /** Paths below an active path that belong to another item (e.g. Documents is not active on its Templates page). */
  inactivePaths?: string[];
  icon: string;
  label: string;
  navKey?: string;
  routerLink: string[];
  title: string;
}

export interface ContributorNgrxRegistration {
  facades: Type<unknown>[];
  states: Array<{ name: string; reducer: ActionReducer<unknown> }>;
  effects: Record<string, unknown>;
}

export interface ContributorUiModule {
  tabComponents?: Record<string, ServiceDetailTabComponent>;
  ngrx?: ContributorNgrxRegistration;
  routes?: { customer?: Route[]; admin?: Route[] };
  navItems?: { customer?: ContributorNavItem[]; admin?: ContributorNavItem[] };
  /** Localized labels of the settings the contributor declares (Administration → Settings), keyed by setting key. */
  settingLabels?: Record<string, SettingLabel>;
  /**
   * Live notification presenters of the contributor's event types (e.g. `antivirus_threat.detected`). Factories run
   * after the locale is loaded (`$localize` texts are translated).
   */
  notificationPresenters?: (context: DecabillNotificationContext) => DecabillNotificationPresenters;
  /** Presenters of the contributor's module notices (`addon.notice`), keyed by notice code (`antivirus.daemon_inactive`). */
  noticePresenters?: (context: DecabillNotificationContext) => DecabillNotificationPresenters;
  /** Display names of the contributor's notification sources (module keys), e.g. `{ antivirus: 'Antivirus' }`. */
  notificationSources?: () => Record<string, string>;
}
