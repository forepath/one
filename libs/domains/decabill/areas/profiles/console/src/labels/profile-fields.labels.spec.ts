import { toProfileConflictRow } from './profile-fields.labels';

describe('toProfileConflictRow', () => {
  const show = (field: string, value: unknown) =>
    toProfileConflictRow({ field, mine: value, current: value, isMine: true }).mine;

  it('names the field', () => {
    expect(toProfileConflictRow({ field: 'city', mine: 'Bonn', current: '', isMine: false })).toEqual({
      field: 'city',
      label: 'City',
      mine: 'Bonn',
      current: '-',
      isMine: false,
    });
  });

  it('shows every kind of value as text', () => {
    expect(show('orderReferenceRequired', true)).toBe('Yes');
    expect(show('orderReferenceRequired', false)).toBe('No');
    expect(show('language', null)).toBe('Default');
    expect(show('customerType', 'business')).toBe('Business');
    expect(show('preferredDeliveryChannel', 'email')).toBe('Email');
    expect(show('notificationRoute', { email: 'a@example.com', cc: ['b@example.com'] })).toBe(
      'a@example.com, b@example.com',
    );
    expect(show('routing', { invoices: { email: 'a@example.com', cc: [] }, offers: { email: '', cc: [] } })).toBe(
      'a@example.com',
    );
    expect(show('ratePrices', [{ currency: 'CHF', amount: '40' }])).toBe('40 CHF');
  });
});
