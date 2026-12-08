import { sameDestination } from './shipment-address.utils';

describe('sameDestination', () => {
  const address = {
    recipientName: 'Jane Doe',
    company: null,
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
    phone: '+49 30 1',
  };

  it('ignores case, spacing and the phone number', () => {
    expect(
      sameDestination(address, { ...address, recipientName: ' jane  DOE ', city: 'BERLIN', phone: '+49 30 2' }),
    ).toBe(true);
    expect(sameDestination(address, { ...address, company: '' })).toBe(true);
  });

  it('differs on recipient or any address field', () => {
    expect(sameDestination(address, { ...address, recipientName: 'John Doe' })).toBe(false);
    expect(sameDestination(address, { ...address, addressLine2: 'Floor 2' })).toBe(false);
    expect(sameDestination(address, { ...address, postalCode: '10117' })).toBe(false);
    expect(sameDestination(address, null)).toBe(false);
  });
});
