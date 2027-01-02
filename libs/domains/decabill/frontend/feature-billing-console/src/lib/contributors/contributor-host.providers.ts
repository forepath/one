import type { Provider } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import {
  CODE_EDITOR,
  type CodeEditorLoader,
  CONSOLE_CAPABILITIES,
  CONTRIBUTOR_OFFERS,
  CUSTOMER_SELECT,
  PAGE_TABS,
  type PageTabsApi,
  COUNTRIES,
  SECOND_FACTOR,
} from '@forepath/decabill/frontend/util-contributor-host';
import { ClipboardService, NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { API_URL, CLIPBOARD, ContributorInjectorsService, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_COUNTRY_OPTIONS } from '../billing-country-options';

import { ConsoleCapabilitiesService } from './console-capabilities.service';
import { ContributorOffersService } from './contributor-offers.service';
import { ContributorPageTabComponent } from './contributor-page-tab/contributor-page-tab.component';
import { CONTRIBUTOR_SECOND_FACTOR } from './contributor-second-factor';
import { CONTRIBUTOR_PAGE_TABS, type ContributorPageTab } from './contributor-ui.types';

const loadCodeEditor: CodeEditorLoader = () =>
  import('../monaco-editor-wrapper/monaco-editor-wrapper.component').then((m) => m.MonacoEditorWrapperComponent);
const pageTabs = (tabs: Record<string, readonly ContributorPageTab[]>): PageTabsApi => ({
  list: (pageId) => tabs[pageId] ?? [],
  view: ContributorPageTabComponent,
});

/** Everything that contributor libraries may use from this console. */
export const CONTRIBUTOR_HOST_PROVIDERS: readonly Provider[] = [
  ContributorInjectorsService,
  { provide: API_URL, useFactory: ({ billing }: Environment) => billing.urls.restApi, deps: [ENVIRONMENT] },
  { provide: NOTIFY, useExisting: NotifyService },
  { provide: CLIPBOARD, useExisting: ClipboardService },
  { provide: CUSTOMER_SELECT, useValue: BillingAdminUserSelectComponent },
  { provide: COUNTRIES, useValue: BILLING_COUNTRY_OPTIONS },
  { provide: SECOND_FACTOR, useValue: CONTRIBUTOR_SECOND_FACTOR },
  ConsoleCapabilitiesService,
  { provide: CONSOLE_CAPABILITIES, useExisting: ConsoleCapabilitiesService },
  { provide: CODE_EDITOR, useValue: loadCodeEditor },
  { provide: PAGE_TABS, useFactory: pageTabs, deps: [CONTRIBUTOR_PAGE_TABS] },
  ContributorOffersService,
  { provide: CONTRIBUTOR_OFFERS, useExisting: ContributorOffersService },
];
