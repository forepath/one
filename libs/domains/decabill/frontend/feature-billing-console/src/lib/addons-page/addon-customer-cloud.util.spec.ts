import type { AddonResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  addonCustomerCloudFormFields,
  addonCustomerCloudPayload,
  emptyAddonCustomerCloudForm,
} from './addon-customer-cloud.util';

describe('addon customer cloud util', () => {
  it('defaults to standard pricing without amounts', () => {
    expect(addonCustomerCloudPayload(emptyAddonCustomerCloudForm(), 'EUR')).toEqual({
      customerCloudPricingMode: 'standard',
      customerCloudBasePrice: null,
      customerCloudPrices: [],
    });
  });

  it('sends the custom price and its currency prices', () => {
    expect(
      addonCustomerCloudPayload(
        {
          customerCloudPricingMode: 'custom',
          customerCloudBasePrice: ' 2 ',
          customerCloudPrices: [{ currency: 'GBP', amount: '1.8' }],
        },
        'EUR',
      ),
    ).toEqual({
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '2',
      customerCloudPrices: [{ currency: 'GBP', amount: 1.8 }],
    });
  });

  it('loads the entered price of a non-EUR base currency', () => {
    const detail = {
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '1.8400',
      customerCloudBaseCurrencyBasePrice: '2.00',
      customerCloudPrices: [{ currency: 'USD', amount: 2.1 }],
    } as AddonResponse;

    expect(addonCustomerCloudFormFields(detail, 'CHF')).toEqual({
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '2.00',
      customerCloudPrices: [{ currency: 'USD', amount: '2.1' }],
    });
    expect(addonCustomerCloudFormFields(detail, 'EUR').customerCloudBasePrice).toBe('1.8400');
  });
});
