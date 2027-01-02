import { InjectionToken } from '@angular/core';

/** Guards of areas that keep nobody out, so that the quick search still finds their pages. Provide it with `multi`. */
export const QUICK_SEARCH_OPEN_GUARDS = new InjectionToken<readonly unknown[]>('DECABILL_QUICK_SEARCH_OPEN_GUARDS');
