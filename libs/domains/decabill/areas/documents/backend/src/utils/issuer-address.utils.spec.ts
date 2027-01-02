import { issuerAddressLines } from './issuer-address.utils';

describe('issuerAddressLines', () => {
  it('leaves out empty lines and names the country in the language', () => {
    const issuer = { addressLine1: 'Weg 1', addressLine2: ' ', postalCode: '10115', city: 'Berlin', country: 'DE' };

    expect(issuerAddressLines(issuer as never, 'de')).toEqual(['Weg 1', '10115 Berlin', 'Deutschland']);
    expect(issuerAddressLines(issuer as never, 'en')).toEqual(['Weg 1', '10115 Berlin', 'Germany']);
  });
});
