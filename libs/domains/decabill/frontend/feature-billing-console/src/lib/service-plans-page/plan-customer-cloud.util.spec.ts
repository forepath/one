import type { ServicePlanResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  buildCustomerCloudPlanPayload,
  customerCloudPlanFormFields,
  planCustomerCloudModeLabel,
} from './plan-customer-cloud.util';

describe('plan customer cloud util', () => {
  it('sends prohibited for plans without a service type', () => {
    expect(buildCustomerCloudPlanPayload({ customerCloudAccountMode: 'required' } as never, true, [], 'EUR')).toEqual(
      expect.objectContaining({ customerCloudAccountMode: 'prohibited' }),
    );
  });

  it('sends standard pricing without amounts', () => {
    expect(
      buildCustomerCloudPlanPayload(
        { customerCloudAccountMode: 'optional', customerCloudBasePrice: '9' } as never,
        false,
        [{ currency: 'USD', amount: '10' }],
        'EUR',
      ),
    ).toEqual({
      customerCloudAccountMode: 'optional',
      customerDnsAccountMode: 'prohibited',
      customerCloudPricingMode: 'standard',
      customerCloudBasePrice: null,
      customerCloudMarginPercent: null,
      customerCloudMarginFixed: null,
      customerCloudPrices: [],
    });
  });

  it('sends custom amounts as entered (empty as null) and the currency prices', () => {
    expect(
      buildCustomerCloudPlanPayload(
        {
          customerCloudAccountMode: 'required',
          customerCloudPricingMode: 'custom',
          customerCloudBasePrice: ' 4.5 ',
          customerCloudMarginPercent: '',
          customerCloudMarginFixed: '1',
        } as never,
        false,
        [
          { currency: 'USD', amount: '6' },
          { currency: 'EUR', amount: '5' },
        ],
        'EUR',
      ),
    ).toEqual({
      customerCloudAccountMode: 'required',
      customerDnsAccountMode: 'prohibited',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '4.5',
      customerCloudMarginPercent: null,
      customerCloudMarginFixed: '1',
      customerCloudPrices: [{ currency: 'USD', amount: 6 }],
    });
  });

  it('maps a loaded plan to the edit form (base currency amounts as entered)', () => {
    const plan = {
      customerCloudAccountMode: 'optional',
      customerDnsAccountMode: 'prohibited',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '4.2000',
      customerCloudBaseCurrencyBasePrice: '5.00',
      customerCloudMarginPercent: '10',
      customerCloudMarginFixed: '1.0000',
      customerCloudBaseCurrencyMarginFixed: null,
    } as ServicePlanResponse;

    expect(customerCloudPlanFormFields(plan, true)).toEqual({
      customerCloudAccountMode: 'optional',
      customerDnsAccountMode: 'prohibited',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '5.00',
      customerCloudMarginPercent: '10',
      customerCloudMarginFixed: '1.0000',
    });
    expect(customerCloudPlanFormFields({} as ServicePlanResponse, false)).toEqual({
      customerCloudAccountMode: 'prohibited',
      customerDnsAccountMode: 'prohibited',
      customerCloudPricingMode: 'standard',
      customerCloudBasePrice: null,
      customerCloudMarginPercent: null,
      customerCloudMarginFixed: null,
    });
  });
});

describe('planCustomerCloudModeLabel', () => {
  it('labels plans that allow customer cloud accounts (prohibited stays empty)', () => {
    expect(planCustomerCloudModeLabel({ customerCloudAccountMode: 'optional' })).toBe('Optional');
    expect(planCustomerCloudModeLabel({ customerCloudAccountMode: 'required' })).toBe('Required');
    expect(planCustomerCloudModeLabel({ customerCloudAccountMode: 'prohibited' })).toBe('');
    expect(planCustomerCloudModeLabel({})).toBe('');
  });
});
