import type { ProviderToken } from '@angular/core';
import type { UiContribution } from '@forepath/shared/frontend/util-contributor-ui';
import type { ConsoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { contributorOfferUi } from '../constants/ui-contributions.constants';
import type { ContributorOfferUi, OfferedDialog } from '../types/contributor-offer.types';

/** Offers a service of the contributor's state to others. */
export function offeredServiceUi<T>(
  offer: ConsoleOffer<T>,
  service: () => Promise<ProviderToken<T>>,
): UiContribution<ContributorOfferUi> {
  return contributorOfferUi({ offer, service });
}

/** Offers a dialog to others. `decabillOfferedDialog` shows it. */
export function offeredDialogUi<Context>(
  offer: ConsoleOffer<Context>,
  dialog: () => Promise<OfferedDialog<Context>>,
): UiContribution<ContributorOfferUi> {
  return contributorOfferUi({ offer, dialog });
}
