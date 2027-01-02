import { CustomerType } from '@decabill/profiles-api';
import { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';

import { inferCustomerType, isProfileComplete, needsVatIdCheck, toVatIdColumns } from './profile-fields.utils';

describe('fields of profiles', () => {
  const complete = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };

  it('are complete with name, email and postal address', () => {
    expect(isProfileComplete(complete)).toBe(true);
    expect(isProfileComplete({ ...complete, city: ' ' })).toBe(false);
    expect(isProfileComplete({ ...complete, country: null })).toBe(false);
    expect(isProfileComplete(null)).toBe(false);
  });

  it.each([
    [{ customerType: CustomerType.CONSUMER, company: 'Acme' }, CustomerType.CONSUMER],
    [{ customerType: null, company: 'Acme' }, null],
    [{ company: 'Acme' }, CustomerType.BUSINESS],
    [{ company: ' ' }, CustomerType.CONSUMER],
  ])('%j is %s', (profile, expected) => {
    expect(inferCustomerType(profile)).toBe(expected);
  });

  it('need a check of the VAT id after a change of what it depends on', () => {
    const stored = { vatId: 'DE1', country: 'DE' };

    expect(needsVatIdCheck(stored, null, {})).toBe(true);
    expect(needsVatIdCheck(stored, { ...stored }, { vatId: 'DE1' })).toBe(false);
    expect(needsVatIdCheck(stored, { vatId: 'DE2', country: 'DE' }, { vatId: 'DE1' })).toBe(true);
    expect(needsVatIdCheck(stored, { vatId: 'DE2', country: 'DE' }, {})).toBe(false);
  });

  it('store the result of the check', () => {
    expect(
      toVatIdColumns({
        vatId: 'DE1',
        status: VatIdValidationStatus.VALID,
        source: VatIdValidationSource.ADMIN,
        validatedAt: null,
      }),
    ).toEqual({
      vatId: 'DE1',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
      vatIdValidationSource: VatIdValidationSource.ADMIN,
      vatIdValidatedAt: null,
    });
  });
});
