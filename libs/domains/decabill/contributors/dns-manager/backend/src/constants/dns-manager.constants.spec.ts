import { DNS_MANAGER_PAGES } from './dns-manager.constants';

describe('DNS_MANAGER_PAGES', () => {
  it('offers the page to customers and admins', () => {
    expect(DNS_MANAGER_PAGES).toEqual([
      { id: 'domains', area: 'customer', label: 'DNS', icon: 'globe2', order: 99 },
      { id: 'domains', area: 'admin', label: 'DNS zones', icon: 'globe2', order: 99 },
    ]);
  });

  it('has no own rules: shown like the pages of all other add-ons', () => {
    expect(DNS_MANAGER_PAGES.every((page) => page.isVisible === undefined)).toBe(true);
  });
});
