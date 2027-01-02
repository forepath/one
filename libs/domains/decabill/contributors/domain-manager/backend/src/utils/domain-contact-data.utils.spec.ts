import type { DomainContactInputDto } from '../dto/domain-manager.dto';

import { contactLabelOf, toContactData } from './domain-contact-data.utils';

const DTO: DomainContactInputDto = {
  type: 'person',
  firstName: ' Ada ',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '12345',
  city: 'Berlin',
  countryCode: 'de',
  phone: '+4930123456',
  email: 'ada@example.com',
};

describe('data of domain contacts', () => {
  it('is trimmed and keeps only valid additional fields', () => {
    const extra = { 'us.purpose': ' P1 ', 'bad key!': 'x', constructor: 'x', empty: '' };

    expect(toContactData({ ...DTO, extra })).toMatchObject({
      firstName: 'Ada',
      countryCode: 'DE',
      organization: null,
      extra: { 'us.purpose': 'P1' },
    });
  });

  it('refuses incomplete organizations and additional fields that are too long', () => {
    expect(() => toContactData({ ...DTO, type: 'organization', organization: ' ' })).toThrow();
    expect(() => toContactData({ ...DTO, extra: { vat: 'x'.repeat(256) } })).toThrow();
  });

  it('is named by the label, the organization or the person', () => {
    const data = toContactData(DTO);

    expect(contactLabelOf({ ...DTO, label: ' Private ' }, data)).toBe('Private');
    expect(contactLabelOf(DTO, { ...data, organization: 'ACME' })).toBe('ACME');
    expect(contactLabelOf(DTO, data)).toBe('Ada Lovelace');
  });
});
