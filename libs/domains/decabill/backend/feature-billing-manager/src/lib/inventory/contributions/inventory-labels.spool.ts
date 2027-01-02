import { type SpooledJob, type SpoolKindHandler, type SpoolRunResult, toSpoolFileName } from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { readSpoolInput } from '../../utils/spool-input.utils';
import { PrintInventoryLabelsDto } from '../dto/inventory.dto';
import { InventoryLabelsService } from '../services/inventory-labels.service';

/** Prints labels for articles and units. */
@Injectable()
export class InventoryLabelsSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly labels: InventoryLabelsService) {}

  async run({ payload }: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const request = await readSpoolInput(PrintInventoryLabelsDto, payload['labels']);
    const { buffer, fileName, count } = await this.labels.render(request);

    return {
      output: { content: buffer, fileName: toSpoolFileName(fileName, 'document.pdf'), contentType: 'application/pdf' },
      payload: { count },
    };
  }
}
