import { asList, isYes, numberInParentheses, refusal, toContact, toContacts, toDate, toDomain } from './dynadot.utils';

const owner = {
  type: 'organization' as const,
  organization: ' Acme ',
  firstName: 'Ada',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

describe('refusal', () => {
  it.each([
    [429, '', 'not_sent', 'rate_limited'],
    [503, '', 'unknown', 'unreachable'],
    [403, 'IP is not in the whitelist', 'refused', 'ip_not_allowed'],
    [401, '', 'refused', 'credentials_rejected'],
    [400, 'Insufficient funds', 'refused', 'insufficient_balance'],
    [400, 'Wrong auth code', 'refused', 'invalid_auth_code'],
    [400, 'Domain is not available', 'refused', 'unavailable'],
    [400, 'The year does not match', 'refused', 'already_renewed'],
    [400, 'Domain is locked', 'refused', 'locked'],
    [404, '', 'refused', 'not_found'],
    [400, 'Not in your account', 'refused', 'not_found'],
    [400, 'Bad phone', 'refused', 'invalid_contact'],
    [400, 'Something else', 'refused', 'rejected'],
  ])('turns %i "%s" into %s and %s', (status, message, outcome, code) => {
    expect(refusal(status, { message })).toMatchObject({ outcome, code });
  });

  it('reads the description, but never repeats it', () => {
    const error = refusal(400, { message: 'Error', data: { error: { description: 'Invalid address: Street 1' } } });

    expect(error.code).toBe('invalid_contact');
    expect(error.message).toBe('Dynadot: contact refused');
  });
});

describe('toDomain', () => {
  const future = Date.now() + 86_400_000;

  it.each([
    [{ status: 'active', expiration_date: future }, 'active'],
    [{ status: 'active', expiration_date: '1000' }, 'expired'],
    [{ status: 'Redemption Period', expiration_date: 1000 }, 'redemption'],
    [{ status: 'moved', expiration_date: future }, 'transferred_away'],
    [{}, 'active'],
  ])('maps %j to %s', (info, status) => {
    expect(toDomain({ domain_name: 'Example.COM', ...info })).toMatchObject({ name: 'example.com', status });
  });

  it('reads the switches', () => {
    expect(
      toDomain({
        domain_name: 'example.com',
        renew_option: 'auto-renew',
        locked: 'Yes',
        privacy: 'Partial Privacy',
        registrant_unverified: 'yes',
      }),
    ).toMatchObject({ autoRenew: true, locked: true, privacy: true, ownerVerificationPending: true, expiresAt: null });
    expect(toDomain({ domain_name: 'example.com', privacy: 'off' })).toMatchObject({
      autoRenew: false,
      locked: false,
      privacy: false,
      ownerVerificationPending: false,
    });
  });
});

describe('contacts', () => {
  it('splits the phone number and uses the city without a state', () => {
    expect(toContact(owner)).toEqual({
      organization: 'Acme',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      phone_cc: '49',
      phone_number: '30123456',
      address1: 'Street 1',
      city: 'Berlin',
      state: 'Berlin',
      zip: '10115',
      country: 'DE',
    });
    expect(toContact({ ...owner, organization: undefined, state: ' BE ' })).toMatchObject({
      organization: '',
      state: 'BE',
    });
  });

  it('uses the owner for every role without a contact of its own', () => {
    const contacts = toContacts({ owner, tech: { ...owner, firstName: 'Grace' } });

    expect(contacts).toEqual({
      registrant_contact: toContact(owner),
      admin_contact: toContact(owner),
      tech_contact: expect.objectContaining({ name: 'Grace Lovelace' }),
      billing_contact: toContact(owner),
    });
  });
});

describe('values', () => {
  it('reads lists', () => {
    expect(asList([1])).toEqual([1]);
    expect([undefined, null, {}, 'x'].map(asList)).toEqual([[], [], [], []]);
  });

  it('reads yes and no', () => {
    expect([true, 'yes', 'Yes', 'no', 'yes please', false, undefined].map(isYes)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('reads times, where 0 stands for none', () => {
    expect(toDate('1000')).toEqual(new Date(1000));
    expect([0, undefined, 'x', -1].map(toDate)).toEqual([null, null, null, null]);
  });

  it('reads numbers with and without a name', () => {
    expect(['SHA-256 (2)', '2', 13].map(numberInParentheses)).toEqual([2, 2, 13]);
    expect(numberInParentheses('SHA-256')).toBeNaN();
  });
});
