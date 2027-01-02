// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { InventoryMovementSpool } from './inventory-movement.spool';

describe('InventoryMovementSpool', () => {
  const content = Buffer.from('file');
  const spool = new InventoryMovementSpool({
    getPdf: async () => ({ buffer: content, fileName: 'PUT 1.pdf' }),
  } as never);

  it('prints the document of the movement', async () => {
    await expect(spool.run(createSpooledJob({ movementId: SPOOL_ID }))).resolves.toEqual({
      output: { content, fileName: 'PUT_1.pdf', contentType: 'application/pdf' },
    });
    await expect(spool.run(createSpooledJob({ movementId: 'x' }))).rejects.toThrow('Invalid printout job input');
  });
});
