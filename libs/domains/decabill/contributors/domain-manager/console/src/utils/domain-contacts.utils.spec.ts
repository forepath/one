import { CONTACT } from '../testing/domain-manager.testing';

import {
  createDomainContactForm,
  domainContactName,
  isDomainContactValid,
  isDomainPhone,
  normalizeDomainPhone,
  prefillDomainContact,
  toDomainContactForm,
  toDomainContactInput,
} from './domain-contacts.utils';

describe('domain contacts', () => {
  const contact = {
    ...createDomainContactForm(),
    firstName: 'A',
    lastName: 'B',
    street: 'S 1',
    postalCode: '1',
    city: 'C',
    phone: '0049 (30) 123-456',
    email: 'a@b.example',
  };

  it('are complete with an address, a phone number and an email', () => {
    expect(isDomainContactValid(contact)).toBe(true);
    expect(isDomainContactValid({ ...contact, type: 'organization' })).toBe(false);
    expect(isDomainContactValid({ ...contact, email: 'a@b' })).toBe(false);
    expect(isDomainPhone('030 123456')).toBe(false);
    expect(normalizeDomainPhone(contact.phone)).toBe('+4930123456');
  });

  it('are named after the organization, then the person', () => {
    expect(domainContactName(CONTACT)).toBe('Ada Example');
    expect(domainContactName({ ...CONTACT, organization: 'Acme' })).toBe('Acme (Ada Example)');
  });

  it('are edited without what the server adds', () => {
    const form = toDomainContactForm(CONTACT);

    expect(form).toMatchObject({ label: 'Demo', organization: '', state: '' });
    expect(Object.keys(form)).not.toContain('domainCount');
  });

  it('start with the details of the customer', () => {
    const profile = { company: 'Acme', firstName: 'Ada', addressLine1: 'S 1', addressLine2: 'Floor 2', country: 'AT' };

    expect(prefillDomainContact(createDomainContactForm(), profile)).toMatchObject({
      type: 'organization',
      organization: 'Acme',
      street: 'S 1, Floor 2',
      countryCode: 'AT',
      phone: '',
    });
    expect(prefillDomainContact(createDomainContactForm(), {})).toMatchObject({ type: 'person', countryCode: 'DE' });
  });

  it('are sent trimmed, without an organization for persons', () => {
    expect(
      toDomainContactInput({ ...contact, label: ' ', organization: 'Acme', email: ' a@b.example ' }),
    ).toMatchObject({ label: undefined, organization: null, state: null, phone: '+4930123456', email: 'a@b.example' });
  });
});
