import type { TenantsApi } from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend';

import { BillingJobScope } from './billing-job-scope';

describe('BillingJobScope', () => {
  const refresh = jest.fn(async () => undefined);
  const scope = new BillingJobScope({ getConfiguredTenants: () => ['default', 'acme'] } as unknown as TenantsApi, {
    refresh,
    addDefinitions: jest.fn(),
  });

  it('visits every tenant inside it', async () => {
    const seen: unknown[] = [];

    await scope.each(async (fields) => void seen.push([fields, getTenantIdOrDefault()]));
    expect(seen).toEqual([
      [{ tenantId: 'default' }, 'default'],
      [{ tenantId: 'acme' }, 'acme'],
    ]);
  });

  it.each([
    ['acme', 'acme'],
    [' acme ', 'acme'],
    [undefined, 'default'],
    ['', 'default'],
  ])('runs a job with the tenant %p in %p', async (tenantId, expected) => {
    let seen = '';

    await scope.within({ name: 'a' }, { tenantId }, async () => void (seen = getTenantIdOrDefault()), '1');
    expect(seen).toBe(expected);
  });

  it('reads the settings again', async () => {
    await scope.refreshSettings();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
