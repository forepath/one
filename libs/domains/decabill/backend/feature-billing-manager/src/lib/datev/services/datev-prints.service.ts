import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

import { DatevExportAdminService } from '../../services/datev-export-admin.service';

/** Creates jobs that hand out DATEV exports. */
@Injectable()
export class DatevPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly datev: DatevExportAdminService,
  ) {}

  async print(exportId: string, viewTenantId: string | undefined, adminUserId?: string): Promise<SpoolJob> {
    const item = await this.datev.getExport(exportId, viewTenantId);

    return await this.output.createJob({
      kind: SpoolJobKind.DATEV_EXPORT_DOWNLOAD,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `DATEV export ${item.fileName ?? exportId}`,
      payload: { exportId, viewTenantId: viewTenantId ?? null },
      createdByUserId: adminUserId ?? null,
    });
  }
}
