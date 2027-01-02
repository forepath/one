import { InjectionToken, type Type } from '@angular/core';

import type { AccountSelectComponent } from '../types/account-select.types';
import type { SupplierSelectComponent } from '../types/supplier-select.types';

/** The references of a customer on a document. Use these with their directives. */
export const REFERENCE_FIELDS = new InjectionToken<Type<unknown>>('DECABILL_REFERENCE_FIELDS');
/** The same fields with the signed order as a file, for accepting an offer. */
export const REFERENCE_ORDER_FIELDS = new InjectionToken<Type<unknown>>('DECABILL_REFERENCE_ORDER_FIELDS');
export const REFERENCE_SUMMARY = new InjectionToken<Type<unknown>>('DECABILL_REFERENCE_SUMMARY');
/** Field of the console in which staff choose a supplier. */
export const SUPPLIER_SELECT = new InjectionToken<SupplierSelectComponent>('DECABILL_SUPPLIER_SELECT');
/** Editor for prices in other currencies. */
export const CURRENCY_PRICES = new InjectionToken<Type<unknown>>('DECABILL_CURRENCY_PRICES');
/** Chart of the revenue with a customer or the spend at a supplier in the last twelve months. */
export const TURNOVER_CHART = new InjectionToken<Type<unknown>>('DECABILL_TURNOVER_CHART');
/** Field of the console in which staff choose the account of a new profile. */
export const ACCOUNT_SELECT = new InjectionToken<AccountSelectComponent>('DECABILL_ACCOUNT_SELECT');
/** Dialog in which people edit their own customer profile. */
export const OWN_PROFILE_DIALOG = new InjectionToken<Type<unknown>>('DECABILL_OWN_PROFILE_DIALOG');
