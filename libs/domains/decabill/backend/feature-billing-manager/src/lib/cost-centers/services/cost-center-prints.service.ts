import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { Inject, Injectable } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';

import type { CostCenterBookingsQueryDto } from '../dto/cost-center.dto';
import { resolveCostCenterReadScope } from '../utils/cost-center-scope.util';

/** Creates jobs that export the bookings of cost centers. */
@Injectable()
export class CostCenterPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
  ) {}

  async printJournal(query: CostCenterBookingsQueryDto, adminUserId?: string): Promise<SpoolJob> {
    const { tenantFilter } = resolveCostCenterReadScope(this.tenants, query.viewTenantId);
    // The export has no pages
    const { limit: _limit, offset: _offset, ...filters } = instanceToPlain(query) as Record<string, unknown>;

    return await this.output.createJob({
      kind: SpoolJobKind.COST_CENTER_JOURNAL,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Cost center journal ${query.from ?? 'all'} to ${query.to ?? 'all'} (${tenantFilter ?? 'all tenants'})`,
      payload: { query: filters },
      createdByUserId: adminUserId ?? null,
    });
  }
}
