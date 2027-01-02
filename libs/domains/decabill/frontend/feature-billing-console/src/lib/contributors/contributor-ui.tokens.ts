import { InjectionToken } from '@angular/core';

import type { ContributorUiModule } from './contributor-ui.types';

/** Console parts of all contributors: the application lists them. */
export const CONTRIBUTOR_UI_MODULES = new InjectionToken<readonly ContributorUiModule[]>('CONTRIBUTOR_UI_MODULES', {
  providedIn: 'root',
  factory: () => [],
});
