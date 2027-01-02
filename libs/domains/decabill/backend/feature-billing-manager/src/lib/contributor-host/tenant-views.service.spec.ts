import { runWithTenantId } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

import { TenantViewsService } from './tenant-views.service';

describe('TenantViewsService', () => {
  const service = new TenantViewsService({
    isGlobalViewsAllowedForTenant: (tenantId: string) => tenantId === 'default',
  } as never);

  it('knows who may see all tenants', () => {
    expect(service.isGlobalViewsAllowed('default')).toBe(true);
    expect(service.isGlobalViewsAllowed('acme')).toBe(false);
  });

  it('shows another tenant only to those who may see all', () => {
    expect(runWithTenantId('default', () => service.resolveViewTenant('acme'))).toBe('acme');
    expect(runWithTenantId('acme', () => service.resolveViewTenant())).toBe('acme');
    expect(() => runWithTenantId('acme', () => service.resolveViewTenant('default'))).toThrow(ForbiddenException);
  });
});
