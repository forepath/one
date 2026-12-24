import type {
  AddonResponse,
  CreateAddonDto,
  CustomerCloudPricingMode,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DEFAULT_CURRENCY } from '@forepath/shared/shared/util-currency';

import {
  catalogPricesPayload,
  catalogPriceRows,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';

/** Customer cloud price set of the add-on form. */
export interface AddonCustomerCloudForm {
  customerCloudPricingMode: CustomerCloudPricingMode;
  /** Custom price as entered (addon base currency). */
  customerCloudBasePrice: string;
  customerCloudPrices: CatalogPriceRow[];
}

export function emptyAddonCustomerCloudForm(): AddonCustomerCloudForm {
  return { customerCloudPricingMode: 'standard', customerCloudBasePrice: '', customerCloudPrices: [] };
}

/** Form fields of a loaded add-on (non-EUR base currency: the custom price as entered). */
export function addonCustomerCloudFormFields(detail: AddonResponse, baseCurrency: string): AddonCustomerCloudForm {
  const entered =
    baseCurrency !== DEFAULT_CURRENCY
      ? (detail.customerCloudBaseCurrencyBasePrice ?? detail.customerCloudBasePrice)
      : detail.customerCloudBasePrice;

  return {
    customerCloudPricingMode: detail.customerCloudPricingMode ?? 'standard',
    customerCloudBasePrice: entered ?? '',
    customerCloudPrices: catalogPriceRows(detail.customerCloudPrices),
  };
}

/**
 * Customer cloud fields of an add-on save: standard pricing sends no amounts (the standard price applies on customer
 * cloud subscriptions); custom pricing sends the entered base price and its prices in other currencies.
 */
export function addonCustomerCloudPayload(
  form: AddonCustomerCloudForm,
  baseCurrency: string,
): Pick<CreateAddonDto, 'customerCloudPricingMode' | 'customerCloudBasePrice' | 'customerCloudPrices'> {
  const custom = form.customerCloudPricingMode === 'custom';
  const price = form.customerCloudBasePrice.trim();

  return {
    customerCloudPricingMode: form.customerCloudPricingMode,
    customerCloudBasePrice: custom && price ? price : null,
    customerCloudPrices: custom ? catalogPricesPayload(form.customerCloudPrices, baseCurrency) : [],
  };
}
