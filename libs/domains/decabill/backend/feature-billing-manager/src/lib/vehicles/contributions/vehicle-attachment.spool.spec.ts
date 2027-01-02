// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { VehicleAttachmentSpool } from './vehicle-attachment.spool';

describe('VehicleAttachmentSpool', () => {
  it('hands out the file as it was uploaded', async () => {
    const buffer = Buffer.from('file');
    const meta = { fileName: 'photo 1.jpg', contentType: 'image/jpeg' };
    const spool = new VehicleAttachmentSpool({ download: async () => ({ meta, buffer }) } as never);

    await expect(spool.run(createSpooledJob({ attachmentId: SPOOL_ID, tenantFilter: 'acme' }))).resolves.toEqual({
      output: { content: buffer, ...meta },
    });
  });
});
