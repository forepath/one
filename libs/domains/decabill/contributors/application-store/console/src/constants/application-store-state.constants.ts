import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';

import { ApplicationStoreService } from '../services/application-store.service';
import { AppCatalogFacade } from '../state/app-catalog/app-catalog.facade';
import { AppInstallationsFacade } from '../state/app-installations/app-installations.facade';
import { AppRepositoriesFacade } from '../state/app-repositories/app-repositories.facade';

/** Everything that the tabs and pages need, loaded with the first of them. */
export const APPLICATION_STORE_STATE: ContributorState = [
  ApplicationStoreService,
  AppCatalogFacade,
  AppInstallationsFacade,
  AppRepositoriesFacade,
];
