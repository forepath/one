import {
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { InventoryMovementsService } from '../services/inventory-movements.service';

/** Prints the document of a movement. */
@Injectable()
export class InventoryMovementSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly movements: InventoryMovementsService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const movementId = readSpoolId(job, 'movementId', 'Invalid printout job input');
    const { buffer, fileName } = await this.movements.getPdf(movementId);

    return {
      output: { content: buffer, fileName: toSpoolFileName(fileName, 'document.pdf'), contentType: 'application/pdf' },
    };
  }
}
