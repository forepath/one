import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { SETTINGS, type SettingsApi } from '@forepath/settings-api';
import { DEFAULT_TENANT, type JobScope, runWithTenantId } from '@forepath/shared/backend';
import { Inject, Injectable, Logger } from '@nestjs/common';

/** Every job of a tenant runs inside it, and finders run once per configured tenant. */
@Injectable()
export class BillingJobScope implements JobScope {
  readonly requiredFields = ['tenantId'];
  private readonly logger = new Logger(BillingJobScope.name);

  constructor(
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    @Inject(SETTINGS) private readonly settings: SettingsApi,
  ) {}

  async each(visit: (fields: Record<string, unknown>) => Promise<void>): Promise<void> {
    for (const tenantId of this.tenants.getConfiguredTenants()) {
      await runWithTenantId(tenantId, () => visit({ tenantId }));
    }
  }

  within(
    { name }: { name: string },
    payload: Record<string, unknown>,
    work: () => Promise<void>,
    jobId: string,
  ): Promise<void> {
    const tenantId = typeof payload['tenantId'] === 'string' ? payload['tenantId'].trim() : '';

    if (!tenantId) {
      this.logger.warn(`Job "${name}" (${jobId}) has no tenant and runs for "${DEFAULT_TENANT}"`);
    }

    return runWithTenantId(tenantId || DEFAULT_TENANT, work);
  }

  async refreshSettings(): Promise<void> {
    await this.settings.refresh();
  }
}
