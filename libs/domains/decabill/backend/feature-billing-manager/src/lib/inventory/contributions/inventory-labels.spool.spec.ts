// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { isPermanentSpoolError } from '@decabill/output-api';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { InventoryLabelsSpool } from './inventory-labels.spool';

describe('InventoryLabelsSpool', () => {
  const content = Buffer.from('file');
  const labels = { render: jest.fn(async () => ({ buffer: content, fileName: 'labels.pdf', count: 2 })) };
  const spool = new InventoryLabelsSpool(labels as never);

  it('prints the labels and remembers how many there are', async () => {
    const request = { kinds: ['property'], articleIds: [SPOOL_ID] };

    await expect(spool.run(createSpooledJob({ labels: request }))).resolves.toEqual({
      output: { content, fileName: 'labels.pdf', contentType: 'application/pdf' },
      payload: { count: 2 },
    });
    expect(labels.render).toHaveBeenCalledWith(expect.objectContaining(request));
  });

  it('checks the stored request again', async () => {
    const error = await spool
      .run(createSpooledJob({ labels: { kinds: ['poster'] } }))
      .catch((reason: unknown) => reason);

    expect(isPermanentSpoolError(error)).toBe(true);
    expect(error).toMatchObject({ message: 'Invalid printout job input' });
  });
});
