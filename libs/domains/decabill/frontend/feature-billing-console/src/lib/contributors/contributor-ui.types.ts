import type { InputSignal, Type, ViewContainerRef } from '@angular/core';
import type { Route } from '@angular/router';
import type { ServiceKind, ServicePlanResponse } from '@forepath/decabill/frontend/data-access-billing-console';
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

/**
 * Page of an add-on navigation entry (`BillingAddonModule.navigationEntries` in the backend), keyed by entry id. The
 * host mounts `routes` below `/addons/<id>` (customer) or `/administration/extensions/<id>` (admin) behind `contributorPageGuard`,
 * and shows the sidebar entry only while `GET /contributor/navigation` lists the id for the user.
 */
export interface ContributorPage {
  area: 'customer' | 'admin';
  /** Child routes below the entry path (`path: ''` is the landing page). */
  routes: Route[];
  /** Localized sidebar label (falls back to the backend label). */
  label?: string;
  /** Localized tooltip and page title (falls back to the label). */
  title?: string;
}

export interface ContributorNgrxRegistration {
  facades: Type<unknown>[];
  states: Array<{ name: string; reducer: ActionReducer<unknown> }>;
  effects: Record<string, unknown>;
}

/** Order fields of a plan line in an offer; `configChange` gets the whole requested configuration of the line. */
export type OfferPlanFieldsComponent = Type<{
  config: Record<string, unknown>;
  customerUserId: string;
  configChange: (config: Record<string, unknown>) => void;
}>;

/** What the order wizard gives its plan fields. A new object starts them over. */
export interface OrderPlanFieldsContext {
  plan: ServicePlanResponse;
  /** Stored configuration of an edited cart line (secrets stay masked: sent back, the stored value is kept). */
  config: Record<string, unknown> | null;
  /** Place for own dialogs: dialogs inside the wizard would disappear with it. */
  dialogHost: ViewContainerRef;
  /** Tells the wizard about an own dialog, so it steps aside while that is open. */
  dialogToggled: (open: boolean) => void;
  changed: (state: OrderPlanFieldsState) => void;
}

export interface OrderPlanFieldsState {
  /** The step is complete. */
  valid: boolean;
  requestedConfig: Record<string, unknown>;
  /** The part of the configuration the price depends on; null while there is nothing to price. */
  pricingConfig: Record<string, unknown> | null;
  /** Rows of the order summary. */
  summary: Array<{ label: string; value: string }>;
}

/** Step of the order wizard for plans that do not deliver a server: replaces its server and setup choices. */
export interface OrderPlanFields {
  component: Type<{ context: InputSignal<OrderPlanFieldsContext> }>;
  stepLabel: string;
}

export interface ContributorUiModule {
  /** Order wizard step of plans that do not deliver a server, by service kind. */
  orderPlanFields?: Partial<Record<ServiceKind, OrderPlanFields>>;
  /** Offer fields of plans that do not deliver a server, by service kind. */
  offerPlanFields?: Partial<Record<ServiceKind, OfferPlanFieldsComponent>>;
  tabComponents?: Record<string, ServiceDetailTabComponent>;
  /** Localized service tab names, keyed by tab id (without one the backend's label is shown). */
  tabLabels?: () => Record<string, string>;
  ngrx?: ContributorNgrxRegistration;
  /**
   * @deprecated Static routes, always registered. Use `pages` (keyed by a backend navigation entry id) for add-on
   * areas; kept for existing contributors.
   */
  routes?: { customer?: Route[]; admin?: Route[] };
  /**
   * @deprecated Static sidebar items, shown to everyone regardless of the user's add-ons. Use `pages` with a backend
   * navigation entry instead; kept for existing contributors.
   */
  navItems?: { customer?: ContributorNavItem[]; admin?: ContributorNavItem[] };
  /**
   * Pages of the module's navigation entries, keyed by entry id (like `tabComponents` by tab id). An entry id that the
   * module declares in both areas (customer and admin) carries one page per area.
   */
  pages?: Record<string, ContributorPage | readonly ContributorPage[]>;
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
