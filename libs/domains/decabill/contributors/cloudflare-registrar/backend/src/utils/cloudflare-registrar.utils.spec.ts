import { ascii, refusal, toContact, toContacts, toDomain, workflowFailure } from './cloudflare-registrar.utils';

const contact = {
  type: 'organization' as const,
  firstName: 'Jörg',
  lastName: 'Straße',
  organization: 'Łódź GmbH',
  street: 'Weg 1',
  postalCode: '10115',
  city: 'Köln',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'j@example.com',
};

describe('cloudflare-registrar.utils', () => {
  it.each([
    [401, '', 'credentials_rejected'],
    [403, 'Your IP is not allowed', 'ip_not_allowed'],
    [404, '', 'not_found'],
    [400, 'No billing profile', 'insufficient_balance'],
    [400, 'Wrong auth code', 'invalid_auth_code'],
    [400, 'Domain is not available', 'unavailable'],
    [400, 'Phone is invalid', 'invalid_contact'],
    [400, 'x', 'rejected'],
  ])('maps the refusal %d "%s"', (status, message, code) => {
    expect(refusal(status, [{ message }])).toMatchObject({ outcome: 'refused', code });
  });

  it('reads the reason of a failed order', () => {
    expect(workflowFailure({ error: { code: 'domain_not_available' } })).toMatchObject({ code: 'unavailable' });
    expect(workflowFailure({})).toMatchObject({ code: 'rejected' });
  });

  it('reads states and dates', () => {
    expect(toDomain({ domain_name: 'Example.com', status: 'pending_delete', expires_at: 'x' })).toEqual({
      name: 'example.com',
      status: 'redemption',
      expiresAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
    });
    expect(toDomain({ domain_name: 'example.com', status: 'new' }).status).toBe('active');
  });

  it('writes contacts in ASCII and uses the owner for missing ones', () => {
    expect(toContact(contact)).toMatchObject({
      postal_info: { name: 'Joerg Strasse', organization: 'Lodz GmbH', address: { city: 'Koeln', state: 'Koeln' } },
    });

    const contacts = toContacts({ owner: contact, tech: { ...contact, email: 't@example.com' } });

    expect(contacts['administrator']).toEqual(contacts['registrant']);
    expect(contacts['billing']).toEqual(contacts['registrant']);
    expect(contacts['technical']).toMatchObject({ email: 't@example.com' });
  });

  it('refuses letters without a common spelling', () => {
    expect(ascii('Crème')).toBe('Creme');
    expect(() => ascii('東京')).toThrow(expect.objectContaining({ code: 'invalid_contact' }));
  });
});
