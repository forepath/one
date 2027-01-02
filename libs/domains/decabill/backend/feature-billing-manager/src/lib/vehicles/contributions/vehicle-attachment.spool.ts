import { readSpoolId, type SpooledJob, type SpoolKindHandler, type SpoolRunResult } from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { VehicleAccidentsService } from '../services/vehicle-accidents.service';
import { INVALID_VEHICLE_PRINT, readVehicleScope } from '../utils/vehicle-spool.utils';

/** Hands out a photo or document of a vehicle. */
@Injectable()
export class VehicleAttachmentSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly accidents: VehicleAccidentsService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const attachmentId = readSpoolId(job, 'attachmentId', INVALID_VEHICLE_PRINT);
    const { meta, buffer } = await this.accidents.download(readVehicleScope(job), attachmentId);

    return { output: { content: buffer, fileName: meta.fileName, contentType: meta.contentType } };
  }
}
