import type { CustomerRecord } from '../types/profile-records.types';

import { buildPostalRecipient } from './postal-recipient.utils';

describe('buildPostalRecipient', () => {
  const profile = {
    company: 'Acme GmbH',
    firstName: 'Jane',
    lastName: 'Doe',
    addressLine1: 'Hauptstr. 1',
    addressLine2: 'Hinterhaus',
    postalCode: '10115',
    city: 'Berlin',
    country: 'de',
  } as CustomerRecord;

  it('builds company + contact, street lines and normalizes the country', () => {
    expect(buildPostalRecipient(profile)).toEqual({
      nameLines: ['Acme GmbH', 'Jane Doe'],
      streetLines: ['Hauptstr. 1', 'Hinterhaus'],
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
    });
  });

  it.each([
    ['no name', { company: '', firstName: '', lastName: '' }],
    ['no street', { addressLine1: ' ' }],
    ['no city', { city: undefined }],
    ['an invalid country', { country: 'Germany' }],
  ])('is null with %s', (_label, patch) => {
    expect(buildPostalRecipient({ ...profile, ...patch } as CustomerRecord)).toBeNull();
  });
});
