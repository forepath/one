import { InjectionToken } from '@angular/core';

import type { CustomerSelectComponent } from '../types/customer-select.types';

/** Field of the console in which staff choose a customer. */
export const CUSTOMER_SELECT = new InjectionToken<CustomerSelectComponent>('DECABILL_CUSTOMER_SELECT');
