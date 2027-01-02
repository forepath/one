import {
  OUTPUT_API,
  type OutputApi,
  permanentSpoolError,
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

/** Prints the logbook of a vehicle for a year and keeps a signed copy. */
@Injectable()
export class VehicleLogbookSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly documents: VehicleDocumentsPdfService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const vehicleId = readSpoolId(job, 'vehicleId', INVALID_VEHICLE_PRINT);
    const year = Number(job.payload['year']);

    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw permanentSpoolError(INVALID_VEHICLE_PRINT);

    const { content, fileName, tenantId } = await this.documents.logbookPdf(readVehicleScope(job), vehicleId, year);
    const output = { content, fileName, contentType: 'application/pdf' };
    const archived = await this.output.archiveExport(FileStorageScope.vehicleReports, tenantId, output);

    return { output, payload: toArchivePayload(archived) };
  }
}
