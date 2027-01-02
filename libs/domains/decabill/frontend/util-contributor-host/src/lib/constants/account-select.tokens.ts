import { InjectionToken, type Type } from '@angular/core';

/** Field of the console in which staff choose an account by its role. Use it with the directive. */
export const ACCOUNT_SELECT = new InjectionToken<Type<unknown>>('DECABILL_ACCOUNT_SELECT');
