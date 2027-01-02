import { CustomerDomainContactsNavigation } from './customer-domain-contacts.navigation';

describe('CustomerDomainContactsNavigation', () => {
  it('shows the page to customers who have or can order domains', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const entry = new CustomerDomainContactsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'domain-contacts', area: 'customer', label: 'Domain contacts', order: 98 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenCalledWith('user-1');
  });
});
