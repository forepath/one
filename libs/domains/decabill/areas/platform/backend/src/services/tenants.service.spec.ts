import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { ForbiddenException } from '@nestjs/common';

import { PLATFORM_SETTINGS } from '../constants/platform.settings';

import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  const env = { ...process.env };
  const service = new TenantsService(PLATFORM_SETTINGS.values);

  beforeEach(() => {
    for (const name of [
      'TENANTS',
      'TENANTS_ALLOW_DEFAULT',
      'TENANTS_ALLOW_GLOBAL_VIEWS',
      'BILLING_FRONTEND_URL',
      'TENANT_FRONTEND_URLS',
      'STRIPE_CHECKOUT_SUCCESS_URL',
    ]) {
      delete process.env[name];
    }
  });

  afterAll(() => {
    process.env = env;
  });

  it('knows the tenants, the default one included', () => {
    process.env['TENANTS'] = 'alpha,beta';

    expect(service.getConfiguredTenants()).toEqual(['default', 'alpha', 'beta']);
    expect(service.isValidTenant('default')).toBe(true);
    expect(service.isValidTenant('alpha')).toBe(true);
    expect(service.isValidTenant('missing')).toBe(false);
  });

  it('leaves the default tenant out when it is switched off', () => {
    process.env['TENANTS'] = 'alpha,beta';
    process.env['TENANTS_ALLOW_DEFAULT'] = 'false';

    expect(service.getConfiguredTenants()).toEqual(['alpha', 'beta']);
    expect(service.isValidTenant('default')).toBe(false);
  });

  it('knows the address of the console for each tenant', () => {
    process.env['BILLING_FRONTEND_URL'] = 'http://localhost:4202/';
    process.env['TENANT_FRONTEND_URLS'] = 'alpha=https://billing.alpha.example';

    expect(service.getFrontendUrlForTenant('default')).toBe('http://localhost:4202');
    expect(service.getFrontendUrlForTenant('alpha')).toBe('https://billing.alpha.example');
  });

  it('uses the address of the payment page while no other is set', () => {
    process.env['STRIPE_CHECKOUT_SUCCESS_URL'] = 'https://old.example/invoices?payment=success';

    expect(service.getFrontendUrlForTenant('default')).toBe('https://old.example');
  });

  it.each([
    [undefined, ['default']],
    [' , ', ['default']],
    ['default, acme', ['default', 'acme']],
  ])('lets the tenants in "%s" see all tenants', (value, expected) => {
    if (value !== undefined) process.env['TENANTS_ALLOW_GLOBAL_VIEWS'] = value;

    expect(service.listGlobalViewTenants()).toEqual(expected);
    expect(service.isGlobalViewsAllowed('acme')).toBe(expected.includes('acme'));
    expect(service.isGlobalViewsAllowed('other')).toBe(false);
  });

  it('shows another tenant only to those who may see all', () => {
    expect(runWithTenantId('default', () => service.resolveViewTenant(' acme '))).toBe('acme');
    expect(runWithTenantId('acme', () => service.resolveViewTenant())).toBe('acme');
    expect(runWithTenantId('acme', () => service.resolveViewTenant('acme'))).toBe('acme');
    expect(() => runWithTenantId('acme', () => service.resolveViewTenant('default'))).toThrow(ForbiddenException);
  });
});
