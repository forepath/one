import { CustomerDomainsNavigation } from './customer-domains.navigation';

describe('CustomerDomainsNavigation', () => {
  it('shows the page to customers who have or may add domains', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const entry = new CustomerDomainsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'domains', area: 'customer', label: 'DNS', order: 99 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenCalledWith('user-1');
  });
});
