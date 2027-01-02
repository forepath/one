import { Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { SupplierProfilesRepository } from '../../repositories/supplier-profiles.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class ProfilesMetrics implements MetricsCollector {
  readonly area = 'profiles';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.set('decabill.customers', await this.customerProfilesRepository.countAll(), {
      tenant_id: tenantId,
    });
    this.gauges.set('decabill.suppliers', await this.supplierProfilesRepository.countAll(), {
      tenant_id: tenantId,
    });
  }
}
