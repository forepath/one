import { parseTenantFrontendUrls, resolveTenantFrontendUrl } from './tenant-frontend-url.utils';

describe('addresses of the console', () => {
  const tenants = { acme: 'https://billing.acme.example' };

  it('are read as pairs and leave out anything else', () => {
    expect(parseTenantFrontendUrls('acme=https://billing.acme.example/, corp = https://corp.example')).toEqual({
      ...tenants,
      corp: 'https://corp.example',
    });
    expect(parseTenantFrontendUrls('invalid,=https://nobody.example,empty=')).toEqual({});
    expect(parseTenantFrontendUrls(undefined)).toEqual({});
  });

  it.each([
    ['acme', { tenants, default: 'https://console.example' }, 'https://billing.acme.example'],
    ['other', { tenants, default: 'https://console.example/' }, 'https://console.example'],
    ['other', { tenants, legacyReturnUrl: 'https://old.example/invoices?payment=success' }, 'https://old.example'],
    ['other', { tenants, legacyReturnUrl: 'not an address' }, 'http://localhost:4202'],
    ['other', { tenants }, 'http://localhost:4202'],
  ])('of %s with %j is %s', (tenantId, urls, expected) => {
    expect(resolveTenantFrontendUrl(tenantId, urls)).toBe(expected);
  });
});
