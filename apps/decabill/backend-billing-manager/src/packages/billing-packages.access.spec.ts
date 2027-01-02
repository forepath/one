import type {
  BillingAuditLogsRepository,
  TenantsGlobalViewsConfigService,
} from '@forepath/decabill/backend/feature-billing-manager';
import type { UsersRepository } from '@forepath/identity/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import type { Request } from 'express';

import { BillingPackagesAccess } from './billing-packages.access';

describe('BillingPackagesAccess', () => {
  const create = jest.fn();
  const access = new BillingPackagesAccess(
    {
      isGlobalViewsAllowedForTenant: (tenant: string) => tenant === 'operator',
    } as unknown as TenantsGlobalViewsConfigService,
    { findById: async () => ({ email: 'jane@example.com' }) } as unknown as UsersRepository,
    { create } as unknown as BillingAuditLogsRepository,
  );

  it('refuses administrators of a single tenant', () => {
    expect(runWithTenantId('operator', () => access.isAllowed())).toBe(true);
    expect(runWithTenantId('customer', () => access.isAllowed())).toBe(false);
  });

  it('keeps who has confirmed which files', async () => {
    const request = { user: { id: 'user-1', roles: ['admin'] } } as unknown as Request;

    await runWithTenantId('operator', () =>
      access.record(
        {
          entry: 'x',
          name: '@decabill/acme',
          displayName: 'Acme',
          version: '1.0.0',
          state: 'waiting',
          official: false,
          unconfirmed: true,
          checksum: 'abc',
          publicRoutes: [],
        },
        request,
      ),
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'packages',
        tenantId: 'operator',
        userId: 'user-1',
        message: 'Confirmed the package @decabill/acme',
        context: expect.objectContaining({ version: '1.0.0', checksum: 'abc' }),
      }),
    );
  });
});
