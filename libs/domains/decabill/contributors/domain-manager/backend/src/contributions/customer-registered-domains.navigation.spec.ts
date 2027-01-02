import { CustomerRegisteredDomainsNavigation } from './customer-registered-domains.navigation';

describe('CustomerRegisteredDomainsNavigation', () => {
  it('shows the page to customers who have or can order domains', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const entry = new CustomerRegisteredDomainsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'registered-domains', area: 'customer', label: 'Domains', order: 97 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenCalledWith('user-1');
  });
});
