import type { Provider } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { ClipboardService, NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { API_URL, CLIPBOARD, ContributorInjectorsService, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';

/** Everything that contributor libraries may use from this console. */
export const CONTRIBUTOR_HOST_PROVIDERS: readonly Provider[] = [
  ContributorInjectorsService,
  { provide: API_URL, useFactory: ({ billing }: Environment) => billing.urls.restApi, deps: [ENVIRONMENT] },
  { provide: NOTIFY, useExisting: NotifyService },
  { provide: CLIPBOARD, useExisting: ClipboardService },
  { provide: CUSTOMER_SELECT, useValue: BillingAdminUserSelectComponent },
];
