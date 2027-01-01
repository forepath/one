import type {
  BillingAuditLogsRepository,
  TenantsGlobalViewsConfigService,
} from '@forepath/decabill/backend/feature-billing-manager';
import type { UsersRepository } from '@forepath/identity/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import type { Request } from 'express';

import { BillingQueuesAccess } from './billing-queues.access';

describe('BillingQueuesAccess', () => {
  const create = jest.fn();
  const access = new BillingQueuesAccess(
    {
      getAllowedTenants: () => ['operator'],
      isGlobalViewsAllowedForTenant: (tenant: string) => tenant === 'operator',
    } as unknown as TenantsGlobalViewsConfigService,
    { findById: async () => ({ email: 'jane@example.com' }) } as unknown as UsersRepository,
    { create } as unknown as BillingAuditLogsRepository,
  );
  const viewer = (roles: string[], scopeKey: string) => ({ roles, scopeKey }) as unknown as LiveViewer;

  it('is only open to tenants with global views, because a queue holds the jobs of all', () => {
    expect(runWithTenantId('operator', () => access.isAllowed())).toBe(true);
    expect(runWithTenantId('reseller', () => access.isAllowed())).toBe(false);
  });

  it('applies the same rule to live updates', () => {
    expect(access.canWatch(viewer(['admin'], 'operator'))).toBe(true);
    expect(access.canWatch(viewer(['manager'], 'operator'))).toBe(false);
    expect(access.canWatch(viewer(['admin'], 'reseller'))).toBe(false);
    expect(access.liveScopes()).toEqual(['operator']);
  });

  it('records the action with the name of the administrator', async () => {
    const request = { user: { id: 'u1', roles: ['admin'] } } as unknown as Request;

    await runWithTenantId('operator', () =>
      access.record({ kind: 'retry', queue: 'billing', jobName: 'dunning', jobId: 'dunning.1' }, request),
    );
    expect(create).toHaveBeenCalledWith({
      process: 'queues',
      level: 'info',
      tenantId: 'operator',
      userId: 'u1',
      message: 'Retried the job dunning',
      context: { administrator: 'jane@example.com', queue: 'billing', jobId: 'dunning.1' },
    });
  });
});
