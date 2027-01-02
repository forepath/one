import { AdminDomainsNavigation } from './admin-domains.navigation';

describe('AdminDomainsNavigation', () => {
  it('shows the page to admins once there is a zone', async () => {
    const domains = { hasZones: jest.fn().mockResolvedValue(true) };
    const entry = new AdminDomainsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'domains', area: 'admin', label: 'DNS zones', order: 99 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(false);
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: true })).resolves.toBe(true);
    domains.hasZones.mockResolvedValue(false);
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: true })).resolves.toBe(false);
  });
});
