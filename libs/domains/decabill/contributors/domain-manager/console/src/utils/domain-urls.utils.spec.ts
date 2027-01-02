import { domainManagerUrl, domainsPage } from './domain-urls.utils';

describe('addresses', () => {
  it('stay in the area of the person', () => {
    expect(domainManagerUrl('/api', 'plans')).toBe('/api/contributor/addon/domain-manager/plans');
    expect(domainManagerUrl('/api', 'plans', true)).toBe('/api/admin/billing/contributor/addon/domain-manager/plans');
    expect(domainsPage(false).join('/')).toBe('/addons/registered-domains');
    expect(domainsPage(true).join('/')).toBe('/administration/extensions/registered-domains');
  });
});
