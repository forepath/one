import {
  OUTPUT_API,
  type OutputApi,
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toArchivePayload,
} from '@decabill/output-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Inject, Injectable } from '@nestjs/common';

import { VehicleDocumentsPdfService } from '../services/vehicle-documents-pdf.service';
import { INVALID_VEHICLE_PRINT, readVehicleScope } from '../utils/vehicle-spool.utils';

/** Prints the report of an accident with its photos and keeps a signed copy. */
@Injectable()
export class VehicleAccidentReportSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly documents: VehicleDocumentsPdfService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const accidentId = readSpoolId(job, 'accidentId', INVALID_VEHICLE_PRINT);
    const { content, fileName, tenantId } = await this.documents.accidentReportPdf(readVehicleScope(job), accidentId);
    const output = { content, fileName, contentType: 'application/pdf' };
    const archived = await this.output.archiveExport(FileStorageScope.vehicleReports, tenantId, output);

    return { output, payload: toArchivePayload(archived) };
  }
}
