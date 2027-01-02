import {
  endWhenMissing,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { DatevExportAdminService } from '../../services/datev-export-admin.service';

/** Hands out a DATEV export. */
@Injectable()
export class DatevExportSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly datev: DatevExportAdminService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const { buffer, fileName } = await endWhenMissing(
      this.datev.downloadExport(readSpoolId(job, 'exportId'), readSpoolText(job, 'viewTenantId')),
    );

    return { output: { content: buffer, fileName: toSpoolFileName(fileName), contentType: 'application/zip' } };
  }
}
