import type { TenantViewsApi } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';

import { BillingSettingsPermissions } from './billing-settings.permissions';

describe('BillingSettingsPermissions', () => {
  const before = process.env['TENANTS'];
  const permissions = new BillingSettingsPermissions({
    isGlobalViewsAllowed: (tenantId) => tenantId === 'default',
    resolveViewTenant: (viewTenantId) => viewTenantId ?? 'acme',
  } as TenantViewsApi);
  const inTenant = <T>(tenantId: string, work: () => T) => runWithTenantId(tenantId, work);

  beforeAll(() => (process.env['TENANTS'] = 'default,acme,beta'));
  afterAll(() => {
    if (before === undefined) delete process.env['TENANTS'];
    else process.env['TENANTS'] = before;
  });

  it('shows all tenants only to those with global views', () => {
    expect(inTenant('default', () => permissions.describeViewer())).toEqual({
      homeTenantId: 'default',
      canManageGlobal: true,
      viewableTenants: ['default', 'acme', 'beta'],
    });
    expect(inTenant('acme', () => permissions.describeViewer())).toEqual({
      homeTenantId: 'acme',
      canManageGlobal: false,
      viewableTenants: ['acme'],
    });
  });

  it('starts with the values for all tenants, but changes them only on request', () => {
    inTenant('default', () => {
      expect(permissions.resolveTarget('read', {})).toEqual({ level: 'global', tenantId: undefined });
      expect(permissions.resolveTarget('read', { viewTenantId: 'acme' })).toEqual({
        level: 'tenant',
        tenantId: 'acme',
      });
      expect(permissions.resolveTarget('change', {})).toEqual({ level: 'tenant', tenantId: 'acme' });
    });
    expect(inTenant('acme', () => permissions.resolveTarget('read', {}))).toEqual({
      level: 'tenant',
      tenantId: 'acme',
    });
  });

  it('refuses the values for all tenants and unknown tenants', () => {
    expect(() => inTenant('acme', () => permissions.resolveTarget('read', { level: 'global' }))).toThrow(
      new ForbiddenException('Settings for all tenants are not allowed for this tenant'),
    );
    expect(() => inTenant('default', () => permissions.resolveTarget('change', { viewTenantId: 'other' }))).toThrow(
      new NotFoundException('Unknown tenant: other'),
    );
  });

  it('tells everybody who sees the value or inherits it', () => {
    expect(permissions.liveScopesOf({ level: 'tenant', tenantId: 'acme' })).toEqual(['acme', 'default']);
    expect(permissions.liveScopesOf({ level: 'tenant', tenantId: 'default' })).toEqual(['default']);
    expect(permissions.liveScopesOf({ level: 'global', tenantId: undefined })).toEqual(['default', 'acme', 'beta']);
    expect(permissions.canWatch({ roles: ['admin'] } as unknown as LiveViewer)).toBe(true);
    expect(permissions.canWatch({ roles: ['manager'] } as unknown as LiveViewer)).toBe(false);
  });

  it('knows who changes something', () => {
    expect(permissions.userIdOf({ user: { id: 'u1', roles: ['admin'] } } as unknown as Request)).toBe('u1');
    expect(permissions.userIdOf({} as Request)).toBeNull();
  });
});
