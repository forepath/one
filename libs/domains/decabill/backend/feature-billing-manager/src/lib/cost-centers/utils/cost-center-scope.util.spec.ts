import type { TenantsApi } from '@decabill/platform-api';
import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { createTestTenants } from '../../testing/tenants.testing';

import { resolveCostCenterReadScope, resolveCostCenterWriteTenant } from './cost-center-scope.util';

const views = (allowed: string[]) =>
  createTestTenants({ isGlobalViewsAllowed: (t: string) => allowed.includes(t) }) as unknown as TenantsApi;

describe('cost center scope', () => {
  it('reads the request tenant by default', () => {
    runWithTenantId('acme', () => {
      expect(resolveCostCenterReadScope(views([]), undefined).tenantFilter).toBe('acme');
    });
  });

  it('allows other tenants and the aggregate only for allowlisted tenants', () => {
    runWithTenantId('acme', () => {
      expect(() => resolveCostCenterReadScope(views([]), 'other')).toThrow(ForbiddenException);
      expect(() => resolveCostCenterReadScope(views([]), 'all')).toThrow(ForbiddenException);
    });
    runWithTenantId('hq', () => {
      expect(resolveCostCenterReadScope(views(['hq']), 'other').tenantFilter).toBe('other');
      expect(resolveCostCenterReadScope(views(['hq']), 'all').tenantFilter).toBeNull();
    });
  });

  it('writes to exactly one tenant; the aggregate is read-only', () => {
    runWithTenantId('hq', () => {
      expect(resolveCostCenterWriteTenant(views(['hq']), undefined)).toBe('hq');
      expect(resolveCostCenterWriteTenant(views(['hq']), 'other')).toBe('other');
      expect(() => resolveCostCenterWriteTenant(views(['hq']), 'all')).toThrow(BadRequestException);
    });
    runWithTenantId('acme', () => {
      expect(() => resolveCostCenterWriteTenant(views([]), 'other')).toThrow(ForbiddenException);
    });
  });
});
