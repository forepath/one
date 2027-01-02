/**
 * No preselected country (DB-10): the first list entry ("Afghanistan") was a misleading default.
 * Country selects show a "Select country" placeholder; {@link withOptionalCountry} drops the empty value.
 */
export const DEFAULT_BILLING_COUNTRY_CODE = '';

export { withOptionalCountry } from '@forepath/decabill/frontend/ui-address-form';
