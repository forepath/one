import {
  type BillingCapabilities,
  CAPABILITIES,
  type CapabilitiesSource,
  CAPABILITY_KEYS,
} from '@decabill/platform-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';

import { TenantsService } from './tenants.service';

/** Collects from the business areas what is switched on for the current tenant. */
@Injectable()
export class CapabilitiesService {
  constructor(
    private readonly registrations: Registrations,
    private readonly tenants: TenantsService,
  ) {}

  getCapabilities(): BillingCapabilities {
    const tenantId = getTenantIdOrDefault();
    const sources: CapabilitiesSource[] = this.registrations.contributions(CAPABILITIES).map(({ value }) => value);
    const answers: Partial<BillingCapabilities> = Object.assign(
      this.listOwn(tenantId),
      ...sources.map((source) => source.listCapabilities(tenantId)),
    );

    return Object.fromEntries(CAPABILITY_KEYS.map((key) => [key, answers[key]])) as unknown as BillingCapabilities;
  }

  private listOwn(tenantId: string): Partial<BillingCapabilities> {
    const globalViewsAllowed = this.tenants.isGlobalViewsAllowed(tenantId);

    return {
      globalViewsAllowed,
      viewableTenants: globalViewsAllowed ? [...this.tenants.getConfiguredTenants()] : [tenantId],
    };
  }
}
