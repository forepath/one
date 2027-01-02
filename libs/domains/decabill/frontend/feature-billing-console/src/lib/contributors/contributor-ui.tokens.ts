import { InjectionToken } from '@angular/core';

import type { ContributorUiModule } from './contributor-ui.types';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from './first-party-contributor-ui.modules';

/** Console parts of all contributors: those in this library and the ones that the application adds. */
export const CONTRIBUTOR_UI_MODULES = new InjectionToken<readonly ContributorUiModule[]>('CONTRIBUTOR_UI_MODULES', {
  providedIn: 'root',
  factory: () => FIRST_PARTY_CONTRIBUTOR_UI_MODULES,
});
