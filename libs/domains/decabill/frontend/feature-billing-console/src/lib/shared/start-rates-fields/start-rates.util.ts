import type { StartRatesInput, StartRatesResponse } from '@forepath/decabill/frontend/data-access-billing-console';
import { DEFAULT_CURRENCY } from '@forepath/shared/shared/util-currency';

import {
  catalogPriceRows,
  catalogPricesPayload,
  type CatalogPriceRow,
} from '../catalog-currency-prices/catalog-currency-prices.component';

/** Setup fee and first price of one price set, as typed in the base currency. */
export interface StartRateForm {
  setupFee: string;
  firstBasePrice: string;
  setupFeePrices: CatalogPriceRow[];
  firstPrices: CatalogPriceRow[];
}

/** Start rates of a plan or add-on: standard prices and the prices for own cloud accounts. */
export interface StartRatesForm {
  standard: StartRateForm;
  customerCloud: StartRateForm;
}

const emptyRate = (): StartRateForm => ({ setupFee: '', firstBasePrice: '', setupFeePrices: [], firstPrices: [] });

export function emptyStartRatesForm(): StartRatesForm {
  return { standard: emptyRate(), customerCloud: emptyRate() };
}

/** Editor values of a loaded item; other base currencies than EUR show the amounts as they were entered. */
export function startRatesForm(rates: StartRatesResponse | null | undefined, baseCurrency: string): StartRatesForm {
  if (!rates) return emptyStartRatesForm();

  const entered = (eur: string | null | undefined, base: string | null | undefined): string =>
    String((baseCurrency === DEFAULT_CURRENCY ? eur : (base ?? eur)) ?? '');

  return {
    standard: {
      setupFee: entered(rates.setupFee, rates.baseCurrencySetupFee),
      firstBasePrice: entered(rates.firstBasePrice, rates.baseCurrencyFirstBasePrice),
      setupFeePrices: catalogPriceRows(rates.setupFeePrices),
      firstPrices: catalogPriceRows(rates.firstPrices),
    },
    customerCloud: {
      setupFee: entered(rates.customerCloudSetupFee, rates.customerCloudBaseCurrencySetupFee),
      firstBasePrice: entered(rates.customerCloudFirstBasePrice, rates.customerCloudBaseCurrencyFirstBasePrice),
      setupFeePrices: catalogPriceRows(rates.customerCloudSetupFeePrices),
      firstPrices: catalogPriceRows(rates.customerCloudFirstPrices),
    },
  };
}

/** Save payload: empty amounts are removed, one-time items have a single price and none of these. */
export function startRatesPayload(
  form: StartRatesForm,
  baseCurrency: string,
  options: { recurring: boolean; customPricing: boolean },
): StartRatesInput {
  const standard = options.recurring ? form.standard : emptyRate();
  const customerCloud = options.recurring && options.customPricing ? form.customerCloud : emptyRate();
  const amount = (value: string): string | null => value.trim().replace(',', '.') || null;
  const prices = (value: string, rows: CatalogPriceRow[]) =>
    value.trim() ? catalogPricesPayload(rows, baseCurrency) : [];

  return {
    setupFee: amount(standard.setupFee),
    firstBasePrice: amount(standard.firstBasePrice),
    setupFeePrices: prices(standard.setupFee, standard.setupFeePrices),
    firstPrices: prices(standard.firstBasePrice, standard.firstPrices),
    customerCloudSetupFee: amount(customerCloud.setupFee),
    customerCloudFirstBasePrice: amount(customerCloud.firstBasePrice),
    customerCloudSetupFeePrices: prices(customerCloud.setupFee, customerCloud.setupFeePrices),
    customerCloudFirstPrices: prices(customerCloud.firstBasePrice, customerCloud.firstPrices),
  };
}
