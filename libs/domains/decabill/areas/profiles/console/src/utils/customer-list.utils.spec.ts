import type { AdminCustomerProfileListItem } from '@decabill/profiles-api';

import { customerColumns, customerTitle } from './customer-list.utils';

const customer = (fields: Partial<AdminCustomerProfileListItem>) => fields as AdminCustomerProfileListItem;

describe('list of customers', () => {
  it('names a customer by company, person or email address', () => {
    expect(customerTitle(customer({ company: ' ACME ', firstName: 'Ada' }))).toBe('ACME');
    expect(customerTitle(customer({ firstName: 'Ada', lastName: 'Lovelace' }))).toBe('Ada Lovelace');
    expect(customerTitle(customer({ userEmail: 'ada@example.com' }))).toBe('ada@example.com');
    expect(customerTitle(customer({}))).not.toBe('');
  });

  it('only shows a contact next to a company, and countries by name', () => {
    const columns = customerColumns(new Map([['DE', 'Germany']]));
    const show = (id: string, fields: Partial<AdminCustomerProfileListItem>) =>
      columns.find((column) => column.id === id)?.value?.(customer(fields));

    expect(show('contact', { company: 'ACME', firstName: 'Ada' })).toBe('Ada');
    expect(show('contact', { firstName: 'Ada' })).toBe('');
    expect(show('country', { country: 'DE' })).toBe('Germany');
    expect(show('country', { country: 'XX' })).toBe('XX');
    expect(show('country', {})).toBe('N/A');
  });
});
