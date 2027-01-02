import { CUSTOMERS, type CustomersApi, SUPPLIERS, type SuppliersApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class ProfilesMetrics implements MetricsCollector {
  readonly area = 'profiles';

  constructor(
    private readonly gauges: TenantGaugesService,
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    @Inject(SUPPLIERS) private readonly suppliers: SuppliersApi,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.set('decabill.customers', await this.customers.countAll(), {
      tenant_id: tenantId,
    });
    this.gauges.set('decabill.suppliers', await this.suppliers.countAll(), {
      tenant_id: tenantId,
    });
  }
}
