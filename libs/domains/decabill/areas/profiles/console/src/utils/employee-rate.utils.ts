import type { AdminEmployeeProfileDetail } from '@decabill/profiles-api';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';

import type { EmployeeRateForm } from '../types/profile-forms.types';
import type { EmployeeProfileDto } from '../types/profile-requests.types';

import { catalogPriceRows, catalogPricesPayload } from './currency-prices.utils';

export function emptyRateForm(): EmployeeRateForm {
  return { amount: '', currency: DEFAULT_CURRENCY, prices: [], hadRate: false };
}

export function toRateForm(profile: AdminEmployeeProfileDetail): EmployeeRateForm {
  const hadRate = profile.hourlyCostRateNet !== null && profile.hourlyCostRateNet !== undefined;

  return {
    amount: hadRate ? String(profile.hourlyCostRateNet) : '',
    currency: normalizeCurrency(profile.hourlyCostRateCurrency, DEFAULT_CURRENCY),
    prices: catalogPriceRows(profile.hourlyCostRatePrices),
    hadRate,
  };
}

/** Rate amount of the form as a number, or null when empty / not a number. */
function rateAmount(form: EmployeeRateForm): number | null {
  const text = String(form.amount ?? '')
    .trim()
    .replace(',', '.');

  if (text === '') return null;

  const amount = Number(text);

  return Number.isFinite(amount) ? amount : null;
}

/**
 * Rate fields of a create / update payload: amount + currency + other-currency rates when an amount is set, `null`
 * when the stored rate was cleared, nothing (keep) otherwise.
 */
export function employeeRatePayload(
  form: EmployeeRateForm,
): Pick<EmployeeProfileDto, 'hourlyCostRateNet' | 'hourlyCostRateCurrency' | 'hourlyCostRatePrices'> {
  const amount = rateAmount(form);

  if (amount === null) {
    return form.hadRate ? { hourlyCostRateNet: null } : {};
  }

  const currency = normalizeCurrency(form.currency, DEFAULT_CURRENCY);

  return {
    hourlyCostRateNet: amount,
    hourlyCostRateCurrency: currency,
    hourlyCostRatePrices: catalogPricesPayload(form.prices, currency),
  };
}
