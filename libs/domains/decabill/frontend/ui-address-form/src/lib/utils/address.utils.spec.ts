import { POSTAL_CODE_FORMATS } from '../constants/postal-codes.constants';

import { expectedPostalCode, isAddressComplete } from './address.utils';

const ADDRESS = {
  addressLine1: 'Main Street 1',
  addressLine2: '',
  postalCode: '10115',
  city: 'Berlin',
  state: '',
  country: 'DE',
};

describe('address checks', () => {
  it('needs street, postal code, city and country', () => {
    expect(isAddressComplete(ADDRESS)).toBe(true);

    for (const field of ['addressLine1', 'postalCode', 'city', 'country']) {
      expect(isAddressComplete({ ...ADDRESS, [field]: ' ' })).toBe(false);
    }
  });

  it('compares the postal code with the country', () => {
    expect(expectedPostalCode(ADDRESS)).toBeNull();
    expect(expectedPostalCode({ country: 'de', postalCode: '1011' })).toBe('10115');
    expect(expectedPostalCode({ country: 'NL', postalCode: '1011ab' })).toBeNull();
    expect(expectedPostalCode({ country: 'GB', postalCode: '75001' })).toBe('SW1A 1AA');
  });

  it('stays quiet for empty codes and countries without a known format', () => {
    expect(expectedPostalCode({ country: 'DE', postalCode: ' ' })).toBeNull();
    expect(expectedPostalCode({ country: 'JP', postalCode: 'x' })).toBeNull();
  });

  it.each(Object.entries(POSTAL_CODE_FORMATS))('has a fitting example for %s', (_country, { pattern, example }) => {
    expect(example).toMatch(pattern);
  });
});
