import {
  endWhenMissing,
  OUTPUT_API,
  type OutputApi,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toArchivePayload,
  toSpoolFileName,
} from '@decabill/output-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

import { readSpoolInput } from '../../utils/spool-input.utils';
import { CostCenterBookingsQueryDto } from '../dto/cost-center.dto';
import { CostCentersAdminService } from '../services/cost-centers-admin.service';
import { resolveCostCenterReadScope } from '../utils/cost-center-scope.util';

/** Exports the bookings of cost centers and keeps a signed copy. */
@Injectable()
export class CostCenterJournalSpool implements SpoolKindHandler<Buffer> {
  constructor(
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly costCenters: CostCentersAdminService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async run({ payload }: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const query = await readSpoolInput(CostCenterBookingsQueryDto, payload['query'], 'Invalid download job input');
    const scope = resolveCostCenterReadScope(this.tenants, query.viewTenantId);
    const csv = await endWhenMissing(this.costCenters.exportBookingsCsv(scope, query));
    const output = {
      content: Buffer.from(csv, 'utf8'),
      fileName: toSpoolFileName(`cost-center-journal-${query.from ?? 'all'}-${query.to ?? 'all'}.csv`),
      contentType: 'text/csv; charset=utf-8',
    };
    const owner = scope.tenantFilter ?? getTenantIdOrDefault();
    const archived = await this.output.archiveExport(FileStorageScope.costCenterExports, owner, output);

    return { output, payload: toArchivePayload(archived) };
  }
}
