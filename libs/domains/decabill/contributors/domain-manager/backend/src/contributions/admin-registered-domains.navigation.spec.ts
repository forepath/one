import { AdminRegisteredDomainsNavigation } from './admin-registered-domains.navigation';

describe('AdminRegisteredDomainsNavigation', () => {
  it('shows the page to staff only', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const entry = new AdminRegisteredDomainsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'registered-domains', area: 'admin', label: 'Domains', order: 97 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(false);
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: true })).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenCalledWith();
  });
});
