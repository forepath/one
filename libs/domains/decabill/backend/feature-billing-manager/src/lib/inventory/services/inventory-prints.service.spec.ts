import { NotFoundException } from '@nestjs/common';

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { InventoryPrintsService } from './inventory-prints.service';

describe('InventoryPrintsService', () => {
  const output = createTestOutput();
  const movements = { findByIdOrThrow: jest.fn(async () => ({ documentNumber: 'PUT-1' })) };
  const prints = new InventoryPrintsService(output as never, movements as never);

  beforeEach(() => jest.clearAllMocks());

  it('keeps what labels to print', async () => {
    const labels = { kinds: ['property', 'shelf'], articleIds: ['a', 'b'] };

    await expect(prints.printLabels(labels as never, 'admin-1')).resolves.toEqual(
      toDownloadJob('print.inventory_labels', 'Labels (property, shelf, 2 items)', { labels }),
    );
    await expect(prints.printLabels({ kinds: ['property'], serialUnitIds: ['s'] } as never)).resolves.toMatchObject({
      title: 'Labels (property, 1 item)',
      createdByUserId: null,
    });
  });

  it('prints the document of a movement of the tenant', async () => {
    await expect(prints.printMovement('m1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.inventory_movement', 'Inventory document PUT-1', { movementId: 'm1' }),
    );

    movements.findByIdOrThrow.mockRejectedValueOnce(new NotFoundException());
    await expect(prints.printMovement('m2')).rejects.toBeInstanceOf(NotFoundException);
    expect(output.createJob).toHaveBeenCalledTimes(1);
  });
});
