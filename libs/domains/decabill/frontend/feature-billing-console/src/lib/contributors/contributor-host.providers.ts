import type { Provider } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import {
  ACCOUNT_SELECT,
  CONSOLE_CAPABILITIES,
  CURRENCY_PRICES,
  TURNOVER_CHART,
  CONSOLE_FRAME_HOST,
  CUSTOMER_SELECT,
  QUICK_SEARCH_HOST,
  CODE_EDITOR,
  type CodeEditorLoader,
  CONTRIBUTOR_OFFERS,
  HAS_ACCOUNT_PASSWORD,
  PAGE_TABS,
  type PageTabsApi,
  COUNTRIES,
  LINK_TARGET_SEARCH,
  SECOND_FACTOR,
} from '@forepath/decabill/frontend/util-contributor-host';
import { IDENTITY_AUTH_ENVIRONMENT, type IdentityAuthEnvironment } from '@forepath/identity/frontend';
import { ClipboardService, NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { API_URL, CLIPBOARD, ContributorInjectorsService, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_COUNTRY_OPTIONS } from '../billing-country-options';
import { TurnoverChartComponent } from '../profile-detail/turnover-chart/turnover-chart.component';
import { ServiceChartLinesService } from '../service-detail-page/chart-lines/service-chart-lines.service';
import { CatalogCurrencyPricesComponent } from '../shared/catalog-currency-prices/catalog-currency-prices.component';

import { ConsoleCapabilitiesService } from './console-capabilities.service';
import { ConsoleFrameHostService } from './console-frame-host.service';
import { ContributorOffersService } from './contributor-offers.service';
import { ContributorPageTabComponent } from './contributor-page-tab/contributor-page-tab.component';
import { CONTRIBUTOR_SECOND_FACTOR } from './contributor-second-factor';
import { CONTRIBUTOR_PAGE_TABS, type ContributorPageTab } from './contributor-ui.types';
import { LinkTargetSearchService } from './link-target-search.service';
import { QuickSearchHostService } from './quick-search-host.service';

const loadCodeEditor: CodeEditorLoader = () =>
  import('../monaco-editor-wrapper/monaco-editor-wrapper.component').then((m) => m.MonacoEditorWrapperComponent);
const pageTabs = (tabs: Record<string, readonly ContributorPageTab[]>): PageTabsApi => ({
  list: (pageId) => tabs[pageId] ?? [],
  view: ContributorPageTabComponent,
});

/** Everything that contributor libraries may use from this console. */
export const CONTRIBUTOR_HOST_PROVIDERS: readonly Provider[] = [
  ContributorInjectorsService,
  ServiceChartLinesService,
  { provide: API_URL, useFactory: ({ billing }: Environment) => billing.urls.restApi, deps: [ENVIRONMENT] },
  { provide: NOTIFY, useExisting: NotifyService },
  { provide: CLIPBOARD, useExisting: ClipboardService },
  { provide: CUSTOMER_SELECT, useValue: BillingAdminUserSelectComponent },
  { provide: ACCOUNT_SELECT, useValue: BillingAdminUserSelectComponent },
  { provide: LINK_TARGET_SEARCH, useExisting: LinkTargetSearchService },
  { provide: CURRENCY_PRICES, useValue: CatalogCurrencyPricesComponent },
  { provide: TURNOVER_CHART, useValue: TurnoverChartComponent },
  { provide: COUNTRIES, useValue: BILLING_COUNTRY_OPTIONS },
  {
    provide: HAS_ACCOUNT_PASSWORD,
    useFactory: ({ authentication }: IdentityAuthEnvironment) => authentication.type === 'users',
    deps: [IDENTITY_AUTH_ENVIRONMENT],
  },
  { provide: SECOND_FACTOR, useValue: CONTRIBUTOR_SECOND_FACTOR },
  ConsoleCapabilitiesService,
  { provide: CONSOLE_CAPABILITIES, useExisting: ConsoleCapabilitiesService },
  ConsoleFrameHostService,
  { provide: CONSOLE_FRAME_HOST, useExisting: ConsoleFrameHostService },
  QuickSearchHostService,
  { provide: QUICK_SEARCH_HOST, useExisting: QuickSearchHostService },
  { provide: CODE_EDITOR, useValue: loadCodeEditor },
  { provide: PAGE_TABS, useFactory: pageTabs, deps: [CONTRIBUTOR_PAGE_TABS] },
  ContributorOffersService,
  { provide: CONTRIBUTOR_OFFERS, useExisting: ContributorOffersService },
];
