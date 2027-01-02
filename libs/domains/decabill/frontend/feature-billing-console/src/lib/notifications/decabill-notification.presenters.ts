import { type EnvironmentProviders, inject } from '@angular/core';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import {
  type NotificationPresenterSet,
  provideRouteNotificationPresenters,
} from '@forepath/shared/frontend/feature-notification-center';

import { collectContributorNotificationPresenters } from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';

import { accountingPresenters } from './accounting/accounting.presenters';
import { addonsPresenters } from './addons/addons.presenters';
import { cloudAccountsPresenters } from './cloud-accounts/cloud-accounts.presenters';
import type { DecabillNotificationContext } from './decabill-notification.types';
import { dnsPresenters } from './dns/dns.presenters';
import { documentsPresenters } from './documents/documents.presenters';
import { invoicesPresenters } from './invoices/invoices.presenters';
import { createDecabillNotificationContext, createNotificationLinks } from './notification-links.utils';
import { offersPresenters } from './offers/offers.presenters';
import { paymentsPresenters } from './payments/payments.presenters';
import { platformPresenters } from './platform/platform.presenters';
import { serversPresenters } from './servers/servers.presenters';
import { spoolerPresenters } from './spooler/spooler.presenters';
import { subscriptionsPresenters } from './subscriptions/subscriptions.presenters';

/** Words and links of all live notices, until each area registers its own. Nothing replaces the general
 * notices of add-ons. */
export function decabillNotificationPresenters(
  context: DecabillNotificationContext,
  modules: readonly ContributorUiModule[],
): NotificationPresenterSet {
  const contributed = collectContributorNotificationPresenters(modules, context);
  const links = createNotificationLinks(context);

  return {
    types: {
      ...accountingPresenters(),
      ...cloudAccountsPresenters(links),
      ...dnsPresenters(links),
      ...documentsPresenters(links),
      ...invoicesPresenters(links),
      ...offersPresenters(links),
      ...paymentsPresenters(links),
      ...platformPresenters(),
      ...serversPresenters(links),
      ...spoolerPresenters(),
      ...subscriptionsPresenters(links),
      ...contributed.types,
      ...addonsPresenters(links, contributed),
    },
    sources: contributed.sources,
  };
}

/**
 * Registers the Decabill presenters from the lazily loaded console routes. Links follow the viewer: admins and
 * managers open administration pages, customers their own pages.
 */
export function provideDecabillNotificationPresenters(): EnvironmentProviders {
  return provideRouteNotificationPresenters(() => {
    const modules = inject(CONTRIBUTOR_UI_MODULES);
    let staff = false;

    // App-lifetime subscription (the console routes are never destroyed while signed in).
    inject(AuthenticationFacade).canAccessBillingAdministration$.subscribe((value) => (staff = value));

    return decabillNotificationPresenters(
      createDecabillNotificationContext(() => staff),
      modules,
    );
  });
}
