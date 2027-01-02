import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';

import type { PrintInventoryLabelsDto } from '../dto/inventory.dto';
import { InventoryMovementsRepository } from '../repositories/inventory-movements.repository';

/** Creates jobs that print labels and the documents of movements. */
@Injectable()
export class InventoryPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly movements: InventoryMovementsRepository,
  ) {}

  async printLabels(request: PrintInventoryLabelsDto, adminUserId?: string): Promise<SpoolJob> {
    const count = (request.articleIds?.length ?? 0) + (request.serialUnitIds?.length ?? 0);

    return await this.output.createJob({
      kind: SpoolJobKind.INVENTORY_LABELS,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Labels (${request.kinds.join(', ')}, ${count} item${count === 1 ? '' : 's'})`,
      payload: { labels: instanceToPlain(request) },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printMovement(movementId: string, adminUserId?: string): Promise<SpoolJob> {
    const movement = await this.movements.findByIdOrThrow(movementId);

    return await this.output.createJob({
      kind: SpoolJobKind.INVENTORY_MOVEMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Inventory document ${movement.documentNumber}`,
      payload: { movementId },
      createdByUserId: adminUserId ?? null,
    });
  }
}
