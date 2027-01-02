import type { AdminEmployeeProfileDetail } from '@decabill/profiles-api';

import { emptyRateForm, employeeRatePayload, toRateForm } from './employee-rate.utils';

describe('internal hourly rate', () => {
  it('sends nothing without a rate and null when it was removed', () => {
    expect(employeeRatePayload(emptyRateForm())).toEqual({});
    expect(employeeRatePayload({ ...emptyRateForm(), hadRate: true })).toEqual({ hourlyCostRateNet: null });
  });

  it('takes a comma and leaves out the own currency from the other prices', () => {
    const prices = [
      { currency: 'USD', amount: '1' },
      { currency: 'EUR', amount: '40' },
    ];

    expect(employeeRatePayload({ amount: '42,5', currency: 'usd', prices, hadRate: false })).toEqual({
      hourlyCostRateNet: 42.5,
      hourlyCostRateCurrency: 'USD',
      hourlyCostRatePrices: [{ currency: 'EUR', amount: 40 }],
    });
  });

  it('shows what is stored', () => {
    expect(toRateForm({ hourlyCostRateNet: 50, hourlyCostRateCurrency: 'CHF' } as AdminEmployeeProfileDetail)).toEqual({
      amount: '50',
      currency: 'CHF',
      prices: [],
      hadRate: true,
    });
  });
});
