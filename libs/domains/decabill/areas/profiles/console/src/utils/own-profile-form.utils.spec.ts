import type { CustomerProfileResponse } from '@decabill/profiles-api';

import { toOwnProfileForm, toOwnProfileValues } from './own-profile-form.utils';

describe('form of the own profile', () => {
  it('starts as a consumer without a profile', () => {
    expect(toOwnProfileForm(null)).toMatchObject({ customerType: 'consumer', country: '' });
  });

  it('compares what the person can change, with the currency', () => {
    const profile = { id: 'p1', city: 'Bonn', effectiveCurrency: 'CHF' } as CustomerProfileResponse;

    expect(toOwnProfileValues(profile)).toMatchObject({ city: 'Bonn', billingCurrency: 'CHF' });
    expect(toOwnProfileValues(profile)).not.toHaveProperty('id');
  });
});
