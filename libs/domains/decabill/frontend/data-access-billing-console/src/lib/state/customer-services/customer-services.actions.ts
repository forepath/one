import { createAction, props } from '@ngrx/store';

import type { CustomerServiceList, CustomerServiceListQuery } from '../../types/customer-services.types';

export const loadCustomerServices = createAction(
  '[Customer Services] Load',
  props<{ query: CustomerServiceListQuery }>(),
);
/** Loads the current page again (server events, periodic state refresh). */
export const refreshCustomerServices = createAction('[Customer Services] Refresh');
export const loadCustomerServicesSuccess = createAction(
  '[Customer Services] Load Success',
  props<{ list: CustomerServiceList }>(),
);
export const loadCustomerServicesFailure = createAction('[Customer Services] Load Failure', props<{ error: string }>());
/** Signed out: no services until the next load. */
export const clearCustomerServices = createAction('[Customer Services] Clear');
