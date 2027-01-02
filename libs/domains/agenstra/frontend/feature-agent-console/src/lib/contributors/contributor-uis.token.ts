import { InjectionToken } from '@angular/core';
import type { AgenstraUi } from '@forepath/agenstra/frontend/util-contributor-host';

/** Console parts of the contributors, in the order in which the application lists them. */
export const CONTRIBUTOR_UIS = new InjectionToken<readonly AgenstraUi[]>('AGENSTRA_CONTRIBUTOR_UIS', {
  providedIn: 'root',
  factory: () => [],
});
