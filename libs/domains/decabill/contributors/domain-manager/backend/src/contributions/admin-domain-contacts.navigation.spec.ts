import { AdminDomainContactsNavigation } from './admin-domain-contacts.navigation';

describe('AdminDomainContactsNavigation', () => {
  it('shows the page to staff only', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const entry = new AdminDomainContactsNavigation(domains as never);

    expect(entry).toMatchObject({ id: 'domain-contacts', area: 'admin', label: 'Domain contacts', order: 98 });
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: false })).resolves.toBe(false);
    await expect(entry.isVisible({ userId: 'user-1', isAdmin: true })).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenCalledWith();
  });
});
