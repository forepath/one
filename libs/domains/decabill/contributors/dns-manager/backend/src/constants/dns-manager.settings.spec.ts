import { DNS_MANAGER_SETTINGS } from './dns-manager.settings';

const LIMIT = 'BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER';
const DAYS = 'BILLING_DNS_PENDING_DOMAIN_DAYS';

describe('DNS_MANAGER_SETTINGS', () => {
  const clear = (): void => {
    delete process.env[LIMIT];
    delete process.env[DAYS];
  };

  beforeEach(clear);
  afterAll(clear);

  it('allows 10 own domains and removes unused ones after 30 days', () => {
    process.env[DAYS] = 'soon';

    expect(DNS_MANAGER_SETTINGS.values.maxDomainsPerCustomer).toBe(10);
    expect(DNS_MANAGER_SETTINGS.values.pendingDomainDays).toBe(30);
  });

  it('accepts 0 and keeps values within the limits', () => {
    process.env[LIMIT] = '0';
    process.env[DAYS] = '0';
    expect(DNS_MANAGER_SETTINGS.values.maxDomainsPerCustomer).toBe(0);
    expect(DNS_MANAGER_SETTINGS.values.pendingDomainDays).toBe(0);

    process.env[LIMIT] = '5000';
    process.env[DAYS] = '-3';
    expect(DNS_MANAGER_SETTINGS.values.maxDomainsPerCustomer).toBe(1000);
    expect(DNS_MANAGER_SETTINGS.values.pendingDomainDays).toBe(0);
  });
});
