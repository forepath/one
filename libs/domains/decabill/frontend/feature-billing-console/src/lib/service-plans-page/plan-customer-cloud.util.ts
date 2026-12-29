import type {
  CreateServicePlanDto,
  ServicePlanResponse,
  UpdateServicePlanDto,
} from '@forepath/decabill/frontend/data-access-billing-console';

import {
  catalogPricesPayload,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';

type CustomerCloudPlanFields = Pick<
  CreateServicePlanDto,
  | 'customerCloudAccountMode'
  | 'customerDnsAccountMode'
  | 'customerCloudPricingMode'
  | 'customerCloudBasePrice'
  | 'customerCloudMarginPercent'
  | 'customerCloudMarginFixed'
  | 'customerCloudPrices'
>;

function amount(value: string | number | null | undefined): string | null {
  const text = String(value ?? '').trim();

  return text ? text : null;
}

/**
 * Customer cloud fields of a plan save: the account mode (always prohibited without a service type) and the price
 * set. Amounts are sent as entered (base currency; the API derives EUR), empty amounts as null. Explicit prices in
 * other currencies only with custom pricing (standard pricing has no prices of its own).
 */
export function buildCustomerCloudPlanPayload(
  form: CreateServicePlanDto | UpdateServicePlanDto,
  isNone: boolean,
  priceRows: CatalogPriceRow[],
  baseCurrency: string,
): CustomerCloudPlanFields {
  const mode = isNone ? 'prohibited' : (form.customerCloudAccountMode ?? 'prohibited');
  const pricingMode = form.customerCloudPricingMode ?? 'standard';
  const custom = pricingMode === 'custom';

  return {
    customerCloudAccountMode: mode,
    customerDnsAccountMode: isNone ? 'prohibited' : (form.customerDnsAccountMode ?? 'prohibited'),
    customerCloudPricingMode: pricingMode,
    customerCloudBasePrice: custom ? amount(form.customerCloudBasePrice) : null,
    customerCloudMarginPercent: custom ? amount(form.customerCloudMarginPercent) : null,
    customerCloudMarginFixed: custom ? amount(form.customerCloudMarginFixed) : null,
    customerCloudPrices: custom ? catalogPricesPayload(priceRows, baseCurrency) : [],
  };
}

/** Edit form fields of a loaded plan (non-EUR plans: the amounts as entered in the base currency). */
export function customerCloudPlanFormFields(
  plan: ServicePlanResponse,
  enteredInBase: boolean,
): Pick<
  UpdateServicePlanDto,
  | 'customerCloudAccountMode'
  | 'customerDnsAccountMode'
  | 'customerCloudPricingMode'
  | 'customerCloudBasePrice'
  | 'customerCloudMarginPercent'
  | 'customerCloudMarginFixed'
> {
  return {
    customerCloudAccountMode: plan.customerCloudAccountMode ?? 'prohibited',
    customerDnsAccountMode: plan.customerDnsAccountMode ?? 'prohibited',
    customerCloudPricingMode: plan.customerCloudPricingMode ?? 'standard',
    customerCloudBasePrice:
      (enteredInBase
        ? (plan.customerCloudBaseCurrencyBasePrice ?? plan.customerCloudBasePrice)
        : plan.customerCloudBasePrice) ?? null,
    customerCloudMarginPercent: plan.customerCloudMarginPercent ?? null,
    customerCloudMarginFixed:
      (enteredInBase
        ? (plan.customerCloudBaseCurrencyMarginFixed ?? plan.customerCloudMarginFixed)
        : plan.customerCloudMarginFixed) ?? null,
  };
}

/** Customer cloud mode of a plan for the list (empty while prohibited). */
export function planCustomerCloudModeLabel(plan: Pick<ServicePlanResponse, 'customerCloudAccountMode'>): string {
  return accountModeLabel(plan.customerCloudAccountMode);
}

/** Own DNS account mode of a plan for the list (empty while prohibited). */
export function planCustomerDnsModeLabel(plan: Pick<ServicePlanResponse, 'customerDnsAccountMode'>): string {
  return accountModeLabel(plan.customerDnsAccountMode);
}

function accountModeLabel(mode: ServicePlanResponse['customerCloudAccountMode']): string {
  switch (mode) {
    case 'optional':
      return $localize`:@@featureServicePlans-customerCloudModeOptional:Optional`;
    case 'required':
      return $localize`:@@featureServicePlans-customerCloudModeRequired:Required`;
    default:
      return '';
  }
}
